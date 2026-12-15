import { z } from "zod";

/**
 * Shared contracts for CV JD Analysis (Constitution I/II: Zod is the single
 * source of truth for LLM output and API boundaries).
 *
 * The model-facing analysis schema is deliberately forgiving: nullable
 * fields instead of required-but-missing, plain values instead of tight
 * bounds, and no numeric min/max sent to the model (scores are clamped in
 * app code). The same schema drives server structured-output validation and
 * client partial/final typing.
 */

export const fitLevelSchema = z.enum(["excellent", "good", "fair", "weak"]);
export type FitLevel = z.infer<typeof fitLevelSchema>;

export const categoryIdSchema = z.enum([
  "skills",
  "experience",
  "keywords",
  "impact",
  "education",
  "ats_format",
]);
export type CategoryId = z.infer<typeof categoryIdSchema>;

export const summarySchema = z.object({
  jobTitle: z.string().nullable(),
  verdict: z.string(),
  fitLevel: fitLevelSchema,
});
export type Summary = z.infer<typeof summarySchema>;

export const categoryScoreSchema = z.object({
  id: categoryIdSchema,
  score: z.number(),
  rationale: z.string(),
  strengths: z.array(z.string()),
});
export type CategoryScore = z.infer<typeof categoryScoreSchema>;

export const severitySchema = z.enum(["high", "medium", "low"]);
export type Severity = z.infer<typeof severitySchema>;

export const keywordCoverageSchema = z.object({
  matched: z.array(z.object({ term: z.string(), evidence: z.string().nullable() })),
  missing: z.array(
    z.object({
      term: z.string(),
      importance: severitySchema,
      context: z.string().nullable(),
    }),
  ),
});
export type KeywordCoverage = z.infer<typeof keywordCoverageSchema>;

export const matchStatusSchema = z.enum(["found", "partial", "not_found"]);
export type MatchStatus = z.infer<typeof matchStatusSchema>;

export const gapSchema = z.object({
  severity: severitySchema,
  requirement: z.string(),
  status: matchStatusSchema,
  evidence: z.string().nullable(),
  advice: z.string(),
  example: z.string().nullable(),
});
export type Gap = z.infer<typeof gapSchema>;

export const atsCheckSchema = z.object({
  check: z.string(),
  passed: z.boolean(),
  detail: z.string(),
  fix: z.string().nullable(),
});
export type AtsCheck = z.infer<typeof atsCheckSchema>;

export const rewriteSchema = z.object({
  section: z.string(),
  original: z.string(),
  improved: z.string(),
  reason: z.string(),
});
export type Rewrite = z.infer<typeof rewriteSchema>;

export const analysisSchema = z.object({
  summary: summarySchema,
  categories: z.array(categoryScoreSchema),
  keywords: keywordCoverageSchema,
  gaps: z.array(gapSchema),
  atsChecks: z.array(atsCheckSchema),
  rewrites: z.array(rewriteSchema),
});
export type Analysis = z.infer<typeof analysisSchema>;

/** Models with no structured-output support are excluded before this DTO. */
export const capabilityTierSchema = z.enum(["structured", "json-mode"]);
export type CapabilityTier = z.infer<typeof capabilityTierSchema>;

export const modelOptionSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  contextLength: z.number().int().positive(),
  capabilityTier: capabilityTierSchema,
});
export type ModelOption = z.infer<typeof modelOptionSchema>;

export const modelListResponseSchema = z.object({
  models: z.array(modelOptionSchema),
  defaultModelId: z.string().nullable(),
});
export type ModelListResponse = z.infer<typeof modelListResponseSchema>;

export const cvParseResponseSchema = z.object({
  text: z.string(),
  charCount: z.number().int().nonnegative(),
  warnings: z.array(z.string()),
});
export type CvParseResponse = z.infer<typeof cvParseResponseSchema>;

export const analyzeRequestParamsSchema = z.object({
  modelId: z.string().min(1),
  cvText: z.string().min(1).max(1_000_000),
  jobDescription: z.string().min(1).max(100_000),
  includeNonStrictModels: z.boolean().optional(),
});
export type AnalyzeRequestParams = z.infer<typeof analyzeRequestParamsSchema>;

/**
 * Exact contract exemplar messages (contracts/*.md). Implementation must use
 * these verbatim; changing copy requires updating the contracts.
 */
export const ERROR_MESSAGES = {
  unauthenticated: "Please sign in to continue.",
  session_expired: "Your session has ended. Please sign in with OpenRouter again.",
  csrf_rejected: "This action was blocked for security reasons. Please try again from the app.",
  unsupported_type:
    "This file type isn't supported. Please upload a PDF, DOCX, ODT, Markdown (.md), or TXT file.",
  file_too_large: "This file is larger than 10 MB. Please upload a smaller CV file.",
  empty_text:
    "We couldn't read any text from this file. If this is a scanned PDF, please upload a text-based version of your CV.",
  parse_failed:
    "We couldn't read this file. Please try a different file or save it again in a supported format.",
  invalid_request:
    "Some information for this analysis is missing or too large. Please check your CV, job description, and model selection, then try again.",
  no_eligible_model:
    "No free model is currently available for this analysis. Please try again later.",
  context_too_large:
    "This CV and job description are too large for the selected model. Please choose a larger-context model or shorten the inputs.",
  catalog_unavailable: "We couldn't load the model list right now. Please try again in a moment.",
  validation_failed:
    "We couldn't complete this analysis because the model's answer didn't match the expected format. Please try again or switch models.",
  rate_limited: "This free model is busy right now. Please wait a moment or try another model.",
  truncated:
    "The model's answer was cut off before it finished. Please try again or choose a model with a larger output limit.",
  upstream_error: "The model couldn't complete this analysis. Please try again or switch models.",
} as const;

export type ErrorCode = keyof typeof ERROR_MESSAGES;

export function errorBody(code: ErrorCode): { error: ErrorCode; message: string } {
  return { error: code, message: ERROR_MESSAGES[code] };
}
