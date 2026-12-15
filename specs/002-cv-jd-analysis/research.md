# Research: CV JD Analysis

Phase 0 output. Each deferred decision from the spec Assumptions (and each
new unknown from Technical Context) is resolved below in
Decision / Rationale / Alternatives form. Evidence was taken from the installed
package type definitions in `node_modules` for the exact pinned versions,
not from memory of older APIs.

## 1. TanStack AI library versions to pin

- **Decision**: Pin exact versions already installed: `@tanstack/ai` 1.13.1,
  `@tanstack/ai-react` 1.4.0, `@tanstack/ai-client` 1.5.0 (provider of
  `fetchServerSentEvents`), `@tanstack/ai-openrouter` 1.2.0 (change `^` to
  exact at implementation), `@openrouter/sdk` 1.5.232, `zod` 4.x as installed.
  Streaming structured output is verified against these versions' types:
  `chat({ outputSchema, stream: true })` emits a single streamed request with
  `response_format` json_schema; client `useChat({ outputSchema })` exposes
  typed `partial` (deep partial) and `final` (validated terminal payload or
  `null`). The spec's TanStack structured-streaming assumption is scoped to
  these pinned versions' behavior; the documentation URL in the spec is
  explanatory for that version, and any upgrade requires revalidating the
  assumption before adoption (clarified 2026-12-15).
- **Rationale**: The spec (FR-010–FR-013) depends on exact streaming/validation
  semantics; minor-version drift in a fast-moving SDK can silently change
  chunk/final behavior. Exact pins make Phase 0 tuning results reproducible.
- **Alternatives considered**: Floating `^` ranges (rejected: non-reproducible
  behavior across installs); upgrading to latest (rejected: unvalidated API
  surface, no benefit for this slice).

## 2. How per-request data reaches the analysis request

- **Decision**: The client sends per-run data as chat body parameters.
  `fetchServerSentEvents('/api/analyze', { body: { modelId, cvText,
  jobDescription, includeNonStrictModels } })` / `sendMessage(content, {
  body })` merges body fields into AG-UI `forwardedProps` (documented behavior
  in `@tanstack/ai-client` types). The web transport parses the run with
  `chatParamsFromRequest`, extracts `forwardedProps`, and re-validates it with
  the shared `analyzeRequestParamsSchema` (Zod, from
  `shared/contracts/cv-analysis`). The service then builds its own
  system+user messages from the validated fields; client-sent message content
  is only the run trigger and is not trusted as prompt content.
- **Rationale**: Keeps CV/JD out of the client-visible message history and raw
  `messages[].parts` debug toggle (which should show model/output parts, not
  echo the whole CV), gives the server one validated, typed seam, and matches
  the installed client's documented body→`forwardedProps` merge. The server
  remains authoritative: nothing reaching the model is unvalidated client data.
