# Tasks: CV JD Analysis

**Input**: Design documents from `/specs/002-cv-jd-analysis/`

**Prerequisites**: plan.md (required), spec.md (required for user stories), research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included. Constitution VIII requires test coverage for acceptance criteria and the spec defines an Independent Test per story. Foundational component tests sit in Phase 2 _before_ their implementations (tests-first); story-phase tests precede story implementations. Server/shared tests are colocated Vitest units in the node environment with LLM/catalogue/session dependencies faked — no network in tests. Component accessibility tests opt into jsdom per file (`// @vitest-environment jsdom`) with axe-core assertions (research.md §14); manual keyboard/screen-reader audit is in Polish (SC-011 hybrid verification — neither automated nor manual alone is sufficient). Manual Phase 0 validation against real free models is in the Polish phase per `quickstart.md`.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- **Single project**: `src/`, `tests/` at repository root
- Paths below follow the plan's zone architecture (`client` / `server` / `shared`); OpenRouter construction is consolidated under `src/server/lib/openrouter/`

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Dependency pinning, lint/format enforcement, and the OpenRouter lib consolidation before any feature code

- [x] T001 Pin `@tanstack/ai-openrouter` to exact 1.2.0 and install exact `unpdf`, `mammoth`, and `fflate` plus dev-only `jsdom`, `@testing-library/react`, and `axe-core` in `package.json` (confirm `@tanstack/ai` 1.13.1, `@tanstack/ai-react` 1.4.0, `@tanstack/ai-client` 1.5.0 already exact; commit `package-lock.json`; research.md §1/§14)
- [x] T002 Add tooling enforcement in `package.json` (`lint`: `oxlint src`, `format:check`: `oxfmt --check src`, `format`: `oxfmt src`), install exact `husky` with `.husky/pre-commit` running lint + format:check, and add `.github/workflows/ci.yml` running `npm ci`, lint, format:check, typecheck, test, build targeting the single long-running instance deployment (spec Assumptions); verify `git remote -v` points at a GitHub host that will run the workflow — if no such remote exists, still add the workflow file and record the hosting prerequisite in `specs/002-cv-jd-analysis/quickstart.md`; verify all gates pass on current `src/` (research.md §13, Constitution VI — these do not exist yet today)
- [x] T003 Move `src/server/lib/openrouter-client.ts` to `src/server/lib/openrouter/client.ts` with no behavior change, update the sole importer import in `src/server/services/auth/pkce-service.ts` to `#server/lib/openrouter/client.ts`, and verify existing auth tests still pass (`npm test -- src/server/services/auth`)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Shared contracts, scoring, middleware, OpenRouter lib factories, catalogue/parse/prompt/privacy services, and their HTTP adapters — everything every story depends on. Tests for foundational components come first in this phase and must fail before their implementations below

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

### Foundational tests (written first, must FAIL before implementations)

