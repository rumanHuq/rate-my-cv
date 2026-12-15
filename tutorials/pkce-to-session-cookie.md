# PKCE flow → session cookie: how sign-in lands in `rmc_session`
⏱ ~8 min · 🎯 Level: senior frontend → full-stack in this codebase

> **TL;DR:** Server makes PKCE verifier/challenge. Verifier hides in short-lived `HttpOnly` cookie.
> OpenRouter code comes back, server swaps it for API key, seals whole session into 7-day cookie.

## 🎯 The Goal

Trace one sign-in, end to end.

By end: know every cookie, lifetime, and consumer.

## 🗺 The Big Picture

One sign-in makes a round trip, then becomes **stateless session cookie**.

```mermaid
flowchart LR
    A["Browser<br/>Maya clicks Connect"] --> B["App server<br/>/api/auth/login"]
    B --> C["OpenRouter<br/>consent page"]
    C --> D["App server<br/>/api/auth/callback"]
    D --> E["OpenRouter SDK<br/>code + verifier"]
    E --> F["Sealed session cookie<br/>rmc_session"]
    F --> G["Protected page<br/>/dashboard"]
    style F fill:#ffd966,stroke:#333
```

**Read it like this:** highlight = endpoint of this tutorial: sealed cookie.

## 🎬 Meet the Running Example

Maya clicks **Connect with OpenRouter**, `returnTo=/dashboard`.

Test sentinel values reused below: `code=abc123`, `userId=user-1`, key `sk-or-secret-key` (fake, from tests).

Key fact first: **no session DB, no server store.**

Session record is AES-GCM-encrypted into cookie value itself.

🔎 `src/server/services/auth/auth-session-service.ts:7-13`

## The Story

### Step 1 of 7: Click hits `/api/auth/login` (~1 min)

✅ Steps 0 done · ▶️ Step 1 of 7 · ⬜ 2-7 ahead

Last step: none. Now: Maya clicks the button.

Button is plain anchor, not fetch, not React state.

🔎 `src/client/components/auth/ConnectWithOpenRouter/ConnectWithOpenRouter.tsx:9-17`

```tsx
const href = returnTo
  ? `/api/auth/login?returnTo=${encodeURIComponent(returnTo)}`
  : "/api/auth/login";
return <Button component="a" href={href}>Connect with OpenRouter</Button>;
```

Full-page navigation matters. Browser must leave app, then return.

Route is thin TanStack file route → web transport → service.

🔎 `src/routes/api/auth/login.ts:5-11` → `src/server/transports/web/auth-login.ts:5-7`

📱 **Frontend impact:** no client token handling. No `localStorage`. Nothing to intercept.

### Step 2 of 7: Server creates PKCE pair, stashes verifier (~1.5 min)

✅ Step 1 done · ▶️ Step 2 of 7 · ⬜ 3-7 ahead

Last step: browser reached `/api/auth/login`. Now: server invents secret pair.

Look for challenge generation plus `crypto.randomUUID()` state.

🔎 `src/server/services/auth/pkce-service.ts:81-113`

```ts
const { codeChallenge, codeVerifier } = await createChallenge();
const state = crypto.randomUUID();

const callbackUrl = new URL("/api/auth/callback", origin);
callbackUrl.searchParams.set("state", state);

return redirectWithCookies(authorizationUrl, [
  serializeCookie(PKCE_VERIFIER_COOKIE, codeVerifier, PKCE_MAX_AGE_SECONDS, secure),
  serializeCookie(PKCE_STATE_COOKIE, state, PKCE_MAX_AGE_SECONDS, secure),
  serializeCookie(RETURN_TO_COOKIE, returnTo, PKCE_MAX_AGE_SECONDS, secure),
]);
```

Defaults come from OpenRouter SDK, cached per origin.

🔎 SDK client: `src/server/lib/openrouter/client.ts:12-22`; calls: `pkce-service.ts:88-96`

- **Verifier** = random secret. Server keeps it.
- **Challenge** = `S256` hash of verifier. Sent to OpenRouter in URL.
- **State** = random UUID. Binds callback to this attempt.
- `returnTo` = sanitized internal path only, default `/app`. 🔎 `src/server/utils/sanitize-return-to.ts:4-12`

Response: `302` to OpenRouter authorization URL, plus three cookies.

| Cookie | Value | Max-Age |
|---|---|---|
| `rmc_pkce_verifier` | raw verifier | 600s (10 min) |
| `rmc_pkce_state` | state UUID | 600s |
| `rmc_return_to` | e.g. `/dashboard` | 600s |

