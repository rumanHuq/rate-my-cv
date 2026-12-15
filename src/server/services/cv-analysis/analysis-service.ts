import { chat, type ModelMessage } from "@tanstack/ai";
import type { AuthContext } from "#server/middleware/request-auth.ts";
import {
  fetchModelCatalog,
  type RawModelCatalogEntry,
} from "#server/lib/openrouter/model-catalog.ts";
import { getOpenRouterTextAdapter } from "#server/lib/openrouter/text-adapter.ts";
import { buildAnalysisMessages } from "#server/services/cv-analysis/prompt.ts";
import { resolveRunModel } from "#server/services/cv-analysis/model-catalog-service.ts";
import { analysisSchema, ERROR_MESSAGES } from "#shared/contracts/cv-analysis/analysis.schema.ts";

/**
 * Analysis streaming service (FR-010–FR-013). Streaming structured output —
 * schema conversion, provider structured request, progressive partial
 * parsing, and terminal validation — is assumed provided by TanStack AI at
 * the plan-pinned version (spec Assumptions); this service supplies the
 * shared schema, versioned prompt, and validated inputs, and performs the
 * context-fit preflight. It does not parse raw LLM streams itself.
 */
export class AnalysisServiceError extends Error {
  readonly code: "context_too_large" | "no_eligible_model";
  constructor(code: "context_too_large" | "no_eligible_model") {
    super(code);
    this.name = "AnalysisServiceError";
    this.code = code;
  }
}

export interface AnalysisLogger {
  info: (meta: Record<string, unknown>) => void;
  warn: (meta: Record<string, unknown>) => void;
  error: (meta: Record<string, unknown>) => void;
}

export interface AnalysisChatArgs {
  adapter: unknown;
  messages: ModelMessage[];
  systemPrompts: string[];
  threadId: string;
  runId: string;
  outputSchema: typeof analysisSchema;
  stream: true;
  modelOptions: { temperature: number; maxCompletionTokens: number };
  abortController: AbortController;
}

export type ChatStreamFn = (args: AnalysisChatArgs) => AsyncIterable<unknown>;

export interface AnalysisServiceDeps {
  fetchCatalog?: (origin: string) => Promise<RawModelCatalogEntry[]>;
  createAdapter?: (input: { origin: string; modelId: string; apiKey: string }) => unknown;
  chatStream?: ChatStreamFn;
  logger?: Partial<AnalysisLogger>;
}

export interface StreamAnalysisInput {
  origin: string;
  authContext: AuthContext;
  modelId: string;
  cvText: string;
  jobDescription: string;
  includeNonStrictModels?: boolean;
  signal?: AbortSignal;
  threadId: string;
  runId: string;
}

const SAFETY_MARGIN = 1024;

/** Deterministic estimator (research.md §4/§12): ceil(chars / 4). */
export function estimateTokenCount(text: string): number {
  return Math.ceil(text.length / 4);
}

/**
 * Run output allowance (FR-033 as clarified): the model's reported maximum
 * output capacity bounded by context remaining after estimated input and
 * safety margin. No fixed app ceiling and no fixed reserve; when the model
 * reports no maximum, remaining context alone bounds the allowance.
 */
export function computeMaxCompletionTokens(
  contextLength: number,
  estimatedInputTokens: number,
  modelMaxCompletionTokens?: number | null,
): number {
  const remaining = contextLength - estimatedInputTokens - SAFETY_MARGIN;
  const reported =
    typeof modelMaxCompletionTokens === "number" &&
    Number.isFinite(modelMaxCompletionTokens) &&
    modelMaxCompletionTokens > 0
      ? modelMaxCompletionTokens
      : remaining;
  return Math.max(1, Math.min(reported, remaining));
}

/** Preflight (FR-007 as clarified): block only when no context remains after estimated input + margin. */
export function assertContextFit(contextLength: number, estimatedInputTokens: number): void {
  if (estimatedInputTokens + SAFETY_MARGIN >= contextLength) {
    throw new AnalysisServiceError("context_too_large");
  }
}

export type AnalysisErrorKind =
  | "validation_failed"
  | "rate_limited"
  | "truncated"
  | "session_expired"
  | "upstream_error";

