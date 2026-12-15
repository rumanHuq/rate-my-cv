# Tasks: OpenRouter TTL Session Expiry

**Input**: Design documents from `/specs/003-openrouter-ttl-session-expiry/`

**Prerequisites**: plan.md (required), spec.md (required for user stories), research.md, data-model.md, contracts/

**Tests**: Included — Constitution VIII requires tests verifying acceptance criteria, with OpenRouter/auth mocked (no network in tests).

**Organization**: Tasks grouped by user story (US1 P1, US2 P2, US3 P3 per spec.md). Shared contract/lib/session-record work that every story needs sits in Phase 2 (Foundational).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: US1/US2/US3 in story phases; Setup/Foundational/Polish have no story label

## Phase 1: Setup

**Purpose**: Baseline before any change. No new deps, env, or structure (research.md §6).

- [X] T001 Run baseline suites green before changes: `npm test -- src/server/services/auth src/server/transports/web/model-list.test.ts src/server/transports/web/analyze.test.ts` and record results

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Shared contracts, key-info lib, and nullable-expiry session record every story builds on.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T002 [P] Widen expiry in shared auth contracts: in `src/shared/contracts/auth/auth.schema.ts` make `userSessionSchema.expiresAt` nullable, add `currentKeyInfoSchema` `{ expiresAt: string | null }` (+ inferred type), and add `session_expired` to `authErrorSchema`
- [X] T003 [P] Add `session_expired` exemplar to `ERROR_MESSAGES` in `src/shared/contracts/cv-analysis/analysis.schema.ts`: `"Your session has ended. Please sign in with OpenRouter again."` (exact wording shared with landing alert; see contracts/)
- [X] T004 [P] Add `session_expired` message to the `Record<AuthError, string>` map in `src/client/containers/auth/Landing/Landing.tsx` (same wording as T003; required for type completeness after T002)
- [X] T005 Create `src/server/lib/openrouter/key-info.ts`: per-call keyed SDK client factory (mirror `text-adapter.ts`; never cache/store the key), `fetchCurrentKeyInfo({ origin, apiKey })` calling `apiKeys.getCurrentKeyMetadata()`, normalizing only `expiresAt` (Date→ISO string, null/undefined→null) parsed via `currentKeyInfoSchema`; export outcome classification distinguishing ok / auth error (401 `UnauthorizedResponseError`) / unavailable (research.md §1, §3)
- [X] T006 [P] Add classification tests in `src/server/lib/openrouter/key-info.test.ts` with a fake client: success with future `expiresAt` → ISO string; null expiry → null; 401 → auth error; 5xx/network throw → unavailable; assert no other key-info fields are retained
- [X] T007 Update session record in `src/server/services/auth/auth-session-service.ts`: `serverSessionRecordSchema.expiresAt` → nullable string; `createSession({ apiKey, userId, expiresAt })` stores the given instant/null (remove fixed-duration derivation); add exported `SESSION_CONTAINER_MAX_AGE_SECONDS` (400 days) and cookie Max-Age derivation (seconds remaining until `expiresAt` when set, else container bound); `getSession` treats null as never-expires and past instant as invalid; `toPublicSession` passes nullable through
- [X] T008 [P] Update/extend `src/server/services/auth/auth-session-service.test.ts`: null-expiry record never time-expires; future instant valid; past instant invalid; legacy pre-change record with string `expiresAt` still parses; Max-Age derivation for TTL vs unbounded records

**Checkpoint**: Foundation ready — contracts compile, key-info classification tested, session record TTL-capable. User stories can begin.

---

## Phase 3: User Story 1 - Session lives exactly as long as the OpenRouter credential (Priority: P1) 🎯 MVP

**Goal**: At sign-in, session expiry = provider-reported credential expiry; unbounded when none reported; persistent across browser restart until then (FR-001, FR-002, FR-008, FR-011).

**Independent Test**: Callback unit tests for all five key-info outcomes (contracts/session-lifetime.md table); manual: sign in → close/reopen browser → `/app` loads without sign-in prompt.

### Tests for User Story 1

- [X] T009 [P] [US1] Extend `src/server/services/auth/pkce-service.test.ts` callback cases (mocked exchange + key-info): future expiry → session cookie with Max-Age ≈ seconds remaining; null expiry → unbounded session, container Max-Age; elapsed/non-positive expiry → no session, recoverable redirect; key-info auth error → no session, `exchange_failed`; key-info unavailable → no session, `exchange_failed` (fail closed, FR-011)

### Implementation for User Story 1

- [X] T010 [US1] Wire callback in `src/server/services/auth/pkce-service.ts`: extend `PkceDeps` with injectable `fetchCurrentKeyInfo` (default from `server/lib/openrouter/key-info.ts`); after successful exchange, fetch key-info with the new key; branch per contracts/session-lifetime.md (create session with reported `expiresAt`/null, or fail-closed error redirect with PKCE cookies cleared and no session cookie); serialize session cookie with derived Max-Age instead of the removed fixed constant

