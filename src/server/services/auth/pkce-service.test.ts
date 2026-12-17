import { describe, expect, it } from "vitest";
import { handleCallback, startPkceFlow } from "./pkce-service.ts";
import { SESSION_COOKIE, getAuthState, getSession } from "./auth-session-service.ts";

const deps = {
  createChallenge: async () => ({
    codeChallenge: "test-challenge",
    codeVerifier: "test-verifier",
  }),
  createAuthorizationUrl: async (input: { callbackUrl: string; codeChallenge: string }) => {
    const url = new URL("https://openrouter.ai/auth");
    url.searchParams.set("callback_url", input.callbackUrl);
    url.searchParams.set("code_challenge", input.codeChallenge);
    url.searchParams.set("code_challenge_method", "S256");
    return url.toString();
  },
};

function setCookies(response: Response): Array<string> {
  return response.headers.getSetCookie();
}

describe("startPkceFlow (FR-002, US2)", () => {
  it("redirects to OpenRouter with PKCE params and sets httpOnly pkce cookies", async () => {
    const response = await startPkceFlow(
      new Request("http://localhost:3000/api/auth/login?returnTo=/app"),
      deps,
    );
    expect(response.status).toBe(302);
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.origin).toBe("https://openrouter.ai");
    expect(location.searchParams.get("code_challenge")).toBe("test-challenge");
    expect(location.searchParams.get("code_challenge_method")).toBe("S256");
    const callbackUrl = location.searchParams.get("callback_url") ?? "";
    expect(callbackUrl).toContain("/api/auth/callback");
    expect(callbackUrl).toContain("state=");

    const cookies = setCookies(response).join("\n");
    expect(cookies).toContain("rmc_pkce_verifier=test-verifier");
    expect(cookies).toContain("HttpOnly");
    expect(cookies).toContain("SameSite=Lax");
  });

  it("a second initiation overwrites the verifier (EC4 double-click)", async () => {
    const first = await startPkceFlow(new Request("http://localhost:3000/api/auth/login"), {
      ...deps,
      createChallenge: async () => ({
        codeChallenge: "c1",
        codeVerifier: "verifier-one",
      }),
    });
    const second = await startPkceFlow(new Request("http://localhost:3000/api/auth/login"), {
      ...deps,
      createChallenge: async () => ({
        codeChallenge: "c2",
        codeVerifier: "verifier-two",
      }),
    });
    expect(setCookies(first).join("\n")).toContain("verifier-one");
    expect(setCookies(second).join("\n")).toContain("verifier-two");
    expect(setCookies(second).join("\n")).not.toContain("verifier-one");
  });
});

describe("handleCallback (FR-003..FR-005, US3)", () => {
  const exchangeOk = async () => ({ key: "sk-or-secret-key", userId: "user-1" });

  it("exchanges code, creates session, redirects to returnTo, never exposes key (FR-007)", async () => {
    const response = await handleCallback(
      new Request("http://localhost:3000/api/auth/callback?code=abc123", {
        headers: {
          cookie: "rmc_pkce_verifier=test-verifier; rmc_return_to=%2Fdashboard",
        },
      }),
      {
        exchangeCode: exchangeOk,
        fetchCurrentKeyInfo: async () => ({ status: "ok", info: { expiresAt: null } }),
      },
    );
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/dashboard");

    const cookies = setCookies(response);
    const sessionCookie = cookies.find((c) => c.startsWith(`${SESSION_COOKIE}=`));
    expect(sessionCookie).toBeDefined();
    expect(sessionCookie).toContain("HttpOnly");
    const token = decodeURIComponent(sessionCookie?.split(";")[0]?.split("=")[1] ?? "");
    expect(token).not.toBe("");
    expect(token).not.toContain("sk-or-secret-key");
    expect(await getAuthState(token)).toEqual({
      isAuthenticated: true,
      userId: "user-1",
      sessionExpired: false,
      partitionId: "user:user-1",
    });
    expect((await getSession(token))?.apiKey).toBe("sk-or-secret-key");

    // FR-007/SC-003: credential must not appear in redirect or cookies.
    const everything = `${response.headers.get("location")}\n${cookies.join("\n")}`;
    expect(everything).not.toContain("sk-or-secret-key");
    expect(everything).toContain("rmc_pkce_verifier=;"); // discarded (FR-004)
    expect(everything).toContain("Max-Age=0");
  });

  it("denied access returns recoverable error (EC1/SC-004)", async () => {
    const response = await handleCallback(
      new Request("http://localhost:3000/api/auth/callback?error=access_denied"),
      { exchangeCode: exchangeOk },
    );
    expect(response.headers.get("location")).toBe("/?auth_error=denied");
  });

  it("missing code is invalid (EC2)", async () => {
    const response = await handleCallback(
      new Request("http://localhost:3000/api/auth/callback", {
        headers: { cookie: "rmc_pkce_verifier=test-verifier" },
      }),
      { exchangeCode: exchangeOk },
    );
    expect(response.headers.get("location")).toBe("/?auth_error=invalid");
  });

  it("missing verifier cookie is rejected (EC3)", async () => {
    const response = await handleCallback(
      new Request("http://localhost:3000/api/auth/callback?code=abc123"),
      { exchangeCode: exchangeOk },
    );
    expect(response.headers.get("location")).toBe("/?auth_error=missing_verifier");
  });

  it("state mismatch is rejected", async () => {
    const response = await handleCallback(
      new Request("http://localhost:3000/api/auth/callback?code=abc123&state=wrong", {
        headers: {
          cookie: "rmc_pkce_verifier=test-verifier; rmc_pkce_state=right",
        },
      }),
      { exchangeCode: exchangeOk },
    );
    expect(response.headers.get("location")).toBe("/?auth_error=state_mismatch");
  });

  it("exchange failure is recoverable and creates no session (EC2/SC-004)", async () => {
    const response = await handleCallback(
      new Request("http://localhost:3000/api/auth/callback?code=bad", {
        headers: { cookie: "rmc_pkce_verifier=test-verifier" },
      }),
      {
        exchangeCode: async () => {
          throw new Error("upstream 400");
        },
      },
    );
    expect(response.headers.get("location")).toBe("/?auth_error=exchange_failed");
    expect(setCookies(response).join("\n")).not.toContain(SESSION_COOKIE);
  });
});

