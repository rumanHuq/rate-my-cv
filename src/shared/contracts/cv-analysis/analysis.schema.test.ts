import { describe, expect, it } from "vitest";
import {
  analyzeRequestParamsSchema,
  analysisSchema,
  modelOptionSchema,
} from "#shared/contracts/cv-analysis/analysis.schema.ts";

const full = {
  summary: { jobTitle: "Engineer", verdict: "Strong fit.", fitLevel: "good" },
  categories: [
    { id: "skills", score: 80, rationale: "r", strengths: ["ts"] },
    { id: "experience", score: 70, rationale: "r", strengths: [] },
    { id: "keywords", score: 60, rationale: "r", strengths: [] },
    { id: "impact", score: 50, rationale: "r", strengths: [] },
    { id: "education", score: 90, rationale: "r", strengths: [] },
    { id: "ats_format", score: 85, rationale: "r", strengths: [] },
  ],
  keywords: {
    matched: [{ term: "react", evidence: "Built React apps" }],
    missing: [{ term: "rust", importance: "low", context: null }],
  },
  gaps: [
    {
      severity: "high",
      requirement: "Rust",
      status: "not_found",
      evidence: null,
      advice: "If you have Rust experience, add it like this…",
      example: null,
    },
  ],
  atsChecks: [{ check: "Headings", passed: true, detail: "ok", fix: null }],
  rewrites: [
    {
      section: "Experience",
      original: "Did things",
      improved: "Did [N] things",
      reason: "quantify",
    },
  ],
};

describe("analysisSchema", () => {
  it("parses a full final fixture", () => {
    expect(analysisSchema.parse(full).summary.verdict).toBe("Strong fit.");
  });

  it("allows nullable jobTitle and out-of-range scores (clamped in app code)", () => {
    const parsed = analysisSchema.parse({
      ...full,
      summary: { ...full.summary, jobTitle: null },
      categories: full.categories.map((c) => ({ ...c, score: 150 })),
    });
    expect(parsed.summary.jobTitle).toBeNull();
    expect(parsed.categories[0]?.score).toBe(150);
  });

  it("rejects invalid enums", () => {
    expect(() =>
      analysisSchema.parse({ ...full, summary: { ...full.summary, fitLevel: "amazing" } }),
    ).toThrow();
    expect(() =>
      analysisSchema.parse({
        ...full,
        gaps: [{ ...full.gaps[0], status: "missing" }],
      }),
    ).toThrow();
  });
});

describe("modelOptionSchema", () => {
  it("accepts structured and json-mode, rejects none tier", () => {
    const base = { id: "a/b", label: "AB", contextLength: 64000 };
    expect(modelOptionSchema.parse({ ...base, capabilityTier: "structured" }).capabilityTier).toBe(
      "structured",
    );
    expect(modelOptionSchema.parse({ ...base, capabilityTier: "json-mode" }).capabilityTier).toBe(
      "json-mode",
    );
    expect(() => modelOptionSchema.parse({ ...base, capabilityTier: "none" })).toThrow();
  });
});

describe("analyzeRequestParamsSchema", () => {
  it("enforces transport maxima", () => {
    const ok = { modelId: "a/b", cvText: "x", jobDescription: "y" };
    expect(analyzeRequestParamsSchema.parse(ok).modelId).toBe("a/b");
    expect(() =>
      analyzeRequestParamsSchema.parse({ ...ok, cvText: "x".repeat(1_000_001) }),
    ).toThrow();
    expect(() =>
      analyzeRequestParamsSchema.parse({ ...ok, jobDescription: "y".repeat(100_001) }),
    ).toThrow();
    expect(() => analyzeRequestParamsSchema.parse({ ...ok, cvText: "" })).toThrow();
  });
});