🧠 Key idea: verifier never goes to OpenRouter upfront. Only its hash does.

⚠️ **Gotcha:** second click overwrites verifier cookie. Only latest flow can finish.

🔎 Comment: `pkce-service.ts:27-30`. Test: `pkce-service.test.ts:44-62`.

🛑 **Good place to pause.** Where we are: Maya sent to OpenRouter, verifier parked in browser cookie.

Self-check: why send challenge, not verifier?

<details><summary>Answer</summary>Intercepted challenge useless alone. Exchange later needs raw verifier.</details>

### Step 3 of 7: OpenRouter redirects back to callback (~1 min)

✅ Steps 1-2 done · ▶️ Step 3 of 7 · ⬜ 4-7 ahead

Last step: Maya consents (or denies) on OpenRouter. Now: browser returns.

Callback is top-level `GET /api/auth/callback?code=...&state=...`.

That return trip explains cookie flag: `SameSite=Lax`, not `Strict`.

🔎 `src/server/services/auth/auth-session-service.ts:86-97`

```ts
const parts = [
  `${name}=${encodeURIComponent(value)}`,
  "Path=/",
  "HttpOnly",
  // Lax (not Strict): must survive cross-site redirect back from openrouter.ai
  "SameSite=Lax",
  `Max-Age=${maxAgeSeconds}`,
];
if (secure) parts.push("Secure");
```

⚖️ Trade-off: `Lax` lets top-level cross-site `GET` carry cookie. `Strict` would break callback.

All four cookies here (`rmc_pkce_*`, `rmc_return_to`, `rmc_session`) share one serializer.

🔎 Cookie names/lifetimes: `auth-session-service.ts:16-22`.

`Secure` flag only on `https://` URL or production. 🔎 `src/server/utils/is-secure-request.ts:2-4`

### 🛑 Checkpoint

Where we are: browser back at app, carrying `code` + PKCE cookies.

Self-check: what does `HttpOnly` buy Maya's browser JS?

<details><summary>Answer</summary>JS cannot read cookies. XSS cannot steal verifier or session token.</details>

### Step 4 of 7: Callback validates, or fails closed (~1.5 min)

✅ Steps 1-3 done · ▶️ Step 4 of 7 · ⬜ 5-7 ahead

Last step: callback `GET` landed. Now: server checks every precondition.

Look for ordered guards before any exchange call.

🔎 `src/server/services/auth/pkce-service.ts:117-145`

```ts
const parsed = callbackQuerySchema.safeParse(...);
if (!parsed.success) return authErrorRedirect("invalid", secure);
const { code, state, error } = parsed.data;
if (error) return authErrorRedirect("denied", secure);
if (!code) return authErrorRedirect("invalid", secure);
const codeVerifier = cookies.get(PKCE_VERIFIER_COOKIE);
if (!codeVerifier) return authErrorRedirect("missing_verifier", secure);
if (state && expectedState && state !== expectedState) {
  return authErrorRedirect("state_mismatch", secure);
}
```

Query shape is Zod-validated: optional `code`, `state`, `error`, all non-empty strings.

🔎 `src/shared/contracts/auth/auth.schema.ts:4-9`

⚠️ **Gotcha:** state check conditional. Only runs when both values present.

Comment says provider may not preserve callback params. Verifier cookie is primary binding.

🔎 `pkce-service.ts:133-134`

Every failure: clear 3 PKCE cookies, `302` to `/?auth_error=<kind>`. No session cookie.

🔎 Error enum: `auth.schema.ts:26-33`; redirect helper: `pkce-service.ts:68-78`.

Errors: `denied`, `invalid`, `missing_verifier`, `state_mismatch`, `exchange_failed`.

🛑 **Good place to pause.** Where we are: `code=abc123` + verifier both proven present.

Self-check: failure at this step sets `rmc_session`?

<details><summary>Answer</summary>No. Tests assert absence on exchange failure. 🔎 `pkce-service.test.ts:138-151`</details>

### Step 5 of 7: Code + verifier → OpenRouter API key (~1 min)

✅ Steps 1-4 done · ▶️ Step 5 of 7 · ⬜ 6-7 ahead

Last step: guards passed. Now: server proves PKCE proof to OpenRouter.

Look for SDK exchange, then Zod parse of `{ key, userId }`.

🔎 `src/server/services/auth/pkce-service.ts:50-60`

