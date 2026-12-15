import type {
  Analysis,
  CategoryId,
  FitLevel,
  Gap,
} from "#shared/contracts/cv-analysis/analysis.schema.ts";

/** Rubric version for the fixed weights below (Constitution V). */
export const RUBRIC_VERSION = "1.0.0";

/** Fixed app-config weights (spec FR-024); never requested from the model. */
export const CATEGORY_WEIGHTS: Record<CategoryId, number> = {
  skills: 0.3,
  experience: 0.25,
  keywords: 0.2,
  impact: 0.1,
  education: 0.05,
  ats_format: 0.1,
};

export interface CategoryScoreInput {
  id: CategoryId;
  score: number;
}

export function clampScore(score: number): number {
  if (!Number.isFinite(score)) return 0;
  return Math.min(100, Math.max(0, score));
}

function dedupeCategories(
  categories: readonly CategoryScoreInput[] | undefined | null,
): CategoryScoreInput[] {
  const seen = new Map<CategoryId, CategoryScoreInput>();
  for (const c of categories ?? []) {
    if (!seen.has(c.id)) seen.set(c.id, c);
  }
  return [...seen.values()];
}

export function overallScore(
  categories: readonly CategoryScoreInput[] | undefined | null,
): number | null {
  const present = dedupeCategories(categories);
  if (present.length === 0) return null;
  let weightSum = 0;
  let weighted = 0;
  for (const c of present) {
    const w = CATEGORY_WEIGHTS[c.id];
    weightSum += w;
    weighted += clampScore(c.score) * w;
  }
  if (weightSum === 0) return null;
  return Math.round(weighted / weightSum);
}

export function band(score: number | null | undefined): FitLevel | null {
  if (score === null || score === undefined || !Number.isFinite(score)) return null;
  if (score >= 85) return "excellent";
  if (score >= 70) return "good";
  if (score >= 50) return "fair";
  return "weak";
}

const SEVERITY_RANK: Record<Gap["severity"], number> = { high: 3, medium: 2, low: 1 };

export function topPriorities(analysis: {
  gaps?: readonly Gap[] | undefined;
  categories?: readonly CategoryScoreInput[] | undefined;
}): string[] {
  const priorities: string[] = [];
  const gaps = [...(analysis.gaps ?? [])]
    .map((gap, index) => ({ gap, index }))
    .sort(
      (a, b) => SEVERITY_RANK[b.gap.severity] - SEVERITY_RANK[a.gap.severity] || a.index - b.index,
    );
  for (const { gap } of gaps) {
    if (priorities.length >= 3) break;
    priorities.push(gap.requirement);
  }
  if (priorities.length < 3) {
    const weakest = dedupeCategories(analysis.categories).sort(
      (a, b) => clampScore(a.score) - clampScore(b.score),
    );
    for (const c of weakest) {
      if (priorities.length >= 3) break;
      priorities.push(c.id);
    }
  }
  return priorities;
}

export type AnalysisLike = Pick<Analysis, "gaps" | "categories">;
