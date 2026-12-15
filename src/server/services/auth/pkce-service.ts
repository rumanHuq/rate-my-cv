import { callbackQuerySchema, exchangeResponseSchema } from "#shared/contracts/auth/index.ts";
import type { AuthError, ExchangeResponse } from "#shared/contracts/auth/index.ts";
import { getServerConfig } from "#server/config/server-config.ts";
import { getOpenRouterClient } from "#server/lib/openrouter/client.ts";
import { isSecureRequest } from "#server/utils/is-secure-request.ts";
import { sanitizeReturnTo } from "#server/utils/sanitize-return-to.ts";
import { fetchCurrentKeyInfo, type KeyInfoOutcome } from "#server/lib/openrouter/key-info.ts";
import {
  PKCE_MAX_AGE_SECONDS,
  PKCE_STATE_COOKIE,
  PKCE_VERIFIER_COOKIE,
  RETURN_TO_COOKIE,
  SESSION_COOKIE,
  clearCookie,
  createSession,
  parseCookies,
  serializeCookie,
  sessionCookieMaxAgeSeconds,
} from "./auth-session-service.ts";

/**
 * OpenRouter PKCE flow (FR-002..FR-005) via the official SDK:
 * 1. createSHA256CodeChallenge() -> { codeChallenge, codeVerifier }
 * 2. createAuthorizationUrl({ callbackUrl, codeChallenge, S256 })
 * 3. OpenRouter redirects to callbackUrl?code=...
 * 4. exchangeAuthCodeForAPIKey({ code, codeVerifier, S256 }) -> { key, userId }
 *
 * Codes/verifiers are kept only in short-lived httpOnly cookies for the
 * duration of one flow and discarded after exchange (FR-004). A second
 * initiation overwrites the cookies, so only the latest flow can complete
 * (double-click / multi-tab edge case).
 */

const CALLBACK_PATH = "/api/auth/callback";

export type ExchangeCodeFn = (
  code: string,
  codeVerifier: string,
  origin: string,
) => Promise<ExchangeResponse>;

export type PkceDeps = {
  createChallenge?: () => Promise<{ codeChallenge: string; codeVerifier: string }>;
  createAuthorizationUrl?: (input: {
    callbackUrl: string;
    codeChallenge: string;
  }) => Promise<string>;
  exchangeCode?: ExchangeCodeFn;
  fetchCurrentKeyInfo?: (input: { origin: string; apiKey: string }) => Promise<KeyInfoOutcome>;
};

async function defaultExchangeCode(
  code: string,
  codeVerifier: string,
  origin: string,
): Promise<ExchangeResponse> {
  const client = getOpenRouterClient(origin);
  const result = await client.oAuth.exchangeAuthCodeForAPIKey({
    requestBody: { code, codeVerifier, codeChallengeMethod: "S256" },
  });
  return exchangeResponseSchema.parse(result);
}

function redirectWithCookies(location: string, cookies: Array<string>): Response {
  const headers = new Headers({ Location: location });
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 302, headers });
}

function pkceClearCookies(secure: boolean): Array<string> {
  return [
    clearCookie(PKCE_VERIFIER_COOKIE, secure),
    clearCookie(PKCE_STATE_COOKIE, secure),
    clearCookie(RETURN_TO_COOKIE, secure),
  ];
}

function authErrorRedirect(error: AuthError, secure: boolean): Response {
  return redirectWithCookies(`/?auth_error=${error}`, pkceClearCookies(secure));
}