- **Alternatives considered**: Encoding CV+JD in the user message content
  (rejected: pollutes debug parts, resends on resume/reconnect, harder to
  validate separately from chat shape); query-string/header parameters
  (rejected: size limits, logging risk, no body semantics); a bespoke
  non-AGUI streaming endpoint with hand-rolled SSE (rejected: duplicates
  `useChat` partial/final machinery the spec's debug view is built on).

## 3. Accepting arbitrary runtime model ids in the adapter

- **Decision**: `createOpenRouterText(modelId, apiKey, config)` from
  `@tanstack/ai-openrouter` is generic over the catalog-typed union
  `OpenRouterTextModels`. Runtime ids come from the live catalogue and may not
  exist in the installed union (new models, `:free` variants). The single
  cast needed (`modelId as OpenRouterTextModels`) lives only in
  `server/lib/openrouter/text-adapter.ts`, with an inline justifying comment
  (Constitution I), after the id has been validated as currently eligible
  (free, text in/out, ≥32,000 tokens) by the catalogue service. No other
  module casts.
- **Rationale**: The cast is unavoidable at the adapter boundary if runtime
  selection is supported, and it is safe there because eligibility is checked
  server-side first (FR-003 fallback also resolves here). Confining it to one
  lib file keeps the exception auditable.
- **Alternatives considered**: Restricting the dropdown to the adapter's static
  catalog union (rejected: catalogue drifts, free-variant ids are exactly the
  ones most likely missing; spec requires live free-model choice with fallback
  when a model disappears); bypassing the adapter with raw SDK chat calls
  (rejected: loses structured-stream validation semantics of Constitution II).

## 4. Model settings: temperature, output cap, retry

- **Decision**: Server-side `chat()` call uses `stream: true`,
  `outputSchema: AnalysisSchema`, the versioned system prompt, and
  `modelOptions: { temperature: 0.2, maxCompletionTokens }` (adapter forwards
  these OpenRouter base options). `maxCompletionTokens` is the run output
  allowance (spec FR-033): the minimum of the selected model's reported
  maximum output capacity (`topProvider.maxCompletionTokens` in the
  catalogue, §6) and the context remaining after the estimated input and
  the 1,024-token safety margin. When the provider reports no maximum, the
  remaining-context term alone bounds the allowance. There is no fixed
  app-wide ceiling and no preferred target size. Estimated input tokens are
  defined deterministically as
  `ceil((system prompt + user message characters) / 4)` over the assembled
  messages the prompt builder produces. Before any upstream call, the service
  preflight-blocks the run (typed `context_too_large`, no upstream spend)
  only when estimated input + 1,024 safety margin ≥ the selected model's
  context length, i.e. no context remains for output (clarified FR-007/
  SC-012, §12); there is no fixed output reserve. Inputs are never silently
  truncated. Retry is configured only at the adapter/SDK layer
  (`retryCodes: ['429', '5XX']` in `OpenRouterConfig`), exactly one automatic
  retry on rate limiting (2 upstream attempts total, clarified FR-026); no
  application-level retry loop wraps the structured stream.
- **Rationale**: Temperature ≈0.2 favors consistent scoring across runs
  (spec prompt §6.4). Eligible models are free (completion price zero), so a
  larger allowance costs the user nothing per token, while the former fixed
  8,192 ceiling was the proven truncation cause: a realistic full analysis
  (10 gaps, 8 checks, 5 rewrites, unbounded keyword/strength lists) runs to
  ≈8,185 visible tokens before any reasoning tokens, which spend the same
  `maxCompletionTokens` budget on reasoning models. Free models report
  maxima far above 8,192 (catalogue `topProvider.maxCompletionTokens`), so
  the allowance follows the downstream model's own capacity, bounded by
  remaining context. Never request above the reported maximum: a provider
  may silently clamp to the routed endpoint's lower limit, recreating
  invisible truncation. Longer allowances can mean longer waits, which
  SC-010 already covers (no completion-time guarantee; cancel via FR-028).
  The installed types note the structured-output call itself is not retried
  by `chat()` retry, and the exactly-one SDK-level 429 retry preserves
  FR-026's bound (one retry, then tell user to try another model) without
  duplicating partial output. The allowance is the total completion budget:
  on reasoning models it covers reasoning plus visible JSON with no reserved
  reasoning fraction (clarified FR-033), so cut-off at the total cap remains
  ordinary truncation (FR-027).
- **Alternatives considered**: Fixed 8,192-token ceiling for all models
  (rejected: arbitrary, below most free models' reported maxima, and the
  direct cause of `finish_reason=length` truncation on full analyses);
  fixed ~3,000-token target with the allowance shrunk to meet it (rejected:
  completeness within the model's own capacity outranks brevity, FR-033,
  and reasoning tokens make any fixed visible target truncation-prone);
  omitting `maxCompletionTokens` to rely on provider defaults (rejected:
  defaults are unpredictable and can sit below the reported maximum,
  silently truncating); app-level retry of the whole run (rejected: can
  emit a second partial stream and double-spend quota); provider defaults
  for temperature (rejected: scoring consistency across models is a product
  requirement).

## 5. Hosting: long-running server vs serverless

- **Decision**: Target a long-running Node.js ≥26 server process for v1
  (existing TanStack Start server handlers, `npm run build` + Node serving).
  Single instance assumed, consistent with the existing in-memory session
  store from `001`. Client disconnect/new-run abort propagates via
  `request.signal` into the chat `abortController`.
- **Rationale**: Free models may stream for tens of seconds to minutes;
  duration-limited serverless functions would truncate runs unpredictably and
  break FR-013/SC-010 behavior. Single-instance is the already-accepted
  limitation of the session design; this feature adds no cross-instance state
  (no persistence), so scaling out later only requires replacing the session
  store, as already documented in `001`.
- **Alternatives considered**: Serverless functions (rejected for v1: stream
  duration limits vs slow free models); durable/resumable stream storage
  (`toServerSentEventsResponse` durability adapters exist in the installed
  SDK) (deferred: complexity with no Phase 0 requirement — runs are
  single-client, replace-on-new-run, and explicitly non-resumable in spec
  behavior).

## 6. Model catalogue source, filtering, and capability tiers

- **Decision**: Fetch the catalogue server-side via the existing
  `@openrouter/sdk` client (`Models.list`, text-output models) inside
  `server/lib/openrouter/model-catalog.ts`, with a short in-memory cache
  (5-minute TTL, no user data in the cache key). Map each model to the shared
  `ModelOption` DTO in the catalogue service:
  - eligible iff `pricing` is zero (prompt and completion `"0"`), input and
    output modalities include `text`, and `contextLength ≥ 32,000` (or null →
    ineligible);
  - the reported maximum output capacity (`topProvider.maxCompletionTokens`,
    possibly null) is retained server-side alongside pricing as the ceiling
    source for the run output allowance (FR-033, §4); it is internal
    catalogue data like pricing and is never sent to the client;
  - tier `structured` iff `supportedParameters` includes `structured_outputs`;
  - tier `json-mode` iff it includes `response_format` but not strict
    structured outputs (adapter automatically falls back to JSON mode and adds
    the schema to the system prompt for these);
  - otherwise no structured-output support: excluded from the DTO list
    entirely and never selectable (clarified FR-002/SC-002 supersedes the
    earlier `none` tier).
    Default list shows `structured` tier only (FR-002); an explicit opt-in
    includes `json-mode` only. Default model (clarified FR-003) = among
    models selectable under FR-002 in the current list/run context, the one
    with the largest reported maximum output capacity, then context length
    descending, then model id ascending; models with no reported maximum
    rank below any model with a reported capacity. A selected id no longer
    eligible at run start falls back to that default with user notification.
- **Rationale**: This is the only source that carries pricing, context length,
  modalities, and supported parameters together, which FR-001/FR-002 filtering
  and tagging require. Server-side fetching keeps any key usage server-only,
  avoids shipping a several-hundred-KB catalogue to every client, and the TTL
  bounds upstream calls while still detecting removed models between runs.
- **Alternatives considered**: Client-side catalogue fetch (rejected: exposes
  catalogue handling to every client, no caching benefit, larger payloads);
  static hard-coded model list (rejected: drifts, breaks FR-003 fallback);
  the adapter's static model-meta union as the eligibility source (rejected:
  no pricing/context truth, stale by construction); context-length-first
  default sort (rejected: superseded by clarified FR-003 — largest reported
  output capacity first aligns the default with the FR-033 allowance).

