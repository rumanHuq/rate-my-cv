import { z } from "zod";

/**
 * Shared contracts for the Markdown CV Editor (004). Single source of
 * truth for persisted shapes (Constitution I): settings live beside the
 * Markdown source in this record, never inside front matter
 * (Clarification Q1); defaults Q2, ranges Q4.
 */

export const PAPER_SIZES = {
  A4: { widthMm: 210, heightMm: 297 },
  Letter: { widthMm: 215.9, heightMm: 279.4 },
} as const;
export type PaperSize = keyof typeof PAPER_SIZES;

export const documentSettingsSchema = z.object({
  paperSize: z.enum(["A4", "Letter"]),
  marginVerticalMm: z.number().min(5).max(50),
  marginHorizontalMm: z.number().min(5).max(50),
  fontFamily: z.string().min(1),
  fontSizePx: z.number().min(8).max(24),
  lineHeight: z.number().min(1).max(2),
  paragraphSpacingPx: z.number().min(0).max(24),
  themeColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});
export type DocumentSettings = z.infer<typeof documentSettingsSchema>;

/** Fixed defaults for every newly created resume (Q2, FR-030). */
export const DEFAULT_DOCUMENT_SETTINGS: DocumentSettings = {
  paperSize: "A4",
  marginVerticalMm: 15,
  marginHorizontalMm: 15,
  fontFamily: "Inter",
  fontSizePx: 14,
  lineHeight: 1.4,
  paragraphSpacingPx: 6,
  themeColor: "#2563eb",
};

export const DEFAULT_RESUME_NAME = "Untitled resume";

export const resumeSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  source: z.string(),
  settings: documentSettingsSchema,
  customCss: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Resume = z.infer<typeof resumeSchema>;

export const cvEditorStoreEnvelopeSchema = z.object({
  version: z.literal(1),
  revision: z.number().int().nonnegative(),
  activeResumeId: z.string().nullable(),
  resumes: z.array(resumeSchema),
});
export type CvEditorStoreEnvelope = z.infer<typeof cvEditorStoreEnvelopeSchema>;

/** A fresh resume: empty source + fixed defaults, never inherited settings. */
export function createDefaultResume(
  input: { id: string; nowIso: string; name?: string } = {
    id: crypto.randomUUID(),
    nowIso: new Date().toISOString(),
  },
): Resume {
  return {
    id: input.id,
    name: input.name ?? DEFAULT_RESUME_NAME,
    source: "",
    settings: { ...DEFAULT_DOCUMENT_SETTINGS },
    customCss: "",
    createdAt: input.nowIso,
    updatedAt: input.nowIso,
  };
}

export function createEmptyEnvelope(
  input: { id: string; nowIso: string } = {
    id: crypto.randomUUID(),
    nowIso: new Date().toISOString(),
  },
): CvEditorStoreEnvelope {
  const resume = createDefaultResume(input);
  return { version: 1, revision: 0, activeResumeId: resume.id, resumes: [resume] };
}