/** GET /api/auth/login — begin the PKCE flow (FR-002). */
export async function startPkceFlow(request: Request, deps: PkceDeps = {}): Promise<Response> {
  const url = new URL(request.url);
  const origin = url.origin;
  const secure = isSecureRequest(request, getServerConfig().isProduction);
  const returnTo = sanitizeReturnTo(url.searchParams.get("returnTo"));

  const client = getOpenRouterClient(origin);
  const createChallenge = deps.createChallenge ?? (() => client.oAuth.createSHA256CodeChallenge());
  const { codeChallenge, codeVerifier } = await createChallenge();
  const createAuthorizationUrl =
    deps.createAuthorizationUrl ??
    (async (input: { callbackUrl: string; codeChallenge: string }) =>
      client.oAuth.createAuthorizationUrl({
        callbackUrl: input.callbackUrl,
        codeChallenge: input.codeChallenge,
        codeChallengeMethod: "S256",
      }));

  const state = crypto.randomUUID();

  const callbackUrl = new URL(CALLBACK_PATH, origin);
  callbackUrl.searchParams.set("state", state);

  const authorizationUrl = await createAuthorizationUrl({
    callbackUrl: callbackUrl.toString(),
    codeChallenge,
  });

  return redirectWithCookies(authorizationUrl, [
    serializeCookie(PKCE_VERIFIER_COOKIE, codeVerifier, PKCE_MAX_AGE_SECONDS, secure),
    serializeCookie(PKCE_STATE_COOKIE, state, PKCE_MAX_AGE_SECONDS, secure),
    serializeCookie(RETURN_TO_COOKIE, returnTo, PKCE_MAX_AGE_SECONDS, secure),
  ]);
}

/** GET /api/auth/callback — exchange the code and establish a session (FR-003..FR-005). */
export async function handleCallback(request: Request, deps: PkceDeps = {}): Promise<Response> {
  const url = new URL(request.url);
  const secure = isSecureRequest(request, getServerConfig().isProduction);
  const exchangeCode = deps.exchangeCode ?? defaultExchangeCode;

  const parsed = callbackQuerySchema.safeParse(Object.fromEntries(url.searchParams.entries()));
  if (!parsed.success) return authErrorRedirect("invalid", secure);
  const { code, state, error } = parsed.data;

  if (error) return authErrorRedirect("denied", secure);
  if (!code) return authErrorRedirect("invalid", secure);

  const cookies = parseCookies(request);
  const codeVerifier = cookies.get(PKCE_VERIFIER_COOKIE);
  if (!codeVerifier) return authErrorRedirect("missing_verifier", secure);

  // State is echoed back when the provider preserves callback query params.
  // The httpOnly verifier cookie remains the primary CSRF/flow binding.
  const expectedState = cookies.get(PKCE_STATE_COOKIE);
  if (state && expectedState && state !== expectedState) {
    return authErrorRedirect("state_mismatch", secure);
  }

  let exchange: ExchangeResponse;
  try {
    exchange = await exchangeCode(code, codeVerifier, url.origin);
  } catch {
    return authErrorRedirect("exchange_failed", secure);
  }

  // Session lifetime is the provider-reported credential expiry, learned via
  // current-key metadata (003). Fail closed when it cannot be learned or is
  // already elapsed: never create a session with a guessed lifetime.
  const fetchKeyInfo = deps.fetchCurrentKeyInfo ?? fetchCurrentKeyInfo;
  let keyInfo: KeyInfoOutcome;
  try {
    keyInfo = await fetchKeyInfo({ origin: url.origin, apiKey: exchange.key });
  } catch {
    return authErrorRedirect("exchange_failed", secure);
  }
  if (keyInfo.status !== "ok") {
    return authErrorRedirect("exchange_failed", secure);
  }
  const expiresAt = keyInfo.info.expiresAt;
  if (expiresAt !== null && Date.parse(expiresAt) <= Date.now()) {
    return authErrorRedirect("invalid", secure);
  }

  const { token } = await createSession({
    apiKey: exchange.key,
    userId: exchange.userId,
    expiresAt,
  });
  const returnTo = sanitizeReturnTo(cookies.get(RETURN_TO_COOKIE));

  return redirectWithCookies(returnTo, [
    ...pkceClearCookies(secure),
    serializeCookie(SESSION_COOKIE, token, sessionCookieMaxAgeSeconds(expiresAt), secure),
  ]);
}
