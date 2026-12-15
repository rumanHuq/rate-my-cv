# Why resume analysis says "answer was cut off" — every time

## TL;DR

- Model hits output-token cap mid-JSON. Provider returns `finish_reason=length`, adapter emits code `max_tokens`, app maps to `ERROR_MESSAGES.truncated`.
- App hard-caps output at **8,192 tokens** (`MAX_MAX_COMPLETION`), regardless of model capability.
- Full analysis at prompt-maximums needs **≈8,185 tokens for visible JSON alone** (measured example below) — before any reasoning tokens.
- Most eligible models support far more output. Cap is app-imposed, not model-imposed.
- Fix: raise cap from model's real limit + enforce output budget in prompt. Both, not either alone.

## Story: essay, page limit, thinking out loud

```mermaid
flowchart TD
    A["Upload CV + paste job description"] --> B["buildAnalysisMessages<br/>system prompt + CV + JD"]
    B --> C["estimateTokenCount = ceil(chars/4)"]
    C --> D["computeMaxCompletionTokens<br/>clamp(ctx − input − 1024, 2048, 8192)"]
    D --> E["Chat stream to OpenRouter<br/>temperature 0.2, maxCompletionTokens = 8192"]
    E --> F{"Reasoning model?<br/>thinking tokens spend same budget"}
    F --> G["Model writes JSON:<br/>summary → categories → keywords<br/>→ gaps → atsChecks → rewrites"]
    G --> H{"JSON complete<br/>before 8192 tokens?"}
    H -->|"yes"| I["Final result"]
    H -->|"no — finish_reason=length"| J["RUN_ERROR code=max_tokens<br/>→ truncated message"]
```

Think of 8,192 tokens as 8,192-word essay limit. Model must produce long report (10 gaps, 8 ATS checks, 5 rewrites, 6 categories, keyword lists). Reasoning models also think out loud inside same limit. Report runs past last page. Last field (`rewrites`) gets cut mid-sentence. Incomplete JSON cannot validate. App shows cut-off message.

Same CV + same job description + same model → same length → fails every time. Not flaky. Deterministic.

## Evidence, step by step

### 1. Message means real output-cap hit, not context limit

- Exact copy: `ERROR_MESSAGES.truncated` in `src/shared/contracts/cv-analysis/analysis.schema.ts:153-154`.
- Classifier: `classifyAnalysisError` returns `"truncated"` when code/message contains `max_tokens` — `src/server/services/cv-analysis/analysis-service.ts:119-125`.
- Adapter source of `max_tokens`: streaming structured output sees `finishReason === 'length'` and emits `RUN_ERROR` with `code: 'max_tokens'` — `node_modules/@tanstack/ai-openrouter/src/adapters/text.ts:671-682`.
- Separate path exists for oversized input: `context_too_large` preflight (`assertContextFit`, `analysis-service.ts:86-90`), blocks before upstream call. Different message. Not your error.

### 2. App caps every run at 8,192 — compute is pinned

```ts
// src/server/services/cv-analysis/analysis-service.ts:68-84
const OUTPUT_RESERVE = 2048;
const SAFETY_MARGIN = 1024;
const MIN_MAX_COMPLETION = 2048;
const MAX_MAX_COMPLETION = 8192;

const raw = contextLength - estimatedInputTokens - SAFETY_MARGIN;
return Math.min(MAX_MAX_COMPLETION, Math.max(MIN_MAX_COMPLETION, raw));
```

Typical run: CV + job description ≈ 1,000–4,000 estimated tokens (`estimateTokenCount = ceil(chars/4)`, `analysis-service.ts:74-76`). Eligible models need context ≥ 32,000 (`MIN_CONTEXT_LENGTH`, `src/server/services/cv-analysis/model-catalog-service.ts:16`). Raw value always ≫ 8,192. `Math.min` pins result to **8,192 every run**.

Shortening CV/JD does not raise cap. Cap already at ceiling.

### 3. Demand exceeds 8,192 — prompt limits only three arrays

