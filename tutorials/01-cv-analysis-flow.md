# How CV analysis works: upload → streamed verdict
⏱ ~9 min · 🎯 Level: senior frontend engineer, new to this codebase + LLM orchestration

> **TL;DR:** File becomes **plain text** server-side, then text + JD are re-validated and size-checked before sending with **one shared Zod schema** via TanStack AI. Partials stream in schema order, and only a terminal-validated object becomes `final`.

Previous: — · Next: [02 — What the LLM must output](02-llm-structured-output.md)

## 🎯 The Goal

Trace one real run end to end.

By the end: you can point at every hop, file, and failure exit.

## 🗺 The Big Picture

One run, left to right. Highlight = where Step 3 starts.

```mermaid
flowchart LR
    A["Browser: AnalyzeCv"] --> B["POST /api/cv/parse"]
    B --> C["POST /api/analyze SSE"]
    C --> D["streamAnalysis"]
    D --> E["chat outputSchema"]
    E --> F["OpenRouter free model"]
    F --> G["partial then final"]
    G --> H["Derived score + Debug"]
    style C fill:#ffd966,stroke:#333
```

**Read it like this:** parse happens once. Analysis is a separate POST that later sends the extracted text back.

## 🎬 Meet the Running Example

Maya, signed in via OpenRouter PKCE (feature `001`).

- Uploads `maya-cv.pdf` → **4,821 chars** extracted.
- Pastes JD: “Senior Frontend Engineer — React, TypeScript, Rust…”
- Picks a free model, clicks **Analyze**.

📱 **Frontend impact:** no preview step. Extracted text lives only in container memory until the run sends it back. See `src/client/containers/cv-analysis/AnalyzeCv/AnalyzeCv.tsx:200`.

---

## The Story

### Step 1 of 7: File becomes plain text (~1 min)

✅ Start · ▶️ Step 1 of 7 · ⬜ 2–7 ahead

**Takeaway: upload is extraction only, not analysis.**

No preview, no editor in v1 (FR-004).

`POST /api/cv/parse` (`multipart`, field `file`) returns:

```json
{ "text": "extracted CV text…", "charCount": 4821, "warnings": [] }
```

🔎 Code pointer: `specs/002-cv-jd-analysis/contracts/cv-parse.md:8`, schema at `src/shared/contracts/cv-analysis/analysis.schema.ts:114`.

Parser dispatch — content sniffed, never filename alone:

| Format | Detection | Extractor |
|---|---|---|
| PDF | `%PDF` magic | `unpdf` `extractText` |
| DOCX | zip + `word/document.xml` | `mammoth` raw text |
| ODT | zip + `content.xml` | `fflate`, paragraphs → lines, table cells tab-joined |
| TXT / `.md` | ext / MIME, fatal UTF-8 decode | bytes as-is, plain text |

Guards, all before analysis: **≤10 MB**, **15 s** timeout, non-empty text.

⚠️ Legacy `.doc` rejected outright (`src/server/services/cv-analysis/cv-parse-service.ts:70`).

Scanned/image-only PDF → `empty_text`. No run starts on empty text (FR-006).

🛑 **Good place to pause** — You are at: file → text. Self-check: why no preview in v1?

<details><summary>Answer</summary>Spec deferred preview/editor. Upload goes straight to a run; only upload errors block it (spec Clarifications, `spec.md:16`).</details>

### Step 2 of 7: Eligible model + privacy gate (~1 min)

✅ Step 1 done · ▶️ Step 2 of 7 · ⬜ 3–7 ahead

**Takeaway: the dropdown can only contain models that can finish the job.**

`GET /api/models` → catalogue service (`src/server/services/cv-analysis/model-catalog-service.ts:29`):

| Rule | Value |
|---|---|
| Price | prompt `"0"` **and** completion `"0"` |
| Modalities | text in **and** text out |
| Context | ≥ **32,000** tokens |
| Tier `structured` | `supportedParameters` includes `structured_outputs` |
| Tier `json-mode` | includes `response_format` only |
| No support | **excluded entirely**, never selectable |

Default list = `structured` only. Opt-in toggle adds `json-mode` (FR-002).

Default model (FR-003): largest reported **max output capacity** → context desc → id asc. Unreported capacity ranks last.

Server-only: pricing + reported max output never reach the client DTO (`model-catalog-service.ts:56`).

Privacy: first run per **browser profile** shows the OpenRouter/provider notice (FR-008). Only acknowledgement is stored. Repeat runs unblocked.

📱 **Frontend impact:** list payload is tiny — `id, label, contextLength, capabilityTier`. No catalogue dump to the browser.

🛑 **Good place to pause** — You are at: text ready, model chosen. Self-check: can user pick a model with no structured support?

<details><summary>Answer</summary>No. Excluded before the DTO exists. JSON-mode models appear only after explicit opt-in.</details>

### Step 3 of 7: Analyze click → `forwardedProps` (~1 min)

