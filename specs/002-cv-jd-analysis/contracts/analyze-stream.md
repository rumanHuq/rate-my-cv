# Contract: Analyze Stream

`POST /api/analyze` — thin route → `transports/web/analyze` → analysis
service → server-sent events. Consumed client-side via
`useChat({ connection: fetchServerSentEvents('/api/analyze'), outputSchema:
AnalysisSchema })` from `@tanstack/ai-react` / `@tanstack/ai-client`.

## Request

AG-UI run input (parsed by `chatParamsFromRequest`), authenticated +
same-origin checked, with per-run data in `forwardedProps` (chat body params),
re-validated server-side by `analyzeRequestParamsSchema`:

| Field                    | Type                                          | Notes                                                          |
| ------------------------ | --------------------------------------------- | -------------------------------------------------------------- |
| `modelId`                | string, required                              | Must currently be eligible (else FR-003 fallback applies)      |
| `cvText`                 | string, required, non-empty, ≤1,000,000 chars | Extracted text returned by `/api/cv/parse`                     |
| `jobDescription`         | string, required, non-empty, ≤100,000 chars   | User-entered JD text                                           |
| `includeNonStrictModels` | boolean, optional                             | Records the model's tier visibility choice for fallback checks |

Client-sent message content is only a run trigger; the server builds the
actual system/user messages (versioned prompt module; CV/JD delimited as
untrusted data) from the validated fields above. `threadId`/`runId` from the
run input are used for correlation and abort handling only.

## Response: SSE stream

One run = one stream. Events follow the TanStack AI structured-stream
lifecycle; client-visible semantics:

- **Analyzing state within 1 second** of send (SC-010), then live `partial`
  sections in order: summary → categories → keywords → gaps → ATS checks →
  rewrites (FR-010). Models without streaming structured output emit no
  partials and a single terminal result instead (FR-013).
- **Final** (terminal, validated): the complete `Analysis` object against
  `analysisSchema` (see `data-model.md`). This is the only state presented
  as a final result (FR-012).
- **Validation failure** (terminal): no final object; error metadata carries
  the structured-output failure with the model's raw text
  (`metadata.tanstack.rawText`, code `structured-output-parse-failed`) for
  the debug view only. Last partial remains on screen (FR-027). User-facing
  message MUST be the exact exemplar: `We couldn't complete this analysis because the model's answer didn't match the expected format. Please try again or switch models.`
- **Rate limit** (terminal, after exactly one automatic SDK-layer retry —
  2 upstream attempts total, no app-level retry loop): user-facing message
  MUST be `This free model is busy right now. Please wait a moment or try another model.` (FR-026).
- **Truncation** (terminal): user-facing message MUST be
  `The model's answer was cut off before it finished. Please try again or choose a model with a larger output limit.`
- **Other upstream error** (terminal): user-facing message MUST be
  `The model couldn't complete this analysis. Please try again or switch models.`
  Error exemplars are contract text: changing one requires updating this
  contract (clarified FR-027).

Debug-view data (live partial JSON, final-or-error+raw, time to first field,
time to final, progressive vs all-at-once, raw per-message parts toggle) is
derived client-side from hook state/metadata per FR-014 — no extra endpoint.

## Abort semantics

- Client disconnect, cancel, or page leave aborts the upstream model request
  (`request.signal` → chat abort controller). No orphan generation continues.
- Starting a new run cancels the previous run server-side via the same abort
  path; its partial is discarded client-side and never mixed into the new
  run (FR-028). Parallel runs are not kept.
- There is no resume/replay in v1: a closed stream is a finished run.

## Errors before streaming

| Status                                                                       | Body | Meaning |
| ---------------------------------------------------------------------------- | ---- | ------- |
| Bodies carry `error` plus the exact exemplar `message` for that code (same   |
| cross-contract exemplars as `cv-parse.md` where codes coincide); changing an |
| exemplar requires updating this contract.                                    |

| 401 | `{ "error": "unauthenticated", "message": "Please sign in to continue." }` | No valid session → sign-in redirect, no run started |
| 401 | `{ "error": "session_expired", "message": "Your session has ended. Please sign in with OpenRouter again." }` | Pre-call credential check auth-rejected (003 FR-010); session cookie cleared, run never starts. Mid-stream auth rejections arrive as in-stream terminal `session_expired` errors instead (client signs out + lands with notice) |
| 403 | `{ "error": "csrf_rejected", "message": "This action was blocked for security reasons. Please try again from the app." }` | Forged/cross-site request; nothing parsed or sent upstream |
| 400 | `{ "error": "invalid_request", "message": "Some information for this analysis is missing or too large. Please check your CV, job description, and model selection, then try again." }` | Malformed run body or failed `forwardedProps` validation (missing/empty/oversized CV, JD, or model) |
| 409 | `{ "error": "no_eligible_model", "message": "No free model is currently available for this analysis. Please try again later." }` | No eligible free model available to run/fall back to |
| 422 | `{ "error": "context_too_large", "message": "This CV and job description are too large for the selected model. Please choose a larger-context model or shorten the inputs." }` | Context-fit preflight blocked the run before any upstream call (estimated input + 1,024 margin ≥ selected model context, i.e. no context remains for output; no fixed output reserve). Passing runs receive output allowance up to the selected model's reported maximum bounded by remaining context, with no fixed app ceiling (FR-007/FR-033 as clarified). Inputs are never silently truncated (FR-007/SC-012) |

Once streaming starts, failures are in-stream terminal events (above), never
HTTP errors mid-stream. Nothing in the response ever contains the user's API
key, and no CV/JD text is logged server-side (FR-030/FR-031) — diagnostic
logs carry only model id, input/output sizes, latency, and error codes.