- [x] T004 [P] Create `src/shared/contracts/cv-analysis/analysis-scoring.test.ts`: weighted fixtures, renormalisation with absent categories, clamp/round of out-of-range/non-finite scores, band boundaries 85/70/50, duplicate-id first-wins, priority ordering, null overall with no categories (FR-023, FR-024, FR-025, SC-005)
- [x] T005 [P] Create `src/shared/contracts/cv-analysis/analysis.schema.test.ts`: full final fixture parses, nullable `jobTitle`/`evidence`/`context`/`example`, no numeric bounds in model-facing schema, fit-level/severity/status enums, capability tiers are `structured|json-mode` only (FR-015, FR-016, FR-017, FR-018, FR-019, FR-020, FR-022)
- [x] T006 [P] Create `src/server/services/cv-analysis/prompt.test.ts`: builder output contains untrusted-data delimiters, field order summary→categories→keywords→gaps→ATS checks→rewrites, six categories, limits 10/8/5, conditional-advice and placeholder rules, plain-language shape for JSON mode, version constants present (FR-009, FR-021, FR-022)
- [x] T007 [P] Create `src/server/services/cv-analysis/model-catalog-service.test.ts` with faked catalogue entries: zero-pricing/text-modality filtering, 31,999 vs 32,000 tokens boundary, tier mapping with no-support models excluded entirely, deterministic default sort (context desc, id asc), removed-model fallback (FR-001, FR-002, FR-003, SC-002)
- [x] T008 [P] Create `src/server/services/cv-analysis/cv-parse-service.test.ts` with generated binary fixtures: PDF/DOCX/ODT/Markdown/TXT extract usable text (ODT fidelity: paragraph lines, tab-joined table cells, whitespace collapse), scanned/empty PDF → `empty_text`, >10 MB → `file_too_large`, `.doc`/unsupported → `unsupported_type`, corrupt/timeout → `parse_failed`, Markdown markup stays plain text, warnings metadata-only (FR-004, FR-005, FR-006, SC-003)
- [x] T009 [P] Create `src/server/middleware/csrf.test.ts`: same-origin POST allowed, cross-origin/missing-signal POST rejected before downstream handling (FR-032)
- [x] T010 [P] Create `src/server/middleware/request-auth.test.ts`: valid session yields server-only auth context `{ userId, apiKey }`, missing/expired session yields 401 outcome, key never appears in results (FR-029, FR-031)
- [x] T011 [P] Create `src/server/transports/web/model-list.test.ts` with faked session/catalogue: 401 without session, default structured-only response, `includeNonStrict=true` adds `json-mode` only and never no-support models, catalogue failure → 502 shape; assert exact contract exemplar messages for 401/502 (FR-001, FR-002, FR-029, SC-002)
- [x] T012 [P] Create `src/server/transports/web/cv-parse.test.ts` with faked session/service: multipart handling, 401/403 guards, typed error responses with exact contract exemplar messages per code in `specs/002-cv-jd-analysis/contracts/cv-parse.md`, nothing persisted (FR-004, FR-005, FR-006, FR-029, FR-032, SC-003)
- [x] T013 [P] Create `src/server/services/cv-analysis/sentinel-logging.test.ts`: run parse/analyze-adjacent flows with planted sentinel CV/JD/key strings and a spying logger; assert only metadata (model id, sizes, latency, error codes) is logged, raw output never logged anywhere including developer diagnostics, nothing persisted (FR-030, FR-031, SC-008)
- [x] T014 [P] Create `src/client/lib/cvAnalysisPrivacyNotice.test.ts` with mocked browser storage: unacknowledged → acknowledged round-trip under key `rmc_cv_analysis_privacy_notice_v1`, storage-throws fallback keeps acknowledgement for current page session only, stored value is acknowledgement-only (FR-008, SC-009)

### Foundational implementation

