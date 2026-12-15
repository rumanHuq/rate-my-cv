# Implementation Plan: OpenRouter TTL Session Expiry

**Branch**: `003-openrouter-ttl-session-expiry` | **Date**: 2026-12-15 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/003-openrouter-ttl-session-expiry/spec.md`

## Summary

Make the 001 OpenRouter PKCE session persistent with lifetime governed by
OpenRouter, not an app-fixed duration. Today the sealed session always
expires after a fixed 7 days (`SESSION_MAX_AGE_SECONDS`,
`src/server/services/auth/auth-session-service.ts:21`) and the sign-in
exchange captures no lifetime (`src/shared/contracts/auth/auth.schema.ts:12-16`).
After this feature: at sign-in the app reads the issued key's provider
expiry (`expiresAt`, via the SDK current-key call — the exchange response
itself carries no TTL or refresh token, research.md §1) and stores it as the
session expiry; sessions with no provider expiry are unbounded. While a
session is active, the free-model fetch validates the credential against
OpenRouter (the catalogue fetch itself is public/keyless today, so the check
is coupled to the model-list request, research.md §3): an auth error forces
logout (cookie cleared, `401 session_expired`, landing notice), any other
failure leaves the session untouched. Per clarification Q3=B, the same rule
covers analysis: a pre-call credential check in the analyze transport plus
an auth branch in the stream error classifier force logout on any
auth-rejected credential-bearing call (research.md §8). No refresh/renewal
(spec FR-007).

Technical approach (see `research.md` for decisions and alternatives): a new
`server/lib/openrouter/key-info.ts` constructs a per-call keyed SDK client
(mirror of `text-adapter.ts`), normalizes `{ expiresAt: string | null }`, and
classifies outcomes (`valid` / `auth_error` / `unavailable`). The callback in
`pkce-service.ts` fails closed when the lifetime cannot be learned or is
already elapsed. `auth-session-service.ts` widens `expiresAt` to nullable and
derives cookie `Max-Age` from the record (TTL remaining, else 400-day
container bound). The model-list transport maps the verdict to HTTP,
clearing the cookie only on `auth_error`. Client wiring reuses the existing
typed API error, 401 navigation, and landing `auth_error` alert.

## Technical Context

**Language/Version**: TypeScript (strict), Node.js ≥26 runtime, npm only
(Constitution XII; `package.json` engines `node >=26`, scripts present:
`test`, `typecheck`, `lint`, `format:check`, `build`)

**Primary Dependencies**: Existing only — `@openrouter/sdk` 1.5.232 as
installed (its `ExchangeAuthCodeForAPIKeyResponse` is `{ key, userId }`;
`GetCurrentKeyData.expiresAt: Date | null` is the lifetime source,
research.md §1), TanStack Start/Router, Mantine, `zod` 4.x. **No new
dependencies.**

**Storage**: None added. Sessions remain stateless sealed cookies (AES-GCM,
`SESSION_SECRET`-keyed); no server-side store (research.md §4).

**Testing**: Vitest via `npm test`, colocated unit tests with OpenRouter
key-info injected/mocked — no network in tests (Constitution VIII); existing
deps-injection patterns (`PkceDeps`, `ModelListDeps`) extended. Plus
`npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`,
and manual validation per `quickstart.md`.

**Target Platform**: Existing long-running Node.js ≥26 TanStack Start server,
single instance (carried assumption; sealed cookies are instance-independent).

**Project Type**: Web application (single project, zone architecture:
`client` / `server` / `shared` under `src/`)

**Performance Goals**: One additional upstream GET (current-key) per
`GET /api/models` request and per analysis run start; catalogue fetch/cache
behavior unchanged. No verdict caching (research.md §3, §8).

**Constraints**: Keys server-side only, never logged/cached/shared between
users (III); wide-only schema change so already-issued sessions keep working
under their stored expiry; exact error exemplars live in shared contracts
(implementation must use verbatim, copy changes require contract updates);
fail-closed sign-in when lifetime is unlearnable/elapsed (FR-008);
non-auth failures must never end a session (FR-010/SC-006).

**Scale/Scope**: Slice touches auth services, one new lib module, the
model-list and analyze transports, the analysis error classifier, two shared
contract files, and two client containers. Cv-parse transport (no OpenRouter
call), catalogue cache, and PKCE initiation unchanged. Refresh/renewal,
cross-device sessions, server session store: out of scope.

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-check after Phase 1 design._

### Pre-design evaluation

| Principle | Gate | Planned compliance |
| --------- | ---- | ------------------ |
| I. Type Safety | PASS | Strict TS; `expiresAt` nullable widening + new `currentKeyInfoSchema`, `AuthError.session_expired`, and `ERROR_MESSAGES.session_expired` all in shared Zod contracts as single source; SDK `Date` normalized to ISO string at the lib boundary; no `any`. |
| II. Structured AI Output | PASS | No LLM calls added or changed; catalogue/analyze shapes untouched. |
| III. Secrets and Credentials | PASS | Key used only server-side: per-call keyed SDK client in `server/lib/openrouter/key-info.ts` (key never stored or cached, mirroring `text-adapter.ts`); only `expiresAt` retained from key-info (usage/budget fields discarded); verdict logs carry event/status only. Env access stays in `server/config`. |
| IV. Privacy | PASS | No CV/JD/content involved; key-info payload beyond `expiresAt` is neither persisted nor logged. |
| V. Reproducible AI Behavior | PASS | No prompts, rubrics, or model selection changed. |
| VI. Code Quality Tooling | PASS | `lint` (oxlint), `format:check` (oxfmt), `typecheck`, `test`, `build` scripts all exist today and gate the change; naming per Article VII enforced in placement below. |
| VII. Project Structure | PASS | Zone rules: lib constructs external clients (`key-info.ts` beside `client.ts`/`text-adapter.ts`/`model-catalog.ts`); verdict business rule in `server/services/auth/` (transport-agnostic plain args); model-list transport stays thin (verdict → HTTP/cookie); shared contracts imported by both sides; client api layer unchanged (`CvAnalysisApiError` already typed). Feature slug `auth` consistent with existing 001 placement. |
| VIII. Testing | PASS | Colocated Vitest units for session service, callback, key-info classification, model-list transport, client navigation/landing message; upstream mocked via existing deps injection; SC-001–SC-006 mapped in `quickstart.md`. |
| IX. Simplicity | PASS | No new deps, no store, no caching layer, no refresh flow; smallest change that makes provider TTL authoritative. Alternatives (lazy learning, verdict cache, server store) rejected in research.md §2–§4. |
| X. Spec-Driven Workflow | PASS | Built from approved spec; all open decisions resolved in research.md before tasks. |
| XI. UI Consistency | PASS | Landing expiry notice reuses existing Mantine `Alert` (`role="alert"`); no new components or styling; accessibility pattern unchanged. |
| XII. Tooling & Runtime | PASS | Node ≥26, npm only; no new dependencies or package-manager references. |

No gate violations. Complexity Tracking therefore has no entries.

### Post-design re-evaluation

Re-checked after Phase 1 design (`data-model.md`, `contracts/`,
`quickstart.md`): all gates remain PASS. Design keeps the lifetime in one
nullable shared field, keeps the key inside `server/lib/openrouter` per-call
construction, keeps services free of HTTP types (verdict union crosses
service→transport as plain data), and introduces no exceptions. Known
non-gate limitation carried in research.md §4: browsers cap persistent
cookies at ~400 days, so an unbounded session's cookie container — not its
record — ends at that platform ceiling. Re-evaluated again after the
clarification session (Q3=B generalized forced logout to analysis):
analyze transport gains only the same thin verdict→response mapping and the
existing service classifier gains one branch — no gate weakened, no new
exceptions (research.md §8).

## Project Structure

### Documentation (this feature)

```text
specs/003-openrouter-ttl-session-expiry/
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 output (/speckit.plan command)
├── data-model.md        # Phase 1 output (/speckit.plan command)
├── quickstart.md        # Phase 1 output (/speckit.plan command)
├── contracts/
│   ├── session-lifetime.md               # Sign-in lifetime/cookie outcomes (FR-001/FR-008)
│   ├── model-list-credential-check.md    # Forced-logout contract for GET /api/models (FR-010)
│   └── analyze-forced-logout.md          # Forced-logout contract for POST /api/analyze (FR-010 as clarified)
└── tasks.md             # Phase 2 output (/speckit.tasks command - NOT created by /speckit.plan)
```

### Source Code (repository root)

```text
src/
├── client/
│   └── containers/
│       ├── auth/Landing/Landing.tsx                 # + session_expired alert message
│       └── cv-analysis/AnalyzeCv/AnalyzeCv.tsx      # session_expired (fetch 401 or stream) → sign-out + /?auth_error=session_expired
├── server/
│   ├── lib/openrouter/
│   │   ├── client.ts          # Existing keyless cached client (unchanged)
│   │   ├── model-catalog.ts   # Existing catalogue fetch/cache (unchanged)
│   │   ├── text-adapter.ts    # Existing per-call keyed adapter (pattern source)
│   │   └── key-info.ts        # NEW: per-call keyed client, {expiresAt} normalize + verdict classification (research §1/§3)
│   ├── services/auth/
│   │   ├── auth-session-service.ts  # expiresAt nullable; cookie Max-Age derivation; credential verdict fn
│   │   ├── pkce-service.ts          # Callback: exchange → key-info → session (fail-closed)
│   │   └── *.test.ts                # Colocated units (extended)
│   ├── services/cv-analysis/
│   │   └── analysis-service.ts      # classifyAnalysisError + auth branch → session_expired kind (research §8)
│   └── transports/web/
│       ├── model-list.ts            # NEW verdict mapping: 200 / 401 session_expired+clear / 502 (existing)
│       └── analyze.ts               # NEW pre-call verdict: auth_error → 401 session_expired+clear, run never starts
└── shared/contracts/
    ├── auth/auth.schema.ts          # expiresAt nullable (record+public), AuthError +session_expired, currentKeyInfoSchema
    └── cv-analysis/analysis.schema.ts  # ERROR_MESSAGES +session_expired exemplar
```

Also touched (doc corrections, implementation tasks): `specs/001-openrouter-pkce-auth/contracts/openrouter-token-exchange-response.md`
(remove speculative `expires_in`/`refresh_token`) and
`specs/002-cv-jd-analysis/contracts/models-response.md` + `contracts/analyze-stream.md`
(add `session_expired` outcomes).

**Structure Decision**: Single-project zone architecture already in the repo;
no new top-level folders. All OpenRouter construction stays in
`server/lib/openrouter/` (Article VI): `key-info.ts` is the only new factory,
per-call and uncached because it carries a user key. The expiry/verdict
business rule lives in `server/services/auth/` alongside the session record
it governs (Article V: services transport-agnostic, lib obtained via
`server/lib`); `transports/web/model-list.ts` only adapts verdict → response
+ cookie. Shared contract additions keep exemplars single-sourced (Article I).

## Complexity Tracking

No constitution violations; no complexity exceptions to justify.
