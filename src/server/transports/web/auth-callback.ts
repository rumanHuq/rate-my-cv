import { handleCallback } from "#server/services/auth/pkce-service.ts";
import type { PkceDeps } from "#server/services/auth/pkce-service.ts";

/** Web transport for GET /api/auth/callback — thin adapter, no business logic. */
export async function handleAuthCallback(request: Request, deps?: PkceDeps): Promise<Response> {
  return handleCallback(request, deps);
}
