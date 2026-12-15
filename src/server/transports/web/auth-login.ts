import { startPkceFlow } from "#server/services/auth/pkce-service.ts";
import type { PkceDeps } from "#server/services/auth/pkce-service.ts";

/** Web transport for GET /api/auth/login — thin adapter, no business logic. */
export async function handleAuthLogin(request: Request, deps?: PkceDeps): Promise<Response> {
  return startPkceFlow(request, deps);
}