Prompt limits (`src/server/services/cv-analysis/prompt.ts:38-39`): at most 10 `gaps`, 8 `atsChecks`, 5 `rewrites`. Nothing else bounded:

- `keywords.matched` / `keywords.missing` — unlimited count (`analysis.schema.ts:45-54`)
- `categories[].strengths` — unlimited count (`analysis.schema.ts:34-39`)
- Every string: `rationale`, `evidence`, `advice`, `example`, `detail`, `fix`, `original`, `improved`, `reason` — unlimited length

Schema deliberately forgiving, no bounds sent to model (`analysis.schema.ts:3-12` comment).

Measured example — prompt-maximums, plain concise wording, no padding:

| Section               | Content assumed                                    | Approx. tokens |
| --------------------- | -------------------------------------------------- | -------------- |
| `summary`             | verdict 35 words                                   | ~50            |
| `categories`          | 6 × (rationale 45w + 4 strengths × 14w)            | ~650           |
| `keywords`            | 30 matched + 12 missing, short evidence/context    | ~450           |
| `gaps`                | 10 × (requirement+evidence+advice 42w+example 30w) | ~1,100         |
| `atsChecks`           | 8 × (detail 28w + fix 22w)                         | ~450           |
| `rewrites`            | 5 × (original 45w + improved 55w + reason 24w)     | ~700           |
| JSON keys/punctuation | field names, quotes, brackets, enums               | ~700–900       |
| **Total**             | serialized example measured: 32,740 chars ÷ 4      | **≈8,185**     |

Already at cap. Normal verbose output exceeds cap. Spec assumed "~3,000-token target" (`specs/002-cv-jd-analysis/research.md:94-95`) but nothing enforces 3,000.

### 4. Reasoning models spend same budget thinking

Live OpenRouter catalogue checked 2026-12-15. Default-model logic picks largest-context structured model first (`resolveDefaultModelId`, `model-catalog-service.ts:67-71`), id ascending on tie:

| Model                                     | Context   | Catalogue max completion | Reasoning |
| ----------------------------------------- | --------- | ------------------------ | --------- |
| `meta/muse-ember-1.1:free` (default pick) | 1,048,576 | 524,288                  | yes       |
| `z-ai/glm-5.3:free`                       | 1,048,576 | 943,718                  | yes       |
| `nvidia/nemotron-3.5-super-vl:free`       | 1,000,000 | 131,072                  | yes       |
| `liquid/lfm-3-1.7b:free`                  | 262,144   | 8,192                    | yes       |
| `openrouter/free`                         | 200,000   | not reported             | no        |

Adapter warns explicitly: for reasoning models, budget can go to reasoning before any JSON content (`node_modules/@tanstack/ai-openrouter/src/adapters/text.ts:383-390`). Reasoning tokens + ≈8,185-token JSON ≫ 8,192 cap. Every run.

### 5. Model real output limit never read

OpenRouter SDK model type carries `topProvider.maxCompletionTokens` with doc: effective max further limited by remaining context (`node_modules/@openrouter/sdk/esm/models/topproviderinfo.d.ts:15-19`).

Catalogue mapper drops it. `RawModelCatalogEntry` in `src/server/lib/openrouter/model-catalog.ts:7-14` keeps `contextLength`, `pricing`, `architecture`, `supportedParameters` — no `maxCompletionTokens`. `ModelOption` DTO also lacks field (`analysis.schema.ts:100-105`). Service computes cap from context only.

Result: model offering 524,288 output tokens gets requested 8,192. App asks for 1.6% of capability.

## Confirm on your run (30 seconds)

1. Server log line `analysis_start` logs `modelId`, `contextLength`, `estimatedInputTokens`, `maxCompletionTokens` (`analysis-service.ts:187-197`). Expect `maxCompletionTokens: 8192`.
2. Debug view → "Show raw debug output" → raw parts stop mid-JSON, usually inside `rewrites` (last field in prompt order, `prompt.ts:34-35`).
3. Raw partial length ≈ 30k–33k chars ≈ 8,192 tokens. Matches cap, confirms diagnosis.

