import { describe, expect, it } from "vitest";
import {
  classifyAnalysisError,
  streamAnalysis,
  type AnalysisChatArgs,
} from "#server/services/cv-analysis/analysis-service.ts";
import { ERROR_MESSAGES } from "#shared/contracts/cv-analysis/analysis.schema.ts";
import type { RawModelCatalogEntry } from "#server/lib/openrouter/model-catalog.ts";

describe("classifyAnalysisError", () => {
  it("classifies validation, rate-limit, truncation, and upstream errors", () => {
    expect(classifyAnalysisError({ code: "structured-output-parse-failed" })).toBe(
      "validation_failed",
    );
    expect(classifyAnalysisError({ code: "structured-output-validation-failed" })).toBe(
      "validation_failed",
    );
    expect(classifyAnalysisError({ code: "429", message: "Too Many Requests" })).toBe(
      "rate_limited",
    );
    expect(classifyAnalysisError({ message: "rate limit exceeded" })).toBe("rate_limited");
    expect(classifyAnalysisError({ message: "max tokens exceeded" })).toBe("truncated");
    expect(classifyAnalysisError({ message: "output limit reached" })).toBe("truncated");
    expect(classifyAnalysisError({ message: "something else broke" })).toBe("upstream_error");
  });

  it("classifies auth rejections as session_expired (003 FR-010 layer 2)", () => {
    expect(classifyAnalysisError({ code: "401", message: "Unauthorized" })).toBe("session_expired");
    expect(classifyAnalysisError({ message: "Invalid API key" })).toBe("session_expired");
    // Non-auth kinds keep precedence over incidental auth substrings.
    expect(classifyAnalysisError({ code: "429", message: "rate limit" })).toBe("rate_limited");
  });
});

const catalogEntry: RawModelCatalogEntry = {
  id: "provider/model",
  name: "Model",
  contextLength: 64000,
  maxCompletionTokens: 8192,
  pricing: { prompt: "0", completion: "0" },
  architecture: { inputModalities: ["text"], outputModalities: ["text"] },
  supportedParameters: ["structured_outputs"],
};

async function collectThroughService(chunks: unknown[]): Promise<Record<string, unknown>[]> {
  const stream = await streamAnalysis(
    {
      origin: "http://localhost:3000",
      authContext: { userId: "u1", apiKey: "sk-test" },
      modelId: "provider/model",
      cvText: "Jane CV",
      jobDescription: "Needs React",
      threadId: "t1",
      runId: "r1",
    },
    {
      fetchCatalog: async () => [catalogEntry],
      createAdapter: () => ({ fake: true }),
      chatStream: async function* (_args: AnalysisChatArgs) {
        for (const c of chunks) yield c;
      },
    },
  );
  const out: Record<string, unknown>[] = [];
  for await (const c of stream) out.push(c as Record<string, unknown>);
  return out;
}

describe("streamAnalysis error annotation", () => {
  it("annotates RUN_ERROR chunks with exemplar code/message and preserves rawText", async () => {
    const out = await collectThroughService([
      {
        type: "RUN_ERROR",
        code: "structured-output-parse-failed",
        message: "bad json",
        metadata: { tanstack: { rawText: "RAW" } },
      },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]?.code).toBe("validation_failed");
    expect(out[0]?.message).toBe(ERROR_MESSAGES.validation_failed);
    expect(JSON.stringify(out[0])).toContain("RAW");
  });

  it("classifies rate-limit and truncation RUN_ERROR chunks to exemplars", async () => {
    const rate = await collectThroughService([
      { type: "RUN_ERROR", code: "429", message: "Too Many Requests" },
    ]);
    expect(rate[0]?.message).toBe(ERROR_MESSAGES.rate_limited);
    const trunc = await collectThroughService([
      { type: "RUN_ERROR", message: "max tokens exceeded" },
    ]);
    expect(trunc[0]?.message).toBe(ERROR_MESSAGES.truncated);
  });

  it("annotates auth-rejected RUN_ERROR chunks as session_expired (003)", async () => {
    const out = await collectThroughService([
      { type: "RUN_ERROR", code: "401", message: "Unauthorized" },
    ]);
    expect(out[0]?.code).toBe("session_expired");
    expect(out[0]?.message).toBe(ERROR_MESSAGES.session_expired);
  });

  it("passes non-error chunks through unchanged", async () => {
    const chunk = {
      type: "CUSTOM",
      name: "structured-output.complete",
      value: { object: { ok: true } },
    };
    const out = await collectThroughService([chunk]);
    expect(out[0]).toEqual(chunk);
  });
});
