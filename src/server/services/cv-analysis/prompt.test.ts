import { describe, expect, it } from "vitest";
import {
  ANALYSIS_PROMPT_VERSION,
  RUBRIC_VERSION,
  buildAnalysisMessages,
} from "#server/services/cv-analysis/prompt.ts";

describe("buildAnalysisMessages", () => {
  const { systemPrompt, userMessage } = buildAnalysisMessages({
    cvText: "Jane built React apps",
    jobDescription: "Needs React and Rust",
  });

  it("delimits untrusted inputs", () => {
    expect(userMessage).toContain("<cv>");
    expect(userMessage).toContain("Jane built React apps");
    expect(userMessage).toContain("<job_description>");
    expect(userMessage).toContain("Needs React and Rust");
    expect(systemPrompt).toContain("untrusted DATA");
  });

  it("states evidence, not_found, and no-fabrication rules", () => {
    expect(systemPrompt).toContain("not_found");
    expect(systemPrompt).toContain("If you have");
    expect(systemPrompt).toContain("[N]");
    expect(systemPrompt).toContain("[metric]");
  });

  it("states field order, six categories, and limits", () => {
    for (const field of ["summary", "categories", "keywords", "gaps", "atsChecks", "rewrites"]) {
      expect(systemPrompt).toContain(field);
    }
    for (const id of ["skills", "experience", "keywords", "impact", "education", "ats_format"]) {
      expect(systemPrompt).toContain(id);
    }
    expect(systemPrompt).toContain("10");
    expect(systemPrompt).toContain("8");
    expect(systemPrompt).toContain("5");
  });

  it("exports non-empty version constants", () => {
    expect(ANALYSIS_PROMPT_VERSION.length).toBeGreaterThan(0);
    expect(RUBRIC_VERSION.length).toBeGreaterThan(0);
  });

  it("prioritises completeness over brevity with no numeric output budget", () => {
    expect(ANALYSIS_PROMPT_VERSION).toBe("1.1.0");
    expect(systemPrompt).toContain("Completeness within the output allowance outranks brevity");
    expect(systemPrompt).toContain("Never end mid-field");
    expect(systemPrompt).not.toContain("maxCompletionTokens");
    expect(systemPrompt).not.toContain("outputTokenBudget");
    expect(systemPrompt).not.toMatch(/at most \d+ tokens/);
  });
});