✅ Steps 1–2 done · ▶️ Step 3 of 7 · ⬜ 4–7 ahead

**Takeaway: client message is a trigger. Server builds the real prompt.**

`handleAnalyze` gates first (`AnalyzeCv.tsx:223`):

1. Privacy acknowledged?
2. `cvText` non-empty?
3. JD non-empty?
4. Model selected?

Then `sendMessage("Analyze…", { whenBusy: "interrupt" })` with body:

```ts
{ modelId, cvText, jobDescription, includeNonStrictModels }
```

That body merges into AG-UI `forwardedProps`. Server re-validates it — client prompt text is **never trusted**.

🔎 Code pointers: `AnalyzeCv.tsx:247`, `src/client/api/cvAnalysisApi.ts:58`, server parse in `src/server/transports/web/analyze.ts:74`.

⚖️ Trade-off: CV/JD in `forwardedProps`, not chat message content. Chosen: keeps CV out of debug `messages.parts`. Rejected: encoding CV in the user message (research.md §2).

`whenBusy: "interrupt"` = new run cancels previous in **this tab only** (FR-028).

### Step 4 of 7: Server preflight + output allowance (~1.5 min)

✅ Steps 1–3 done · ▶️ Step 4 of 7 · ⬜ 5–7 ahead

**Takeaway: oversized runs die before any upstream call. Nothing is silently truncated.**

`streamAnalysis` order (`src/server/services/cv-analysis/analysis-service.ts:172`):

1. Resolve model — selected, else FR-003 default, else `409 no_eligible_model`.
2. Build system + user messages (`prompt.ts`).
3. Estimate input: `ceil(chars / 4)` over system + user.
4. Preflight: block if `estimated + 1024 ≥ contextLength` → `422 context_too_large`.
5. Allowance (FR-033): `min(reportedMax ?? remaining, remaining)`, where `remaining = context − estimated − 1024`.

No fixed app ceiling. No fixed output reserve. Former 8,192 cap removed — it caused truncation.

⚠️ Reasoning tokens share the same allowance. No reserved reasoning fraction (FR-033).

Transport guards before service: session auth + CSRF same-origin (`analyze.ts:59`). Key stays server-side, passed as plain auth context.

📱 **Frontend impact:** `422` is a normal JSON error, not a broken stream. Page stays usable.

### Step 5 of 7: Prompt → TanStack structured stream (~1.5 min)

✅ Steps 1–4 done · ▶️ Step 5 of 7 · ⬜ 6–7 ahead

**Takeaway: app supplies schema + prompt. TanStack owns streaming JSON.**

Server call (`analysis-service.ts:230`):

```ts
chat({
  adapter, messages, systemPrompts: [systemPrompt],
  outputSchema: analysisSchema, stream: true,
  modelOptions: { temperature: 0.2, maxCompletionTokens },
  abortController,
})
```

Adapter built only in `server/lib/openrouter/` (`text-adapter.ts:12`). Retry codes `429`, `5XX` configured there.

TanStack (pinned versions — upgrade = revalidate):

- Converts Zod schema → JSON Schema.
- Uses provider `response_format: json_schema` (OpenRouter).
- Streams JSON; progressively parses `partial` client-side.
- Validates **only the complete object** before emitting `final`.

App must **not** write its own streaming JSON parser (FR-010/FR-012).

🧠 Key idea: think GraphQL schema-first. One `analysisSchema` drives server validation **and** client `useChat({ outputSchema })` typing (`AnalyzeCv.tsx:127`).

User message shape (`prompt.ts:71`):

```text
<job_title>unknown</job_title>
<job_description>…untrusted…</job_description>
<cv>…untrusted…</cv>
```

Closing delimiters inside CV/JD are neutralized at build time (`prompt.ts:55`).

Field order is normative: `summary → categories → keywords → gaps → atsChecks → rewrites`. Verdict first, details later.

➡️ What the model must put in each field: next file, [02-llm-structured-output.md](02-llm-structured-output.md).

### Step 6 of 7: Partial → final, derived score (~1 min)

✅ Steps 1–5 done · ▶️ Step 6 of 7 · ⬜ 7 ahead

**Takeaway: partial is deep-partial. Final exists only after validation.**

`partial` = every field optional. Trailing array item may be half-built.

Debug view filters by key fields before rendering (`DebugAnalysisView.tsx:55`):

| Section | Rendered only if |
|---|---|
| Summary | `verdict` is string |
| Category | `id` string + `score` number |
| Keyword | `term` string |
| Gap | `requirement` + `severity` strings |
| ATS check | `check` string + `passed` boolean |
| Rewrite | `original` + `improved` strings |

Derived values computed by **app**, on `final ?? partial` (`AnalyzeCv.tsx:253`):

- `overallScore`: weighted, renormalized, clamped → `analysis-scoring.ts:41`
- `band`: excellent ≥85, good ≥70, fair ≥50, else weak
- `topPriorities`: ≤3, severity gaps first, then weakest categories

