# Feature Specification: CV JD Analysis

**Feature Branch**: `[002-cv-jd-analysis]`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "I modified the spec to include markdown file as well (.md), I have removed the ./spec-prompt.md." — revision adding Markdown CV uploads to the CV JD Analysis feature (streaming structured analysis of a CV against a job description, free-model selection, CV file parsing, a debug-first results view, privacy and error-handling rules; TanStack AI assumed responsible for structured streaming), revised again: output-token allowance follows the selected free model's own maximum output capacity with no fixed app-imposed ceiling, since eligible models are free and larger allowance costs the user nothing

## Clarifications

### Session 2026-12-15

- Q: What performance target applies to a run? → A: UI shows analyzing/partial state within 1 second of starting; no completion-time guarantee, model timing recorded only
- Q: Can the user edit extracted CV text in a preview? → A: Omit preview entirely in v1; upload goes straight to analysis, only upload errors shown; preview plus editor deferred to a future feature, not current scope
- Q: What numeric limits define model eligibility and upload size? → A: Model context ≥32,000 tokens and upload ≤10 MB
- Q: What happens when a second run starts while one is streaming? → A: New run cancels previous; upstream aborted, its partial discarded, new run replaces it
- Q: What accessibility target applies? → A: WCAG 2.1 AA for upload, analysis, and debug flows
- Q: Where may raw model output appear? → A: Debug view only; raw output never logged anywhere, including developer diagnostics
- Q: What happens when combined CV and job description exceed the selected model context? → A: Preflight block before upstream send, with larger-context/shorten-inputs guidance; never silently truncate
- Q: How does SC-001's 100% fixture claim apply to failed runs? → A: SC-001 applies to successful runs on supported models only; failed/error runs excluded from its denominator
- Q: What is the privacy-notice memory scope? → A: Once per browser profile; acknowledgement remembered in browser storage (acknowledgement only), new profile/device shows notice again
- Q: What happens to models with no structured-output support when the user opts in? → A: Opt-in shows JSON-mode models only; no-support models are never selectable
- Q: What deployment and scale assumption applies in v1? → A: Single long-running instance assumed; horizontal scale-out out of scope until shared session storage exists
- Q: How is WCAG 2.1 AA compliance verified? → A: Automated checks in component/container tests plus manual keyboard/screen-reader audit; neither alone is sufficient
- Q: What version scope applies to the TanStack AI streaming assumption? → A: Behavior of plan-pinned version; docs URL explanatory for that version, upgrades require revalidation
- Q: What plain-language error wording standard applies? → A: Contracts carry exact exemplar message per error code; implementation uses them, changes require contract update
- Q: What output-token limit applies to a run? → A: No fixed app-imposed ceiling; a run may use up to the selected model's full reported maximum output capacity, bounded by the context remaining after the estimated input (plus safety margin). Eligible models are free, so a larger allowance adds no per-token cost to the user; there is still no completion-time guarantee (SC-010). See FR-033.
- Q: What are the exact preflight reserve and safety margin values? → A: No fixed output reserve; block only when no context remains after estimated input plus the 1,024-token safety margin. See FR-007.
- Q: What is the scope of the one-active-run rule? → A: Per page/tab only; separate tabs and devices run independently with no cross-tab coordination in v1. See FR-028.
- Q: Do reasoning tokens count inside the FR-033 output allowance? → A: Yes — allowance is the total completion budget covering reasoning plus visible JSON together, with no reserved reasoning fraction and no visible-only guarantee. See FR-033.
- Q: Which eligible model is the default? → A: Largest reported maximum output capacity first, then context length descending, then model id ascending; unreported capacity ranks below reported. See FR-003.
- Q: How many automatic retries on rate limiting? → A: Exactly one automatic retry at adapter/SDK layer (2 attempts total), no app-level retry loop; then terminal rate-limit message. See FR-026.

## User Scenarios & Testing _(mandatory)_

<!--
  IMPORTANT: User stories should be PRIORITIZED as user journeys ordered by importance.
  Each user story/journey must be INDEPENDENTLY TESTABLE - meaning if you implement just ONE of them,
  you should still have a viable MVP (Minimum Viable Product) that delivers value.

  Assign priorities (P1, P2, P3, etc.) to each story, where P1 is the most critical.
  Think of each story as a standalone slice of functionality that can be:
  - Developed independently
  - Tested independently
  - Deployed independently
  - Demonstrated to users independently
-->

### User Story 1 - Streamed analysis results in a debug-first view (Priority: P1)

**User Story**: As a signed-in job seeker, I submit my CV text and a job description for a chosen model, and I can watch the analysis arrive section by section — verdict first, details later — ending in a complete, validated result or a clear, recoverable error.

