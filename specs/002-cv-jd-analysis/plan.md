# Implementation Plan: CV JD Analysis

**Branch**: `002-cv-jd-analysis` | **Date**: 2026-12-15 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/002-cv-jd-analysis/spec.md`

## Summary

Deliver the Phase 0 debug-first vertical slice for CV JD Analysis on the existing
TanStack Start app: an authenticated user picks an eligible free OpenRouter model,
uploads a CV (PDF/DOCX/ODT/Markdown/TXT, ≤10 MB, no preview/editor in v1), pastes a
job description, and watches a structured analysis stream in schema order
(summary → categories → keywords → gaps → ATS checks → rewrites) in a debug view
showing live partial, validated final or error+raw text, timing, delivery mode, and
raw message parts. The overall score, band, and top priorities are derived in app
code from category scores, never requested from the model. CV/JD text and user keys
are never persisted or logged server-side; everything runs behind the existing
OpenRouter PKCE session from `001-openrouter-pkce-auth`.

Technical approach (see `research.md` for decisions and alternatives): shared Zod
contracts are the single source of truth for the analysis shape, model options,
parse results, and derived scoring. Thin TanStack file routes delegate to web
transports (auth + CSRF + validation), which call transport-agnostic services;
services obtain OpenRouter access only through `server/lib/openrouter` factories. Analysis
uses `@tanstack/ai` `chat({ stream: true, outputSchema })` with the
`@tanstack/ai-openrouter` adapter against the versioned server prompt module, and
the client consumes it via `useChat({ outputSchema, connection:
fetchServerSentEvents(...) })`. Per-run data (model, CV text, job description)
travels in the chat body's `forwardedProps` and is re-validated server-side.
The analysis service preflight-blocks oversized combined input before any
upstream call (FR-007/SC-012, research.md §12).

## Technical Context

**Language/Version**: TypeScript (strict), Node.js ≥26 runtime, npm only
(Constitution XII; enforced by `package.json` engines)

**Primary Dependencies**: Existing `@tanstack/ai` 1.13.1 (exact), `@tanstack/ai-react`
1.4.0 (exact), `@tanstack/ai-client` 1.5.0 (exact), `@tanstack/ai-openrouter`
pinned exact 1.2.0 at implementation, `@openrouter/sdk` 1.5.232, `zod` 4.x.
New parser dependencies (exact-pinned at install, justified in research.md):
`unpdf` (PDF text), `mammoth` (DOCX), `fflate` (ODT zip container). Dev-only
accessibility test dependencies (exact at install, research.md §14):
`jsdom`, `@testing-library/react`, `axe-core`. TanStack
React/Router/Start and Mantine already present. The TanStack structured-streaming
assumption is scoped to these pinned versions (spec Clarifications 2026-12-15);
upgrading any of them requires revalidating that assumption.

**Storage**: None for feature data. No persistence of CV/JD/results server-side
(FR-030). The existing in-memory session `Map` from `001` remains the single
credential store (single-instance limitation carried forward unchanged).

**Testing**: Vitest (existing `npm test`), colocated unit tests (`*.test.ts`)
with LLM and auth/session mocked (Constitution VIII); component/container
accessibility tests run under a per-file jsdom environment with axe-core
assertions plus manual keyboard/screen-reader audit (clarified SC-011,
research.md §14); `npm run typecheck`;
`npm run lint` and `npm run format:check` (scripts/CI/pre-commit added by the
§13 tooling remediation — they do not exist in the repo yet today);
`npm run build`; manual Phase 0 validation against 3–4 free models per
`quickstart.md`; sentinel-string audit for SC-008.

**Target Platform**: Long-running Node.js ≥26 server (TanStack Start server
handlers) on a single instance for v1 — the spec's recorded deployment
assumption (Clarifications 2026-12-15): horizontal scale-out is out of scope
until shared session storage exists. Serverless/streaming-duration-limited
hosting is rejected for v1 because slow free models may stream for extended
periods (see research.md).

**Project Type**: Web application (single project, zone architecture:
`client` / `server` / `shared` under `src/`)

**Performance Goals**: UI presents analyzing/partial state within 1 second of
run start (SC-010). No model completion-time guarantee. Parse of a ≤10 MB file
completes well within a 15-second parser timeout. Debug timeline records time to
first field and time to final for every run.

**Constraints**: Upload ≤10 MB, strict type validation, parse time/memory
bounds; analyze inputs `cvText` ≤1,000,000 chars and `jobDescription`
≤100,000 chars (transport maxima, research.md §12) with context-fit preflight
blocking only input that leaves no context after the 1,024-token margin
(no fixed output reserve; run output allowance follows the selected model's
reported maximum bounded by remaining context, with no fixed app ceiling —
FR-007/FR-033 as clarified, research.md §4); model eligibility context
≥32,000 tokens, no-support models never selectable, default model = largest
reported output capacity among selectable models (FR-003 as clarified);
one active run per page/tab (new run in same page/tab cancels previous,
FR-028 as clarified); keys server-side only, never logged
(FR-030/FR-031); CSRF protection on POST actions (FR-032); WCAG 2.1 AA
(SC-011). Horizontal scale-out is out of scope while sessions are in-memory.

**Scale/Scope**: One page flow on the protected `/app` surface: model dropdown,
file input (no preview/editor), job-description textarea, analyze action, live
partial/final/debug output. Five upload fixture types. 3–4 free models for
Phase 0 tuning. Polished results UI, history, quota display, `.doc`, and
user-adjustable weights are out of scope (spec Assumptions).

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-check after Phase 1 design._

### Pre-design evaluation

| Principle                    | Gate | Planned compliance                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I. Type Safety               | PASS | Strict TS; Zod schemas in `shared/contracts` are the single source for analysis shape, API boundaries, and model options; no `any`. The one runtime-model-id cast lives at the `server/lib/openrouter/text-adapter.ts` boundary with a justifying comment (catalog-typed adapter vs live model ids), input first validated against the eligible catalog.                                                                                                                                                                                                                                                       |
| II. Structured AI Output     | PASS | `chat({ outputSchema: AnalysisSchema, stream: true })` server-side and the same schema in client `useChat`; final shown only after validation. No free-text parsing of LLM responses anywhere; raw text surfaces only as debug metadata on validation failure.                                                                                                                                                                                                                                                                                                                                                 |
| III. Secrets and Credentials | PASS | User key read only from the server-side session record inside web transports, passed as plain auth context to services/lib; never sent to client, URLs, or logs. Env access stays in `server/config` only.                                                                                                                                                                                                                                                                                                                                                                                                     |
| IV. Privacy                  | PASS | CV/JD are PII: no server persistence, never log raw content anywhere including developer diagnostics (metadata only: model id, sizes, latency, error codes); discard/close leaves nothing server-side. Privacy notice before first run in a browser profile (FR-008); raw model output debug-view only (clarified FR-030).                                                                                                                                                                                                                                                                                     |
| V. Reproducible AI Behavior  | PASS | System prompt and rubric live in a dedicated versioned module (`server/services/cv-analysis/prompt.ts`) exporting prompt/rubric version identifiers; every result/debug view carries model id + rubric version.                                                                                                                                                                                                                                                                                                                                                                                                |
| VI. Code Quality Tooling     | PASS | Oxlint/oxfmt configs and binaries are present today, but no lint/format script, CI workflow, or pre-commit hook exists yet — that prior claim is corrected. Remediation is a foundational tooling task before feature code: `lint`/`format:check` scripts scoped to `src`, husky pre-commit, and a CI workflow running lint/format:check/typecheck/test/build (research.md §13). Gate is PASS for this design conditional on that task landing; until it lands repo enforcement is absent and must not be claimed otherwise. Any lint-rule disable requires an inline justification, no blanket file disables. |
| VII. Project Structure       | PASS | Zone architecture followed (see Project Structure): shared contracts imported by both sides, client never imports server runtime except established server-function stubs (not used here — HTTP routes + client `fetch`), transports thin, services transport-agnostic (plain args + explicit auth context + AbortSignal, no `Request`/cookies), naming per Article VII, feature slug `cv-analysis` identical across zones.                                                                                                                                                                                    |
| VIII. Testing                | PASS | Colocated Vitest units for scoring, parsing, filtering, prompt/schema, transports with faked chat/catalog and session; LLM calls never hit network in tests.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| IX. Simplicity               | PASS | Smallest vertical slice (Phase 0 debug view); three small parser dependencies each justified in research.md; no new framework, store, or persistence layer.                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| X. Spec-Driven Workflow      | PASS | Built from approved spec + this plan; open decisions resolved in research.md before tasks.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| XI. UI Consistency           | PASS | Mantine components (Select, FileInput/Dropzone, Textarea, Button, Alert, Code, Skeleton) via theme; accessibility features not bypassed; WCAG 2.1 AA per SC-011 verified by automated axe-core component/container tests plus manual keyboard/screen-reader audit — neither alone sufficient (clarified SC-011, research.md §14).                                                                                                                                                                                                                                                                              |
| XII. Tooling & Runtime       | PASS | Node ≥26, npm only; no other package manager referenced.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

No gate violations. Complexity Tracking therefore has no entries.

### Post-design re-evaluation

Re-checked after Phase 1 design (data-model, contracts, quickstart): all gates
remain PASS. Design artifacts keep the analysis shape in one shared Zod schema,
keep keys/content out of persistence and logs, keep services free of HTTP types,
and keep the single model-id cast at the `server/lib/openrouter/` boundary. No new exceptions arose. Principle VI's PASS is conditional on the §13 tooling remediation task landing (lint/format scripts, husky pre-commit, CI workflow — all absent today); until that task completes, repo-level enforcement does not exist and must not be claimed. Re-aligned 2026-12-15 after the clarify session (FR-007 no-reserve preflight, FR-003 capacity-first default, FR-026 exactly-one retry, FR-028 per-page/tab runs, FR-033 reasoning-inclusive allowance): research/contracts/data-model updated in §4/§6/§12 and Constraints above; gates remain PASS with no new exceptions, and code alignment is tracked as tasks T061–T063.

## Project Structure

### Documentation (this feature)

```text
specs/002-cv-jd-analysis/
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 output (/speckit.plan command)
├── data-model.md        # Phase 1 output (/speckit.plan command)
├── quickstart.md        # Phase 1 output (/speckit.plan command)
├── contracts/           # Phase 1 output (/speckit.plan command)
│   ├── models-response.md
│   ├── cv-parse.md
│   └── analyze-stream.md
└── tasks.md             # Phase 2 output (/speckit.tasks command - NOT created by /speckit.plan)
```

### Source Code (repository root)

```text
src/
├── routes/                              # Thin TanStack Start file routes
│   └── api/
│       ├── models.ts                    # GET  -> transports/web/model-list
│       ├── cv/parse.ts                  # POST -> transports/web/cv-parse
│       └── analyze.ts                   # POST -> transports/web/analyze (SSE)
├── client/
│   ├── api/
│   │   └── cvAnalysisApi.ts             # Only client caller: models + parse fetch
│   ├── lib/
│   │   └── cvAnalysisPrivacyNotice.ts   # Acknowledgement-only browser storage (research §12)
│   ├── components/cv-analysis/
│   │   ├── DebugAnalysisView/DebugAnalysisView.tsx   # Presentational debug output
│   │   └── ...                          # Presentational controls (model, file, JD)
│   └── containers/cv-analysis/
│       └── AnalyzeCv/AnalyzeCv.tsx      # State-aware Phase 0 page (useChat owner)
├── server/
│   ├── lib/
│   │   └── openrouter/
│   │       ├── client.ts         # Existing OAuth SDK client (unchanged)
│   │       ├── text-adapter.ts   # TanStack adapter factory (model-id cast boundary)
│   │       └── model-catalog.ts  # Catalogue fetch/cache + eligibility mapping
│   ├── middleware/
│   │   ├── request-auth.ts              # Session -> server-only auth context
│   │   └── csrf.ts                      # Same-origin check for POST actions
│   ├── services/cv-analysis/
│   │   ├── model-catalog-service.ts     # Filter/tier/default logic (FR-001–FR-003)
│   │   ├── cv-parse-service.ts          # Type/size/time-bounded extraction (FR-004–FR-006)
│   │   ├── analysis-service.ts          # chat() stream, prompt assembly, settings
│   │   └── prompt.ts                    # Versioned system prompt + rubric version
│   └── transports/web/
│       ├── model-list.ts                # GET adapter (auth -> service)
│       ├── cv-parse.ts                  # POST adapter (auth+CSRF -> service)
│       └── analyze.ts                   # POST adapter (auth+CSRF -> service -> SSE)
└── shared/
    ├── contracts/cv-analysis/
    │   ├── analysis.schema.ts           # AnalysisSchema + DTOs (single source of truth)
    │   ├── analysis-scoring.ts          # Pure derived-score/band/priorities functions
    │   └── index.ts                     # Deliberate public surface (Article II exception)
    └── utils/                           # Existing zone utils (unchanged)
tests/                                   # Cross-cutting/e2e only; units colocated
```

**Structure Decision**: Single-project zone architecture already in the repo.
Feature slug `cv-analysis` is identical across `client/components`,
`client/containers`, `server/services`, and `shared/contracts` so the feature
is locatable/deletable in one pass (Article II rule 3). HTTP file routes stay
thin (path → transport), transports adapt `Request` → plain service arguments
(auth context, validated input, `AbortSignal`) and shape responses, services hold
business logic and obtain OpenRouter only via `server/lib/openrouter` factories.
All OpenRouter construction is consolidated in that one folder — `client.ts`,
`text-adapter.ts`, `model-catalog.ts`, one factory per file (Article VI) — and
the existing `server/lib/openrouter-client.ts` moves to
`server/lib/openrouter/client.ts` in a separate no-behavior-change move before
feature logic, updating its sole importer (`pkce-service.ts`) in the same move
(Article VIII.1). The
protected `/app` route renders the new `AnalyzeCv` container alongside/inside
the existing authenticated shell; route guard behavior from `001` is unchanged.

## Complexity Tracking

No constitution violations; no complexity exceptions to justify.