## 7. CV file parsing per format, limits, and failure behavior

- **Decision**: One server parse service behind distinct extractors, selected
  by validated type (extension + MIME/sniffed content, never filename alone):
  - PDF: `unpdf` `extractText` (pdf.js-based, Node-friendly, no worker setup)
  - DOCX: `mammoth` raw-text extraction
  - ODT: `fflate` unzip → `content.xml` → extract `text:p`/`text:span` content
    in document order with entity decoding (plain text only). Fidelity rules:
    each `text:p` becomes one newline-terminated line; inline
    `text:span`/`text:a` content concatenates without added spaces beyond
    source text nodes; table-cell paragraphs emit in document order joined by
    tabs within a row line; headings remain plain lines (no Markdown `#`
    conversion in v1); repeated whitespace inside a paragraph collapses to
    single spaces. Fixtures must cover headings, lists-as-paragraphs, and a
    table (tasks/test phase)
  - TXT / Markdown (.md): UTF-8 decode of the file bytes as-is
    All formats share the same guardrails: ≤10 MB rejection, 15-second parse
    timeout (abort/race), extracted-text non-empty check (scanned/image-only PDF
    and empty files fail with the spec's clear error, FR-006), and warnings
    carried in the parse response as metadata-only strings (counts/pages/error
    codes — never content excerpts, per FR-030). Parse errors never
    return partial success text to start a run on.
- **Rationale**: Each dependency is the smallest maintained tool for its
  format (Constitution IX justification): `unpdf` avoids pdf.js worker/layout
  plumbing in Node; `mammoth` is purpose-built for DOCX text; ODT needs only a
  zip reader plus content.xml text extraction, so a full office-suite parser
  would be speculative weight. Typed extractors keep failures attributable
  (unsupported/too-large/empty/parse-failed) for the contract error codes.
- **Alternatives considered**: One all-format office parser package (rejected:
  opaque extraction quality for headings/dates that ATS checks depend on,
  heavier dependency surface); LibreOffice headless conversion (rejected:
  native binary operational burden for v1, and only needed for legacy `.doc`,
  which is out of scope); OCR for scanned PDFs (rejected: spec requires a
  clear error, not OCR, for image-only PDFs); client-side parsing (rejected:
  spec's server parse step, consistent limits/enforcement, file never needs
  third-party handling).

## 8. Authentication context and CSRF for the new POST actions

- **Decision**: Web transports resolve the session exactly like existing auth
  server functions (`getCookie(SESSION_COOKIE)` → session service
  `getSession`), producing a plain server-only auth context `{ userId,
  apiKey }` passed to services; services never see `Request`, cookies, or
  headers (Constitution Article V). Models/parse/analyze all require a valid
  session (401 → client redirects to sign-in, FR-029). CSRF protection is a
  small middleware check in `server/middleware/csrf.ts`: POST actions require
  a same-origin signal (`Sec-Fetch-Site: same-origin`, falling back to
  `Origin` host equality with `Host`); failure rejects before any parsing or
  model call (Story 7 scenario 6). Existing cookies already carry `HttpOnly` /
  `SameSite=Lax` from `001`.
- **Rationale**: Reuses the proven session mechanism instead of inventing a
  second auth scheme, keeps credential handling in one server seam
  (Constitution III), and same-origin checks are the proportionate CSRF
  defense for a cookie-authenticated, same-origin app — no token plumbing
  through the streaming client.
- **Alternatives considered**: CSRF token header/cookie pair (deferred:
  stronger for cross-origin APIs, unnecessary complexity for same-origin-only
  v1; revisit if a non-browser client is ever allowed); relying on
  `SameSite=Lax` alone (rejected: Lax does not cover all same-site POST
  forgery shapes the spec scenario requires rejecting); checking auth in
  services (rejected: violates transport-agnostic service signatures).

## 9. Debug metadata: raw text, timing, delivery mode, derived values

- **Decision**: The container derives debug data client-side from hook state:
  `partial`/`final`/`error`/`messages` from `useChat`; run start timestamp at
  send; time-to-first-field = first moment `partial` becomes non-empty;
  delivery mode = progressive if any non-empty partial was observed before
  final, else all-at-once; raw model text on validation failure is read from
  the error's structured-output metadata (`metadata.tanstack.rawText`, error
  code `structured-output-parse-failed` in the installed types) through a
  small typed guard, shown only in the debug view. Derived score/band/
  priorities come exclusively from the shared pure scoring functions applied
  to `final ?? partial` categories — never from model output. Model id and
  rubric/prompt version (Constitution V) are displayed as run metadata.
  Raw text is never logged client- or server-side anywhere, including
  developer-mode diagnostics — debug view only (clarified FR-030,
  Constitution IV).