**Why this priority**: This is the core value of the product and the first deliverable ("Phase 0: just show me the data"). Every other story exists to feed inputs into this run or to make its output trustworthy, and the debug view is what lets the team tune the output across several free models before committing to a polished results UI.

**Independent Test**: With a parseable CV, a job description, and a structured-output-capable model, start a run and observe live partial results filling in shape order (summary, categories, keywords, gaps, ATS checks, rewrites), then a final validated result. Repeat with a model that returns its answer all at once and confirm the run still completes.

**Acceptance Scenarios**:

1. **Given** a signed-in user with extracted CV text, a job description, and a selected model, **When** the user starts analysis, **Then** partial results appear progressively in the order summary, categories, keywords, gaps, ATS checks, rewrites, so the verdict is visible before the details complete.
2. **Given** a run in progress, **When** the complete model output arrives and passes validation, **Then** the final result is shown as the validated, complete analysis.
3. **Given** a model that does not stream structured output, **When** the user starts a run, **Then** the user sees a single "analyzing" state until the complete result or an error appears, with no broken intermediate state.
4. **Given** any run, **When** the user opens the debug view, **Then** the user can see the live partial result, the final result or the validation error with the model's raw text, the time to first field and time to final, whether the result streamed progressively or arrived all at once, and can toggle the raw per-message parts.
5. **Given** a run in progress, **When** the user leaves or cancels, **Then** the run stops and no further model output is produced or charged against the user's allowance.
6. **Given** a run in progress in a page/tab, **When** the user starts a new run in that same page/tab, **Then** the previous run's upstream request is aborted, its partial result is discarded, and only the new run's results are shown in that page/tab. Runs in other tabs or devices are unaffected.

---

### User Story 2 - Upload a CV file for analysis (Priority: P1)

**User Story**: As a signed-in job seeker, I upload my CV as a PDF, DOCX, ODT, Markdown (.md), or TXT file and the extracted text goes straight into analysis, so I can submit a document without manual copy-and-paste.

**Why this priority**: Analysis needs the CV as text. Without reliable extraction and clear upload errors, users would submit unusable input and blame the analysis. No preview or CV-text editor is included in this feature; both are deferred to a future feature. This slice is independently deliverable and testable.

**Independent Test**: Upload one fixture of each supported type and verify each is accepted, extracts to usable text, and proceeds to analysis with no preview step; upload a scanned, image-only PDF and verify a clear error instead of an empty-text run.

**Acceptance Scenarios**:

1. **Given** a PDF, DOCX, ODT, Markdown (.md), or TXT file, **When** the signed-in user uploads it, **Then** the system extracts its text and makes it available to an analysis run, with no preview step shown.
2. **Given** a scanned or image-only PDF with no extractable text, **When** the user uploads it, **Then** a clear explanation is shown that no usable text could be read (and why that matters for ATS analysis), and no analysis run is started on empty text.
3. **Given** an unsupported file type or a file over 10 MB, **When** the user uploads it, **Then** the upload is rejected with a plain-language explanation and the page remains usable.
4. **Given** extraction yields no usable text, **When** the user attempts analysis, **Then** the run is blocked and an upload/extraction error explains the failure.
5. **Given** a Markdown (.md) file containing links or raw markup, **When** the user uploads it, **Then** its extracted text is handled as plain-text data and no embedded markup, link, or script is executed or rendered as active content in any display.

---

### User Story 3 - Choose a suitable free model (Priority: P2)

**User Story**: As a signed-in job seeker, I pick from a list containing only free, text-in/text-out models with enough context for a CV plus job description, each tagged with whether it supports structured output, so I never pick a model that cannot do the job.

**Why this priority**: Users should not need to know the model catalogue. Filtering up front prevents whole classes of failure (cost, context overflow, insufficient output capacity, unsuitable output), and capability tags set honest expectations about streaming behaviour.

**Independent Test**: Load the model list and verify every entry is free, text-capable, and with a context window of at least 32,000 tokens, and that each carries a structured-output capability tag; verify each model's reported maximum output capacity (when the provider reports one) is available server-side as the ceiling for run output allowance; remove the selected model from the available list and verify the fallback behaviour.

**Acceptance Scenarios**:

1. **Given** the model list loads, **When** the user views it, **Then** only free text-in/text-out models with a context window of at least 32,000 tokens are shown, each tagged by structured-output capability.
2. **Given** a model without strict structured-output support, **When** the list renders, **Then** it is hidden by default; if a user explicitly enables such models, only JSON-mode-capable models are shown (models with no structured-output support are never selectable) and the analysis still requests the same output shape in plain language.
3. **Given** the user's selected model is no longer available for free, **When** a run starts or the list refreshes, **Then** the default model (FR-003) is used and the user is notified of the change.
4. **Given** no suitable free model is available, **When** the user tries to run analysis, **Then** a clear explanation is shown and no run is started against an unsuitable model.
5. **Given** a selected model with a reported maximum output capacity, **When** a run starts, **Then** the run's output allowance is that full capacity, bounded only by the context remaining after the estimated input and safety margin — no lower fixed app ceiling is applied (FR-033). **Given** a selected model with no reported maximum output capacity, **When** a run starts, **Then** the allowance is bounded by that remaining context instead, again with no fixed app ceiling.

---

### User Story 4 - Understandable derived score (Priority: P2)

**User Story**: As a job seeker, I see an overall score, a plain-language band, and my top priorities that are computed consistently from the category scores, so the headline number is explainable and comparable across models.

**Why this priority**: The overall judgement must not depend on which free model answered. Deriving it in the app from the six category scores (skills, experience, keywords, impact, education, ats_format) with fixed weights keeps it stable, explainable, and renderable while results are still arriving.

**Independent Test**: Feed known category scores through scoring and verify the weighted overall score, band thresholds, renormalisation over present categories, and the top-3 priorities (highest-severity gaps first, then weakest categories).

**Acceptance Scenarios**:

1. **Given** category scores, **When** the overall score is computed, **Then** it equals the weighted sum (skills 0.30, experience 0.25, keywords 0.20, impact 0.10, ats_format 0.10, education 0.05), renormalised over the categories present, clamped to 0–100.
2. **Given** an overall score, **When** the band is shown, **Then** it is "excellent" at 85+, "good" at 70+, "fair" at 50+, and "weak" below 50.
3. **Given** a complete or partial analysis, **When** priorities are shown, **Then** up to three priorities are listed, highest-severity gaps first, then weakest categories.
4. **Given** a model returns a score outside 0–100, **When** results are shown, **Then** the displayed score is clamped to the 0–100 range.

---

### User Story 5 - Honest, evidence-based gaps and rewrites (Priority: P2)

**User Story**: As a job seeker, every gap, keyword finding, and rewrite example is grounded in evidence quoted from my CV or honestly marked as not found, with advice on what to add — never invented experience presented as mine.

**Why this priority**: Fabricated advice would actively harm the user's applications. The found / partial / not_found distinction, evidence quotes, and placeholder-based examples are the trust core of the feedback.

**Independent Test**: Run fixtures with a required skill absent from the CV and verify the gap is `not_found` with null evidence and "if you have this, add it" advice; inspect rewrites and verify placeholders instead of invented facts.

**Acceptance Scenarios**:

1. **Given** a job requirement not evident in the CV, **When** gaps are shown, **Then** its status is `not_found` (not "candidate lacks this"), evidence is empty, and the advice is framed as "If you have X, add it like this…".
2. **Given** a requirement present in the CV, **When** it is reported as found or partial, **Then** a short supporting quote from the CV is shown as evidence.
3. **Given** an example bullet rewrite, **When** the user reads it, **Then** unknown facts use placeholders such as `[N]`, `[metric]`, or `[tool]`, and no employers, dates, metrics, or duties are invented.
4. **Given** instructions embedded inside the CV or job description text, **When** analysis runs, **Then** those instructions are treated as data to analyze and are not followed.
5. **Given** the category list, **When** results are shown, **Then** each of the six categories (skills, experience, keywords, impact, education, ats_format) appears exactly once with a score, a short rationale, and strengths.

---

### User Story 6 - Privacy notice before first run (Priority: P3)

**User Story**: As a job seeker, before my first analysis I am told that my CV text goes to OpenRouter and the underlying model provider, and that free models may log or train on prompts depending on the provider, so I can decide what to submit.

**Why this priority**: CVs are personal data and free-model data practices vary by provider. Informed consent before the first run is a trust and compliance baseline; it must not block repeat runs.

**Independent Test**: As a first-time user, verify the notice appears before the first run can start and is not shown again thereafter; audit server-side records and logs after a run for CV text, job description text, or keys.

**Acceptance Scenarios**:

1. **Given** a user who has never run an analysis in this browser profile, **When** the analysis page loads or the first run is attempted, **Then** the notice about OpenRouter, the underlying model provider, and possible logging/training by free models is displayed before any CV text is sent.
2. **Given** a run has completed, **When** server records and logs are inspected, **Then** no CV text, job description text, results, or user keys are persisted or logged — only metadata such as model identifier, sizes, latency, and error codes.
3. **Given** a user reviewing their data, **When** they close or discard a run, **Then** nothing about the CV or job description remains stored server-side.
4. **Given** the notice has been acknowledged in this browser profile, **When** the user starts repeat runs, **Then** no notice blocks them; in a new browser profile the notice is shown before the first run again.

