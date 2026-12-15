import {
  chatParamsFromRequestBody,
  toServerSentEventsResponse,
  type StreamChunk,
} from "@tanstack/ai";
import {
  analyzeRequestParamsSchema,
  errorBody,
} from "#shared/contracts/cv-analysis/analysis.schema.ts";
import { getServerConfig } from "#server/config/server-config.ts";
import { assertSameOrigin } from "#server/middleware/csrf.ts";
import { getAuthContext, type AuthContext } from "#server/middleware/request-auth.ts";
import {
  SESSION_COOKIE,
  clearCookie,
  validateSessionCredential,
  type CredentialVerdict,
} from "#server/services/auth/auth-session-service.ts";
import { isSecureRequest } from "#server/utils/is-secure-request.ts";
import {
  AnalysisServiceError,
  streamAnalysis,
  type StreamAnalysisInput,
} from "#server/services/cv-analysis/analysis-service.ts";

/**
 * Thin web transport for POST /api/analyze: auth + CSRF, AG-UI body parsing,
 * forwardedProps validation, then the analysis service as an SSE stream.
 * Client-sent message content is only a run trigger; prompt content is
 * built server-side from validated forwardedProps (research.md §2).
 */
export interface AnalyzeLogger {
  info: (meta: Record<string, unknown>) => void;
  warn: (meta: Record<string, unknown>) => void;
  error: (meta: Record<string, unknown>) => void;
}

export interface AnalyzeDeps {
  getAuthContext?: (request: Request) => AuthContext | Promise<AuthContext>;
  assertSameOrigin?: (request: Request) => void;
  streamAnalysis?: (input: StreamAnalysisInput) => Promise<AsyncIterable<unknown>>;
  validateCredential?: (input: { origin: string; apiKey: string }) => Promise<CredentialVerdict>;
  logger?: Partial<AnalyzeLogger>;
}

const STATUS_BY_SERVICE_CODE: Record<AnalysisServiceError["code"], number> = {
  context_too_large: 422,
  no_eligible_model: 409,
};

export async function handleAnalyze(request: Request, deps: AnalyzeDeps = {}): Promise<Response> {
  const logger: AnalyzeLogger = {
    info: deps.logger?.info ?? (() => {}),
    warn: deps.logger?.warn ?? (() => {}),
    error: deps.logger?.error ?? (() => {}),
  };
  let authContext: AuthContext;
  try {
    authContext = await (deps.getAuthContext ?? getAuthContext)(request);
    (deps.assertSameOrigin ?? assertSameOrigin)(request);
  } catch (err) {
    if (err instanceof Response) return err;
    throw err;
  }

  let params: Awaited<ReturnType<typeof chatParamsFromRequestBody>>;
  try {
    const body: unknown = await request.json();
    params = await chatParamsFromRequestBody(body);
  } catch {
    return Response.json(errorBody("invalid_request"), { status: 400 });
  }

  const forwarded = analyzeRequestParamsSchema.safeParse(params.forwardedProps);
  if (!forwarded.success) {
    return Response.json(errorBody("invalid_request"), { status: 400 });
  }

  // Pre-call credential check (003 FR-010, research §8 layer 1): auth
  // rejection here forces logout before any streaming starts, so the cookie
  // can still be cleared server-side. Unavailable proceeds; the stream
  // classifier (layer 2) covers the residual race.
  const verdict = await (deps.validateCredential ?? validateSessionCredential)({
    origin: new URL(request.url).origin,
    apiKey: authContext.apiKey,
  });
  if (verdict === "auth_error") {
    logger.error({ event: "analyze_credential_check", code: "session_expired", status: 401 });
    const secure = isSecureRequest(request, getServerConfig().isProduction);
    return Response.json(errorBody("session_expired"), {
      status: 401,
      headers: { "Set-Cookie": clearCookie(SESSION_COOKIE, secure) },
    });
  }

  try {
    const run = deps.streamAnalysis ?? streamAnalysis;
    const stream = await run({
      origin: new URL(request.url).origin,
      authContext,
      modelId: forwarded.data.modelId,
      cvText: forwarded.data.cvText,
      jobDescription: forwarded.data.jobDescription,
      includeNonStrictModels: forwarded.data.includeNonStrictModels,
      signal: request.signal,
      threadId: params.threadId,
      runId: params.runId,
    });
    return toServerSentEventsResponse(stream as AsyncIterable<StreamChunk>);
  } catch (err) {
    if (err instanceof AnalysisServiceError) {
      logger.warn({
        event: "analyze_preflight",
        code: err.code,
        status: STATUS_BY_SERVICE_CODE[err.code],
      });
      return Response.json(errorBody(err.code), { status: STATUS_BY_SERVICE_CODE[err.code] });
    }
    logger.error({ event: "analyze_preflight", code: "catalog_unavailable", status: 502 });
    return Response.json(errorBody("catalog_unavailable"), { status: 502 });
  }
}
