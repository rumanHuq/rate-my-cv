# Implementation Plan: Markdown CV Editor

**Branch**: `004-markdown-cv-editor` | **Date**: 2026-12-16 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/004-markdown-cv-editor/spec.md`
(incl. Clarifications 2026-12-16, Q1–Q5)

## Summary

Add a client-only Markdown CV editor at `/cv-editor` for authenticated
users: verbatim Markdown source beside a live, discretely paginated
preview (A4/US Letter), Oh-My-CV syntax extensions (front-matter header,
Iconify, KaTeX, cross-references, `\newpage`/`\\[h]`, definition lists,
casing correction), per-resume settings + scoped custom CSS, multiple
resumes in per-user browser storage, and print-CSS PDF export identical
to the preview. No resume data ever reaches the server (FR-031/036).

Technical approach (see `research.md` for decisions/alternatives):
markdown-it → DOMPurify → DOM measurement → pure pagination engine →
materialised page sheets in preview and print root (§2–§5); one
Zod-validated localStorage envelope per user partition with debounced
save + cross-tab sync (§6, §1); curated Google Fonts list loaded via
css2 stylesheet (§8); Mantine Textarea as source editor (§7).
Clarification outcomes baked in: settings stored beside source, never in
front matter (Q1); fixed new-resume defaults (Q2); ≤1s debounced save
with exit flush, hard-crash loss in-window accepted (Q3); numeric
setting ranges (Q4); cross-tab clean-adopt / diverged-prompt (Q5).

Delivery slices (Constitution XIII, all behind flag, see below):
(0) contracts + `partitionId` + flag + disabled route skeleton;
(1) US1 core editor/preview/settings/persistence, single auto-created
resume; (2) pagination materialisation + multipage + print export
(US2/US3); (3) advanced syntax + sanitisation + icons/KaTeX/casing
(US5) and scoped custom CSS (US6); (4) multiple resumes hardening,
storage-failure + cross-tab behaviour, failure/a11y sweep (US4/US7);
(5) flag flip on.

## Technical Context

**Language/Version**: TypeScript (strict, `noUncheckedSideEffectImports`),
Node.js ≥26 runtime, npm only (Constitution XII; `package.json` engines
`node >=26`; scripts `test`, `typecheck`, `lint`, `format:check`, `build`
already present)

**Primary Dependencies**: Existing — React 19, TanStack Start/Router
1.17x, Mantine 9.9, Zod 4.3, Vitest 5 + Testing Library + axe-core +
jsdom (dev). New runtime deps, each justified in research.md §2/§3/§9:
`markdown-it` + `markdown-it-deflist` + `katex` (rendering, §2),
`dompurify` (sanitisation, §3), `@iconify/iconify` (icons, §9); dev-only
type packages as required at install (`@types/markdown-it`, etc.).
No Monaco, no Paged.js, no router/store additions (research §4/§7).

**Storage**: Browser `localStorage` only — one Zod envelope per
`partitionId` (`rmc_cv_editor_v1:${partitionId}`), in-memory fallback on
quota/private-mode/corruption (research §6). No server storage, no new
endpoints for resume data.

**Testing**: Colocated Vitest suites (`npm test`): pure modules
(schema/defaults/ranges, casing, cross-ref registry, pagination engine
with injected heights, storage port with fake Storage + fake timers) in
node env; markdown/DOMPurify and component tests per-file jsdom env;
axe keyboard/a11y component tests. No network/wall-clock in fixtures
(SC-012, Constitution VIII). Browser-only seams (measurement, fonts,
icons, print) validated manually/headless-Chromium per `quickstart.md`.

**Target Platform**: Existing long-running Node ≥26 TanStack Start
server (SSR shell/guard only; all editor capability client-side,
FR-002). Primary: desktop Chromium (spec assumption); other modern
browsers best-effort.

**Project Type**: Web application, single project, zone architecture
(`client` / `server` / `shared` under `src/`). This feature is a new
isolated client feature domain + one shared-contract extension
(`partitionId`); no new server services.

**Performance Goals**: Preview reflects latest edit/setting ≤500ms on
acceptance fixtures up to 5 pages, editor stays responsive (SC-001);
save debounce ≤1s with exit flush (Q3); render+measure+repage is
local-only, no server round-trips.

**Constraints**: Stored resumes must not influence SSR markup and
browser-only APIs run client-only (FR-002); source verbatim except
explicit casing action (FR-005); content/settings/CSS never sent to
server or logs (FR-031/033/036); external requests carry only
font/icon names (FR-036); zone/import/naming rules (VII); Mantine for
all app chrome (XI) — document-preview styling is user-document content
scoped to the preview root (research §11), the one justified inline-style
surface; feature flag default-off until final slice (XIII).

**Scale/Scope**: 1 new route; 1 container + ~6 presentational components
+ 3 hooks; ~7 lib/util modules; 1 new shared contract, 1 extended auth
contract (2 lines + derivation); 5 new runtime deps. Resume count/doc
length user-controlled locally; acceptance bound is 5-page fixtures
(SC-001). Out of scope per spec: sync/sharing/import, templates, zoom,
WYSIWYG, mobile app.

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-check after Phase 1 design._

### Pre-design evaluation

| Principle | Gate | Planned compliance |
| --------- | ---- | ------------------ |
| I. Type Safety | PASS | Strict TS, no `any`; all persisted/render-boundary shapes as Zod schemas in `shared/contracts/cv-editor/` (settings ranges Q4 + defaults Q2 single-sourced); inferred types only; third-party libs behind typed lib modules. |
| II. Structured AI Output | PASS | No LLM calls; feature sends nothing to any model service (spec Assumptions). |
| III. Secrets and Credentials | PASS | No new secrets; no API key for fonts (curated list + keyless css2, research §8); `partitionId` derivation reuses existing in-service SHA-256 `apiKeyHash`, raw key never exposed to client. |
| IV. Privacy | PASS | CV content is PII: client-only per-user partitioned storage, never transmitted/logged, user-deletable locally (FR-031/033/036); font/icon requests carry names only. |
| V. Reproducible AI Behavior | PASS | No prompts/rubrics/models involved. |
| VI. Code Quality Tooling | PASS | Existing oxlint/oxfmt/`tsc`/Vitest/`build` gate every slice; naming per Article VII in structure below. |
| VII. Project Structure | PASS | Zones respected: shared contracts plain TS (no DOM/React); client components pure (props only), container owns state/hooks; thin route (`cv-editor.tsx` mirrors `app.tsx` guard); feature slug `cv-editor` consistent across routes/components/containers/contracts; `#client/#shared` aliases; no barrels except shared-contract index (Article II exception). No server zone code except the `partitionId` derivation inside the existing auth service. |
| VIII. Testing | PASS | Colocated tests for every acceptance area (SC-001–SC-012 mapped in `quickstart.md`); deterministic seams (pure engine, fake storage, injected loaders) — no network/timing/order dependence. |
| IX. Simplicity | PASS | Smallest viable pieces: Textarea not Monaco, own 3 thin markdown-it plugins not `@ohmycv/*`, localStorage not IndexedDB/localforage, curated fonts not catalog API (research alternatives recorded per choice). Each of 5 new deps individually justified (§2/§3/§9). |
| X. Spec-Driven Workflow | PASS | Built from approved spec + clarification session; all deferred spec decisions resolved in research.md before tasks. |
| XI. UI Consistency | PASS | All chrome/controls Mantine (Select, NumberInput, Slider, ColorInput, Textarea, Modal, Alert); a11y from Mantine preserved (FR-038). Sole inline-style surface is the document preview root carrying user document settings/CSS variables — that is rendered document content, not app styling (justified here + research §11). |
| XII. Tooling & Runtime | PASS | Node ≥26, npm only; new deps via `npm install -S`, lockfile committed. |
| XIII. Trunk-Based Development | PASS | Branch `004-markdown-cv-editor` short-lived from `main`; work sliced (Summary) into increments mergeable within a day or two; unfinished work behind named flag `cvEditorEnabled` (research §14) in `src/client/lib/featureFlags.ts`, default `false` (route redirects to `/app`), flipped in final slice; `tasks.md` to carry the flag-removal task post-release. |

