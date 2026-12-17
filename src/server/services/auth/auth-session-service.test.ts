import { describe, expect, it, vi } from "vitest";
import {
  SESSION_CONTAINER_MAX_AGE_SECONDS,
  createSession,
  getAuthState,
  getProtectedRedirect,
  getSession,
  sealSession,
  serializeCookie,
  sessionCookieMaxAgeSeconds,
} from "./auth-session-service.ts";

const OTHER_SECRET = "other-test-secret-also-at-least-32-chars-long!!";

describe("sealed session lifecycle (FR-001, FR-008)", () => {
  it("creates a token that resolves back to the record and authenticated state", async () => {
    const { record, token } = await createSession({
      apiKey: "sk-or-test",
      userId: "user-9",
      expiresAt: null,
    });
    expect(record.apiKeyHash).toMatch(/^[0-9a-f]{64}$/);
    expect(token).not.toBe(record.sessionId);
    expect(token).not.toContain("sk-or-test");
    expect(token.length).toBeLessThan(3500);

    expect((await getSession(token))?.apiKey).toBe("sk-or-test");
    expect(await getAuthState(token)).toEqual({
      isAuthenticated: true,
      userId: "user-9",
      sessionExpired: false,
      partitionId: "user:user-9",
    });
  });

  it("derives a stable key partition when userId is null (004)", async () => {
    const { record, token } = await createSession({
      apiKey: "sk-or-null-user",
      userId: null,
      expiresAt: null,
    });
    const state = await getAuthState(token);
    expect(state.partitionId).toBe(`key:${record.apiKeyHash.slice(0, 16)}`);
    expect((await getAuthState(token)).partitionId).toBe(state.partitionId);
  });

  it("survives module reload (dev-server restart simulation)", async () => {
    const { token } = await createSession({
      apiKey: "sk-or-test",
      userId: "user-9",
      expiresAt: null,
    });

    vi.resetModules();
    const fresh = await import("./auth-session-service.ts");
    expect((await fresh.getSession(token))?.apiKey).toBe("sk-or-test");
    expect(await fresh.getAuthState(token)).toEqual({
      isAuthenticated: true,
      userId: "user-9",
      sessionExpired: false,
      partitionId: "user:user-9",
    });
  });

  it("dropped token (sign-out) is unauthenticated", async () => {
    expect(await getAuthState(undefined)).toEqual({
      isAuthenticated: false,
      userId: null,
      sessionExpired: false,
      partitionId: null,
    });
  });

  it("unknown, tampered, wrong-secret, and expired tokens are unauthenticated", async () => {
    const { record, token } = await createSession({
      apiKey: "sk-or-test",
      userId: "user-9",
      expiresAt: null,
    });

    expect(await getAuthState("nope")).toEqual({
      isAuthenticated: false,
      userId: null,
      sessionExpired: false,
      partitionId: null,
    });
    expect(await getSession("nope")).toBeUndefined();

    const tampered = `${token.slice(0, -2)}${token.endsWith("AA") ? "BB" : "AA"}`;
    expect(await getSession(tampered)).toBeUndefined();

    expect(await getSession(token, { sessionSecret: OTHER_SECRET })).toBeUndefined();
    expect(await getAuthState(token, { sessionSecret: OTHER_SECRET })).toEqual({
      isAuthenticated: false,
      userId: null,
      sessionExpired: false,
      partitionId: null,
    });

    const expired = await sealSession({
      ...record,
      expiresAt: new Date(Date.now() - 1000).toISOString(),
    });
    expect(await getSession(expired)).toBeUndefined();
    // Expired-but-well-formed is distinguished from absent/tampered (003 US2).
    expect(await getAuthState(expired)).toEqual({
      isAuthenticated: false,
      userId: null,
      sessionExpired: true,
      partitionId: null,
    });
  });

  it("null-expiry records never time-expire; future-expiry records stay valid (003)", async () => {
    const future = new Date(Date.now() + 60_000).toISOString();
    const { token } = await createSession({
      apiKey: "sk-or-test",
      userId: "user-9",
      expiresAt: future,
    });
    expect((await getSession(token))?.expiresAt).toBe(future);

    const { record } = await createSession({
      apiKey: "sk-or-test",
      userId: "user-9",
      expiresAt: null,
    });
    const unbounded = await sealSession({ ...record, expiresAt: null });
    expect((await getSession(unbounded))?.sessionId).toBe(record.sessionId);
  });

  it("legacy string-expiry records still parse (003 backward compat)", async () => {
    const { record } = await createSession({
      apiKey: "sk-or-test",
      userId: "user-9",
      expiresAt: null,
    });
    const legacyExpiry = new Date(Date.now() + 3_600_000).toISOString();
    const legacy = await sealSession({ ...record, expiresAt: legacyExpiry });
    expect((await getSession(legacy))?.expiresAt).toBe(legacyExpiry);
  });
});

describe("sessionCookieMaxAgeSeconds (003)", () => {
  it("uses seconds remaining for reported expiries", () => {
    const now = Date.parse("2030-01-01T00:00:00.000Z");
    expect(sessionCookieMaxAgeSeconds("2030-01-01T01:00:00.000Z", now)).toBe(3600);
  });

  it("uses the container bound for unbounded sessions", () => {
    expect(sessionCookieMaxAgeSeconds(null)).toBe(SESSION_CONTAINER_MAX_AGE_SECONDS);
    expect(SESSION_CONTAINER_MAX_AGE_SECONDS).toBe(400 * 24 * 60 * 60);
  });
});

describe("getProtectedRedirect (FR-006, US5)", () => {
  it("redirects unauthenticated users to landing with returnTo", () => {
    expect(
      getProtectedRedirect(
        { isAuthenticated: false, userId: null, sessionExpired: false, partitionId: null },
        "/app",
      ),
    ).toBe("/?returnTo=%2Fapp");
  });

  it("allows authenticated users through", () => {
    expect(
      getProtectedRedirect(
        { isAuthenticated: true, userId: "u1", sessionExpired: false, partitionId: "user:u1" },
        "/app",
      ),
    ).toBeNull();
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
