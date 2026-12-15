# Quickstart: CV JD Analysis validation

Runnable validation scenarios proving the feature works end-to-end (FR/SC
references inline). No implementation code lives here — see `contracts/` and
`data-model.md` for shapes, `tasks.md` (Phase 2) for build steps.

## Prerequisites

- Node.js ≥26 and npm (Constitution XII). From repo root: `npm ci`.
- A browser session signed in via OpenRouter (`001` flow) whose key can call
  free models.
- Fixture CVs, one per supported type: small PDF, DOCX, ODT, Markdown (`.md`),
  TXT — plus one scanned/image-only PDF and one file over 10 MB (for error
  checks). A short sample job description.
- Network access to OpenRouter (catalogue + chat completions).
- A GitHub remote for the CI workflow (`.github/workflows/ci.yml`) to run —
  this local repo currently has no remote configured (`git remote -v` is
  empty), so CI is dormant until a remote is added and pushed (T002).

## Automated checks

```bash
npm run lint          # oxlint over src/ must pass (tooling remediation, research.md §13)
npm run format:check  # oxfmt --check over src/ must pass
npm run typecheck     # tsc --noEmit must pass with zero errors
npm test              # Vitest: scoring, catalogue filtering, parse, transports (LLM/auth mocked)
npm run build         # Production build must succeed
```

Expected: all pass. Unit coverage must include derived-score fixtures
(SC-005), model filtering at the 32,000-token/free/text boundary plus
no-support tier exclusion (SC-002), all five parse fixture types plus
scanned-PDF and >10 MB rejections (SC-003), context-fit preflight blocking
with zero upstream calls (SC-012), sentinel-log absence (SC-008), and jsdom-environment axe checks in
component/container tests (SC-011 automated half, research.md §14).

## Manual validation flow

Start the app (`npm run dev`, open `http://localhost:3000`, sign in with
OpenRouter, open the protected analysis page). Then verify:

1. **Model dropdown (FR-001/FR-002, SC-002)** — only free, text-in/text-out,
   ≥32,000-token models are listed, each tagged with its structured-output
   capability. Toggling "include non-strict models" also shows JSON-mode
   models only; models with no structured-output support never appear.
2. **Privacy notice (FR-008, SC-009)** — in a fresh browser profile, on first
   run the notice (CV text goes to OpenRouter + underlying provider; free
   models may log/train) appears before any analysis; repeat runs in that
   profile are unblocked, and a new profile shows it again.
3. **Upload each fixture type (FR-004–FR-006, SC-003)** — PDF/DOCX/ODT/MD/TXT
   uploads proceed straight to a ready-to-analyze state with no preview step;
   scanned PDF shows the no-usable-text explanation; the >10 MB and `.doc`
   files are rejected in plain language.
4. **Streamed run, debug view (FR-010–FR-014, SC-001/SC-004/SC-010)** —
   run with a structured-output model: analyzing state appears within 1s,
   sections fill in order (summary first), debug view shows live partial,
   timing to first field/final, and progressive delivery. Repeat with a
   non-streaming model: single analyzing state until final.
5. **Final + derived score (FR-015–FR-025, SC-005/SC-006)** — final analysis
   validates; overall score/band/top-3 priorities match the weighted formula
   for the returned categories; every `not_found` gap reads "if you have
   this, add it…" with placeholder examples and no invented facts.
6. **Failure recovery (FR-026/FR-027, SC-007)** — force a validation failure
   (tuning fixture) and a rate-limit if available: page keeps last partial
   and inputs, debug view shows error + raw text (debug view only, never in
   any log), retry/switch-model works. Also verify context-fit: padding the
   JD past the selected model's context blocks the run pre-flight with
   larger-context/shorten guidance and zero upstream calls (FR-007, SC-012).
7. **Cancel and replace (FR-028)** — cancel mid-run (upstream stops);
   start a second run mid-stream (first run's partial is discarded, only the
   new run's results show).
8. **Guards (FR-029/FR-032)** — signed-out access redirects to sign-in; a
   forged cross-origin POST to parse/analyze is rejected with nothing parsed
   or sent upstream.
9. **Accessibility (SC-011, hybrid verification)** — automated half: axe
   component/container tests pass in `npm test` (research.md §14). Manual
   half: complete upload → run → debug toggle keyboard-only; focus is
   visible; do a screen-reader pass confirming error and streamed-result
   announcements. Neither half alone is sufficient evidence.

## Evidence notes

- Timing/delivery-mode evidence comes from the debug timeline on screen
  (SC-010); there is intentionally no completion-time pass/fail bar.
- Privacy evidence (SC-008): after the runs above, grep server output/logs
  for sentinel CV/JD/key strings planted in fixtures — expect zero hits.
- Phase 0 tuning: repeat step 4 across 3–4 free models (streaming and
  all-at-once) and keep the runs (partial/final/errors) for schema/prompt
  tuning before any polished results UI work (spec Assumptions).
- Implementation automated evidence (2026-12-15, T057/T060): `npm run lint`,
  `npm run format:check`, `npm run typecheck`, `npm test` (94 passed), and
  `npm run build` all pass; built-server smoke returns the exact 401 exemplar
  from `/api/models`, `/api/cv/parse`, and `/api/analyze` when unauthenticated;
  sentinel strings appear only in test fixtures under `src/` (zero hits in
  non-test source), and no `console.log` exists in the new server code.
- Pending manual evidence (T050 live tuning, T058 live models, T059 manual
  accessibility half): not executed in the CLI implementation environment —
  no OpenRouter credentials or browser/screen-reader available there. Run
  steps 1–9 above in a signed-in browser session to complete them; do not
  treat the automated evidence above as a substitute.
