import { describe, expect, it } from "vitest";
import {
  AnalysisServiceError,
  assertContextFit,
  computeMaxCompletionTokens,
  estimateTokenCount,
  streamAnalysis,
  type AnalysisChatArgs,
  type AnalysisServiceDeps,
} from "#server/services/cv-analysis/analysis-service.ts";
import type { RawModelCatalogEntry } from "#server/lib/openrouter/model-catalog.ts";

const catalogEntry = (over: Partial<RawModelCatalogEntry> = {}): RawModelCatalogEntry => ({
  id: "provider/model",
  name: "Model",
  contextLength: 64000,
  maxCompletionTokens: 32768,
  pricing: { prompt: "0", completion: "0" },
  architecture: { inputModalities: ["text"], outputModalities: ["text"] },
  supportedParameters: ["structured_outputs"],
  ...over,
});

interface Captured {
  args?: AnalysisChatArgs;
  adapterInput?: { origin: string; modelId: string; apiKey: string };
  chatCalls: number;
}

function makeDeps(
  captured: Captured,
  entries: RawModelCatalogEntry[] = [catalogEntry()],
): AnalysisServiceDeps {
  return {
    fetchCatalog: async () => entries,
    createAdapter: (input) => {
      captured.adapterInput = input;
      return { fakeAdapterFor: input.modelId };
    },
    chatStream: async function* (args) {
      captured.args = args;
      captured.chatCalls += 1;
      yield { type: "CUSTOM", name: "structured-output.complete", value: { object: { ok: true } } };
    },
  };
}

const baseInput = {
  origin: "http://localhost:3000",
  authContext: { userId: "u1", apiKey: "sk-or-secret" },
  modelId: "provider/model",
  cvText: "Jane built React apps",
  jobDescription: "Needs React",
  threadId: "t1",
  runId: "r1",
};

describe("token estimation helpers", () => {
  it("estimates ceil(chars/4)", () => {
    expect(estimateTokenCount("abcd")).toBe(1);
    expect(estimateTokenCount("abcde")).toBe(2);
    expect(estimateTokenCount("")).toBe(0);
  });

  it("allowance is reported model max bounded by remaining context, no fixed ceiling/reserve", () => {
    // Reported max below remaining context wins, including above old 8192 ceiling.
    expect(computeMaxCompletionTokens(64000, 4000, 32768)).toBe(32768);
    // Reported max above remaining context is bounded by remaining context.
    expect(computeMaxCompletionTokens(64000, 4000, 100000)).toBe(58976);
    // Unreported (and invalid) maxima fall back to remaining context alone.
    expect(computeMaxCompletionTokens(64000, 4000, null)).toBe(58976);
    expect(computeMaxCompletionTokens(64000, 4000, 0)).toBe(58976);
    // No minimum reserve floor: tiny remaining allowance is returned as-is.
    expect(computeMaxCompletionTokens(32000, 30000, 32768)).toBe(976);
    expect(computeMaxCompletionTokens(32000, 30000, null)).toBe(976);
  });

  it("context-fit blocks only when estimate + margin leaves no context", () => {
    expect(() => assertContextFit(32000, 30000)).not.toThrow();
    expect(() => assertContextFit(32000, 30975)).not.toThrow();
    expect(() => assertContextFit(32000, 30976)).toThrowError(AnalysisServiceError);
    try {
      assertContextFit(32000, 40000);
    } catch (e) {
      expect(e).toMatchObject({ code: "context_too_large" });
    }
  });
});

describe("streamAnalysis", () => {
  it("passes settings and streams chunks through, logging metadata only", async () => {
    const captured: Captured = { chatCalls: 0 };
    const logs: Record<string, unknown>[] = [];
    const deps = makeDeps(captured);
    deps.logger = { info: (m) => logs.push(m), warn: () => {}, error: () => {} };
    const stream = await streamAnalysis(baseInput, deps);
    const chunks: unknown[] = [];
    for await (const c of stream) chunks.push(c);
    expect(chunks).toHaveLength(1);
    expect(captured.args?.modelOptions.temperature).toBe(0.2);
    // Fixture reports 32768 (above the former 8192 ceiling, below remaining context).
    expect(captured.args?.modelOptions.maxCompletionTokens).toBe(32768);
    expect(captured.args?.systemPrompts[0]).not.toContain("maxCompletionTokens=");
    expect(captured.adapterInput?.apiKey).toBe("sk-or-secret");
    const serialized = JSON.stringify(logs);
    expect(serialized).not.toContain("sk-or-secret");
    expect(serialized).not.toContain("Jane built React apps");
    expect(serialized).not.toContain("Needs React");
  });

  it("uses remaining context as allowance when model reports no maximum", async () => {
    const captured: Captured = { chatCalls: 0 };
    const logs: Record<string, unknown>[] = [];
    const deps = makeDeps(captured, [catalogEntry({ maxCompletionTokens: null })]);
    deps.logger = { info: (m) => logs.push(m), warn: () => {}, error: () => {} };
    const stream = await streamAnalysis(baseInput, deps);
    for await (const _c of stream) {
      // drain
    }
    expect(logs[0]?.modelMaxCompletionTokens).toBeNull();
    expect(logs[0]?.maxCompletionTokens).toBe(
      (logs[0]?.contextLength as number) - (logs[0]?.estimatedInputTokens as number) - 1024,
    );
    expect(captured.args?.modelOptions.maxCompletionTokens).toBe(logs[0]?.maxCompletionTokens);
    expect(captured.args?.modelOptions.maxCompletionTokens).toBeGreaterThan(8192);
  });

  it("preflight-blocks oversized input before adapter/chat", async () => {
    const captured: Captured = { chatCalls: 0 };
    const deps = makeDeps(captured, [catalogEntry({ contextLength: 32000 })]);
    await expect(
      streamAnalysis({ ...baseInput, cvText: "x".repeat(200_000) }, deps),
    ).rejects.toMatchObject({ code: "context_too_large" });
    expect(captured.chatCalls).toBe(0);
    expect(captured.adapterInput).toBeUndefined();
  });

  it("falls back to default model when requested is ineligible", async () => {
    const captured: Captured = { chatCalls: 0 };
    const deps = makeDeps(captured, [
      catalogEntry({ id: "a/default", contextLength: 128000 }),
      catalogEntry({ id: "provider/model", pricing: { prompt: "1", completion: "1" } }),
    ]);
    await streamAnalysis(baseInput, deps);
    expect(captured.adapterInput?.modelId).toBe("a/default");
  });

  it("throws no_eligible_model when catalogue has nothing eligible", async () => {
    const captured: Captured = { chatCalls: 0 };
    const deps = makeDeps(captured, [catalogEntry({ pricing: { prompt: "1", completion: "1" } })]);
    await expect(streamAnalysis(baseInput, deps)).rejects.toMatchObject({
      code: "no_eligible_model",
    });
    expect(captured.chatCalls).toBe(0);
  });

  it("propagates caller abort into chat abortController", async () => {
    const captured: Captured = { chatCalls: 0 };
    const deps = makeDeps(captured);
    const controller = new AbortController();
    controller.abort();
    const stream = await streamAnalysis({ ...baseInput, signal: controller.signal }, deps);
    for await (const _c of stream) {
      // drain
    }
    expect(captured.args?.abortController.signal.aborted).toBe(true);
  });
});