- **Rationale**: All required debug signals exist in hook state/metadata, so
  no extra wire format is needed; deriving mode/timing client-side matches
  what the user actually saw. Shared scoring guarantees the displayed score
  is identical wherever computed and unit-testable without a model.
- **Alternatives considered**: Server-computed debug envelope events
  (rejected: duplicates hook state, risks leaking content into logs);
  asking the model for overall score/band (rejected by spec FR-024 —
  derived values must be app-computed for cross-model consistency);
  treating any non-empty `final` arrival as progressive (rejected: mislabels
  all-at-once models, which SC-004 tuning needs to distinguish).

## 10. Prompt and rubric versioning

- **Decision**: The system prompt (evidence rules, untrusted-data rule,
  field order, category list, limits, plain-language output-shape description
  for JSON-mode models) lives in `server/services/cv-analysis/prompt.ts`
  exporting `ANALYSIS_PROMPT_VERSION` and `RUBRIC_VERSION` constants plus a
  builder that produces the system prompt and the `<cv>`/`<job_description>`
  user message from validated inputs. Any prompt/rubric change bumps the
  version constants in the same change.
- **Rationale**: Constitution V requires prompts/rubrics versioned in
  dedicated modules with the generating model/rubric recorded per result;
  centralizing also makes Phase 0 cross-model tuning a one-file iteration.