**Checkpoint**: US1 fully functional — sign-in lifetime honored, browser-restart persistence verified by tests.

---

## Phase 4: User Story 2 - Automatic sign-out at end of TTL (Priority: P2)

**Goal**: At/after recorded expiry the session is invalid everywhere, and protected-page visits land on the sign-in prompt explaining the session ended (FR-003, FR-004). No refresh token exists; expiry always ends the session, fixed at sign-in value (clarifications Q2/Q4).

**Independent Test**: Expired-record unit tests (session resolution + guard redirect); manual: sign in with a short-lived test setup (mocked/short TTL in tests) → after boundary, `/app` visit shows landing with session-ended alert and working reconnect.

### Tests for User Story 2

- [X] T011 [P] [US2] Extend `src/server/services/auth/auth-session-service.test.ts` / `src/server/middleware/request-auth.test.ts`: expired-but-well-formed record resolves as expired (distinct from absent/tampered); `getAuthContext` still 401s `unauthenticated` for expired records on API transports

### Implementation for User Story 2

- [X] T012 [US2] Distinguish expired sessions in `src/server/services/auth/auth-session-service.ts` + `src/shared/contracts/auth/auth.schema.ts`: add `sessionExpired: boolean` to `authStateSchema` (default false at parse sites); session evaluation reports expired-present vs absent/invalid; `getAuthState` fills it (null-expiry records never expired)
- [X] T013 [US2] In `src/routes/app.tsx` beforeLoad: when unauthenticated and `sessionExpired`, redirect to `/` with `auth_error=session_expired` (keep `returnTo=/app`); otherwise keep today's plain redirect. No change to `src/routes/index.tsx` beyond existing search plumbing

**Checkpoint**: US2 works independently — expired sessions end everywhere with the landing explanation on protected visits.

---

## Phase 5: User Story 3 - Early endings: auth rejection forces logout (Priority: P3)

**Goal**: Manual sign-out unchanged (existing); any OpenRouter auth rejection on a credential-bearing call (model fetch, analysis) force-logs-out with `session_expired` notice; non-auth failures never log out (FR-005, FR-006, FR-010 as clarified Q3=B).

**Independent Test**: Transport/classifier/container tests per contracts/model-list-credential-check.md + contracts/analyze-forced-logout.md; manual quickstart scenarios 3 and 3b (revoke key → model fetch / analysis start → forced logout notice).

### Tests for User Story 3

- [X] T014 [P] [US3] Extend `src/server/transports/web/model-list.test.ts`: verdict valid → 200 catalogue; auth_error → 401 `session_expired` body + session-cookie clearing `Set-Cookie`; unavailable → 200 served; catalogue failure → 502 unchanged; log assertions contain no key material
- [X] T015 [P] [US3] Extend `src/server/transports/web/analyze.test.ts`: pre-check auth_error → 401 `session_expired` + clear-cookie and stream never starts; valid/unavailable → stream proceeds; existing preflight outcomes unchanged
- [X] T016 [P] [US3] Extend classifier tests in `src/server/services/cv-analysis/analysis-service.test.ts`: haystack with 401/unauthorized/'invalid api key' → `session_expired` kind; validation/rate/truncated/upstream mappings unchanged (no false auth positives on those fixtures)
- [X] T017 [P] [US3] Extend AnalyzeCv container tests (`src/client/containers/cv-analysis/AnalyzeCv/AnalyzeCv.test.tsx` or colocated harness): model-fetch `session_expired` code → navigate `/?auth_error=session_expired`; stream error code `session_expired` → sign-out called, then same navigation; plain 401 `unauthenticated` → `/` unchanged

### Implementation for User Story 3

- [X] T018 [US3] Add credential verdict in `src/server/services/auth/auth-session-service.ts`: `validateSessionCredential({ origin, apiKey }, deps)` returning `valid | auth_error | unavailable`, delegating to `server/lib/openrouter/key-info.ts` with injectable fetcher for tests (service stays transport-agnostic, Constitution V)
- [X] T019 [US3] Map verdict in `src/server/transports/web/model-list.ts`: use the existing `authContext.apiKey`; run verdict before catalogue; auth_error → 401 `errorBody("session_expired")` + cleared session cookie (`clearCookie` + `isSecureRequest`), logger metadata only; unavailable/valid → existing flow; add `validateCredential` to `ModelListDeps`
- [X] T020 [US3] Map pre-call verdict in `src/server/transports/web/analyze.ts`: add `validateCredential` dep; after auth/CSRF/forwardedProps validation and before `streamAnalysis`, auth_error → same 401 `session_expired` + clear-cookie response; valid/unavailable → proceed. Cv-parse transport untouched
- [X] T021 [US3] Add auth branch to `classifyAnalysisError` in `src/server/services/cv-analysis/analysis-service.ts`: new `AnalysisErrorKind` member `session_expired`, matched on 401/unauthorized/'invalid api key' after validation/rate/truncated checks, annotated via existing `annotateErrorChunk` with the shared exemplar
- [X] T022 [US3] Handle `session_expired` in `src/client/containers/cv-analysis/AnalyzeCv/AnalyzeCv.tsx`: in `mapDebugError` recognize code `session_expired` before the 401→`unauthenticated` branch; error effect on `session_expired` → call client sign-out (`src/client/api/authApi.ts`) then navigate `/?auth_error=session_expired`; in model-fetch catch, `CvAnalysisApiError` code `session_expired` → same navigation (server already cleared cookie), other 401s keep today's plain `/` navigation

