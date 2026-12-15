import { errorBody } from "#shared/contracts/cv-analysis/analysis.schema.ts";
import {
  SESSION_COOKIE,
  getSession,
  parseCookies,
} from "#server/services/auth/auth-session-service.ts";

/**
 * Resolve the existing PKCE session into a server-only auth context.
 * The API key exists only inside this server process: it is passed as a plain
 * service argument and never serialized to clients or logs (Constitution III).
 */
export interface AuthContext {
  userId: string | null;
  apiKey: string;
}

export interface RequestAuthDeps {
  resolveSession?: (sessionId: string | undefined) => AuthContext | undefined;
}

function defaultResolve(sessionId: string | undefined): AuthContext | undefined {
  const record = getSession(sessionId);
  return record ? { userId: record.userId, apiKey: record.apiKey } : undefined;
}

export function getAuthContext(request: Request, deps: RequestAuthDeps = {}): AuthContext {
  const resolve = deps.resolveSession ?? defaultResolve;
  const sessionId = parseCookies(request).get(SESSION_COOKIE);
  const ctx = resolve(sessionId);
  if (!ctx) {
    throw new Response(JSON.stringify(errorBody("unauthenticated")), {
      status: 401,
      headers: { "content-type": "application/json" },
    });
  }
  return ctx;
}