- [x] T015 Create shared contracts in `src/shared/contracts/cv-analysis/analysis.schema.ts`: forgiving `analysisSchema` (Summary, CategoryScore, KeywordCoverage, Gap, AtsCheck, Rewrite; nullable evidence/context, no numeric bounds sent to the model), `modelOptionSchema` (`structured|json-mode` tiers only) / `modelListResponseSchema`, `cvParseResponseSchema` + parse error codes with exact exemplar messages as constants, `analyzeRequestParamsSchema` (`modelId`, `cvText` ≤1,000,000 chars, `jobDescription` ≤100,000 chars, `includeNonStrictModels`), typed `context_too_large` error, inferred `Analysis`/`ModelOption` types (FR-001, FR-015, FR-016, FR-017, FR-018, FR-019, FR-020, FR-022)
- [x] T016 Create pure derived-score functions in `src/shared/contracts/cv-analysis/analysis-scoring.ts`: `overallScore` (weights skills .30/experience .25/keywords .20/impact .10/ats_format .10/education .05, renormalised, clamped), `band`, `topPriorities`, first-wins de-duplication (FR-023, FR-024, FR-025)
- [x] T017 Create public surface barrel `src/shared/contracts/cv-analysis/index.ts` exporting schema, scoring functions, DTOs, and types (Article II barrel exception)
- [x] T018 [P] Create `src/server/middleware/request-auth.ts`: resolve `rmc_session` cookie via the session service into server-only auth context, 401 `unauthenticated` when absent/expired (FR-029, FR-031)
- [x] T019 [P] Create `src/server/middleware/csrf.ts`: same-origin check for POST actions (`Sec-Fetch-Site` with `Origin`/`Host` fallback) rejecting forged requests before parsing/upstream calls (FR-032)
- [x] T020 [P] Create `src/server/lib/openrouter/text-adapter.ts`: `createOpenRouterText` factory with `retryCodes: ['429', '5XX']`, server-held `apiKey` parameter only (FR-031), and the single justified runtime-model-id cast at this boundary (research.md §3–§4)
- [x] T021 [P] Create `src/server/lib/openrouter/model-catalog.ts`: server-side `Models.list` fetch via the SDK client in `client.ts` with 5-minute in-memory cache (no user data in cache key), returning raw catalogue entries (research.md §6)
- [x] T022 Create `src/server/services/cv-analysis/model-catalog-service.ts`: eligibility filtering (zero pricing, text in/out, `contextLength` ≥32,000), tier mapping excluding no-support models entirely, deterministic default sort (context desc, id asc), removed-model fallback resolution (FR-001, FR-002, FR-003)
- [x] T023 Create `src/server/services/cv-analysis/cv-parse-service.ts`: type/size validated extraction per format (PDF via `unpdf`, DOCX via `mammoth`, ODT via `fflate`+`content.xml` fidelity rules in research.md §7, TXT/Markdown as UTF-8 text), 10 MB limit, 15-second timeout, empty-text and typed errors, metadata-only warnings (FR-004, FR-005, FR-006)
- [x] T024 Create `src/server/services/cv-analysis/prompt.ts`: versioned system prompt builder (`ANALYSIS_PROMPT_VERSION`, `RUBRIC_VERSION`) with evidence/no-fabrication rules, untrusted-data delimiters, field order, six categories, limits, plain-language shape description, and `<cv>`/`<job_description>` user-message assembly (FR-009, FR-021, FR-022)
- [x] T025 [P] Create `src/client/lib/cvAnalysisPrivacyNotice.ts`: acknowledgement-only browser storage (`rmc_cv_analysis_privacy_notice_v1`) with guarded get/set and in-memory (current page session) fallback when storage is unavailable; stores no CV/JD/result data (FR-008, research.md §12)
- [x] T026 Create `src/server/transports/web/model-list.ts`: thin GET adapter — auth context (T018) → catalogue service (T022) → `modelListResponseSchema` response with exact contract exemplar messages, `includeNonStrict` query parsing (contract: `contracts/models-response.md`, FR-001, FR-002, FR-029)
- [x] T027 Create `src/server/transports/web/cv-parse.ts`: thin POST adapter — auth (T018) + CSRF (T019) → parse service (T023) → `cvParseResponseSchema` response or typed parse errors carrying exact contract exemplar messages (contract: `contracts/cv-parse.md`, FR-004, FR-005, FR-006, FR-029, FR-032)
- [x] T028 Create thin route `src/routes/api/models.ts` delegating GET to `handleModelList` in `src/server/transports/web/model-list.ts`
- [x] T029 Create thin route `src/routes/api/cv/parse.ts` delegating POST to `handleCvParse` in `src/server/transports/web/cv-parse.ts`

**Checkpoint**: Foundation ready — tests-first contracts/scoring/services/transports, middleware, lib factories, privacy storage, and prompt module are in place; user story implementation can now begin

---

## Phase 3: User Story 1 - Streamed analysis results in a debug-first view (Priority: P1) 🎯 MVP

**Goal**: A signed-in user uploads a CV, enters a job description, starts a run, and watches partial sections arrive in schema order ending in a validated final or recoverable error, with full debug output. Streaming structured production, partial parsing, and terminal validation are assumed provided by the plan-pinned TanStack AI version (spec Assumptions, research.md §1); the app supplies schema/prompt/validated inputs and renders outcomes — no app-owned streaming parser/validator (FR-010, FR-012)

**Independent Test**: With a parseable CV, a job description, and a structured-output-capable model, start a run and observe live partial results filling in shape order (summary, categories, keywords, gaps, ATS checks, rewrites), then a final validated result; repeat with an all-at-once model and confirm completion; cancel and replace mid-run per FR-028 (successful-run scope per SC-001)

### Tests for User Story 1

- [x] T030 [P] [US1] Create `src/server/services/cv-analysis/analysis-service.test.ts` with a faked adapter stream: exact estimator (`ceil(assembled chars/4)`) and output-cap clamp, context-fit preflight blocks with zero upstream calls, partial order, final only after validation, validation failure leaves no final, abort-signal propagation (FR-007, FR-010, FR-012, FR-013, SC-012)
- [x] T031 [P] [US1] Create `src/server/transports/web/analyze.test.ts` with faked session/service: 401 unauthenticated, 403 CSRF, 400 invalid/oversized `forwardedProps` (maxima), 409 no eligible model, 422 `context_too_large` with no upstream call, disconnect abort; assert exact contract exemplar messages from `specs/002-cv-jd-analysis/contracts/analyze-stream.md` (FR-007, FR-029, FR-032, SC-012)
- [x] T032 [P] [US1] Create `src/client/components/cv-analysis/DebugAnalysisView/DebugAnalysisView.test.tsx` (`// @vitest-environment jsdom`): render props-only fixtures (partial, final, error+raw, collapsed/expanded raw parts) and assert zero critical/serious axe-core violations plus assertive/polite live-region and alert semantics (FR-011, FR-013, FR-014, SC-011)

