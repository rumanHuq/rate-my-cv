import { describe, expect, it, vi } from "vitest";
import {
  createSession,
  getAuthState,
  getProtectedRedirect,
  getSession,
  sealSession,
  serializeCookie,
} from "./auth-session-service.ts";

const OTHER_SECRET = "other-test-secret-also-at-least-32-chars-long!!";

describe("sealed session lifecycle (FR-001, FR-008)", () => {
  it("creates a token that resolves back to the record and authenticated state", async () => {
    const { record, token } = await createSession({
      apiKey: "sk-or-test",
      userId: "user-9",
    });
    expect(record.apiKeyHash).toMatch(/^[0-9a-f]{64}$/);
    expect(token).not.toBe(record.sessionId);
    expect(token).not.toContain("sk-or-test");
    expect(token.length).toBeLessThan(3500);

    expect((await getSession(token))?.apiKey).toBe("sk-or-test");
    expect(await getAuthState(token)).toEqual({
      isAuthenticated: true,
      userId: "user-9",
    });
  });

  it("survives module reload (dev-server restart simulation)", async () => {
    const { token } = await createSession({ apiKey: "sk-or-test", userId: "user-9" });

    vi.resetModules();
    const fresh = await import("./auth-session-service.ts");
    expect((await fresh.getSession(token))?.apiKey).toBe("sk-or-test");
    expect(await fresh.getAuthState(token)).toEqual({
      isAuthenticated: true,
      userId: "user-9",
    });
  });

  it("dropped token (sign-out) is unauthenticated", async () => {
    expect(await getAuthState(undefined)).toEqual({
      isAuthenticated: false,
      userId: null,
    });
  });

  it("unknown, tampered, wrong-secret, and expired tokens are unauthenticated", async () => {
    const { record, token } = await createSession({ apiKey: "sk-or-test", userId: "user-9" });

    expect(await getAuthState("nope")).toEqual({ isAuthenticated: false, userId: null });
    expect(await getSession("nope")).toBeUndefined();

    const tampered = `${token.slice(0, -2)}${token.endsWith("AA") ? "BB" : "AA"}`;
    expect(await getSession(tampered)).toBeUndefined();

    expect(await getSession(token, { sessionSecret: OTHER_SECRET })).toBeUndefined();
    expect(await getAuthState(token, { sessionSecret: OTHER_SECRET })).toEqual({
      isAuthenticated: false,
      userId: null,
    });

    const expired = await sealSession({
      ...record,
      expiresAt: new Date(Date.now() - 1000).toISOString(),
    });
    expect(await getSession(expired)).toBeUndefined();
  });
});

describe("getProtectedRedirect (FR-006, US5)", () => {
  it("redirects unauthenticated users to landing with returnTo", () => {
    expect(getProtectedRedirect({ isAuthenticated: false, userId: null }, "/app")).toBe(
      "/?returnTo=%2Fapp",
    );
  });

  it("allows authenticated users through", () => {
    expect(getProtectedRedirect({ isAuthenticated: true, userId: "u1" }, "/app")).toBeNull();
  });
});

describe("serializeCookie", () => {
  it("sets HttpOnly and Lax, Secure only when requested", () => {
    expect(serializeCookie("a", "b", 60, false)).toContain("HttpOnly");
    expect(serializeCookie("a", "b", 60, false)).toContain("SameSite=Lax");
    expect(serializeCookie("a", "b", 60, false)).not.toContain("Secure");
    expect(serializeCookie("a", "b", 60, true)).toContain("Secure");
  });
});
