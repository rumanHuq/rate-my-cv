import { describe, expect, it } from "vitest";
import { isSecureRequest } from "#server/utils/is-secure-request.ts";
import { sanitizeReturnTo } from "#server/utils/sanitize-return-to.ts";

describe("isSecureRequest", () => {
  it("is true for https or production, false for plain http dev", () => {
    expect(isSecureRequest(new Request("https://example.com/"), false)).toBe(true);
    expect(isSecureRequest(new Request("http://localhost:3000/"), true)).toBe(true);
    expect(isSecureRequest(new Request("http://localhost:3000/"), false)).toBe(false);
  });
});

describe("sanitizeReturnTo", () => {
  it("allows internal paths and rejects external targets", () => {
    expect(sanitizeReturnTo("/app")).toBe("/app");
    expect(sanitizeReturnTo("/dashboard?tab=2")).toBe("/dashboard?tab=2");
    expect(sanitizeReturnTo("//evil.example")).toBe("/app");
    expect(sanitizeReturnTo("https://evil.example/phish")).toBe("/app");
    expect(sanitizeReturnTo(null)).toBe("/app");
    expect(sanitizeReturnTo(undefined)).toBe("/app");
  });
});