**Checkpoint**: All stories work independently; US1+US2+US3 together satisfy FR-001–FR-011.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Doc corrections, full validation, manual quickstart pass.

- [X] T023 [P] Correct stale contract docs: remove speculative `expires_in`/`refresh_token` rows from `specs/001-openrouter-pkce-auth/contracts/openrouter-token-exchange-response.md`; add `session_expired` rows to `specs/002-cv-jd-analysis/contracts/models-response.md` and `specs/002-cv-jd-analysis/contracts/analyze-stream.md`
- [X] T024 Verify no fixed-duration remnants: grep `SESSION_MAX_AGE_SECONDS` across `src/` returns no session-validity uses (container constant only, if referenced)
- [X] T025 Run full validation: `npm run typecheck && npm run lint && npm run format:check && npm test && npm run build` — all green
- [ ] T026 Execute `quickstart.md` manual validation (scenarios 1–6 incl. 3b): browser-restart persistence, dashboard key revocation on model fetch and on analysis, non-auth failure keeps session, manual sign-out, secret hygiene in URLs/storage/logs — PARTIAL 2026-12-15: dev-server smoke passed (landing 200; `/api/models` no-cookie 401 `unauthenticated`; `/app` guard redirect without expiry notice); real-account/browser steps (sign-in, restart persistence, key revocation) still require a human OpenRouter session

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — T001 first.
- **Foundational (Phase 2)**: Depends on T001. Blocks all user stories. T002/T003/T004 and T006/T008 partially parallelizable, but T007 (session service) depends on T002 shapes.
- **User Story 1 (Phase 3)**: Depends on Phase 2 (T005 key-info, T007 session record). MVP on its own.
- **User Story 2 (Phase 4)**: Depends on Phase 2 + US1 expiry semantics (T012 builds on T007 record). Independently testable after Phase 3.
- **User Story 3 (Phase 5)**: Depends on Phase 2 (T005); T018 verdict needs T005+T007. Lands forced logout on both transports.
- **Polish (Phase 6)**: Depends on all stories.

### Within Phases

- Tests written first and failing before implementation (T009→T010, T011→T012/T013, T014–T017→T018–T022).
- Contracts (Phase 2) before services (T007/T018) before transports/routes (T010/T013/T019/T020) before client wiring (T022).

### Parallel Opportunities

- T002, T003, T004 in parallel (different files); T006 after T002.
- T014, T015, T016, T017 in parallel (different test files).
- T023 parallel with any phase after Phase 2.

---

## Parallel Example: User Story 3

```bash
# Launch all US3 tests together (different files):
Task: "Extend model-list.test.ts verdict cases"
Task: "Extend analyze.test.ts pre-check cases"
Task: "Extend analysis-service classifier auth tests"
Task: "Extend AnalyzeCv container session_expired tests"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1 + Phase 2 (T001–T008)
2. Complete Phase 3 (T009–T010)
3. **STOP and VALIDATE**: callback outcome tests green; manual sign-in + browser-restart check
4. Demo/deployable: provider-TTL-bound persistent sessions

### Incremental Delivery

1. Setup + Foundational → contracts/lib/session ready
2. Add US1 → sign-in lifetime honored (MVP)
3. Add US2 → expiry enforcement + landing notice on protected visits
4. Add US3 → forced logout on model fetch and analysis auth rejections
5. Polish → docs corrected, full suite + manual validation

### Parallel Team Strategy

With multiple developers: after Phase 2, Developer A takes US1 (T009–T010), Developer B takes US2 (T011–T013), Developer C takes US3 tests then T018–T022 — merge order US1 → US2 → US3 (shared files: `auth-session-service.ts` in T007/T012/T018 must be sequenced, not truly parallel).

---

## Notes

- [P] tasks = different files, no dependencies; same-file tasks in this feature (auth-session-service.ts: T007, T012, T018) are deliberately sequential.
- Verification: T025 all-green + T026 manual scenarios are the Definition of Done alongside per-story checkpoints.
- Keep tests network-free: every OpenRouter interaction behind injected deps (Constitution VIII).
