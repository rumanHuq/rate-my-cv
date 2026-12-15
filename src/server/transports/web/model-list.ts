import { errorBody } from "#shared/contracts/cv-analysis/analysis.schema.ts";
import type { ModelListResponse } from "#shared/contracts/cv-analysis/analysis.schema.ts";
import { getServerConfig } from "#server/config/server-config.ts";
import { getAuthContext, type AuthContext } from "#server/middleware/request-auth.ts";
import { fetchModelCatalog } from "#server/lib/openrouter/model-catalog.ts";
import {
  SESSION_COOKIE,
  clearCookie,
  validateSessionCredential,
  type CredentialVerdict,
} from "#server/services/auth/auth-session-service.ts";
import { buildModelListResponse } from "#server/services/cv-analysis/model-catalog-service.ts";
import { isSecureRequest } from "#server/utils/is-secure-request.ts";

/** Thin web transport: auth -> catalogue service -> response. No business logic. */
export interface ModelListLogger {
  info: (meta: Record<string, unknown>) => void;
  error: (meta: Record<string, unknown>) => void;
}

export interface ModelListDeps {
  getAuthContext?: (request: Request) => AuthContext | Promise<AuthContext>;
  listModels?: (includeNonStrict: boolean) => Promise<ModelListResponse>;
  validateCredential?: (input: { origin: string; apiKey: string }) => Promise<CredentialVerdict>;
  logger?: Partial<ModelListLogger>;
}

async function defaultListModels(
  request: Request,
  includeNonStrict: boolean,
): Promise<ModelListResponse> {
  const entries = await fetchModelCatalog(new URL(request.url).origin);
  return buildModelListResponse(entries, { includeNonStrict });
}

export async function handleModelList(
  request: Request,
  deps: ModelListDeps = {},
): Promise<Response> {
  const logger: ModelListLogger = {
    info: deps.logger?.info ?? (() => {}),
    error: deps.logger?.error ?? (() => {}),
  };
  let authContext: AuthContext;
  try {
    authContext = await (deps.getAuthContext ?? getAuthContext)(request);
  } catch (err) {
    if (err instanceof Response) return err;
    throw err;
  }

  // Live credential check (003 FR-010): the catalogue fetch itself is
  // public/keyless, so auth rejection is detected here. Auth error forces
  // logout (cookie cleared server-side); unavailable never logs out.
  const origin = new URL(request.url).origin;
  const verdict = await (deps.validateCredential ?? validateSessionCredential)({
    origin,
    apiKey: authContext.apiKey,
  });
  if (verdict === "auth_error") {
    logger.error({ event: "model_list", code: "session_expired", status: 401 });
    const secure = isSecureRequest(request, getServerConfig().isProduction);
    return Response.json(errorBody("session_expired"), {
      status: 401,
      headers: { "Set-Cookie": clearCookie(SESSION_COOKIE, secure) },
    });
  }

  const includeNonStrict = new URL(request.url).searchParams.get("includeNonStrict") === "true";
  try {
    const list = deps.listModels ?? ((inc: boolean) => defaultListModels(request, inc));
    const body = await list(includeNonStrict);
    logger.info({ event: "model_list", includeNonStrict, count: body.models.length, status: 200 });
    return Response.json(body);
  } catch {
    logger.error({
      event: "model_list",
      includeNonStrict,
      code: "catalog_unavailable",
      status: 502,
    });
    return Response.json(errorBody("catalog_unavailable"), { status: 502 });
  }
}
