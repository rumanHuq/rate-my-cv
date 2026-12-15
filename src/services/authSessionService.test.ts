import { beforeEach, describe, expect, it } from "vitest";
import {
  clearSessionsForTests,
  createSession,
  deleteSession,
  getAuthState,
  getProtectedRedirect,
  sanitizeReturnTo,
  serializeCookie,
} from "#/services/authSessionService.ts";

beforeEach(() => {
  clearSessionsForTests();
});

describe("session lifecycle (FR-001, FR-008)", () => {
  it("creates an authenticated state and removes it on sign-out", async () => {
    const session = await createSession({
      apiKey: "sk-or-test",
      userId: "user-9",
    });
    expect(session.apiKeyHash).toMatch(/^[0-9a-f]{64}$/);
    expect(getAuthState(session.sessionId)).toEqual({
      isAuthenticated: true,
      userId: "user-9",
    });

    deleteSession(session.sessionId);
    expect(getAuthState(session.sessionId)).toEqual({
      isAuthenticated: false,
      userId: null,
    });
  });

  it("unknown or missing session id is unauthenticated", () => {
    expect(getAuthState(undefined).isAuthenticated).toBe(false);
    expect(getAuthState("nope").isAuthenticated).toBe(false);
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