No gate violations. Complexity Tracking therefore has no entries.

### Post-design re-evaluation

Re-checked after Phase 1 design (`data-model.md`, `contracts/`,
`quickstart.md`): all gates remain PASS. Design keeps persisted shapes in
one Zod schema module, keeps DOM/browser APIs inside client lib/hooks
behind testable seams, materialises one RenderedPages for preview+print
(no duplicate render path to drift), and adds no server resume surface.
Accepted limitations recorded in research (§5 print-dialog save step,
§12 unsplittable fragments/table headers, §1 key-rotation partition)
change no gate outcome.

## Project Structure

### Documentation (this feature)

```text
specs/004-markdown-cv-editor/
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 output (/speckit.plan command)
├── data-model.md        # Phase 1 output (/speckit.plan command)
├── quickstart.md        # Phase 1 output (/speckit.plan command)
├── contracts/
│   ├── route-auth-flag.md          # /cv-editor guard + flag outcomes (FR-001)
│   ├── cv-editor-storage.md        # envelope, save/flush, cross-tab (FR-031, Q3/Q5)
│   ├── markdown-rendering.md       # syntax/sanitise/casing outcomes (FR-004–017)
│   └── pagination-print-export.md  # engine + print contract (FR-018–029/034)
└── tasks.md             # Phase 2 output (/speckit.tasks command - NOT created by /speckit.plan)
```