## Fix recipe

### Step 1 — Use model real output limit (main fix)

In `src/server/lib/openrouter/model-catalog.ts`: add `maxCompletionTokens: number | null` to `RawModelCatalogEntry`, map from `model.topProvider.maxCompletionTokens`.

In `src/server/services/cv-analysis/analysis-service.ts`: thread model max into `computeMaxCompletionTokens`:

```ts
export function computeMaxCompletionTokens(
  contextLength: number,
  estimatedInputTokens: number,
  modelMaxCompletionTokens: number | null,
): number {
  const raw = contextLength - estimatedInputTokens - SAFETY_MARGIN;
  const ceiling = Math.min(modelMaxCompletionTokens ?? MAX_MAX_COMPLETION, 32768);
  return Math.min(ceiling, Math.max(MIN_MAX_COMPLETION, raw));
}
```

Rules:

- Never request above model's reported max. Provider may clamp silently to lower routed-provider limit — silent clamp re-creates bug.
- Unknown model max (`null`, e.g. `openrouter/free`): fall back to 8,192 or exclude until known.
- Known model max below needed budget (e.g. < 4,096): exclude in `toModelOption` (`model-catalog-service.ts:29-47`), alongside existing context check.
- Pick ceiling by cost/latency tolerance. 16,384 plenty for this schema. 32,768 headroom for reasoning models.

### Step 2 — Enforce output budget in prompt (defence in depth)

Add explicit limits to `SYSTEM_PROMPT` in `src/server/services/cv-analysis/prompt.ts`, next to existing limits (rule 8):

- `keywords.matched` ≤ 20, `keywords.missing` ≤ 10; `evidence`/`context` = short phrase, ≤ 12 words
- `categories[].strengths` ≤ 3 per category; `rationale` ≤ 30 words
- `gaps[].advice` ≤ 40 words, `example` ≤ 30 words
- `atsChecks[].detail` ≤ 25 words, `fix` ≤ 20 words
- `rewrites[].original`/`improved` ≤ 60 words each — quote shortest relevant CV line
- Target whole JSON ≤ ~4,000 tokens

Keep Zod schema forgiving (current design, `analysis.schema.ts:3-12`). Prompt bounds, not schema `.max()` — schema bounds turn overflow into validation failure instead of success.

### Step 3 — Mind reasoning budget (optional, larger models only)

With Step 1 ceiling ≥16,384, reasoning + JSON fits. Extra safety for reasoning models: request low reasoning effort via TanStack `reasoning` option, which adapter forwards as OpenRouter `reasoning.effort` (`node_modules/@tanstack/ai-openrouter/src/adapters/text.ts:1389-1403`). Verify effort value accepted by selected model before shipping.

### Step 4 — Update tests

- `src/server/services/cv-analysis/analysis-service.test.ts:64-68` — add model-max cases: cap never exceeds model max; `null` model max falls back; large model max + large context → ceiling.
- `src/server/services/cv-analysis/analysis-service.test.ts:92-93` — replace `≤ 8192` assertion with ceiling assertion.
- Catalogue mapping test — `topProvider.maxCompletionTokens` survives into raw entry; too-small model max excluded.
- Classifier (`analysis-recovery.test.ts`) unchanged — `max_tokens` → `truncated` mapping correct.

## Workarounds before fix ships

- Switch model inside app: limited help. Cap stays 8,192 for every model. Only naturally terse or non-reasoning model fits — from live list, `openrouter/free` is sole non-reasoning eligible option, model max unreported.
- Shorter job description: reduces input tokens, does **not** raise output cap. May indirectly shorten output.
- Retry same inputs: no effect. Deterministic cap + deterministic length.

## Bottom line

```text
8192 app cap (pinned by Math.min)
+ ~8185-token realistic JSON demand (unbounded fields)
+ reasoning tokens inside same budget
= finish_reason=length on every run
= "The model's answer was cut off before it finished..."
```

Raise cap to model's real limit, bound prompt output to ~4,000 tokens. Either change alone unreliable. Together: fits with headroom on every eligible model.