### Implementation for User Story 1

- [x] T033 [US1] Create `src/server/services/cv-analysis/analysis-service.ts`: context-fit preflight (estimator + 2,048 reserve + 1,024 margin vs selected model context, FR-007, typed `context_too_large`), eligibility/fallback via catalogue service, messages via `prompt.ts`, `chat({ stream: true, outputSchema, temperature: 0.2, maxCompletionTokens })` through the lib adapter factory relying on pinned-version TanStack AI structured streaming with no app-owned parser/validator, metadata-only logging with raw text never logged (FR-003, FR-009, FR-010, FR-012, FR-013, FR-030)
- [x] T034 [US1] Create `src/server/transports/web/analyze.ts`: `chatParamsFromRequest` → validated `forwardedProps` → auth context + CSRF → analysis service (plain args + `request.signal`) → `toServerSentEventsResponse`, mapping service outcomes to exact contract exemplar messages (contract: `contracts/analyze-stream.md`, FR-027, FR-029, FR-032)
- [x] T035 [US1] Create thin route `src/routes/api/analyze.ts` delegating POST to `handleAnalyze` in `src/server/transports/web/analyze.ts`
- [x] T036 [P] [US1] Create `src/client/api/cvAnalysisApi.ts`: the only client caller — models/parse `fetch` helpers returning shared-contract results (401 surfaced for sign-in routing) and the `fetchServerSentEvents('/api/analyze')` connection factory with per-run `forwardedProps` body (modelId, cvText, jobDescription) (FR-029)
- [x] T037 [US1] Create presentational `src/client/components/cv-analysis/DebugAnalysisView/DebugAnalysisView.tsx`: props-only live partial, final or error+raw text (debug view only), timing/delivery-mode display, raw-parts toggle, skeleton for incomplete trailing items, `aria-live` status + alert semantics sufficient to pass T032 (FR-011, FR-013, FR-014, SC-011)
- [x] T038 [US1] Create `src/client/containers/cv-analysis/AnalyzeCv/AnalyzeCv.tsx`: owns JD text, uploaded-file parse state, selected/default model, `useChat({ outputSchema, connection })` with per-run body, analyzing state within 1 second, debug timing/mode derivation, cancel-on-unmount and cancel-previous-on-new-run, preflight/missing-input inline errors (FR-007, FR-010, FR-013, FR-014, FR-028, SC-001, SC-010)
- [x] T039 [US1] Wire the feature into the protected shell by rendering `AnalyzeCv` from `src/client/containers/auth/AppPage/AppPage.tsx` (route guard in `src/routes/app.tsx` unchanged)

**Checkpoint**: US1 fully functional independently — upload → streamed debug analysis → validated final, cancel/replace verified; MVP ready to demo

---

## Phase 4: User Story 2 - Upload a CV file for analysis (Priority: P1)

**Goal**: All five supported file types upload and extract reliably with clear upload errors and no preview/editor step; Markdown handled as plain text (backend parse service/transport/tests are foundational T008/T012/T023/T027)

**Independent Test**: Upload one fixture of each supported type (PDF/DOCX/ODT/MD/TXT) and verify extraction proceeds to analysis with no preview; scanned PDF, `.doc`, unsupported, and >10 MB files produce the exact contract exemplar upload errors; Markdown with links/raw markup never renders active content

### Tests for User Story 2

- [x] T040 [P] [US2] Create `src/client/components/cv-analysis/CvFileInput/CvFileInput.test.tsx` (`// @vitest-environment jsdom`): props-only states (idle/uploading/error with exemplar message) render with associated label and zero critical/serious axe-core violations (FR-004, FR-005, FR-006, SC-011)

### Implementation for User Story 2