```ts
const result = await client.oAuth.exchangeAuthCodeForAPIKey({
  requestBody: { code, codeVerifier, codeChallengeMethod: "S256" },
});
return exchangeResponseSchema.parse(result);
```

🔎 Response shape: `src/shared/contracts/auth/auth.schema.ts:12-16`

For Maya: `{ key: "sk-or-secret-key", userId: "user-1" }` (test sentinel).

OpenRouter checks verifier hashes to challenge sent in Step 2. Match → returns key.

Throw anywhere → `exchange_failed`, PKCE cookies cleared, no session.

🔎 `pkce-service.ts:140-145`

🧠 Key idea: API key exists server-side only from here on.

It never enters redirect URL, response body, or logs by design.

🔎 Constant: `src/server/middleware/request-auth.ts:8-12`

### Step 6 of 7: Key sealed into `rmc_session` cookie (~2 min) ⭐

✅ Steps 1-5 done · ▶️ Step 6 of 7 · ⬜ 7 ahead

Last step: server holds `key` + `userId`. Now: build session record, seal it.

Look for record fields, hash, expiry, then `createSession`.

🔎 `src/server/services/auth/auth-session-service.ts:127-141`

```ts
const record = {
  sessionId: crypto.randomUUID(),
  userId: input.userId,
  apiKey: input.apiKey,
  apiKeyHash: await hashApiKey(input.apiKey), // SHA-256 hex
  authenticatedAt: now.toISOString(),
  expiresAt: new Date(now.getTime() + SESSION_MAX_AGE_SECONDS * 1000).toISOString(),
};
return { record, token: await sealSession(record) };
```

Server-internal record adds raw `apiKey`. Public view strips it.

🔎 Server record: `auth-session-service.ts:24-36`; public schema: `auth.schema.ts:42-49`.

Sealing = derive AES-256 key from `SESSION_SECRET`, encrypt JSON, prepend random IV.

🔎 `src/server/services/auth/auth-session-service.ts:42-48,66-78`

```ts
const key = await getSessionKey(secret); // SHA-256(secret) -> AES-GCM key
const iv = crypto.getRandomValues(new Uint8Array(12));
const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
combined = iv (12 bytes) || ciphertext
token = base64url(combined)
```

Token is opaque ciphertext. Test asserts raw key absent from token + cookies.

🔎 `src/server/services/auth/pkce-service.test.ts:84-97`

Then callback response does three things at once.

🔎 `src/server/services/auth/pkce-service.ts:147-156`

```ts
const { token } = await createSession({ apiKey: exchange.key, userId: exchange.userId });
const returnTo = sanitizeReturnTo(cookies.get(RETURN_TO_COOKIE));
return redirectWithCookies(returnTo, [
  ...pkceClearCookies(secure), // verifier + state + return_to -> Max-Age=0
  serializeCookie(SESSION_COOKIE, token, SESSION_MAX_AGE_SECONDS, secure),
]);
```

| Cookie | Value | Max-Age |
|---|---|---|
| `rmc_session` | sealed token (IV‖ciphertext, base64url) | 604800s = 7 days |
| `rmc_pkce_verifier` | cleared | 0 |
| `rmc_pkce_state` | cleared | 0 |
| `rmc_return_to` | cleared | 0 |

Maya: `302 Location: /dashboard`, browser stores `rmc_session`.

⚖️ Trade-off, stateless chosen over server store: survives restarts/reloads.

Cost: no server-side revocation. Rotating `SESSION_SECRET` kills all sessions at once.

🔎 `auth-session-service.ts:7-13`; secret config: `src/server/config/server-config.ts:10-18`.

🛑 **Good place to pause.** Where we are: Maya authenticated. Session lives entirely in her cookie.

Self-check: where is session stored server-side?

<details><summary>Answer</summary>Nowhere. Cookie value *is* encrypted session. No DB row, no memory map.</details>

### Step 7 of 7: Cookie becomes "user session" on later requests (~1.5 min)

✅ Steps 1-6 done · ▶️ Step 7 of 7 · ⬜ done

Last step: browser holds `rmc_session`. Now: every later request unseals it.

Browser sends `Cookie: rmc_session=<token>` automatically (`Path=/`, `HttpOnly`).

Two consumers, two trust levels. Same cookie, different views.

**Consumer A — client-facing state** (`isAuthenticated`, `userId` only):

🔎 `src/server/transports/web/auth-functions.ts:10-15` → `auth-session-service.ts:171-181`

```ts
// getAuthStateFn (server function, callable from client code)
return authStateSchema.parse(await getAuthState(getCookie(SESSION_COOKIE)));
// getAuthState: getSession(token) -> { isAuthenticated, userId }
```