Maya fixture scores — skills 80, experience 70, keywords 60, impact 50, education 90, ats_format 85:

```text
24 + 17.5 + 12 + 5 + 4.5 + 8.5 = 71.5 → 72 → band "good"
```

Priorities: `[Rust requirement, impact, keywords]` if Rust is the only high gap.

📱 **Frontend impact:** analyzing state shows within **1 s**, even for all-at-once models. No completion-time guarantee (SC-010).

🛑 **Good place to pause** — You are at: stream rendering live. Self-check: who computes overall score — model or app?

<details><summary>Answer</summary>App only. Weights fixed in `analysis-scoring.ts:12`. Model never asked for overall score/band/priorities (FR-024).</details>

### Step 7 of 7: Failure, abort, replace (~1 min)

✅ Steps 1–6 done · ▶️ Step 7 of 7

**Takeaway: failures keep partial + inputs. No final is faked.**

State transitions:

```mermaid
stateDiagram-v2
    [*] --> streaming
    streaming --> final: validation passes
    streaming --> failed: validation / truncated / rate-limited
    streaming --> aborted: cancel or leave
    streaming --> replaced: new run same tab
```

| Failure | User sees | Kept |
|---|---|---|
| Validation failed | Exemplar: answer didn't match format | Last partial, CV file, JD, raw text in Debug only |
| Truncated | Cut off — larger output limit model | Same |
| Rate-limited (after 1 SDK retry) | Busy — try another model | Same |
| Cancel / leave | Run stops, upstream aborted | Inputs |
| New run same tab | Old partial discarded | Inputs; old upstream aborted |

Raw model output: debug view only, **never logged** (FR-030). Server logs metadata only: model id, sizes, latency, error codes (`analysis-service.ts:209`).

Error wording is contractual. Exact exemplar per code in `analysis.schema.ts:133` — changing copy requires updating `contracts/`.

---

## 🔁 Putting It Together

Replay Maya's run:

```mermaid
sequenceDiagram
    participant U as Maya browser
    participant A as AnalyzeCv
    participant P as Parse service
    participant S as streamAnalysis
    participant M as Free model
    U->>A: upload maya-cv.pdf
    A->>P: POST /api/cv/parse
    P-->>A: text 4821 chars
    U->>A: paste JD, Analyze
    A->>S: forwardedProps cvText+JD+modelId
    S->>M: chat outputSchema stream
    M-->>A: partial summary, categories...
    M-->>A: final validated Analysis
    A-->>U: derived 72 good + debug view
```

**Read it like this:** parse is a round-trip. Analysis text travels client → server again as `cvText`.

Recap: extract → gate → preflight → structured stream → validate → derive.

## ⚠️ What Breaks

- **Scanned PDF:** `empty_text` error. ATS needs machine-readable text.
- **Context overflow:** preflight `422`, zero upstream calls. Never silent truncation.
- **All-at-once model:** no partials. Single “Analyzing…” until final/error. Not a bug.
- **Reasoning model:** reasoning eats visible JSON budget → truncation path.
- **429:** exactly one SDK-level retry, then terminal exemplar. No app retry loop.
- **Disconnect:** `request.signal` → abort controller. No orphan generation.

## ❓ Open Questions

Verified in code, unresolved against spec text:

- **Limits are prompt-only.** Schema has no `max(10/8/5)`, no category uniqueness. `data-model.md` claims app truncates gaps on read — current Debug view only filters incomplete items (`DebugAnalysisView.tsx:58`). 12 gaps would render.
- **`jobTitle` input unused.** Builder accepts it (`prompt.ts:14`), `streamAnalysis` never passes it, so user message always sends `<job_title>unknown</job_title>`. Model infers `summary.jobTitle` or returns `null`.
- **Per-category display clamp.** `overallScore` clamps (`analysis-scoring.ts:26`). Debug renders raw `c.score` (`DebugAnalysisView.tsx:104`). Polished UI follow-up should decide.

## ✅ TL;DR + Next Action

- File → **text**, no preview, no persistence.
- Preflight blocks overflow; allowance = model's own max, no app ceiling.
- One Zod schema → TanStack stream → partials in order → validated `final`.
- Overall score/band/priorities are **app-derived**, never model output.
- Failures keep partial + inputs; raw text Debug-only.

👉 Next action: open [02-llm-structured-output.md](02-llm-structured-output.md) — field-by-field LLM contract.

## 🧪 Tiny Exercise (<5 min)

Context = 32,000. Estimated input = 20,000. Reported max = 16,384.

<details><summary>Allowance?</summary><code>remaining = 32000 − 20000 − 1024 = 10976</code>. Allowance = min(16384, 10976) = <b>10976</b>. Code: <code>analysis-service.ts:81</code>.</details>

If estimated input = 31,000 → `31000 + 1024 ≥ 32000` → blocked preflight, no upstream call.
