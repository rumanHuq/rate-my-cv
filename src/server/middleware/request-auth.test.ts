import { describe, expect, it } from "vitest";
import { getAuthContext } from "#server/middleware/request-auth.ts";

const SECRET = "sk-or-sentinel-secret";

function request(cookieId?: string) {
  return new Request("http://localhost:3000/api/models", {
    headers: cookieId ? { cookie: `rmc_session=${cookieId}` } : {},
  });
}

const resolve = async (id: string | undefined) =>
  id === "good" ? { userId: "user-1", apiKey: SECRET } : undefined;

describe("getAuthContext", () => {
  it("returns server-only auth context for a valid session", async () => {
    const ctx = await getAuthContext(request("good"), { resolveSession: resolve });
    expect(ctx).toEqual({ userId: "user-1", apiKey: SECRET });
  });

  it("rejects missing/expired sessions with 401 and never leaks the key", async () => {
    for (const req of [request(), request("expired")]) {
      let caught: unknown;
      try {
        await getAuthContext(req, { resolveSession: resolve });
      } catch (e) {
        caught = e;
      }
      expect(caught).toBeInstanceOf(Response);
      const res = caught as Response;
      expect(res.status).toBe(401);
      const text = await res.text();
      expect(text).toContain("unauthenticated");
      expect(text).not.toContain(SECRET);
    }
  });
});