/** Classify a provider/stream error into a user-facing exemplar category (FR-026/FR-027). */
export function classifyAnalysisError(input: {
  code?: unknown;
  message?: unknown;
}): AnalysisErrorKind {
  const haystack =
    `${typeof input.code === "string" ? input.code : ""} ${typeof input.message === "string" ? input.message : ""}`.toLowerCase();
  if (
    haystack.includes("structured-output-parse-failed") ||
    haystack.includes("structured-output-validation-failed") ||
    haystack.includes("validation")
  ) {
    return "validation_failed";
  }
  if (
    haystack.includes("429") ||
    haystack.includes("rate") ||
    haystack.includes("too many requests")
  ) {
    return "rate_limited";
  }
  if (
    haystack.includes("truncat") ||
    haystack.includes("max_tokens") ||
    haystack.includes("max tokens") ||
    haystack.includes("output limit")
  ) {
    return "truncated";
  }
  // 003 FR-010 layer 2: upstream auth rejection mid-stream forces logout
  // (client clears cookie + navigates with the expiry notice).
  if (
    haystack.includes("401") ||
    haystack.includes("unauthorized") ||
    haystack.includes("invalid api key")
  ) {
    return "session_expired";
  }
  return "upstream_error";
}

function annotateErrorChunk(chunk: unknown): unknown {
  if (typeof chunk !== "object" || chunk === null) return chunk;
  const record = chunk as Record<string, unknown>;
  if (record.type !== "RUN_ERROR") return chunk;
  const kind = classifyAnalysisError({ code: record.code, message: record.message });
  return { ...record, code: kind, message: ERROR_MESSAGES[kind] };
}

const defaultChatStream: ChatStreamFn = (args) =>
  chat({
    adapter: args.adapter as Parameters<typeof chat>[0]["adapter"],
    messages: args.messages,
    systemPrompts: args.systemPrompts,
    threadId: args.threadId,
    runId: args.runId,
    outputSchema: args.outputSchema,
    stream: true,
    modelOptions: args.modelOptions,
    abortController: args.abortController,
  }) as unknown as AsyncIterable<unknown>;

export async function streamAnalysis(
  input: StreamAnalysisInput,
  deps: AnalysisServiceDeps = {},
): Promise<AsyncIterable<unknown>> {
  const logger: AnalysisLogger = {
    info: deps.logger?.info ?? (() => {}),
    warn: deps.logger?.warn ?? (() => {}),
    error: deps.logger?.error ?? (() => {}),
  };
  const fetchCatalog = deps.fetchCatalog ?? fetchModelCatalog;
  const entries = await fetchCatalog(input.origin);
  const resolved = resolveRunModel(entries, input.modelId);
  if (!resolved) throw new AnalysisServiceError("no_eligible_model");

  const { systemPrompt, userMessage } = buildAnalysisMessages({
    cvText: input.cvText,
    jobDescription: input.jobDescription,
  });
  const messages: ModelMessage[] = [{ role: "user", content: userMessage }];
  const estimatedInputTokens = estimateTokenCount(systemPrompt + userMessage);
  assertContextFit(resolved.model.contextLength, estimatedInputTokens);
  const maxCompletionTokens = computeMaxCompletionTokens(
    resolved.model.contextLength,
    estimatedInputTokens,
    resolved.maxCompletionTokens,
  );

  const createAdapter =
    deps.createAdapter ??
    ((adapterInput: { origin: string; modelId: string; apiKey: string }) =>
      getOpenRouterTextAdapter(adapterInput));
  const adapter = createAdapter({
    origin: input.origin,
    modelId: resolved.model.id,
    apiKey: input.authContext.apiKey,
  });

  logger.info({
    event: "analysis_start",
    modelId: resolved.model.id,
    requestedModelId: input.modelId,
    fellBack: resolved.fellBack,
    contextLength: resolved.model.contextLength,
    modelMaxCompletionTokens: resolved.maxCompletionTokens,
    estimatedInputTokens,
    maxCompletionTokens,
    threadId: input.threadId,
    runId: input.runId,
  });

  const abortController = new AbortController();
  if (input.signal?.aborted) {
    abortController.abort();
  } else {
    input.signal?.addEventListener("abort", () => abortController.abort(), { once: true });
  }

  const chatStream = deps.chatStream ?? defaultChatStream;
  const rawStream = chatStream({
    adapter,
    messages,
    systemPrompts: [systemPrompt],
    threadId: input.threadId,
    runId: input.runId,
    outputSchema: analysisSchema,
    stream: true,
    modelOptions: { temperature: 0.2, maxCompletionTokens },
    abortController,
  });
  return (async function* annotated() {
    for await (const chunk of rawStream) {
      yield annotateErrorChunk(chunk);
    }
  })();
}
