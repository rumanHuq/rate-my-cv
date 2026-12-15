import { errorBody, cvParseResponseSchema } from "#shared/contracts/cv-analysis/analysis.schema.ts";
import type { CvParseResponse } from "#shared/contracts/cv-analysis/analysis.schema.ts";
import { assertSameOrigin } from "#server/middleware/csrf.ts";
import { getAuthContext, type AuthContext } from "#server/middleware/request-auth.ts";
import {
  CvParseError,
  parseCvFile,
  type ParseCvInput,
} from "#server/services/cv-analysis/cv-parse-service.ts";

/** Thin web transport: auth + CSRF -> parse service -> response. No business logic. */
export interface CvParseLogger {
  info: (meta: Record<string, unknown>) => void;
  warn: (meta: Record<string, unknown>) => void;
  error: (meta: Record<string, unknown>) => void;
}

export interface CvParseDeps {
  getAuthContext?: (request: Request) => AuthContext | Promise<AuthContext>;
  assertSameOrigin?: (request: Request) => void;
  parseCv?: (input: ParseCvInput) => Promise<CvParseResponse>;
  logger?: Partial<CvParseLogger>;
}

const STATUS_BY_CODE: Record<CvParseError["code"], number> = {
  unsupported_type: 400,
  file_too_large: 413,
  empty_text: 422,
  parse_failed: 422,
};

export async function handleCvParse(request: Request, deps: CvParseDeps = {}): Promise<Response> {
  const logger: CvParseLogger = {
    info: deps.logger?.info ?? (() => {}),
    warn: deps.logger?.warn ?? (() => {}),
    error: deps.logger?.error ?? (() => {}),
  };
  try {
    await (deps.getAuthContext ?? getAuthContext)(request);
    (deps.assertSameOrigin ?? assertSameOrigin)(request);
  } catch (err) {
    if (err instanceof Response) return err;
    throw err;
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json(
      { error: "invalid_request", message: "Please choose a CV file to upload." },
      { status: 400 },
    );
  }
  const file = form.get("file");
  if (!(file instanceof File)) {
    return Response.json(
      { error: "invalid_request", message: "Please choose a CV file to upload." },
      { status: 400 },
    );
  }

  try {
    const buffer = new Uint8Array(await file.arrayBuffer());
    const parse = deps.parseCv ?? ((input: ParseCvInput) => parseCvFile(input, { logger }));
    const result = await parse({ buffer, fileName: file.name, mimeType: file.type || undefined });
    const body = cvParseResponseSchema.parse(result);
    logger.info({
      event: "cv_parse",
      status: 200,
      charCount: body.charCount,
      warningCount: body.warnings.length,
    });
    return Response.json(body);
  } catch (err) {
    const code = err instanceof CvParseError ? err.code : "parse_failed";
    logger.error({ event: "cv_parse", code, status: STATUS_BY_CODE[code] });
    return Response.json(errorBody(code), { status: STATUS_BY_CODE[code] });
  }
}
