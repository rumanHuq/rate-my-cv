# Simplified PKCE: Maya Signs In With OpenRouter
⏱ ~8 min · 🎯 Level: senior frontend → full-stack

> **TL;DR:** Our server invents a secret, sends only its fingerprint to OpenRouter, and keeps the secret in a short-lived cookie.
> OpenRouter returns a code. Our server trades code + secret for Maya's API key, then seals that key in her session cookie.

## 🎯 The Goal

Trace one sign-in, start to finish.

By the end: you can explain every redirect, cookie, and check.

## 🗺 The Big Picture

One browser redirect out. One redirect back. One server-only trade in between.

```mermaid
flowchart LR
    A["Maya clicks Connect"] --> B["Our server<br/>GET /api/auth/login"]
    B --> C["OpenRouter<br/>approve in browser"]
    C --> D["Our server<br/>GET /api/auth/callback"]
    D --> E["Trade code + verifier<br/>for API key"]
    E --> F["Maya lands on /app"]
    style B fill:#ffd966,stroke:#333
```

**Read it like this:** browser does the visible travel. Server does the secret work.

🧠 **Key idea:** PKCE = Proof Key for Code Exchange. A one-time secret proves the app starting login is the app finishing it.

Think of the verifier as a password kept at home.

Think of the challenge as its fingerprint, shown to OpenRouter.

## 🎬 Meet the Running Example

Maya is on the landing page at `http://localhost:3000/`.

She clicks **Connect with OpenRouter**, wants to land on `/app`.

Her eventual code is `abc123`. Her `userId` is `user-1`.

Those exact values come from `src/server/services/auth/pkce-service.test.ts:66-78`.

## The Story

### Step 1 of 7: The click is just a link (~1 min)

✅ Start · ▶️ Step 1 of 7 · ⬜ 2-7 ahead

**Takeaway: no fetch, no token in JavaScript.**

The button is a plain anchor to `/api/auth/login?returnTo=%2Fapp`.

That full-page navigation is required. Maya must leave for OpenRouter.

🔎 `src/client/components/auth/ConnectWithOpenRouter/ConnectWithOpenRouter.tsx:9-16`

📱 **Frontend impact:** browser reloads are expected here. No SPA state survives the trip.

### Step 2 of 7: Our server invents a secret pair (~1 min)

✅ Step 1 done · ▶️ Step 2 of 7 · ⬜ 3-7 ahead

**Takeaway: verifier stays secret. Challenge is public.**

`startPkceFlow` asks the OpenRouter SDK for a SHA-256 pair.

```ts
const { codeChallenge, codeVerifier } = await createChallenge();
const state = crypto.randomUUID();
```

🔎 `src/server/services/auth/pkce-service.ts:81-99`

🧠 S256 means: `challenge = base64url(SHA256(verifier))`.

The server also invents `state`, a random CSRF tag for this one flow.

⚖️ **Trade-off:** SDK generates the pair, so we trust its encoding. Cost: SDK internals live outside this repo.

🛑 **Good place to pause.** Where we are: Maya's browser hit our server. Nothing sent to OpenRouter yet.

**Self-check:** What must Maya's browser never send to OpenRouter?

<details><summary>Answer</summary>
The `codeVerifier`. Only its SHA-256 fingerprint, the challenge, goes along.
</details>

### Step 3 of 7: Server redirects Maya away, keeps receipts (~1 min)

✅ Steps 1-2 done · ▶️ Step 3 of 7 · ⬜ 4-7 ahead

**Takeaway: one 302, three short-lived cookies.**

Server builds `callbackUrl` with `state`, then asks SDK for the authorization URL.

It redirects Maya to OpenRouter with that URL.

At the same time, it sets three `HttpOnly` cookies, valid 600 seconds:

| Cookie | Value | Job |
|---|---|---|
| `rmc_pkce_verifier` | secret verifier | proof at exchange time |
| `rmc_pkce_state` | random `state` | binds callback to this flow |
| `rmc_return_to` | `/app` | where Maya lands after |