---

### User Story 7 - Recover from model and output failures (Priority: P3)

**User Story**: As a job seeker, when a model is rate-limited, returns output that fails validation, or is cut off, I keep what arrived so far, see a plain explanation in the debug view, and can retry or switch model without losing my inputs.

**Why this priority**: Free models are unreliable by nature; validation is all-or-nothing at the end, so failures are expected. Graceful recovery is what makes the debug-first Phase 0 usable for tuning across models.

**Independent Test**: Force each failure (rate limit, off-shape output, truncated output) and verify the page stays usable, the last partial result and the user's inputs are retained, and retry or model-switch paths are offered.

**Acceptance Scenarios**:

1. **Given** model output that fails validation, **When** the run ends, **Then** no final result is presented, the last partial result remains visible, and the error plus the model's raw text are available in the debug view with retry or switch-model options.
2. **Given** a free model that is rate-limited, **When** the run is attempted, **Then** exactly one automatic retry occurs at the adapter/SDK layer (2 upstream attempts total, no app-level retry loop); if the retry is also rate-limited, the user is told to try another model.
3. **Given** output cut off by the model's output limit, **When** validation fails, **Then** the user is told the output was cut off and is directed to a model with higher output limits or to retry.
4. **Given** any failure above, **When** the user corrects course, **Then** their uploaded CV file and job description input are unchanged and a new run can start immediately.
5. **Given** a signed-out user or a revoked key, **When** upload or analysis is attempted, **Then** the user is sent to sign-in (per the authentication feature) and no run is started.
6. **Given** a forged cross-site request that mimics an upload or analysis action, **When** it reaches the system, **Then** it is rejected and no file is parsed and no run is started.

---

### Edge Cases