📱 **Frontend impact:** client learns *logged in as user-1*, never key. JS reads nothing directly; it calls server function.

**Consumer B — server-only auth context** (`userId` + raw `apiKey`):

🔎 `src/server/middleware/request-auth.ts:24-42`

```ts
const record = await getSession(token);
return record ? { userId: record.userId, apiKey: record.apiKey } : undefined;
// missing/expired -> throw 401 { unauthenticated }
```

Used by protected transports: analyze, CV parse, model list.

🔎 e.g. `src/server/transports/web/analyze.ts:50`, `cv-parse.ts:39`, `model-list.ts:36`.

Unsealing (`getSession`) fails soft to `undefined` on: missing, tampered, wrong secret, malformed, expired.

🔎 `src/server/services/auth/auth-session-service.ts:148-169`

Expiry checked twice, belt-and-braces: cookie `Max-Age` 7d + record `expiresAt` ≤ now.

**Sign-out = delete cookie.** No server record to delete.

🔎 `src/server/transports/web/auth-functions.ts:17-25`

⚠️ **Gotcha:** copied token stays valid until expiry or secret rotation. Comment admits this.

🔎 `auth-functions.ts:21-22`

## 🔁 Putting It Together

Replay Maya's sign-in, compressed:

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as App server (pkce-service)
    participant O as OpenRouter
    B->>S: GET /api/auth/login?returnTo=/dashboard
    S->>B: 302 openrouter.ai/auth?code_challenge=S256<br/>Set-Cookie: verifier+state+return_to (10m)
    B->>O: consent
    O->>S: GET /api/auth/callback?code=abc123&state=...
    S->>O: exchange code + codeVerifier
    O-->>S: { key, userId: user-1 }
    S->>B: 302 /dashboard<br/>Set-Cookie: rmc_session=sealed (7d), clear PKCE
    B->>S: later requests + Cookie: rmc_session=...
    S-->>B: unseal -> apiKey server-side / auth state client-side
```

**Read it like this:** single round trip out, single sealed cookie back.

Three-line recap:

- PKCE cookies are disposable scaffolding (10 min, then cleared).
- `rmc_session` is the building: encrypted record, 7 days, `HttpOnly`.
- Server re-derives identity + key from cookie on every request. No store.

## ⚠️ What Breaks

- **Verifier cookie lost/expired (10 min):** callback → `missing_verifier`, back to `/?auth_error=...`, retry click.
- **User denies consent:** `?error=...` → `denied`, PKCE cookies cleared, no session.
- **Exchange throws:** `exchange_failed`, no session cookie. Test-proven.
- **Double-click / two tabs:** second `startPkceFlow` overwrites verifier. First flow's code now mismatches.
- **Tampered / wrong-secret / expired token:** `getSession` → `undefined` → client sees `isAuthenticated:false`, APIs `401 unauthenticated`.
- **`SESSION_SECRET` rotated:** every outstanding cookie invalid instantly. All users sign in again.
- **`SameSite=Strict` "fix":** would silently break cross-site callback return. Don't.

## ✅ TL;DR + Next Action

- Sign-in is server-orchestrated redirect dance; client JS touches none of it.
- Verifier/state/`returnTo`: `HttpOnly`, `SameSite=Lax`, 10-min throwaway cookies.
- Exchange yields server-only API key. Key sealed, never plaintext in cookie.
- `rmc_session`: AES-GCM ciphertext, 7-day `HttpOnly` cookie. Stateless — restart-safe, revocation-free.
- Later requests unseal twice for two audiences: public auth state vs server-only `apiKey`.

👉 Next action: open `src/server/services/auth/pkce-service.ts`, read lines 81-157 top to bottom.

## 🧪 Tiny Exercise (<5 min)

Run auth tests, watch cookie assertions:

```bash
npm test -- src/server/services/auth
```

🔎 Look in `pkce-service.test.ts:68-98`: token must not contain `sk-or-secret-key`, PKCE cookie must show `Max-Age=0`.

## ❓ Open Questions

- SDK internals opaque here: exact authorization URL param names produced by `createAuthorizationUrl` (`pkce-service.ts:91-96`) live in `@openrouter/sdk`, not this repo.
- Redirect URI must be registered in OpenRouter dashboard outside code. Repo only builds callback URL.
- `toPublicSession` (`auth-session-service.ts:189-197`) defined but no production caller found — only `getAuthState` feeds client state today.
