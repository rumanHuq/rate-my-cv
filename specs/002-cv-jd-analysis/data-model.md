# Data Model: CV JD Analysis

Entities are defined by the shared Zod contracts in
`src/shared/contracts/cv-analysis/analysis.schema.ts` (single source of
truth, Constitution I/II). This document records fields, validation rules,
relationships, and state transitions; wire shapes live in `contracts/`.

## Analysis (final form)

The complete, validated model output for one run. Field order is normative:
it is the streaming/progressive rendering order (FR-010).

| Field        | Type            | Validation / notes                                                                                                                                           |
| ------------ | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `summary`    | Summary         | Required in final form                                                                                                                                       |
| `categories` | CategoryScore[] | Each of the six category ids exactly once in final form (enforced by prompt + app-side de-duplication on read; scoring renormalises over present categories) |
| `keywords`   | KeywordCoverage | Required                                                                                                                                                     |
| `gaps`       | Gap[]           | Max 10, most important first (prompt-enforced limit; app truncates defensively on read)                                                                      |
| `atsChecks`  | AtsCheck[]      | Max 8                                                                                                                                                        |
| `rewrites`   | Rewrite[]       | Max 5                                                                                                                                                        |

Schema design rule (forgiving model-facing shape): nullable fields instead of
required-but-missing, plain strings instead of tight enums where models drift,
and no numeric min/max bounds in the schema sent to the model — scores are
clamped to integer 0–100 in app code (FR-023). The same schema drives server
`chat({ outputSchema })` validation and client `useChat` partial/final typing;
`final` exists only after validation passes (FR-012).

### Summary

| Field      | Type                                | Notes                               |
| ---------- | ----------------------------------- | ----------------------------------- |
| `jobTitle` | string \| null                      | Null when not determinable          |
| `verdict`  | string                              | 1–2 sentences                       |
| `fitLevel` | `excellent \| good \| fair \| weak` | Plain-language band, model-assigned |

### CategoryScore

| Field       | Type                                                                    | Notes                                                           |
| ----------- | ----------------------------------------------------------------------- | --------------------------------------------------------------- |
| `id`        | `skills \| experience \| keywords \| impact \| education \| ats_format` | Exactly once each (FR-016)                                      |
| `score`     | number                                                                  | Presented clamped/rounded to integer 0–100 in app code (FR-023) |
| `rationale` | string                                                                  | 1–3 sentences                                                   |
| `strengths` | string[]                                                                | May be empty                                                    |

### KeywordCoverage

- `matched[]`: `{ term: string, evidence: string | null }` — evidence is a
  short CV quote or explicit not-found (null).
- `missing[]`: `{ term: string, importance: high \| medium \| low, context:
  string | null }` — context is job-description wording or null.

### Gap

| Field         | Type                            | Notes                                                                     |
| ------------- | ------------------------------- | ------------------------------------------------------------------------- |
| `severity`    | `high \| medium \| low`         | Drives ordering and top-priorities derivation                             |
| `requirement` | string                          | From the job description                                                  |
| `status`      | `found \| partial \| not_found` | Honest evidence status (FR-021)                                           |
| `evidence`    | string \| null                  | Short CV quote; null iff not found                                        |
| `advice`      | string                          | Conditional "If you have X, add it…" framing when not found (FR-022)      |
| `example`     | string \| null                  | Rewrite with `[N]`/`[metric]`/`[tool]` placeholders; never invented facts |

### AtsCheck

`{ check: string, passed: boolean, detail: string, fix: string | null }` —
max 8 (FR-019).

### Rewrite

`{ section: string, original: string, improved: string, reason: string }` —
max 5; `improved` uses placeholders for unknown facts (FR-020/FR-022).

## Analysis (partial form)

Client-side only, during streaming: deep-partial of the final shape (every
field/array element optional). Render rules (FR-011): show a section/item only
when its key fields are present; the trailing array item may be incomplete and
is shown as a skeleton/omitted, never as a complete finding. No stable
model-generated ids are relied on while streaming.

## DerivedScore (app-computed, never model output)

Pure functions in `shared/contracts/cv-analysis/analysis-scoring.ts`, applied
to final or partial categories:

- `overallScore(categories)`: Σ clamp(score, 0, 100) × weight ÷ Σ weights of
  present categories (renormalised), weights skills .30, experience .25,
  keywords .20, impact .10, ats_format .10, education .05; null when no
  categories present. Rounded to integer for display.
