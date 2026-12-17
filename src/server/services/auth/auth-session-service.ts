import { z } from "zod";
import { fetchCurrentKeyInfo, type KeyInfoOutcome } from "#server/lib/openrouter/key-info.ts";
import { authStateSchema, userSessionSchema } from "#shared/contracts/auth/index.ts";
import type { AuthState, UserSession } from "#shared/contracts/auth/index.ts";
import { getServerConfig } from "#server/config/server-config.ts";
import { sanitizeReturnTo } from "#server/utils/sanitize-return-to.ts";

/**
 * Stateless sealed-cookie sessions (Principle III: credentials stay server-side).
 * The session record is AES-GCM-encrypted into the cookie value itself, keyed
 * by SESSION_SECRET from env — no server-side store. Sessions therefore
 * survive Vite module reloads and full process restarts. Tradeoff: no
 * server-side revocation; sign-out clears the cookie, and rotating
 * SESSION_SECRET invalidates every outstanding cookie.
 *
 * Lifetime (003): `expiresAt` is the OpenRouter-reported credential expiry
 * fixed at sign-in, or null for a key with no expiration. Null records never
 * expire by time; they end via sign-out/revocation/auth-error forced logout.
 */

export const SESSION_COOKIE = "rmc_session";
export const PKCE_VERIFIER_COOKIE = "rmc_pkce_verifier";
export const PKCE_STATE_COOKIE = "rmc_pkce_state";
export const RETURN_TO_COOKIE = "rmc_return_to";

/**
 * Cookie container bound for unbounded (null-expiry) sessions: browsers drop
 * persistent cookies after roughly 400 days, so this is the longest-lived
 * container the platform honors. It is NOT a session-validity rule — the
 * record itself carries no expiry (003 research §4).
 */
export const SESSION_CONTAINER_MAX_AGE_SECONDS = 400 * 24 * 60 * 60;
export const PKCE_MAX_AGE_SECONDS = 600;

export interface ServerSessionRecord extends UserSession {
  /** Raw OpenRouter API key. Server-only: never serialized to clients or logs. */
  apiKey: string;
}

const serverSessionRecordSchema = z.object({
  sessionId: z.string().min(1),
  userId: z.string().nullable(),
  apiKey: z.string().min(1),
  apiKeyHash: z.string().min(1),
  authenticatedAt: z.string().min(1),
  /** Provider-reported expiry instant fixed at sign-in; null = no expiration. */
  expiresAt: z.string().nullable(),
});

export interface SessionSecretDeps {
  sessionSecret?: string;
}

async function getSessionKey(secret: string): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(value: string): Uint8Array {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

export async function sealSession(
  record: ServerSessionRecord,
  secret: string = getServerConfig().sessionSecret,
): Promise<string> {
  const key = await getSessionKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(record));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
  const combined = new Uint8Array(iv.length + ciphertext.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(ciphertext), iv.length);
  return bytesToBase64Url(combined);
}

