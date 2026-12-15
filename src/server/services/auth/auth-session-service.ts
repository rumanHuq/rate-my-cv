import { authStateSchema, userSessionSchema } from "#shared/contracts/auth/index.ts";
import type { AuthState, UserSession } from "#shared/contracts/auth/index.ts";
import { sanitizeReturnTo } from "#server/utils/sanitize-return-to.ts";

/**
 * Server-side session store (Principle III: credentials stay server-side).
 * In-memory only — smallest viable solution (Principle IX) for this feature.
 * Sessions are lost on process restart; users simply sign in again.
 */

export const SESSION_COOKIE = "rmc_session";
export const PKCE_VERIFIER_COOKIE = "rmc_pkce_verifier";
export const PKCE_STATE_COOKIE = "rmc_pkce_state";
export const RETURN_TO_COOKIE = "rmc_return_to";

export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
export const PKCE_MAX_AGE_SECONDS = 600;

interface ServerSessionRecord extends UserSession {
  /** Raw OpenRouter API key. Server-only: never serialized to clients or logs. */
  apiKey: string;
}

const sessions = new Map<string, ServerSessionRecord>();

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
}): Promise<ServerSessionRecord> {
  const now = new Date();
  const record: ServerSessionRecord = {
    sessionId: crypto.randomUUID(),
    userId: input.userId,
    apiKey: input.apiKey,
    apiKeyHash: await hashApiKey(input.apiKey),
    authenticatedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + SESSION_MAX_AGE_SECONDS * 1000).toISOString(),
  };
  sessions.set(record.sessionId, record);
  return record;
}

export function getSession(sessionId: string | undefined): ServerSessionRecord | undefined {
  if (!sessionId) return undefined;
  const record = sessions.get(sessionId);
  if (!record) return undefined;
  if (new Date(record.expiresAt).getTime() <= Date.now()) {
    sessions.delete(sessionId);
    return undefined;
  }
  return record;
}

export function deleteSession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

/** Client-safe authentication state derived from a session id (FR-001). */
export function getAuthState(sessionId: string | undefined): AuthState {
  const record = getSession(sessionId);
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

export function clearSessionsForTests(): void {
  sessions.clear();
}
