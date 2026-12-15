import { describe, expect, it } from "vitest";
import {
  band,
  overallScore,
  topPriorities,
} from "#shared/contracts/cv-analysis/analysis-scoring.ts";
import type { CategoryScore } from "#shared/contracts/cv-analysis/analysis.schema.ts";

const cat = (id: CategoryScore["id"], score: number): CategoryScore => ({
  id,
  score,
  rationale: "r",
  strengths: [],
});

describe("overallScore", () => {
  it("weights all categories at 100 to 100", () => {
    expect(
      overallScore([
        cat("skills", 100),
        cat("experience", 100),
        cat("keywords", 100),
        cat("impact", 100),
        cat("education", 100),
        cat("ats_format", 100),
      ]),
    ).toBe(100);
  });

  it("renormalises over present categories only", () => {
    expect(overallScore([cat("skills", 50)])).toBe(50);
    expect(overallScore([cat("skills", 100), cat("experience", 0)])).toBe(55);
  });

  it("clamps out-of-range and non-finite scores", () => {
    expect(overallScore([cat("skills", 150)])).toBe(100);
    expect(overallScore([cat("skills", -20)])).toBe(0);
    expect(overallScore([cat("skills", Number.NaN)])).toBe(0);
  });

  it("first duplicate category wins", () => {
    expect(overallScore([cat("skills", 80), cat("skills", 0)])).toBe(80);
  });

  it("returns null with no categories", () => {
    expect(overallScore([])).toBeNull();
    expect(overallScore(undefined)).toBeNull();
  });
});

describe("band", () => {
  it("maps thresholds 85/70/50", () => {
    expect(band(85)).toBe("excellent");
    expect(band(84)).toBe("good");
    expect(band(70)).toBe("good");
    expect(band(69)).toBe("fair");
    expect(band(50)).toBe("fair");
    expect(band(49)).toBe("weak");
    expect(band(null)).toBeNull();
  });
});

describe("topPriorities", () => {
  it("puts highest-severity gaps first, then weakest categories, max 3", () => {
    const result = topPriorities({
      gaps: [
        {
          severity: "low",
          requirement: "low-req",
          status: "not_found",
          evidence: null,
          advice: "a",
          example: null,
        },
        {
          severity: "high",
          requirement: "high-req",
          status: "not_found",
          evidence: null,
          advice: "a",
          example: null,
        },
        {
          severity: "medium",
          requirement: "med-req",
          status: "partial",
          evidence: "e",
          advice: "a",
          example: null,
        },
      ],
      categories: [cat("skills", 10), cat("impact", 90)],
    });
    expect(result).toEqual(["high-req", "med-req", "low-req"]);
  });

  it("fills with weakest categories when fewer than 3 gaps", () => {
    const result = topPriorities({
      gaps: [
        {
          severity: "high",
          requirement: "only-gap",
          status: "not_found",
          evidence: null,
          advice: "a",
          example: null,
        },
      ],
      categories: [cat("impact", 90), cat("skills", 10), cat("keywords", 40)],
    });
    expect(result).toEqual(["only-gap", "skills", "keywords"]);
  });
});