export function serializeCookie(
  name: string,
  value: string,
  maxAgeSeconds: number,
  secure: boolean,
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    // Lax (not Strict): the PKCE cookie must survive the cross-site
    // redirect back from openrouter.ai on a top-level GET.
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function clearCookie(name: string, secure: boolean): string {
  return serializeCookie(name, "", 0, secure);
}

export function parseCookies(request: Request): Map<string, string> {
  const header = request.headers.get("cookie") ?? "";
  const cookies = new Map<string, string>();
  for (const pair of header.split(";")) {
    const [rawName, ...rest] = pair.split("=");
    const name = rawName?.trim();
    if (!name) continue;
    const rawValue = rest.join("=").trim();
    try {
      cookies.set(name, decodeURIComponent(rawValue));
    } catch {
      cookies.set(name, rawValue);
    }
  }
  return cookies;
}

export async function hashApiKey(apiKey: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(apiKey));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function createSession(input: {
  apiKey: string;
  userId: string | null;
  /** Provider-reported credential expiry instant, or null if none reported. */
  expiresAt: string | null;
}): Promise<{ record: ServerSessionRecord; token: string }> {
  const now = new Date();
  const record: ServerSessionRecord = {
    sessionId: crypto.randomUUID(),
    userId: input.userId,
    apiKey: input.apiKey,
    apiKeyHash: await hashApiKey(input.apiKey),
    authenticatedAt: now.toISOString(),
    expiresAt: input.expiresAt,
  };
  return { record, token: await sealSession(record) };
}

/**
 * Cookie Max-Age for a session expiry: seconds remaining when the provider
 * reported an expiry, otherwise the 400-day container bound (the record
 * itself stays unbounded; see SESSION_CONTAINER_MAX_AGE_SECONDS).
 */
export function sessionCookieMaxAgeSeconds(
  expiresAt: string | null,
  nowMs: number = Date.now(),
): number {
  if (expiresAt === null) return SESSION_CONTAINER_MAX_AGE_SECONDS;
  return Math.max(1, Math.ceil((Date.parse(expiresAt) - nowMs) / 1000));
}

/** Decode a sealed token without applying expiry. Undefined = unusable token. */
async function decodeSession(
  token: string,
  secret: string,
): Promise<ServerSessionRecord | undefined> {
  try {
    const combined = base64UrlToBytes(token);
    if (combined.length <= 12) return undefined;
    const iv = new Uint8Array(combined.subarray(0, 12));
    const ciphertext = new Uint8Array(combined.subarray(12));
    const key = await getSessionKey(secret);
    const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
    const parsed = serverSessionRecordSchema.safeParse(
      JSON.parse(new TextDecoder().decode(plaintext)),
    );
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

function isExpired(record: ServerSessionRecord): boolean {
  return record.expiresAt !== null && Date.parse(record.expiresAt) <= Date.now();
}

/**
 * Resolve a sealed session token back to its record. Returns undefined for
 * missing, tampered, wrong-secret, malformed, or expired tokens — never throws
 * for bad token input.
 */
export async function getSession(
  token: string | undefined,
  deps: SessionSecretDeps = {},
): Promise<ServerSessionRecord | undefined> {
  if (!token) return undefined;
  const record = await decodeSession(token, deps.sessionSecret ?? getServerConfig().sessionSecret);
  return record && !isExpired(record) ? record : undefined;
}

/** Client-safe authentication state derived from a sealed token (FR-001). */
export async function getAuthState(
  token: string | undefined,
  deps: SessionSecretDeps = {},
): Promise<AuthState> {
  const record = token
    ? await decodeSession(token, deps.sessionSecret ?? getServerConfig().sessionSecret)
    : undefined;
  const expired = record !== undefined && isExpired(record);
  const valid = record && !expired ? record : undefined;
  return authStateSchema.parse({
    isAuthenticated: valid !== undefined,
    userId: valid?.userId ?? null,
    sessionExpired: expired,
    // 004: stable client-storage partition. userId when issued; else a
    // truncated hash of the existing apiKeyHash (same account+key across
    // sign-ins), so null-userId accounts never share a partition.
    partitionId: !valid
      ? null
      : valid.userId
        ? `user:${valid.userId}`
        : `key:${valid.apiKeyHash.slice(0, 16)}`,
  });
}

/** Guard helper for protected routes (FR-006). Null means "allow". */
export function getProtectedRedirect(state: AuthState, returnTo: string): string | null {
  if (state.isAuthenticated) return null;
  return `/?returnTo=${encodeURIComponent(sanitizeReturnTo(returnTo))}`;
}

export type CredentialVerdict = "valid" | "auth_error" | "unavailable";

export interface CredentialVerdictDeps {
  fetchCurrentKeyInfo?: (input: { origin: string; apiKey: string }) => Promise<KeyInfoOutcome>;
}

/**
 * Live credential check for transports (003 FR-010): callers map
 * `auth_error` to forced logout, `unavailable` to "proceed, session
 * untouched", `valid` to proceed. Never throws for upstream failures.
 */
export async function validateSessionCredential(
  input: { origin: string; apiKey: string },
  deps: CredentialVerdictDeps = {},
): Promise<CredentialVerdict> {
  const fetchKeyInfo = deps.fetchCurrentKeyInfo ?? fetchCurrentKeyInfo;
  let outcome: KeyInfoOutcome;
  try {
    outcome = await fetchKeyInfo(input);
  } catch {
    return "unavailable";
  }
  return outcome.status === "ok"
    ? "valid"
    : outcome.status === "auth_error"
      ? "auth_error"
      : "unavailable";
}

export function toPublicSession(record: ServerSessionRecord): UserSession {
  return userSessionSchema.parse({
    sessionId: record.sessionId,
    userId: record.userId,
    apiKeyHash: record.apiKeyHash,
    authenticatedAt: record.authenticatedAt,
    expiresAt: record.expiresAt,
  });
}