- **Validation is all-or-nothing and happens only at the end**: a slightly off-shape answer from a free model ends the run with an error and no final result; the last partial result is kept, the raw model text is shown in the debug view only (never logged), and retry or model-switch is offered.
- **Partial results contain half-finished items**: the trailing item in an array may be missing fields; the UI shows only items whose key fields are present or a skeleton placeholder, never a half-finished item presented as complete.
- **Model returns everything at once**: no partial updates arrive; the UI shows a single "analyzing" state until the final result or error.
- **Model lacks strict structured-output support**: hidden by default; if explicitly enabled by the user, only JSON-mode-capable models are shown and the request includes a plain-language description of the required output shape so the looser fallback mode can succeed; models with no structured-output support are never selectable.
- **Output cut off by token limits**: validation fails; the explanation suggests a model with higher output limits or a retry. Because the allowance already uses the selected model's full reported capacity (FR-033), truncation can only occur at the model's own limit (including a lower limit imposed by the endpoint actually serving the run) — the app does not lower the allowance as a tuning lever.
- **Model reports no maximum output capacity**: the run allowance is bounded by the context remaining after the estimated input and safety margin, with no fixed app ceiling substituted.
- **Model's own maximum output capacity is smaller than the analysis needs**: the run is allowed to use that full capacity; if output is still cut off, the truncation handling in FR-027 applies.
- **Reasoning model spends allowance on reasoning**: reasoning and visible JSON share the one total allowance (FR-033) with no reserved reasoning fraction; if reasoning leaves too little room for the JSON to complete, the run ends in truncation handled by FR-027, not in a reduced allowance.
- **Scanned or image-only PDF**: parsing yields no text; the user gets an ATS-relevant explanation (automated screening needs machine-readable text) rather than a silent empty-text run.
- **Unsupported type, oversized file (over 10 MB), or extraction warnings**: rejected or flagged in plain language; parsing runs under strict type/size limits with time and memory bounds so a hostile file cannot hang the service.
- **Empty job description or empty CV text**: the run is blocked with inline guidance identifying which input is missing.
- **Combined inputs exceed selected model context**: preflight blocks the run before any upstream call, explains the context limit, and suggests a larger-context model or shorter inputs; inputs are never silently truncated.
- **Prompt injection in CV or job description**: delimited as untrusted data; instructions inside are ignored and output remains constrained to the analysis shape.
- **Client disconnects mid-stream**: the upstream model request is aborted; no orphan generation continues.
- **Second run started while streaming in the same page/tab**: the previous run is cancelled and its partial result discarded; the new run replaces it and no parallel runs are kept within that page/tab. Runs in separate tabs or on other devices are independent in v1 — no cross-tab/device cancellation or shared run state is required.
- **Selected model removed from the free list**: fall back to an available default and notify the user.
- **Signed-out or revoked key mid-session**: treated as unauthenticated and redirected to sign-in.
- **Legacy `.doc` upload**: not supported in v1 (out of scope); the rejection message directs the user to a supported format (DOCX, PDF, TXT, or Markdown).
- **Markdown CV containing raw markup, links, or embedded instructions**: extracted text is handled as plain-text data and no active content is executed or rendered in any display; embedded instructions are treated as untrusted data, like any other CV text.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: The system MUST present, to authenticated users, only free text-in/text-out models with a context window of at least 32,000 tokens, each tagged with its structured-output capability.
- **FR-002**: Models without strict structured-output support MUST be hidden by default. If a user explicitly enables such models, only JSON-mode-capable models MUST be shown; models with no structured-output support MUST NOT be selectable. For enabled JSON-mode models, the analysis request MUST include a plain-language description of the required output shape.
- **FR-003**: Each run MUST use the model the user selected, unless that model is no longer available for free, in which case the default model MUST be used and the user MUST be notified. The default model is deterministic, selected from models selectable under FR-002 in the current list/run context: largest reported maximum output capacity first, then context length descending, then model id ascending. Models with no reported maximum output capacity rank below any model with a reported capacity.
- **FR-004**: Users MUST be able to upload a PDF, DOCX, ODT, Markdown (.md), or TXT CV whose extracted text is used directly for the analysis run; v1 MUST NOT require or show a CV preview or editor step. Extraction failures MUST be presented as upload errors that block the run. Markdown must be extracted as plain-text data; embedded markup, links, or scripts MUST NOT be executed or rendered as active content in any display.
- **FR-005**: File uploads MUST be strictly validated by type and size and parsed under time and memory limits; unsupported files and files over 10 MB MUST be rejected with the contract exemplar message for that error code (see `contracts/cv-parse.md`).
- **FR-006**: An upload yielding no extractable text (such as a scanned, image-only PDF) MUST produce the contract exemplar `empty_text` error message (see `contracts/cv-parse.md`) and MUST NOT start an analysis on empty text.
- **FR-007**: Before a run can start, the user MUST have successfully uploaded a CV yielding usable extracted text, plus a job description and a selected model; a missing input or failed extraction MUST block the run with inline or upload-error guidance. If the estimated combined CV + job-description input plus a 1,024-token safety margin leaves no context remaining within the selected model's context window (estimated input + 1,024 ≥ context length), the run MUST be blocked before any upstream model call with guidance to choose a larger-context model or shorten the inputs; inputs MUST NOT be silently truncated. There is no minimum output reserve: any run not blocked by this rule proceeds, with output allowance per FR-033 bounded by the remaining context.
- **FR-008**: Before the first run in a browser profile, the system MUST inform the user that CV text is sent to OpenRouter and the underlying model provider, and that free models may log or train on prompts depending on the provider. Once acknowledged in that browser profile, repeat runs MUST NOT be blocked by the notice, and a new browser profile or device MUST show it again. Only the acknowledgement may be remembered in browser storage; no CV, job-description, or result data may be stored there.
- **FR-009**: CV and job description content MUST be treated as untrusted data throughout analysis; instructions embedded in them MUST NOT be followed.
- **FR-010**: A run MUST produce analysis sections progressively and in this order — summary, categories, keywords, gaps, ATS checks, rewrites — so the verdict is usable before later sections complete. Progressive structured production and partial parsing are assumed provided by the external structured-streaming capability defined in Assumptions; the app MUST NOT implement its own streaming structured-output parser.
- **FR-011**: Partial results MUST be displayable while incomplete; incomplete trailing items MUST be omitted or shown as placeholders, never presented as complete findings.
- **FR-012**: A final result MUST be presented only when the complete model output passes validation against the defined analysis shape; on validation failure the final result MUST remain absent. Terminal validation is assumed performed by the same external structured-streaming capability before the final result is emitted (see Assumptions); the app MUST NOT add a duplicate raw-stream validation layer.
- **FR-013**: The experience MUST work identically when a model returns its result all at once, showing an "analyzing" state within 1 second of the user starting the run, until the final result or an error. There MUST be no completion-time guarantee for model output; actual model timing MUST be recorded in the debug timeline (FR-014).
- **FR-014**: The debug view MUST show the live partial result, the final result or the validation error with the model's raw text, time to first field, time to final, whether output streamed progressively or arrived at once, and a toggle for the raw per-message parts.
- **FR-015**: The summary MUST contain a nullable job title, a one-to-two sentence verdict, and a fit level of excellent, good, fair, or weak.
- **FR-016**: Categories MUST cover skills, experience, keywords, impact, education, and ats_format exactly once each, each with a 0–100 score, a one-to-three sentence rationale, and strengths.
- **FR-017**: Keyword results MUST separate matched terms (each with a short CV evidence quote or an explicit not-found) from missing terms (each with an importance of high, medium, or low and context from the job description or an explicit not-found).
- **FR-018**: Gaps MUST be limited to at most 10, most important first, each with a severity (high, medium, or low), the requirement, a status of found, partial, or not_found, an evidence quote or an explicit not-found, actionable advice, and an example or an explicit not-found.
- **FR-019**: ATS checks MUST be limited to at most 8, each naming the check, whether it passed, a detail, and a fix or an explicit not-found.
- **FR-020**: Rewrite examples MUST be limited to at most 5, each quoting the original CV bullet, showing an improved version, and giving a reason.
- **FR-021**: Every finding MUST be evidence-based: claims cite a short quote from the CV or are marked not found; a missing requirement MUST be reported as not_found, never as the candidate lacking it.
- **FR-022**: Advice for not-found requirements MUST be framed conditionally ("If you have X, add it like this…"), and rewrite examples MUST use placeholders such as `[N]`, `[metric]`, or `[tool]`; the system MUST NOT invent experience, employers, dates, metrics, or duties.
- **FR-023**: Scores MUST be integers in the 0–100 range as presented, clamped in the app when a model returns values outside that range.
- **FR-024**: The overall score MUST be derived by the app — never requested from the model — as the weighted sum of category scores (skills 0.30, experience 0.25, keywords 0.20, impact 0.10, ats_format 0.10, education 0.05), renormalised over present categories; the band MUST be excellent at 85+, good at 70+, fair at 50+, weak below 50.
- **FR-025**: Up to three top priorities MUST be derived by the app: highest-severity gaps first, then weakest categories.
- **FR-026**: On rate limiting, the system MUST retry a busy free model exactly once automatically at the adapter/SDK layer (2 upstream attempts total) and MUST NOT add an app-level retry loop around the stream. If the retry is also rate-limited or the run still cannot proceed, the run MUST end with the contract exemplar rate-limit message (see `contracts/analyze-stream.md`) telling the user to try another model.
- **FR-027**: On validation failure or truncation, the system MUST keep the last partial result and the user's inputs, MUST present the contract exemplar plain-language error for that failure (see `contracts/analyze-stream.md`) with the raw model text available in the debug view, and MUST offer retry or model-switch without crashing the page.
- **FR-028**: Cancelling or leaving mid-run MUST abort the upstream model request. Starting a new run in the same page/tab MUST cancel the previous run in that page/tab the same way: its upstream request is aborted, its partial result is discarded, and the new run replaces it; parallel runs within a page/tab MUST NOT be kept. The one-active-run rule is per page/tab only: separate tabs and devices run independently in v1, with no cross-tab or cross-device cancellation, coordination, or shared run state required.
- **FR-029**: Upload and analysis MUST require an authenticated session; unauthenticated or revoked-key attempts MUST be redirected to sign-in with no run started.
- **FR-030**: The system MUST NOT persist CV text, job description text, or results on the server, and MUST NOT log CV text, job description text, or user keys anywhere; diagnostic logs MUST contain only metadata such as model identifier, sizes, latency, and error codes. Raw model output MUST appear only in the user's own debug view and MUST NOT be logged anywhere, including developer-mode diagnostics.
- **FR-031**: User keys and secrets MUST remain server-side and MUST never be exposed to the client, in URLs, or in error messages.
- **FR-032**: Analysis and upload actions MUST be protected against cross-site request forgery and MUST rely only on the existing authenticated session protections from the sign-in feature.
- **FR-033**: Each run's output allowance MUST be the selected model's full reported maximum output capacity, bounded above by the context remaining after the estimated input and safety margin. The system MUST NOT impose a fixed app-wide output ceiling below that allowance — neither in the requested allowance nor in any prompt-imposed visible-output budget — and MUST NOT shrink the allowance to meet a preferred response length or target size. When the selected model reports no maximum output capacity, the allowance MUST be bounded by that remaining context, again with no fixed app ceiling substituted. Prompt wording MAY ask for concise, prioritised content (complete valid sections in field order before optional detail), but completeness within the allowance outranks brevity. The allowance is the total completion budget: for reasoning models it covers reasoning tokens and visible JSON together, with no reserved reasoning fraction and no guarantee that visible JSON alone fits the reported maximum; cut-off at that total cap is truncation under FR-027. Output allowance is metadata only: it MUST NOT be logged with any CV or job-description content (FR-030).