- [x] T041 [US2] Create presentational `src/client/components/cv-analysis/CvFileInput/CvFileInput.tsx`: labeled file input with accepted-type hint, parsing/busy state, and error slot showing contract exemplar messages (no preview or editor UI) sufficient to pass T040 (FR-004, SC-011)
- [x] T042 [US2] Harden upload state in `src/client/containers/cv-analysis/AnalyzeCv/AnalyzeCv.tsx`: `empty → parsing → ready | error`, extracted text held in memory only for the run, retained file for retry-after-failure, upload errors block analysis, Markdown treated as plain text (FR-004, FR-005, FR-006, FR-007, SC-003)

**Checkpoint**: US2 fully functional — every supported type proceeds to analysis, every failure mode shows its exact exemplar message and blocks the run

---

## Phase 5: User Story 3 - Choose a suitable free model (Priority: P2)

**Goal**: Model dropdown shows only eligible free models tagged by structured-output capability, with JSON-mode-only opt-in (no-support models never selectable), removed-model fallback notification, and a clear no-eligible-model state (catalogue service/tests are foundational T007/T022)

**Independent Test**: Load the list and verify 100% free/text/≥32,000-token entries with capability tags and deterministic default; toggle non-strict visibility (JSON-mode only); remove the selected model and verify default fallback + notification; empty catalogue blocks runs with explanation

### Tests for User Story 3

- [x] T043 [P] [US3] Create `src/client/components/cv-analysis/ModelSelector/ModelSelector.test.tsx` (`// @vitest-environment jsdom`): props-only states (structured list, opted-in list, fallback notice, empty list) render with labeled controls and zero critical/serious axe-core violations (FR-001, FR-002, FR-003, SC-002, SC-011)

### Implementation for User Story 3

- [x] T044 [US3] Create presentational `src/client/components/cv-analysis/ModelSelector/ModelSelector.tsx`: props-only labeled select with capability-tagged options, non-strict toggle, fallback notice slot, and empty-list message sufficient to pass T043 (FR-001, FR-002, FR-003, SC-011)
- [x] T045 [US3] Integrate model selection in `src/client/containers/cv-analysis/AnalyzeCv/AnalyzeCv.tsx`: fetch list via `cvAnalysisApi`, adopt `defaultModelId` with notification when the selection disappears, block runs with explanation when no model is eligible (FR-003)

**Checkpoint**: US3 fully functional — dropdown contents, tiers, toggle, fallback, and empty state all independently verifiable

---

## Phase 6: User Story 4 - Understandable derived score (Priority: P2)

**Goal**: Overall score, band, and top-3 priorities are derived in app code from category scores — identically on partial and final — and displayed with the analysis (scoring functions/tests are foundational T004/T016)

**Independent Test**: Feed known category scores through scoring and verify weighted/renormalised/clamped overall score, band thresholds at 85/70/50, and priorities (severity gaps first, then weakest categories), including missing/duplicate/out-of-range categories

### Tests for User Story 4

- [x] T046 [P] [US4] Create `src/client/components/cv-analysis/DerivedScoreSummary/DerivedScoreSummary.test.tsx` (`// @vitest-environment jsdom`): props-only states (scored, partial, empty) render score/band/priorities accessibly with zero critical/serious axe-core violations (FR-023, FR-024, FR-025, SC-011)

### Implementation for User Story 4

- [x] T047 [US4] Create presentational `src/client/components/cv-analysis/DerivedScoreSummary/DerivedScoreSummary.tsx`: props-only overall score, band label, and top-priorities list with empty/partial states sufficient to pass T046 (FR-023, FR-024, FR-025, SC-011)
- [x] T048 [US4] Display derived values in `src/client/containers/cv-analysis/AnalyzeCv/AnalyzeCv.tsx` by applying shared scoring functions to `final ?? partial` categories on every render (FR-023, FR-024, FR-025)

**Checkpoint**: US4 fully functional — score/band/priorities match the formula on fixtures and on live partial/final data

---

## Phase 7: User Story 5 - Honest, evidence-based gaps and rewrites (Priority: P2)

**Goal**: Findings are evidence-based with found/partial/not_found honesty, conditional advice, and placeholder rewrites — enforced by the versioned prompt, the forgiving schema, and faithful rendering (prompt/schema tests are foundational T005/T006)

**Independent Test**: Prompt-builder unit checks (delimiters, order, limits, placeholder/conditional rules, version constants); schema fixture parses (nullable evidence/context, enum bands); run a fixture with an absent required skill and verify `not_found` + null evidence + "if you have this, add it" advice and placeholder-only rewrites

