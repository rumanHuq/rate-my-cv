import { z } from "zod";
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
 */

export const SESSION_COOKIE = "rmc_session";
export const PKCE_VERIFIER_COOKIE = "rmc_pkce_verifier";
export const PKCE_STATE_COOKIE = "rmc_pkce_state";
export const RETURN_TO_COOKIE = "rmc_return_to";

export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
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
  expiresAt: z.string().min(1),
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
}): Promise<{ record: ServerSessionRecord; token: string }> {
  const now = new Date();
  const record: ServerSessionRecord = {
    sessionId: crypto.randomUUID(),
    userId: input.userId,
    apiKey: input.apiKey,
    apiKeyHash: await hashApiKey(input.apiKey),
    authenticatedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + SESSION_MAX_AGE_SECONDS * 1000).toISOString(),
  };
  return { record, token: await sealSession(record) };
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
  try {
    const combined = base64UrlToBytes(token);
    if (combined.length <= 12) return undefined;
    const iv = new Uint8Array(combined.subarray(0, 12));
    const ciphertext = new Uint8Array(combined.subarray(12));
    const key = await getSessionKey(deps.sessionSecret ?? getServerConfig().sessionSecret);
    const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
    const parsed = serverSessionRecordSchema.safeParse(
      JSON.parse(new TextDecoder().decode(plaintext)),
    );
    if (!parsed.success) return undefined;
    if (new Date(parsed.data.expiresAt).getTime() <= Date.now()) return undefined;
    return parsed.data;
  } catch {
    return undefined;
  }
}

/** Client-safe authentication state derived from a sealed token (FR-001). */
export async function getAuthState(
  token: string | undefined,
  deps: SessionSecretDeps = {},
): Promise<AuthState> {
  const record = await getSession(token, deps);
  return authStateSchema.parse({
    isAuthenticated: record !== undefined,
    userId: record?.userId ?? null,
  });
}

/** Guard helper for protected routes (FR-006). Null means "allow". */
export function getProtectedRedirect(state: AuthState, returnTo: string): string | null {
  if (state.isAuthenticated) return null;
  return `/?returnTo=${encodeURIComponent(sanitizeReturnTo(returnTo))}`;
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
