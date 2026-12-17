import { describe, expect, it } from "vitest";
import {
  DEFAULT_DOCUMENT_SETTINGS,
  createEmptyEnvelope,
  cvEditorStoreEnvelopeSchema,
  documentSettingsSchema,
} from "./cv-editor.schema.ts";

describe("cv-editor schema (004 Q2 defaults, Q4 ranges)", () => {
  it("defaults match Clarification Q2 exactly and validate", () => {
    expect(DEFAULT_DOCUMENT_SETTINGS).toEqual({
      paperSize: "A4",
      marginVerticalMm: 15,
      marginHorizontalMm: 15,
      fontFamily: "Inter",
      fontSizePx: 14,
      lineHeight: 1.4,
      paragraphSpacingPx: 6,
      themeColor: "#2563eb",
    });
    expect(documentSettingsSchema.parse(DEFAULT_DOCUMENT_SETTINGS)).toEqual(
      DEFAULT_DOCUMENT_SETTINGS,
    );
  });

  it.each([
    ["marginVerticalMm", 5],
    ["marginVerticalMm", 50],
    ["marginHorizontalMm", 5],
    ["marginHorizontalMm", 50],
    ["fontSizePx", 8],
    ["fontSizePx", 24],
    ["lineHeight", 1],
    ["lineHeight", 2],
    ["paragraphSpacingPx", 0],
    ["paragraphSpacingPx", 24],
  ] as const)("accepts %s at boundary %s", (field, value) => {
    const parsed = documentSettingsSchema.safeParse({
      ...DEFAULT_DOCUMENT_SETTINGS,
      [field]: value,
    });
    expect(parsed.success).toBe(true);
  });

  it.each([
    ["marginVerticalMm", 4.99],
    ["marginVerticalMm", 50.01],
    ["marginHorizontalMm", 4],
    ["fontSizePx", 7],
    ["fontSizePx", 25],
    ["lineHeight", 0.99],
    ["lineHeight", 2.01],
    ["paragraphSpacingPx", -1],
    ["paragraphSpacingPx", 25],
  ] as const)("rejects %s just outside range (%s)", (field, value) => {
    const parsed = documentSettingsSchema.safeParse({
      ...DEFAULT_DOCUMENT_SETTINGS,
      [field]: value,
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects malformed theme colour and unknown paper", () => {
    expect(
      documentSettingsSchema.safeParse({
        ...DEFAULT_DOCUMENT_SETTINGS,
        themeColor: "blue",
      }).success,
    ).toBe(false);
    expect(
      documentSettingsSchema.safeParse({
        ...DEFAULT_DOCUMENT_SETTINGS,
        paperSize: "A5",
      }).success,
    ).toBe(false);
  });

  it("empty envelope parses; unknown version rejected", () => {
    const env = createEmptyEnvelope({ id: "r1", nowIso: "2026-12-16T00:00:00.000Z" });
    expect(cvEditorStoreEnvelopeSchema.parse(env)).toEqual(env);
    expect(env.resumes[0].source).toBe("");
    expect(env.resumes[0].settings).toEqual(DEFAULT_DOCUMENT_SETTINGS);
    expect(cvEditorStoreEnvelopeSchema.safeParse({ ...env, version: 2 }).success).toBe(false);
  });
});