### Implementation for User Story 5

- [x] T049 [US5] Harden evidence rendering in `src/client/components/cv-analysis/DebugAnalysisView/DebugAnalysisView.tsx` and extend `src/client/components/cv-analysis/DebugAnalysisView/DebugAnalysisView.test.tsx`: evidence quote or explicit not-found per finding, `not_found` never worded as lacking, keyword/gap/ATS/rewrite sections faithful to data, incomplete trailing items omitted or skeletoned, axe checks still green (FR-011, FR-016, FR-017, FR-018, FR-019, FR-020, FR-022, SC-011)
- [ ] T050 [US5] Tune `src/server/services/cv-analysis/prompt.ts` and, only where fixture output drifts, `src/shared/contracts/cv-analysis/analysis.schema.ts` against 3–4 free-model fixture runs; bump `ANALYSIS_PROMPT_VERSION`/`RUBRIC_VERSION` in `prompt.ts` if the prompt changes (FR-021, FR-022, SC-006)

**Checkpoint**: US5 fully functional — absent requirements report `not_found` honestly in fixtures and live runs, rewrites contain placeholders only

---

## Phase 8: User Story 6 - Privacy notice before first run (Priority: P3)

**Goal**: First-time users in a browser profile see the OpenRouter/provider logging-and-training notice before any CV text is sent, acknowledgement remembered per profile (acknowledgement only); nothing about CV/JD/results/keys is persisted or logged server-side (sentinel audit is foundational T013, storage logic tests T014)

**Independent Test**: First run in a fresh browser profile shows the notice and blocks sending until acknowledged, repeat runs in that profile are unblocked and a new profile shows it again; sentinel-string audit finds zero CV/JD/key occurrences in server logs/persistence

### Tests for User Story 6

- [x] T051 [P] [US6] Create `src/client/components/cv-analysis/PrivacyNotice/PrivacyNotice.test.tsx` (`// @vitest-environment jsdom`): props-only notice + acknowledge action render accessibly (alert semantics, focusable action) with zero critical/serious axe-core violations (FR-008, SC-009, SC-011)

### Implementation for User Story 6

- [x] T052 [US6] Create presentational `src/client/components/cv-analysis/PrivacyNotice/PrivacyNotice.tsx`: props-only notice (OpenRouter + underlying provider, free models may log/train) with acknowledge action sufficient to pass T051 (FR-008, SC-011)
- [x] T053 [US6] Add the first-run gate in `src/client/containers/cv-analysis/AnalyzeCv/AnalyzeCv.tsx` via `src/client/lib/cvAnalysisPrivacyNotice.ts`: show notice before first run in a browser profile sends CV text, remember acknowledgement only, never block repeat runs in an acknowledged profile (FR-008, SC-009)

**Checkpoint**: US6 fully functional — notice behavior verified in fresh/repeat profiles (storage logic in T014), sentinel audit clean

---

## Phase 9: User Story 7 - Recover from model and output failures (Priority: P3)

**Goal**: Rate-limit, validation-failure, truncation, abort/replace, unauthenticated, and forged-request failures all end in a usable page with inputs intact and a retry or model-switch path (middleware tests are foundational T009/T010)

**Independent Test**: Force each failure with fakes/fixtures: validation failure keeps last partial + raw debug text with no final; rate-limit exhausts retry then guides to another model; truncation errors plainly; cancel/replace aborts upstream; signed-out and forged requests start no run and parse nothing; every user-facing failure shows its exact contract exemplar message

### Tests for User Story 7

- [x] T054 [P] [US7] Create `src/server/services/cv-analysis/analysis-recovery.test.ts` with faked adapter outcomes: SDK 429 retry exhausted → rate-limited outcome with exact exemplar message, off-shape output → validation-failed with raw-text debug metadata and no final, truncated output → truncation outcome with exact exemplar, abort/replaced signal propagation (FR-026, FR-027, FR-030)

### Implementation for User Story 7

- [x] T055 [US7] Finalize error classification in `src/server/services/cv-analysis/analysis-service.ts`: map adapter outcomes to `validation-failed`/`rate-limited`/`truncated`/`aborted` with exact contract exemplar messages, without logging content, preserving raw text only as debug-view metadata (FR-026, FR-027, FR-030)
- [x] T056 [US7] Complete recovery UX in `src/client/containers/cv-analysis/AnalyzeCv/AnalyzeCv.tsx` and `src/client/api/cvAnalysisApi.ts`: contract-exemplar error messages with retry/switch-model actions, uploaded file + JD retained across failures, 401s routed to sign-in, cancel/replace aborting the previous run (FR-026, FR-027, FR-028, FR-029, SC-007)