- `band(score)`: `excellent` ≥85, `good` ≥70, `fair` ≥50, else `weak`.
- `topPriorities(analysis)`: up to 3 — highest-severity gaps first (then
  weakest categories by score).

Duplicate category ids in model output: first occurrence wins in scoring;
missing categories are excluded via renormalisation (FR-024).

## ModelOption (client-safe DTO)

| Field            | Type                      | Notes                                             |
| ---------------- | ------------------------- | ------------------------------------------------- |
| `id`             | string                    | OpenRouter model id (may include `:free` variant) |
| `label`          | string                    | Display name                                      |
| `contextLength`  | number                    | Always ≥32,000 for listed models (FR-001)         |
| `capabilityTier` | `structured \| json-mode` | Drives default visibility (FR-002)                |

Server-internal catalogue fields (pricing, modalities, supported parameters,
reported maximum output capacity) are never sent to the client; the reported
maximum output capacity is retained server-side as the ceiling source for
the run output allowance (FR-033) and as the primary default-selection key
(FR-003). Default list = `structured` tier; opt-in toggle also shows
`json-mode` only. Models with no structured-output support are excluded from
the DTO entirely and are never selectable (clarified FR-002).
`defaultModelId` = among models selectable under FR-002 in the current list
context, largest reported maximum output capacity first (unreported ranks
below reported), then context length descending, then model id ascending
(clarified FR-003, research.md §6/§12).

## UploadedCV (transient, never persisted)

Server-side per request only: validated file bytes → extracted `text`
(UTF-8 string), `charCount`, `warnings[]`. Returned once to the client by the
parse endpoint and held in container memory only (no browser storage, no
server persistence — FR-030); sent back to the analyze endpoint as validated
`cvText` in `forwardedProps` for the run. Lifecycle ends with the run.

## AnalysisRun (run/debug metadata, client-side)

| Field                             | Type                                                                             | Notes                                                     |
| --------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `modelId`                         | string                                                                           | Selected (or fallback-applied) model                      |
| `outputAllowanceTokens`           | number                                                                           | Run output allowance: selected model's reported maximum bounded by remaining context, no fixed app ceiling (FR-033); metadata only, never logged with CV/JD content |
| `rubricVersion` / `promptVersion` | string                                                                           | From versioned prompt module (Constitution V)             |
| `startedAt`                       | timestamp                                                                        | At send                                                   |
| `firstFieldAt`                    | timestamp \| null                                                                | First non-empty partial observed                          |
| `finishedAt`                      | timestamp \| null                                                                | Final or terminal error                                   |
| `deliveryMode`                    | `progressive \| all-at-once \| unknown`                                          | Progressive iff partial observed before final             |
| `outcome`                         | `final \| validation-failed \| rate-limited \| truncated \| aborted \| replaced` | Terminal state                                            |
| `rawText`                         | string \| null                                                                   | Validation-failure debug view only; never logged anywhere |

### Run state transitions

```text
idle ──send──▶ streaming ──validation passes──▶ final
                  │
                  ├──validation fails / truncated──▶ failed (partial retained, debug raw text)
                  ├──rate-limited after retry──▶ failed (try-another-model guidance)
                  ├──user cancels / leaves──▶ aborted (upstream aborted)
                  └──new run started──▶ replaced (upstream aborted, partial discarded)
```

Oversized combined input is blocked pre-run by the context-fit preflight
(FR-007/SC-012) — no run is created and no upstream call is made; it is not a
run state. Upload/parse client states: `empty → parsing → ready | error`
(error blocks analysis, FR-006/FR-007). There is no server-side run/episode
state: each analyze POST is one run, and disconnect aborts upstream work.

## Relationships

- One **AnalysisRun** produces zero or one final **Analysis** (zero on any
  failure outcome) and any number of streamed partials.
- One **AnalysisRun** references exactly one **ModelOption** (post-fallback)
  and one **UploadedCV** text + one job description (validated inputs, not
  persisted entities).
- **DerivedScore** is computed from the final or partial **Analysis**;
  it is not stored anywhere.
- **ModelOption** list is external catalogue data, cached server-side for
  5 minutes; no database entity exists for models.
- The privacy-notice acknowledgement is a client-only boolean in browser
  storage (`client/lib/cvAnalysisPrivacyNotice.ts`), not a server entity and
  never accompanied by CV/JD/result data (FR-008).
