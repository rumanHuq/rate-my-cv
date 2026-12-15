import { fetchServerSentEvents } from "@tanstack/ai-client";
import {
  cvParseResponseSchema,
  modelListResponseSchema,
  type CvParseResponse,
  type ModelListResponse,
} from "#shared/contracts/cv-analysis/analysis.schema.ts";

/**
 * The only client module that talks to the CV-analysis server endpoints
 * (Article V). Components/containers never call fetch directly.
 */
export class CvAnalysisApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "CvAnalysisApiError";
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(
  url: string,
  init: RequestInit,
  parse: (data: unknown) => T,
): Promise<T> {
  const res = await fetch(url, { credentials: "same-origin", ...init });
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const errObj = (body ?? {}) as { error?: unknown; message?: unknown };
    throw new CvAnalysisApiError(
      res.status,
      typeof errObj.error === "string" ? errObj.error : "upstream_error",
      typeof errObj.message === "string" ? errObj.message : `Request failed (${res.status}).`,
    );
  }
  return parse(body);
}

export function fetchModelList(includeNonStrict = false): Promise<ModelListResponse> {
  return requestJson(
    `/api/models?includeNonStrict=${includeNonStrict ? "true" : "false"}`,
    { method: "GET" },
    (data) => modelListResponseSchema.parse(data),
  );
}

export function parseCvFile(file: File): Promise<CvParseResponse> {
  const form = new FormData();
  form.append("file", file);
  return requestJson("/api/cv/parse", { method: "POST", body: form }, (data) =>
    cvParseResponseSchema.parse(data),
  );
}

/** SSE connection for the analyze endpoint; per-run body is sent via useChat sendMessage options. */
export function createAnalysisConnection() {
  return fetchServerSentEvents("/api/analyze");
}