- **Alternatives considered**: Inline prompt strings in the service or route
  (rejected: unversioned, untestable); external prompt files/CMS (rejected:
  speculative infrastructure for a single-module prompt).

## 11. OpenRouter lib consolidation under `server/lib/openrouter/`

- **Decision**: All OpenRouter construction lives in one folder,
  `server/lib/openrouter/`, with one factory per file (Article VI):
  `client.ts` (existing OAuth SDK client, moved from
  `server/lib/openrouter-client.ts`), `text-adapter.ts` (§3), and
  `model-catalog.ts` (§6). The move is a no-behavior-change file move done as
  its own task/step before feature logic uses the new paths, with the sole
  existing importer (`pkce-service.ts`) updated in the same move
  (Constitution Article VIII.1: file moves separated from logic edits).
  This supersedes the earlier flat prefixed filenames
  (`openrouter-client.ts`, `openrouter-text-adapter.ts`,
  `openrouter-model-catalog.ts`) wherever they appeared in Phase 0 notes.
- **Rationale**: One folder for one external system makes construction,
  caching, and mocking discoverable in a single pass and prevents feature
  code from instantiating OpenRouter itself — exactly Article VI's "one place
  to configure, one place to mock." Filenames drop the redundant `openrouter-`
  prefix because the folder already carries the namespace.
- **Alternatives considered**: Flat prefixed files at `server/lib/` top level
  (superseded by the manual plan structure edit: everything OpenRouter-related
  composed in one place); per-feature lib folders under
  `services/cv-analysis/` (rejected: violates the zone rule that external
  construction lives in `server/lib`, and `001` auth already depends on the
  shared client).

## 12. Post-clarification decisions: input maxima, context-fit preflight, privacy storage

- **Decision**: Consolidated from the 2026-12-15 clarification session (spec
  Clarifications). (a) Transport maxima in `analyzeRequestParamsSchema`:
  `cvText` ≤1,000,000 chars, `jobDescription` ≤100,000 chars — schema
  violations are 400 `invalid_request`; these are DoS guards, not eligibility
  (the 10 MB upload cap and context-fit rule govern eligibility).
  (b) Context-fit preflight (§4 estimator): block before upstream only when
  estimated input + 1,024 margin ≥ selected model context (no context
  remains for output), typed `context_too_large` (422) with
  larger-context/shorten guidance; never truncate silently (FR-007/SC-012,
  as clarified: no fixed output reserve). Runs that pass receive output
  allowance up to the selected model's reported maximum bounded by
  remaining context (FR-033, §4) — no fixed ceiling and no reserve floor.
  (c) Privacy-notice
  acknowledgement lives in `client/lib/cvAnalysisPrivacyNotice.ts`:
  key `rmc_cv_analysis_privacy_notice_v1`, boolean acknowledgement only (no
  CV/JD/results), `try/catch` around browser storage with in-memory fallback
  for the current page session when storage is unavailable (notice then
  reappears next fresh page/profile load). (d) Catalogue default selection
  is deterministic per clarified FR-003 — largest reported maximum output
  capacity first (unreported ranks below reported), then context descending,
  then id ascending, within the FR-002 selectable pool (§6).