**Checkpoint**: US7 fully functional — every forced failure leaves the page usable with inputs intact

---

## Phase 10: Polish & Cross-Cutting Concerns

**Purpose**: Cross-story validation, manual accessibility audit half, and Phase 0 tuning evidence (sequential — T058/T059/T060 all record into `quickstart.md`, so no `[P]` among them)

- [x] T057 Run full gates from `package.json` (`npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run build`) and fix any failures in the touched `src/` files without weakening assertions (Constitution VI)
- [ ] T058 Execute every scenario in `specs/002-cv-jd-analysis/quickstart.md` against 3–4 real free models (streaming and all-at-once) on the single long-running instance deployment, record outcomes per SC-001 (successful fixtures), SC-002, SC-003, SC-004, SC-005, SC-006, SC-009, SC-010, SC-012, SC-013 in `specs/002-cv-jd-analysis/quickstart.md`, and confirm zero crashes/blank panes
- [ ] T059 Perform the manual SC-011 audit half across `src/client/components/cv-analysis/` and `src/client/containers/cv-analysis/AnalyzeCv/AnalyzeCv.tsx`: keyboard-only upload→run→debug-toggle completion, visible focus, and a screen-reader pass over error/stream announcements (automated axe half is the component tests T032/T040/T043/T046/T051 in `npm test`); record results in `specs/002-cv-jd-analysis/quickstart.md` and fix violations in the audited files (SC-011 hybrid verification)
- [x] T060 Re-run the sentinel audit (`src/server/services/cv-analysis/sentinel-logging.test.ts`) plus a log grep for fixture sentinels (raw output must appear in no log, including developer diagnostics), and record the zero-hit evidence in `specs/002-cv-jd-analysis/quickstart.md` (FR-030, SC-008)
- [x] T061 [US1] Align the output allowance with FR-033/SC-013: carry each model's reported maximum output capacity (`topProvider.maxCompletionTokens`, possibly null) server-side in `src/server/lib/openrouter/model-catalog.ts` raw entries (never in the client `ModelOption` DTO), compute `maxCompletionTokens` in `src/server/services/cv-analysis/analysis-service.ts` as that reported maximum (or remaining context when unreported) bounded by context remaining after estimated input + 1,024 margin, and remove the fixed 8,192 ceiling (no fixed output reserve; preflight blocks only when estimated input + 1,024 ≥ context, FR-007 as clarified — superseding the reserve/clamp wording in completed T033); extend `analysis-service.test.ts` allowance cases beyond 8,192, for unreported maxima, and for reported maxima below remaining context (FR-007, FR-033, SC-012, SC-013; research.md §4/§6/§12)
- [x] T062 [US1] Align `src/server/services/cv-analysis/prompt.ts` with FR-033 after T061: remove any prompt-imposed visible-output budget below the run allowance (completeness within the allowance outranks brevity; concise prioritised wording may remain), bump `ANALYSIS_PROMPT_VERSION`, and update `prompt.test.ts` budget assertions accordingly (FR-033, SC-013)
- [x] T063 [US3] Align default-model selection with clarified FR-003/SC-002 (superseding the context-first deterministic sort in completed T007/T022): in `src/server/services/cv-analysis/model-catalog-service.ts`, rank models selectable under FR-002 in the current list/run context by largest reported maximum output capacity (unreported below reported), then context descending, then id ascending, using the server-side raw entry from T061 (no client DTO change); update `model-catalog-service.test.ts` default-selection fixtures including ties and unreported capacities (FR-003, SC-002; research.md §6/§12)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — T001 deps first, T002 tooling enforcement second (gates must exist before feature code), T003 lib move third
- **Foundational (Phase 2)**: Depends on Setup — BLOCKS all user stories. Tests T004–T014 run first within the phase and must fail before implementations T015–T029
- **User Stories (Phase 3+)**: All depend on Foundational completion
  - US1 (Phase 3) is the MVP and integrates the foundational parse/models endpoints
  - US2–US7 then proceed in priority order, or in parallel where files allow (see Parallel Opportunities)
