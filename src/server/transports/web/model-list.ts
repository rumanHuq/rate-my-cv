import { errorBody } from "#shared/contracts/cv-analysis/analysis.schema.ts";
import type { ModelListResponse } from "#shared/contracts/cv-analysis/analysis.schema.ts";
import { getAuthContext, type AuthContext } from "#server/middleware/request-auth.ts";
import { fetchModelCatalog } from "#server/lib/openrouter/model-catalog.ts";
import { buildModelListResponse } from "#server/services/cv-analysis/model-catalog-service.ts";

/** Thin web transport: auth -> catalogue service -> response. No business logic. */
export interface ModelListLogger {
  info: (meta: Record<string, unknown>) => void;
  error: (meta: Record<string, unknown>) => void;
}

export interface ModelListDeps {
  getAuthContext?: (request: Request) => AuthContext | Promise<AuthContext>;
  listModels?: (includeNonStrict: boolean) => Promise<ModelListResponse>;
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
  try {
    await (deps.getAuthContext ?? getAuthContext)(request);
  } catch (err) {
    if (err instanceof Response) return err;
    throw err;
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