### Source Code (repository root)

```text
src/
├── routes/
│   └── cv-editor.tsx                        # NEW thin route: flag check → auth guard (returnTo=/cv-editor) → container; loader passes partitionId
├── shared/contracts/
│   ├── cv-editor/
│   │   ├── cv-editor.schema.ts              # NEW: paper consts, DocumentSettings (Q2 defaults, Q4 ranges), Resume, envelope, DEFAULT_DOCUMENT_SETTINGS
│   │   ├── cv-editor.schema.test.ts         # NEW colocated units
│   │   └── index.ts                         # NEW deliberate public surface (Article II exception)
│   └── auth/auth.schema.ts                  # + partitionId on authStateSchema (research §1)
├── server/services/auth/
│   └── auth-session-service.ts              # + partitionId derivation in getAuthState (+ test)
├── client/
│   ├── lib/
│   │   ├── featureFlags.ts                  # NEW cvEditorEnabled = false (XIII, research §14)
│   │   └── cvEditor/                        # NEW feature lib (camelCase modules)
│   │       ├── fonts.ts                     # curated Google Fonts list + css2 loader seam (§8)
│   │       ├── caseDictionary.ts            # vendored trimmed casing dictionary (§10)
│   │       ├── casing.ts                    # pure source scanner (explicit action) + ignore/disable parsing (§10)
│   │       ├── storage.ts                   # repository port, localStorage impl, memory fallback, debounce/flush (§6)
│   │       ├── markdown.ts                  # markdown-it setup + front-matter/cross-ref/latex-cmds plugins (§2)
│   │       └── sanitize.ts                  # DOMPurify config + external-link attributes (§3)
│   ├── utils/
│   │   └── cvEditorPagination.ts            # NEW pure geometry + paginate() engine (§4) (+ colocated test)
│   ├── hooks/                               # NEW folder (first reusable hooks land here)
│   │   ├── useCvEditorStore.ts              # envelope state, save debounce/flush, cross-tab reducer wiring (§6)
│   │   ├── useDocumentFont.ts               # font load state → re-measure trigger (§8)
│   │   └── usePagination.ts                 # measure → paginate → materialise DOM (client-only, §4)
│   ├── components/cv-editor/                # NEW pure presentational (props in, callbacks out)
│   │   ├── ResumeBar/ResumeBar.tsx          # resume select/create/rename/delete controls
│   │   ├── MarkdownEditor/MarkdownEditor.tsx# Mantine Textarea source pane (§7)
│   │   ├── DocumentPreview/DocumentPreview.tsx  # paper sheets; materialised nodes via callback refs (§4)
│   │   ├── SettingsPanel/SettingsPanel.tsx  # paper/margins/font/typography/theme Mantine controls (Q4 ranges)
│   │   ├── CustomCssEditor/CustomCssEditor.tsx  # CSS textarea + invalid-CSS error (§11)
│   │   └── CrossTabPrompt/CrossTabPrompt.tsx    # Keep mine / Load latest dialog (Q5)
│   └── containers/cv-editor/
│       └── CvEditor/CvEditor.tsx            # NEW stateful container: hooks, dialogs, casing action, print export orchestration (+ colocated test)
└── paraglide/messages/{en,fi}.json          # new editor strings via existing i18n mechanism
```

**Structure Decision**: Single-project zone architecture; no new top-level
folders. The feature is client-domain work: shared holds only the Zod
contracts (settings beside source per Q1), server is touched only for the
two-line `partitionId` derivation inside the existing auth service (no
resume surface). Rendering/pagination/storage logic sits in `client/lib`
+ `client/utils` behind injected seams so Vitest fixtures stay
deterministic and offline (research §13); the container is the only
stateful component and the route stays thin like `/app`.

## Complexity Tracking

No constitution violations; no complexity exceptions to justify.