describe("handleCallback session lifetime (003 US1, FR-001/FR-008/FR-011)", () => {
  const exchangeOk = async () => ({ key: "sk-or-secret-key", userId: "user-1" });
  const callbackRequest = () =>
    new Request("http://localhost:3000/api/auth/callback?code=abc123", {
      headers: { cookie: "rmc_pkce_verifier=test-verifier" },
    });
  const sessionCookieOf = (res: Response) =>
    setCookies(res).find((c) => c.startsWith(`${SESSION_COOKIE}=`) && !c.includes("Max-Age=0"));
  const tokenOf = (res: Response) =>
    decodeURIComponent(sessionCookieOf(res)?.split(";")[0]?.split("=")[1] ?? "");

  it("future provider expiry fixes session expiry and cookie Max-Age", async () => {
    const expiresAt = new Date(Date.now() + 3_600_000).toISOString();
    const res = await handleCallback(callbackRequest(), {
      exchangeCode: exchangeOk,
      fetchCurrentKeyInfo: async () => ({ status: "ok", info: { expiresAt } }),
    });
    expect(res.headers.get("location")).toBe("/app");
    const maxAge = Number(/Max-Age=(\d+)/.exec(sessionCookieOf(res) ?? "")?.[1]);
    expect(maxAge).toBeGreaterThan(3590);
    expect(maxAge).toBeLessThanOrEqual(3600);
    expect((await getSession(tokenOf(res)))?.expiresAt).toBe(expiresAt);
  });

  it("null provider expiry creates an unbounded session with container cookie", async () => {
    const res = await handleCallback(callbackRequest(), {
      exchangeCode: exchangeOk,
      fetchCurrentKeyInfo: async () => ({ status: "ok", info: { expiresAt: null } }),
    });
    expect(sessionCookieOf(res)).toContain("Max-Age=34560000");
    const record = await getSession(tokenOf(res));
    expect(record?.expiresAt).toBeNull();
    expect(record?.apiKey).toBe("sk-or-secret-key");
  });

  it("already-elapsed provider expiry establishes no session (recoverable)", async () => {
    const res = await handleCallback(callbackRequest(), {
      exchangeCode: exchangeOk,
      fetchCurrentKeyInfo: async () => ({
        status: "ok",
        info: { expiresAt: new Date(Date.now() - 1000).toISOString() },
      }),
    });
    expect(res.headers.get("location")).toBe("/?auth_error=invalid");
    expect(sessionCookieOf(res)).toBeUndefined();
  });

  it("key-info auth error fails closed with no session", async () => {
    const res = await handleCallback(callbackRequest(), {
      exchangeCode: exchangeOk,
      fetchCurrentKeyInfo: async () => ({ status: "auth_error" }),
    });
    expect(res.headers.get("location")).toBe("/?auth_error=exchange_failed");
    expect(sessionCookieOf(res)).toBeUndefined();
  });

  it("key-info unavailable fails closed with no session (FR-011, no guessed lifetime)", async () => {
    const res = await handleCallback(callbackRequest(), {
      exchangeCode: exchangeOk,
      fetchCurrentKeyInfo: async () => ({ status: "unavailable" }),
    });
    expect(res.headers.get("location")).toBe("/?auth_error=exchange_failed");
    expect(sessionCookieOf(res)).toBeUndefined();
    expect(setCookies(res).join("\n")).toContain("rmc_pkce_verifier=;"); // flow cookies discarded
  });
});