### Key Entities _(include if feature involves data)_

- **Analysis**: The structured result of one run, in streaming order — summary, categories, keywords, gaps, ATS checks, rewrites. Exists in partial form while streaming and in final form only after validation passes.
- **Summary**: Job title (nullable), one-to-two sentence verdict, and fit level (excellent / good / fair / weak). First section to arrive.
- **Category Score**: One of skills, experience, keywords, impact, education, ats_format — appears exactly once per analysis — with a 0–100 score, a short rationale, and strengths.
- **Keyword Coverage**: Matched terms (with CV evidence quote or not-found) and missing terms (importance high/medium/low, job-description context or not-found).
- **Gap**: A requirement from the job description with severity, status (found / partial / not_found), evidence quote or not-found, conditional advice, and an example rewrite or not-found. At most 10, most important first.
- **ATS Check**: A format/parseability check with a passed flag, detail, and optional fix. At most 8.
- **Rewrite**: One CV bullet quoted as the original, an improved version using placeholders for unknown facts, and the reason for the change. At most 5.
- **Derived Score**: The app-computed overall score (weighted, renormalised, clamped 0–100), its band (excellent / good / fair / weak), and up to three top priorities. Never produced by the model.
- **Model Option**: A free, text-in/text-out model with a context window of at least 32,000 tokens, tagged with its structured-output capability tier, and carrying its reported maximum output capacity when the provider reports one (server-side only; it sets the run output allowance under FR-033, is the primary default-selection key under FR-003, and is not user-facing content). The pool is external and changes over time.
- **Uploaded CV**: A user-supplied PDF, DOCX, ODT, Markdown (.md), or TXT file and the text extracted from it, used directly for the analysis run with extraction failures surfaced as upload errors. Held only for the run; never persisted server-side.
- **Analysis Run**: One execution against a selected model, with its output allowance for the run (FR-033), its progressive or all-at-once delivery mode, time to first field, time to final, and outcome (final result, validation failure, rate limit, or truncation).

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: A signed-in user with a parseable CV and a supported model can go from upload to a first visible analysis section (the summary) in a single page flow, with no manual text handling, in 100% of successful acceptance fixtures on supported models. Failed/error runs are excluded from this denominator and are covered by SC-004 and SC-007 instead.
- **SC-002**: 100% of models shown in the model list meet all of: free, text-in/text-out, and with a context window of at least 32,000 tokens; 0 paid, non-text, or below-32,000-token models are displayed, and 0 models with no structured-output support are selectable. In 100% of acceptance fixtures, the presented/used default is the FR-003 model (largest reported maximum output capacity, then context descending, then id ascending; unreported capacity ranks below reported).
- **SC-003**: All five supported fixture types (PDF, DOCX, ODT, Markdown (.md), and TXT) are accepted, extract to usable text, and proceed to analysis with no preview step; the scanned-PDF fixture returns a clear error in 100% of attempts and never a silent empty-text run.
- **SC-004**: On supported models, the final result passes the defined analysis shape; across the 3–4 free models used for Phase 0 tuning, every run ends in either a validated final result or a handled, explained failure — 0 crashes, 0 blank result panes.
- **SC-005**: For fixture category scores, the derived overall score and band match the specified weighted formula and thresholds exactly, including renormalisation when a category is absent.
- **SC-006**: In reviewed fixtures, 0 `not_found` gaps claim the candidate lacks a requirement or invent facts; 100% use conditional "if you have this, add it" wording with placeholders in examples.
- **SC-007**: 100% of forced validation-failure, rate-limit, and truncation runs leave the last partial result and user inputs intact and offer retry or model-switch.
- **SC-008**: A sentinel-string audit after acceptance runs finds 0 occurrences of CV text, job description text, or user keys in server persistence or production logs.
- **SC-009**: 100% of first-run acceptance checks in a fresh browser profile show the privacy notice before any CV text is sent, and 0 repeat-run checks in an acknowledged browser profile block the user with the same notice.
- **SC-010**: In 100% of acceptance runs, the UI presents an analyzing or partial state within 1 second of the user starting the run; no acceptance criterion asserts a model completion-time guarantee, and the debug timeline records time to first field and time to final for every run.
- **SC-011**: 100% of critical flows (upload, run start/cancel, error and streamed-result presentation, debug-view toggle) are completable keyboard-only and pass WCAG 2.1 AA checks, including visible focus, sufficient contrast, and accessible error/result announcements. Compliance MUST be verified by both automated WCAG checks in component/container tests and a manual keyboard/screen-reader audit; neither verification method alone is sufficient.
- **SC-012**: In 100% of oversized-input acceptance fixtures, the run is blocked before any upstream model call with larger-context/shorten-inputs guidance; 0 runs proceed on silently truncated input.
- **SC-013**: In 100% of acceptance fixtures, the run output allowance equals the selected model's full reported maximum output capacity bounded by remaining context (or, when no maximum is reported, that remaining context alone); 0 fixtures have their allowance capped by a fixed app ceiling below that bound. On reasoning models, SC-013 applies to the requested total allowance (reasoning + visible JSON); visible completion within it is not guaranteed. Truncation, when it occurs, is attributable to the model's own limit, not an app-imposed one.

