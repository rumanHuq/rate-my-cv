import { describe, expect, it } from "vitest";
import { assertSameOrigin } from "#server/middleware/csrf.ts";

const post = (headers: Record<string, string>) =>
  new Request("http://localhost:3000/api/cv/parse", { method: "POST", headers });

describe("assertSameOrigin", () => {
  it("allows Sec-Fetch-Site same-origin", () => {
    expect(() => assertSameOrigin(post({ "sec-fetch-site": "same-origin" }))).not.toThrow();
  });

  it("allows matching Origin fallback", () => {
    expect(() => assertSameOrigin(post({ origin: "http://localhost:3000" }))).not.toThrow();
  });

  it("rejects cross-site and missing signals with 403 exemplar", async () => {
    for (const req of [
      post({ "sec-fetch-site": "cross-site", origin: "https://evil.example" }),
      post({ origin: "https://evil.example" }),
      post({}),
    ]) {
      let caught: unknown;
      try {
        assertSameOrigin(req);
      } catch (e) {
        caught = e;
      }
      expect(caught).toBeInstanceOf(Response);
      const res = caught as Response;
      expect(res.status).toBe(403);
      const body = (await res.json()) as { error: string; message: string };
      expect(body.error).toBe("csrf_rejected");
      expect(body.message).toBe(
        "This action was blocked for security reasons. Please try again from the app.",
      );
    }
  });
});
