# Research: OpenRouter TTL Session Expiry

**Feature**: [spec.md](./spec.md) | **Date**: 2026-12-15

Codebase/SDK evidence gathered read-only from: `src/server/services/auth/*`,
`src/server/lib/openrouter/*`, `src/server/transports/web/model-list.ts`,
`src/client/api/cvAnalysisApi.ts`, `src/shared/contracts/auth/auth.schema.ts`,
and the pinned `@openrouter/sdk` 1.5.232 type definitions in `node_modules`.

## 1. Source of the OpenRouter TTL

- **Decision**: Learn the credential lifetime from the SDK current-key metadata
  call (`client.apiKeys.getCurrentKeyMetadata()`), whose data carries
  `expiresAt?: Date | null` — "ISO 8601 UTC timestamp when the API key expires,
  or null if no expiration" (SDK `models/operations/getcurrentkey.d.ts:107-109`).
  Normalize to `{ expiresAt: string | null }` (ISO string or null) at the
  `server/lib/openrouter` boundary via a shared Zod schema.
- **Rationale**: The token-exchange response contains no lifetime. The pinned
  SDK types its response as exactly `{ key: string; userId: string | null }`
  (`esm/models/operations/exchangeauthcodeforapikey.d.ts:76-85`); there is no
  `expires_in` and no refresh token. Today's exchange schema mirrors that
  (`src/shared/contracts/auth/auth.schema.ts:12-16`). The current-key call is
  the only SDK surface reporting key expiry.
- **Alternatives considered**:
  - Raw-parse the exchange HTTP response for undocumented `expires_in` —
    rejected: no evidence the field exists; the SDK inbound schema defines the
    wire contract and would strip anything else. The `expires_in`/
    `refresh_token` rows in `specs/001-.../contracts/openrouter-token-exchange-response.md`
    were speculative and must be corrected by implementation tasks.
  - Derive TTL from key creation responses (`apiKeys.create`) — rejected: the
    OAuth flow issues the key; create-key is a management-key operation, not
    in this flow.

## 2. When the lifetime is learned; sign-in failure modes

- **Decision**: Immediately after the code exchange in the PKCE callback,
  fetch current-key info with the freshly issued key (per-call SDK client
  carrying that key, mirror of `text-adapter.ts` pattern).
  - `expiresAt` present and in the future → session expiry = that instant (FR-008 boundary).
  - `expiresAt` null/absent → unbounded session, no expiry instant (FR-001).
  - `expiresAt` already elapsed → no session established; recoverable redirect error (FR-008).
  - Auth error or unavailable from the key-info call → fail sign-in closed:
    redirect to landing with the existing `exchange_failed` outcome, retryable (FR-008 spirit).
- **Rationale**: Cookie `Max-Age` must be written at sign-in, so the lifetime
  must be known then. Failing closed on an unlearnable lifetime prevents
  silently creating a session that outlives an unknown real TTL (violates
  spec FR-002). A just-minted key failing its own metadata call with an auth
  error is treated identically — the exchange outcome is unusable.
- **Alternatives considered**:
  - Learn lazily at first model-list fetch and rewrite the cookie — rejected:
    first-load cookie would carry a guessed duration; extra rewrite paths on
    a GET response; complexity with no benefit.
  - Degrade to unbounded session when key-info is unavailable at sign-in —
    rejected: unknown TTL may be short; session could outlive the credential.

## 3. Detecting auth errors during the free-model fetch (FR-010)

- **Decision**: Couple a credential check to the existing `GET /api/models`
  request: before serving the catalogue, validate the session credential via
  the same current-key metadata call (per-call keyed client). Verdicts:
  - `valid` → serve catalogue (existing flow, 5-minute catalogue cache unchanged).
  - `auth_error` (HTTP 401 from OpenRouter; SDK throws
    `UnauthorizedResponseError`, `OpenRouterError.statusCode === 401`) →
    force logout: respond 401 `session_expired`, clear the session cookie.
  - `unavailable` (network, 5xx, timeout, other) → do NOT log out; serve the
    catalogue; log metadata only (event + verdict, never the key).
  Classification lives in `server/lib/openrouter/key-info.ts`; the
  valid/auth_error/unavailable decision for a session lives in
  `server/services/auth/`; the web transport only maps verdict → HTTP response
  and cookie clearing.