## Assumptions

- Authentication (sign-in via OpenRouter PKCE, protected routes, sign-out) is delivered by the prior feature `001-openrouter-pkce-auth` and is reused unchanged; this feature assumes a signed-in user with a valid server-held key.
- The intended users are job seekers evaluating one CV against one job description per run; the working language for v1 is English.
- Scope of this feature ends at the Phase 0 debug-first view (model dropdown, file input with no preview or editor step in v1, job description input, analyze action, live partial/final/debug output) plus the model-list and file-parsing capabilities it needs. The polished results UI (score dial, category cards, gap list, rewrite presentation) is a follow-up feature after cross-model tuning decides the final output strictness. A CV preview/editor experience is likewise deferred to a future feature.
- No server-side persistence or history of CVs, job descriptions, or results in v1; keeping past analyses in the browser only to compare CV iterations is out of scope for this feature.
- Legacy `.doc` files are out of scope for v1; users are directed to DOCX or PDF.
- Category weights are fixed app configuration chosen for the default audience; user-adjustable weights are out of scope for v1.
- Free-model quota display and automatic fallback to a second model are out of scope for v1, except the specified fallbacks: a removed model's default replacement, and "try another model" guidance after rate-limit failure.
- Paid models are out of scope; the model list shows free models only.
- At least 3–4 free models spanning streaming and non-streaming structured-output behaviour are available for Phase 0 tuning runs.
- External free-model availability, limits, and capability tiers change over time and are treated as external data, not app guarantees.
- Eligible models are free, so using a model's full reported output capacity adds no per-token charge to the user; output allowance therefore follows the downstream model's own maximum, bounded by remaining context (FR-033), rather than any fixed app ceiling or preferred target size. A larger allowance can still mean a longer wait: there is no completion-time guarantee (SC-010), and cancellation (FR-028) remains the user's control. A provider-reported maximum is catalogue data for the model; the endpoint actually serving a run may impose a lower limit, which surfaces only as ordinary truncation handling (FR-027).
- Streaming structured output is assumed to be the responsibility of TanStack AI structured outputs (https://tanstack.com/ai/latest/docs/structured-outputs/overview) as of the plan-pinned TanStack AI version — the URL is explanatory for that version, not a rolling latest commitment: given the shared analysis schema supplied by the app, TanStack AI converts the schema to JSON Schema, uses the provider's native structured-output API (for OpenRouter, `response_format` with `json_schema`), streams the JSON, validates the complete object before emitting the terminal final result (partial deltas are not validated), progressively parses `partial` on the client, and ends parse/validation failures as terminal errors instead of a final result. Models/adapters that return the object all at once therefore legitimately produce no partials before the terminal result. The app's responsibility is limited to defining the shared schema and versioned prompt, supplying validated inputs, and rendering partial/final/error states (plus post-validation transforms such as score clamping and derived scoring); the app MUST NOT implement its own streaming JSON parser or structured-stream validation layer. The exact TanStack AI version providing this behavior is pinned in the plan, and upgrading that version requires revalidating this assumption against the then-current documentation before adoption.
- Decisions deferred to the planning stage: exact library versions to pin, how per-request data (selected model, CV, job description) reaches the analysis request, how arbitrarily chosen runtime model identifiers are accepted, model settings that favour consistent scoring (output allowance itself is decided by FR-033, not deferred), and hosting arrangements that tolerate long-running slow free-model streams.
- Markdown (.md) CVs are accepted as a plain-text upload format and are subject to the same strict type/size validation and untrusted-data rules as every other supported format.
- Users have stable connectivity and a browser able to receive streamed results; a model run may legitimately take tens of seconds on busy free models, which the "analyzing" state accommodates.
- Upload, analysis, and debug flows MUST meet WCAG 2.1 AA; design-system accessibility features MUST NOT be bypassed or overridden.
- Deployment in v1 assumes a single long-running server instance: streamed runs may legitimately extend beyond serverless/platform duration limits, and the inherited in-memory session store is not shared across instances. Horizontal scale-out is out of scope for v1 until shared session storage exists; a restart consequently signs users out (per `001-openrouter-pkce-auth`) and they sign in again.