- **Polish (Phase 10)**: Depends on all desired user stories being complete; T057 gates first, then T058–T060 sequentially (shared `quickstart.md` evidence file)

### User Story Dependencies

- **User Story 1 (P1, MVP)**: After Foundational — integrates foundational parse (T023/T027/T029) and models (T022/T026/T028) endpoints; no dependency on other stories
- **User Story 2 (P1)**: After Foundational (parse backend/tests T008/T012/T023/T027 complete); upload hardening edits the US1 container, so after US1 in the same view or sequential per developer
- **User Story 3 (P2)**: After Foundational (catalogue service/tests T007/T022); dropdown integration edits `AnalyzeCv.tsx`, serialize after US1/US2 container edits if one developer
- **User Story 4 (P2)**: After Foundational (scoring T004/T016); display integration after US1
- **User Story 5 (P2)**: After Foundational (prompt/schema T005/T006/T015/T024) and US1's `DebugAnalysisView` (T032/T037)
- **User Story 6 (P3)**: After US1 container + foundational privacy lib/test (T014/T025); sentinel audit is foundational T013
- **User Story 7 (P3)**: After US1 (stream + container); recovery test (T054) precedes classification refinement (T055)

### Within Each User Story

- Tests (if included) MUST be written and FAIL before implementation
- Models before services
- Services before endpoints
- Core implementation before integration
- Story complete before moving to next priority

### Parallel Opportunities

- Parallel Example: Foundational tests — launch T004–T014 together (11 different test files, Setup complete only); implementations T018+T019 and T020+T021 are parallel-safe pairs
- Parallel Example: User Story 1 — launch T030 + T031 tests together, then T036 (`cvAnalysisApi.ts`) + T032 (`DebugAnalysisView.test.tsx`) together (different files)
- Parallel Example: Component stories — each axe test task (T040/T043/T046/T051) is `[P]` alongside its phase's other independent work; the component implementation it gates follows it
- With multiple developers: after Foundational, stories can split by backend/tests/components, but all edits to `AnalyzeCv.tsx` (T038, T042, T045, T048, T053, T056) must serialize — one owner at a time for that file

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup (T001–T003, including tooling enforcement)
2. Complete Phase 2: Foundational (T004–T029, tests first) — CRITICAL, blocks all stories
3. Complete Phase 3: User Story 1 (T030–T039)
4. **STOP and VALIDATE**: Test User Story 1 independently (quickstart.md steps 1–4)
5. Deploy/demo if ready

### Incremental Delivery

1. Complete Setup + Foundational → Foundation ready
2. Add User Story 1 → Test independently → Deploy/Demo (MVP!)
3. Add User Story 2 → Test independently → Deploy/Demo
4. Add User Story 3 → Test independently → Deploy/Demo
5. Add User Story 4 → Test independently → Deploy/Demo
6. Add User Story 5 → Test independently → Deploy/Demo
7. Add User Story 6 → Test independently → Deploy/Demo
8. Add User Story 7 → Test independently → Deploy/Demo
9. Polish (Phase 10) → Final validation across 3–4 free models
10. Each story adds value without breaking previous stories

### Parallel Team Strategy

With multiple developers:

1. Team completes Setup + Foundational together
2. Once Foundational is done:
   - Developer A: User Story 1 (stream + container + debug view)
   - Developer B: User Story 2/US3 components+axe tests (no container edits until US1 lands)
   - Developer C: User Story 7 recovery test (T054) and US5/US4 component work
3. Container edits (`AnalyzeCv.tsx`) serialize through one owner; stories complete and integrate independently

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- Each user story should be independently completable and testable
- Verify tests fail before implementing
- Commit after each task or logical group
- Stop at any checkpoint to validate story independently
- Avoid: vague tasks, same file conflicts, cross-story dependencies that break independence
- Foundational tests (Phase 2, T004–T014) cover components whose consuming stories are US2 (parse), US3 (catalogue), US4 (scoring), US5 (prompt/schema), US6 (sentinel + privacy storage), US7 (middleware) — they run before foundational implementations
- Streaming structured production/partial parsing/terminal validation are assumed TanStack AI responsibilities at the plan-pinned version (spec Assumptions, research.md §1/§4); tasks T030–T038 must not build an app-owned streaming parser or duplicate validator
- Accessibility verification is hybrid (clarified SC-011): automated axe component tests in each component's story phase (T032, T040, T043, T046, T051) plus manual audit in Polish (T059) — neither alone sufficient