- **Rationale**: Today's catalogue fetch cannot produce an auth error: it is
  keyless and public (`getOpenRouterClient(origin)` with no `apiKey`,
  `client.models.list(...)`, globally cached 5 minutes —
  `src/server/lib/openrouter/model-catalog.ts:28-34`, `client.ts:12-21`).
  Passing the user key to the public models endpoint is unreliable: a public
  endpoint may ignore an invalid/absent credential and still return 200, so
  no auth failure would surface. The current-key endpoint, by contrast,
  requires a valid key and deterministically 401s on a rejected one (SDK func
  matches `M.jsonErr(401, UnauthorizedResponseError)`). Coupling the check to
  the model-list request implements the spec/user rule ("while the session is
  in motion, free models are fetched; auth error there → force logout")
  without changing catalogue semantics or cache behavior.
- **Alternatives considered**:
  - Pass `apiKey` into the SDK client used for `models.list` and classify its
    errors — rejected: public endpoint; invalid key plausibly still 200 →
    forced logout never triggers. Also poisons the shared catalogue cache
    with per-user clients.
  - Detect auth errors on analyze/chat calls instead — rejected as the
    *sole* mechanism (see §8): chat errors surface asynchronously as stream
    `RUN_ERROR` chunks classified by fragile substring matching
    (`classifyAnalysisError`), and response headers are already sent by then,
    so the server cannot clear the cookie. Superseded by §8 added during
    clarification (user Q3 = B: any credential-bearing auth rejection forces
    logout).
  - Cache the credential verdict briefly per key hash — rejected: a cached
    `valid` delays forced logout after revocation; adds state to a stateless
    sealed-session design for one cheap GET per model-list request.

## 4. Session record and cookie lifetime

- **Decision**: `expiresAt` becomes nullable everywhere it appears
  (server record schema, public `userSessionSchema`). `getSession` treats
  `null` as never-expires, otherwise compares instants as today. Cookie
  `Max-Age` at sign-in = seconds remaining until `expiresAt` when present;
  when absent, a long container bound (`SESSION_CONTAINER_MAX_AGE_SECONDS`,
  400 days). Previous fixed-duration constant is removed as a validity rule.
- **Rationale**: Browsers delete session cookies without `Max-Age` at close,
  which would break persistence for unbounded sessions; a persistent cookie
  needs some bound. 400 days is the de-facto browser cap for persistent
  cookies, so it is the largest container a browser will honor; the record
  itself carries no expiry, keeping FR-001 semantics ("no fixed expiry from
  sign-in") while the container is as long-lived as the platform allows.
  Honest limitation: past ~400 days the browser drops the cookie and the
  user signs in again — a platform ceiling, not an app rule; likewise a TTL
  longer than ~400 days would be cookie-capped. Expected provider TTLs are
  far below this.
- **Alternatives considered**:
  - Omit `Max-Age` for unbounded sessions — rejected: dies at browser close,
    breaking cross-restart persistence (FR-002).
  - Retain previous 7-day cookie bound for unbounded sessions — rejected:
    reintroduces the fixed fallback the user explicitly replaced (spec FR-001).
  - Server-side session store — rejected: current sealed-cookie design is
    stateless and survives restarts; a store is unjustified scope (IX).

## 5. Forced-logout signaling to the client

- **Decision**: On auth-error verdict, the model-list transport responds
  `401` with the shared cv-analysis error body for a new code
  `session_expired` ("Your session has ended. Please sign in with OpenRouter
  again.") and a `Set-Cookie` clearing the session cookie. Client:
  `CvAnalysisApiError.code === "session_expired"` in the AnalyzeCv container
  navigates to `/?auth_error=session_expired` (existing 401 navigation gains
  the search param), enabled by adding `session_expired` to the shared
  `AuthError` enum (landing search validation picks it up automatically) and a
  matching Landing alert message (same wording). Server-side cookie clearing
  is authoritative; the client does not call sign-out.
- **Rationale**: Reuses every existing path: `errorBody(code)` exemplars
  (`analysis.schema.ts:133-162`), typed client error with `status`+`code`
  (`cvAnalysisApi.ts:13-22`), container 401→landing navigation
  (`AnalyzeCv.tsx:149-152`), landing `auth_error` alert
  (`Landing.tsx:29-33`). One wording covers both expiry and credential
  rejection, per spec FR-004. Plain `unauthenticated` (no/expired session at
  the auth gate) keeps current behavior with no expiry notice.
- **Alternatives considered**:
  - Reuse existing `unauthenticated` code — rejected: client could not
    distinguish forced logout (show expiry notice) from plain signed-out;
    spec FR-004 requires the expiry explanation.
  - Client calls `signOutFn` then navigates — rejected: server already
    cleared the cookie in the 401 response; extra round-trip, dual authority.

## 6. Scope boundaries confirmed by research

- **Decision**: No refresh-token handling anywhere (spec FR-007, user: Q2 not
  contextual). Exchange response has none (see §1). No new dependencies.
  Cv-parse transport unchanged (it makes no OpenRouter call — local
  extraction only, verified: no OpenRouter/apiKey references in
  `cv-parse.ts`/`cv-parse-service.ts`). Analyze transport/service change per
  §8 (clarification Q3 = B supersedes the original model-fetch-only scope).
  Existing already-issued sessions
  (7-day records) remain valid under their stored expiry — the nullable
  schema accepts both old (string) and new (string|null) records; no
  migration or forced re-authentication.
- **Rationale**: Smallest slice satisfying FR-001–FR-010 (Constitution IX).
  Backward-compatible schema widening avoids invalidating live sessions.

## 7. Testing approach

- **Decision**: Colocated Vitest units with the key-info call injected/mocked
  (existing deps-injection patterns in `pkce-service.ts` `PkceDeps` and
  `model-list.ts` `ModelListDeps`): session service (null-expiry validity,
  TTL expiry, cookie max-age derivation), callback (TTL/absent/elapsed/
  unavailable outcomes), model-list transport (valid→200, auth_error→401
  `session_expired` + clear-cookie header, unavailable→200 served,
  catalogue failure→502 unchanged), key-info classification (401→auth_error,
  5xx/network→unavailable) with a fake client, container/landing message
  wiring where existing test harnesses allow. Manual validation per
  `quickstart.md` (real sign-in, browser restart, dashboard key revocation).
  Analyze-path additions per §8: transport pre-check verdicts, classifier
  auth branch, container `session_expired` handling.
- **Rationale**: Constitution VIII — no network in tests, LLM/auth mocked;
  acceptance criteria SC-001–SC-006 each map to a named test or manual step.

## 8. Forced logout on analysis auth rejection (clarification Q3 = B)

- **Decision**: Two layers, mirroring §3's verdict mechanism.
  1. **Pre-call check (primary)**: In the analyze transport, after auth+CSRF
     and before `streamAnalysis`, run the same credential verdict
     (`server/services/auth/`, §3). `auth_error` → `401 session_expired`
     JSON + session-cookie clearing header; the run never starts.
     `valid`/`unavailable` → proceed exactly as today.
  2. **Stream classification (defense in depth)**: Extend
     `classifyAnalysisError` (`analysis-service.ts:110-139`) with an auth
     branch — haystack contains `401`, `unauthorized`, or `invalid api key`
     (checked after validation/rate/truncated, before the `upstream_error`
     fallback) — yielding new kind `session_expired`, annotated onto the
     `RUN_ERROR` chunk with the shared exemplar. The AnalyzeCv container
     maps code `session_expired` (before its existing 401→`unauthenticated`
     branch, `AnalyzeCv.tsx:73`) to: call client sign-out
     (`client/api/authApi.ts` → `signOutFn`, clearing the cookie since
     response headers are already sent mid-stream), then navigate to
     `/?auth_error=session_expired`. The run ends with no result.
- **Rationale**: Auth rejection by OpenRouter happens when the chat request
  is accepted, i.e. at stream establishment — the pre-call check catches the
  deterministic case (key revoked before the run) with headers still
  available to clear the cookie server-side, exactly like model-list. The
  classifier layer covers the residual race (revocation/unavailability
  between pre-check and upstream acceptance, or pre-check `unavailable`
  followed by upstream 401): the server annotates `session_expired`, and
  the client performs the cookie clear it can still perform. Evidence:
  analyze transport preflight errors already return JSON before streaming
  (`analyze.ts:84-95`); stream errors arrive as `RUN_ERROR` chunks rewritten
  by `annotateErrorChunk` (`analysis-service.ts:141-147`); container already
  maps `401` haystack → `unauthenticated` → navigate `/`
  (`AnalyzeCv.tsx:73,178-182`), so a distinct `session_expired` code must be
  matched first.
- **Alternatives considered**:
  - Stream classification only (no pre-check) — rejected: substring
    classification of adapter errors is fragile as the sole trigger, and
    mid-stream the server cannot clear the cookie; every forced logout
    would depend on client sign-out succeeding.
  - Pre-check only — rejected: leaves the race where the pre-check is
    `unavailable`/passes but the chat call itself is auth-rejected; spec
    FR-010 ("any such call fails with an auth error → force logout") would
    be unmet in that window.
  - Also classifying cv-parse 401s as forced logout — rejected: parse makes
    no OpenRouter call; its 401 is the session gate rejecting an
    expired/absent session, which keeps today's plain navigate-to-landing
    handling (`AnalyzeCv.tsx:197-200`). Spec Assumptions record this.
