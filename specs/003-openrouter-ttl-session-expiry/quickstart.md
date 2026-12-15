# Quickstart: OpenRouter TTL Session Expiry — Validation

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Date**: 2026-12-15

## Prerequisites

- Node.js ≥26, npm (repo standard). Dependencies already installed (`npm ci`).
- No new dependencies, env vars, or services for this feature.
- Dev server: `npm run dev` (port 3000).
- Real OpenRouter account + a key for manual scenarios; automated scenarios
  mock OpenRouter (no network, Constitution VIII).

## Automated validation

```bash
npm test            # full Vitest suite (colocated units)
npm run typecheck   # tsc --noEmit, zero errors
npm run lint        # oxlint src
npm run format:check
npm run build
```

Targeted suites expected to cover this feature (names per existing colocated
convention; implementation tasks finalize):

| Suite | Covers |
| ----- | ------ |
| `auth-session-service.test.ts` | Null-expiry session never time-expires; TTL session invalid at/after instant; cookie Max-Age derivation (TTL remaining vs 400-day container); old string-expiry records still parse |
| `pkce-service.test.ts` | Callback outcomes: future TTL → session+cookie; null expiry → unbounded session; elapsed expiry → no session; key-info auth/unavailable → fail-closed redirect, no session |
| `key-info` (lib) tests | 401 → `auth_error`; network/5xx → `unavailable`; success → only `expiresAt` retained (ISO string or null) |
| `model-list.test.ts` | valid → 200; auth_error → 401 `session_expired` + session-cookie clearing header; unavailable → 200 served; catalogue failure → 502 `catalog_unavailable` (unchanged) |
| `analyze.test.ts` (transport) | Pre-check auth_error → 401 `session_expired` + clear-cookie, run never starts; valid/unavailable → stream proceeds; existing preflight errors unchanged |
| `analysis-service.test.ts` | Classifier: 401/unauthorized haystack → `session_expired`; validation/rate/truncated/upstream mapping unchanged |
| Client/container tests | `session_expired` code → sign-out + navigate `/?auth_error=session_expired`; landing renders expiry alert; plain 401 → `/` (unchanged) |

## Manual validation (real OpenRouter sign-in)

1. **Persistent across restart (SC-001/SC-004)**: Sign in via landing →
   land on protected page. Close browser completely, reopen, visit `/app`
   directly → protected page loads with no sign-in prompt.
2. **No fixed 7-day cutoff**: The session from step 1 remains valid past
   where a fixed app duration would have ended it, as long as OpenRouter
   still accepts the key (verify by continued access; unit tests prove the
   null-expiry record path deterministically).
3. **Forced logout on auth error (SC-003/SC-006)**: While signed in, revoke
   or delete the app's key in the OpenRouter dashboard (keys created via the
   app's OAuth flow appear under your account). Reload `/app` (triggers the
   model fetch) → redirected to landing showing "Your session has ended.
   Please sign in with OpenRouter again." with a working connect button;
   reconnecting succeeds.
3b. **Forced logout via analysis (clarification Q3=B)**: Sign in, load
   `/app` (models fetched fine), then revoke the key in the dashboard
   *without reloading*. Start an analysis run → run ends with no result,
   redirected to landing with the same "Your session has ended..." notice;
   reconnecting succeeds. (Automated transport/classifier tests cover the
   pre-check and stream-chunk layers deterministically.)
4. **Non-auth failure does not logout (SC-006)**: With devtools/network
   throttling or offline mode toggled after page load, trigger a model-list
   refetch (toggle strict/non-strict) → inline retryable model error, still
   signed in afterwards (refresh page once network restored → protected
   page loads without sign-in).
5. **Manual sign-out still immediate (FR-005)**: Sign out → landing prompt;
   browser back/refresh on `/app` → signed out.
6. **Secret hygiene (SC-005)**: Inspect landing/protected page URLs, browser
   storage, and server/dev logs across the above → no API key or key-info
   payload anywhere; cookie is HttpOnly.

## Scenario → criteria map

| Scenario | Criteria |
| -------- | -------- |
| Automated session/callback suites | SC-001, SC-002, SC-004, FR-008 |
| Automated model-list suite | SC-002, SC-003, SC-006 |
| Manual 1–2 | SC-001, SC-004 |
| Manual 3, 3b | SC-003, SC-006 (auth branch, both calls) |
| Manual 4 | SC-006 (non-auth branch) |
| Manual 5–6 | FR-005, SC-005 |