- **Rationale**: Each item was the deferred half of a spec clarification:
  maxima bound request size before parsing cost, the estimator makes the
  output cap and preflight exactly testable, and a dedicated client lib
  module keeps acknowledgement storage out of the container and unit-testable
  with mocked storage (spec FR-008 per-browser-profile scope).
- **Alternatives considered**: Provider-only context errors (rejected in
  clarification Q2: wasted spend, non-deterministic); character maxima equal
  to the 10 MB file cap (rejected: megabyte-scale JSON bodies for a text
  that context-fit would block anyway); acknowledgement in container-local
  state only (rejected: lost on reload, contradicts per-profile scope);
  server-side acknowledgement records (rejected: server persistence of user
  state for zero benefit, privacy surface).

## 13. Tooling gate remediation (Constitution VI / analyze D2)

- **Decision**: Add enforcement as a foundational tooling task in the next
  tasks regeneration, before feature code: package.json scripts
  `lint` (`oxlint src`) and `format:check` (`oxfmt --check src`) using the
  already-present `.oxlintrc.json`/`.oxfmtrc.json` and dev binaries; husky
  pre-commit hook running `lint` + `format:check`; CI workflow
  (`.github/workflows/ci.yml`) running `npm ci`, `lint`, `format:check`,
  `typecheck`, `test`, `build`. Scoping to `src/` keeps the gate green
  against pre-existing non-src files while covering all feature code.
  Husky is the one new dependency, justified directly by Constitution VI's
  pre-commit mandate (IX: smallest standard tool for the requirement).
- **Rationale**: Executed evidence (analyze rerun) showed configs/binaries
  exist but nothing runs them — no script, CI, or hook — so the plan's
  earlier PASS claim was false. This decision corrects the gate honestly:
  design is compliant once these tasks land; until then enforcement is
  absent and the plan says so (§VI row, post-design re-evaluation).
- **Alternatives considered**: Claiming editor/CI-out-of-repo enforcement
  (rejected: unverifiable, contradicts VI text); lint-staged (rejected:
  husky alone is smaller for whole-`src` fast checks); scoping checks to
  staged files only (rejected: can pass while tree is red).

## 14. Automated accessibility verification tooling (clarified SC-011)

- **Decision**: Verify WCAG 2.1 AA by automated axe checks in
  component/container tests **plus** manual keyboard/screen-reader audit —
  neither alone sufficient (clarified SC-011). Automated layer: dev-only
  `jsdom`, `@testing-library/react`, and `axe-core` (exact at install);
  component/container test files opt into jsdom with the
  `// @vitest-environment jsdom` pragma so the default node environment for
  server/shared tests is unchanged, render with Testing Library, and assert
  zero critical/serious axe violations on the rendered container. Manual
  layer stays in quickstart/polish: keyboard-only upload→run→debug-toggle
  flow and a screen-reader pass over error/stream announcements.
- **Rationale**: SC-011 is an explicit measurable compliance criterion, which
  justifies the three dev-only dependencies under Constitution IX (no
  production footprint). jsdom component tests catch label/contrast/focus/
  live-region regressions at construction time per component — the gap the
  analyze E1 finding identified — while automation alone cannot verify
  keyboard operability or announcement quality, hence the retained manual
  audit. Per-file environment pragmas avoid reconfiguring the whole suite.
- **Alternatives considered**: Manual audit only (rejected by clarification:
  late, non-regressive coverage); axe via Playwright browser e2e (rejected
  for Phase 0: heavier browser infrastructure than component-level checks
  need; revisit if e2e testing is adopted); Lighthouse CI (rejected:
  page-level scores do not assert component-level WCAG rules); `vitest-axe`
  wrapper (rejected: thin wrapper over the same axe-core — direct `axe-core`
  run is one less dependency to pin, wrapper acceptable if implementer
  finds matcher ergonomics decisive).
