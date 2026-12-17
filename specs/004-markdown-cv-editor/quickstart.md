# Quickstart Validation: Markdown CV Editor (004)

Runnable validation for spec.md acceptance criteria (SC-001–SC-012).
Contracts: [contracts/](contracts/) · Data: [data-model.md](data-model.md) ·
Decisions: [research.md](research.md)

## Prerequisites

- Node.js ≥26, npm (repo standard). Install: `npm ci`
- A signed-in session via the existing OpenRouter PKCE flow (001) for
  manual steps; automated suite needs no account/network.
- Feature flag: manual validation assumes `cvEditorEnabled === true`
  (delivery slice). With `false`, `/cv-editor` redirects to `/app`
  (contract: route-auth-flag).

## 1. Automated gates (SC-012)

```bash
npm test            # Vitest colocated suites (node + per-file jsdom)
npm run typecheck   # paraglide compile + tsc --noEmit
npm run lint        # oxlint
npm run format:check
npm run build
```

Expected: deterministic passes on repeated runs, offline. Fixture areas:
schemas/defaults/ranges (Q2/Q4), casing segmentation, cross-ref registry,
pagination page assignment (injected heights), storage repository
(quota/corrupt/debounce via fakes), CORS-free markdown rendering incl.
DOMPurify (jsdom env), component a11y (axe + keyboard flow tests, SC-011).

## 2. Run + reach the editor (SC-010, US1)

```bash
npm run dev   # http://localhost:3000
```

1. Sign in on `/`, then visit `/cv-editor` directly → editor + preview,
   no sign-in prompt, no page reload artifacts/hydration errors (SC-010).
2. Sign out; visit `/cv-editor` → redirect to sign-in, return to
   `/cv-editor` afterwards (FR-001).
3. Type Markdown (headings, nested list, bold/italic, link, inline code,
   code block, `hr`) → preview updates ≤500ms and stays typeable (SC-001).

## 3. Advanced syntax fixture (SC-005, SC-006)

Paste a document exercising, in one fixture: front matter with icon +
link + `newLine`; `$x^2$` and `$$…$$`; `[~P1]` defined before use and
undefined `[~ZZ]`; duplicate `[~P1]:` later; `\newpage` twice
consecutive; `\\[10px]`; definition list; `Github` in prose, in a code
span, and in a link URL; invalid TeX `$\\frac{$`; unclosed code fence.

Expected: title/header rendered (not body text), known icon inline /
unknown icon placeholder, math typeset / invalid math shows source,
reference superscript linked to first definition / undefined literal,
blank page preserved, spacer present, `dl` layout, prose `GitHub` with
byte-identical source, code/URL untouched, remainder renders. Then run
the explicit correct-casing action → source rewritten outside code/URL
only, change count reported; add `@case-police-disable` → no changes.

## 4. Settings + pagination (SC-002, SC-004, US2/US7)

Starting from a multi-page fixture: switch A4↔Letter; move margins
(within 5–50mm, try both bounds); change font/family (curated list),
font-size 8/24px, line-height 1.0/2.0, spacing 0/24px; change theme
colour. After each: sheets resize/reflow immediately, content area
tracks margins symmetrically, nothing clipped/lost/duplicated, headings
never stranded at a foot. Block network to Google Fonts → fallback stack
renders readable, pagination uses fallback metrics, restores metrics
when unblocked (FR-027). Oversized code block splits across pages;
empty document shows exactly one blank page.

## 5. Print/PDF parity (SC-003, US3)

1. Fixture from §3–4 + Letter + custom margin/font/colour/CSS → Export.
2. Chromium print → Save as PDF; file named after the resume
   (fallback `resume`), one PDF page per preview sheet, exact paper
   size, identical breaks/text, icons + math present.
3. Headless equivalent for repeatability: print the editor page via
   Chromium `--print-to-pdf` and compare page count/size + extracted
   text per page against the preview assignment.
4. During export, keep typing → the in-flight PDF is the pre-click
   snapshot; force a pre-print failure (e.g. block fonts) → plain error,
   editor intact, retry works (FR-035).

## 6. Persistence, partition, multi-tab (SC-007, US4)

1. Type + change settings/CSS, reload instantly (also mid-debounce) →
   everything restored (exit flush, Q3). Kill the tab process → loss
   ≤1s accepted, no corruption on next load.
2. Create/rename/switch/delete resumes → independent; deleting active
   activates another (or fresh default: A4/15mm/Inter/14px/1.4/6px/
   `#2563eb`/empty source). Other resumes byte-identical.
3. Sign out, sign in as a second user in the same profile → 0 resumes
   of the first visible. Return as first user → intact (US4-5).
4. Open same resume in two tabs: clean tab adopts the other's save;
   dirty both tabs (type in each) → second saver prompts
   Keep mine / Load latest; 0 silent overwrites.
5. Block storage (private window / DevTools override) → warning banner,
   editing continues in memory, no crash; unblock + edit → saving resumes.

## 7. Custom CSS scoping (SC-008, US6)

Apply CSS styling `h1` and attempting `body { … }` / `* { … }` → only
the document changes; editor/chrome/landing unchanged. Type invalid CSS
→ error beside the input, last-valid styling retained, editor usable.
Switch resumes with different CSS → each applies only to its own doc.

## 8. Security + failure sweep (SC-009, US5/FR-017, US7)

Paste Markdown containing `<script>`, `onerror=` handler,
`javascript:` link, `<iframe>`, and a pasted `<style>` block → nothing
executes, presentational HTML still formats, external links open new
tab with opener isolation. Repeat failure fixtures (bad front matter,
blocked font/icon, failed export): 0 crashes, preview never fully
blank, source byte-identical afterwards (except explicit casing action).

## 9. Keyboard + assistive audit (SC-011, FR-038)

Keyboard-only pass: edit, every settings control, resume
create/switch/rename/delete, CSS input + error, export, conflict
prompt, storage warning. Visible focus throughout; errors announced
(`role="alert"`/live region); automated axe checks in suite + one manual
screen-reader pass over the critical flows.
