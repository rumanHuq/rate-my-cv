import { errorBody } from "#shared/contracts/cv-analysis/analysis.schema.ts";
import {
  SESSION_COOKIE,
  getSession,
  parseCookies,
} from "#server/services/auth/auth-session-service.ts";

/**
 * Resolve the sealed session cookie into a server-only auth context.
 * The API key exists only inside this server process: it is passed as a plain
 * service argument and never serialized to clients or logs (Constitution III).
 */
export interface AuthContext {
  userId: string | null;
  apiKey: string;
}

export interface RequestAuthDeps {
  resolveSession?: (
    token: string | undefined,
  ) => AuthContext | undefined | Promise<AuthContext | undefined>;
}

async function defaultResolve(token: string | undefined): Promise<AuthContext | undefined> {
  const record = await getSession(token);
  return record ? { userId: record.userId, apiKey: record.apiKey } : undefined;
}

export async function getAuthContext(
  request: Request,
  deps: RequestAuthDeps = {},
): Promise<AuthContext> {
  const resolve = deps.resolveSession ?? defaultResolve;
  const token = parseCookies(request).get(SESSION_COOKIE);
  const ctx = await resolve(token);
  if (!ctx) {
    throw new Response(JSON.stringify(errorBody("unauthenticated")), {
      status: 401,
      headers: { "content-type": "application/json" },
    });
  }
  return ctx;
}