🔎 `src/server/services/auth/pkce-service.ts:98-113`, `src/server/services/auth/auth-session-service.ts:16-22`

⚠️ **Gotcha:** `SameSite=Lax`, not `Strict`.

Strict would drop the cookie on the cross-site return from OpenRouter.

🔎 `src/server/services/auth/auth-session-service.ts:80-97`

⚖️ **Trade-off:** cookies beat a server-side store here. No store needed. Cost: a second click overwrites the first verifier.

### Step 4 of 7: OpenRouter approves, redirects Maya back (~1 min)

✅ Steps 1-3 done · ▶️ Step 4 of 7 · ⬜ 5-7 ahead

**Takeaway: Maya returns with a short-lived `code`, not the API key.**

Last step: Maya left for OpenRouter. Now: she approves there.

OpenRouter redirects her browser to our callback:

```text
GET /api/auth/callback?code=abc123&state=<uuid>
```

If she denies access, the callback gets `?error=access_denied` instead.

🔎 `src/server/services/auth/pkce-service.ts:20-30`

The thin route only forwards the request. No logic lives there.

🔎 `src/routes/api/auth/callback.ts:5-11`, `src/server/transports/web/auth-callback.ts:4-7`

### Step 5 of 7: Callback checks receipts before trading (~1 min)

✅ Steps 1-4 done · ▶️ Step 5 of 7 · ⬜ 6-7 ahead

**Takeaway: validate first. Exchange second.**

`handleCallback` parses the query with Zod, then checks in order:

| Check | Failure redirect |
|---|---|
| schema invalid | `/?auth_error=invalid` |
| `error` present | `/?auth_error=denied` |
| no `code` | `/?auth_error=invalid` |
| no verifier cookie | `/?auth_error=missing_verifier` |
| `state` mismatch | `/?auth_error=state_mismatch` |

🔎 `src/server/services/auth/pkce-service.ts:117-138`, `src/shared/contracts/auth/auth.schema.ts:4-8`

⚠️ **Gotcha:** state is checked only when both values exist.

The verifier cookie stays the primary binding for the flow.

🔎 `src/server/services/auth/pkce-service.ts:133-138`

🛑 **Good place to pause.** Where we are: Maya is back, receipts checked. No API key yet.

**Self-check:** Why reject a callback with a valid-looking `code` but no verifier cookie?

<details><summary>Answer</summary>
Without the verifier, our server cannot prove this flow started here. Exchange would fail anyway.
</details>

### Step 6 of 7: Code + verifier trade for the API key (~1 min)

✅ Steps 1-5 done · ▶️ Step 6 of 7 · ⬜ 7 ahead

**Takeaway: this trade happens server-to-server only.**

The SDK call sends the pair OpenRouter can finally verify:

```ts
client.oAuth.exchangeAuthCodeForAPIKey({
  requestBody: { code, codeVerifier, codeChallengeMethod: "S256" },
});
```

OpenRouter hashes the verifier, compares it with the stored challenge, and returns `{ key, userId }`.

Our Zod schema validates that response before we trust it.

🔎 `src/server/services/auth/pkce-service.ts:50-60`, `src/shared/contracts/auth/auth.schema.ts:11-16`

📱 **Frontend impact:** Maya sees one redirect pause. The key never enters browser JavaScript.

🧠 Analogy: this is React Query `invalidateQueries` discipline for secrets. The sensitive value stays where only trusted code can read it.

### Step 7 of 7: Seal the key, shred receipts, land Maya (~1 min)

✅ Steps 1-6 done · ▶️ Step 7 of 7 · ⬜ Done

**Takeaway: session cookie in, PKCE cookies out.**

Server creates a session from `exchange.key` and `exchange.userId`.

That record is AES-GCM encrypted into the `rmc_session` cookie. Valid 7 days.

```ts
const { token } = await createSession({ apiKey: exchange.key, userId: exchange.userId });
```

🔎 `src/server/services/auth/pkce-service.ts:147-156`, `src/server/services/auth/auth-session-service.ts:127-141`

Same response clears all three PKCE cookies with `Max-Age=0`.

Then it redirects Maya to her sanitized `returnTo`, here `/app`.

🔎 `src/server/services/auth/pkce-service.ts:68-74,151-156`

⚖️ **Trade-off:** sealed cookie beats a session store. Restarts do not log Maya out. Cost: no per-session server revocation.

Only internal paths survive `returnTo`. `//evil.com` falls back to `/app`.

🔎 `src/server/utils/sanitize-return-to.ts:3-12`

🛑 **Good place to pause.** Where we are: Maya is signed in. PKCE receipts are gone.

**Self-check:** Where is the raw API key at the end?

<details><summary>Answer</summary>
Inside the encrypted `rmc_session` cookie, readable only server-side. Tests assert it never appears in the redirect or plaintext cookies.
</details>

<details><summary>🧭 Side quest: simplified PKCE without the SDK (skip safely)</summary>

The SDK hides three lines. Conceptually, they are always these three:

```ts
const verifier = randomString();                       // secret, kept by us
const challenge = base64url(sha256(verifier));         // public fingerprint
const { key } = await exchange(code, verifier);        // server proves pair match
```

This repo does not hand-roll them.

🔎 `src/server/services/auth/pkce-service.ts:88-96`

</details>

## 🔁 Putting It Together

Replay Maya's trip in order:

```mermaid
sequenceDiagram
    participant M as Maya browser
    participant S as Our server
    participant O as OpenRouter
    M->>S: GET /api/auth/login?returnTo=/app
    S->>S: make verifier + challenge + state
    S-->>M: 302 to OpenRouter + 3 cookies
    M->>O: approve sign-in
    O-->>M: 302 /api/auth/callback?code=abc123
    M->>S: GET callback with cookies
    S->>O: exchange code + verifier
    O-->>S: { key, userId: user-1 }
    S-->>M: 302 /app + sealed session cookie
```

**Read it like this:** challenge travels out, code travels back, key never travels to the browser.

## ⚠️ What Breaks

| Failure | Maya sees | Why |
|---|---|---|
| Denied on OpenRouter | `/?auth_error=denied` | `error` param in callback |
| Missing/expired verifier | `/?auth_error=missing_verifier` | cookie gone, or 600s elapsed |
| State mismatch | `/?auth_error=state_mismatch` | only when both states exist |
| Bad or expired code | `/?auth_error=exchange_failed` | SDK exchange throws |
| Double-click / two tabs | first flow fails | second initiation overwrites verifier |
| Hostile `returnTo` | lands on `/app` | `//`, backslash, and long values rejected |

All failures clear the PKCE cookies. None create a session.

🔎 `src/server/services/auth/pkce-service.ts:62-78,140-145`

## ✅ TL;DR + Next Action

- Verifier is the secret. Challenge is its public SHA-256 fingerprint.
- `HttpOnly`, `Lax`, 600-second cookies carry verifier, state, and `returnTo`.
- Callback validates code, verifier, and state before any exchange.
- Exchange is server-to-server. API key lands only in the sealed session cookie.
- Every failure redirects to `/?auth_error=...` and clears PKCE cookies.

👉 Next: open `src/server/services/auth/pkce-service.ts:81` and read `startPkceFlow` top to bottom.

## 🧪 Tiny Exercise (<5 min)

Run the PKCE tests, then find the assertion that the raw key never leaks:

```bash
npm test -- src/server/services/auth/pkce-service.test.ts
```

🔎 Look in `pkce-service.test.ts:93-97` for the `sk-or-secret-key` checks.

## ❓ Open Questions

- SDK internals for `createSHA256CodeChallenge()` are not in this repo. Its output shape is visible in `pkce-service.ts:88`.
- Whether OpenRouter always preserves the `state` query param is provider behavior. Code handles both cases at `pkce-service.ts:133-138`.
- The live authorization URL is built inside the SDK. The test stub at `pkce-service.test.ts:10-16` shows the expected params, not the wire format.
