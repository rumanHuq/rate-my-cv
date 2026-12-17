# Tasks: Markdown CV Editor

**Input**: Design documents from `/specs/004-markdown-cv-editor/`

**Prerequisites**: plan.md (required), spec.md (required for user stories, incl. Clarifications Q1–Q5), research.md, data-model.md, contracts/

**Tests**: Included — spec FR-037/SC-012 and Constitution VIII require
automated tests verifying acceptance criteria, deterministic and
network-free (pure seams + fakes; browser-only behaviour validated via
quickstart.md).

**Organization**: Tasks grouped by user story (US1–US3 P1, US4–US5 P2,
US6–US7 P3 per spec.md). Shared contracts, auth `partitionId`, storage
port, pagination engine, and route skeleton sit in Phase 2
(Foundational). Delivery slices from plan.md map onto story phases;
everything lands behind flag `cvEditorEnabled=false` until T061
(Constitution XIII).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: US1–US7 in story phases; Setup/Foundational/Polish have no story label

## Phase 1: Setup

**Purpose**: Dependencies and the XIII feature flag before any feature code.

- [X] T001 Record baseline before changes: `npm test`, `npm run typecheck`, `npm run lint` — note any pre-existing failures in the PR description
- [X] T002 [P] Install runtime dependencies from research.md §2/§3/§9: `npm install -S markdown-it markdown-it-deflist katex dompurify @iconify/iconify` (record resolved versions in `package.json`/`package-lock.json`)
- [X] T003 [P] Install dev-only type packages needed by T002 at their resolved versions: `npm install -D @types/markdown-it` (+ `@types/katex` only if `katex` ships no types — verify at install, do not duplicate)
- [X] T004 Create `src/client/lib/featureFlags.ts` exporting `cvEditorEnabled = false` (named XIII flag, research §14; flipped only in T061)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Shared contracts, per-user partition identity, storage port,
pagination engine, basic rendering pipeline, and the guarded route every
story builds on.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T005 [P] Create `src/shared/contracts/cv-editor/cv-editor.schema.ts`: paper size constants (A4 210×297mm, Letter 215.9×279.4mm), `documentSettingsSchema` with Q2 defaults (`A4`, 15mm/15mm, `Inter`, 14px, 1.4, 6px, `#2563eb`) and Q4 ranges (margins 5–50, font-size 8–24, line-height 1.0–2.0, spacing 0–24, `#RRGGBB` regex), `resumeSchema`, `cvEditorStoreEnvelopeSchema` (`version: 1`, `revision`, `activeResumeId`, `resumes`), inferred types, exported `DEFAULT_DOCUMENT_SETTINGS`
- [X] T006 [P] Add schema tests in `src/shared/contracts/cv-editor/cv-editor.schema.test.ts`: defaults exact; every range boundary accepted and just-outside rejected; bad theme colour rejected; envelope with unknown `version` rejected
- [X] T007 [P] Create deliberate public barrel `src/shared/contracts/cv-editor/index.ts` re-exporting `cv-editor.schema.ts` (Article II exception, precedent `contracts/auth/index.ts`)
- [X] T008 [P] Add `partitionId: z.string().nullable()` to `authStateSchema` in `src/shared/contracts/auth/auth.schema.ts` (inferred `AuthState` updates automatically)
- [X] T009 Derive `partitionId` in `getAuthState` in `src/server/services/auth/auth-session-service.ts` (`user:${userId}` when present, else `key:${apiKeyHash.slice(0,16)}`, else null per research §1) and extend `src/server/services/auth/auth-session-service.test.ts`: unauthenticated → null; with userId → `user:…`; null-userId session → stable `key:…` across calls
- [X] T010 Create `src/client/lib/cvEditor/storage.ts`: storage port interface (precedent `src/client/lib/cvAnalysisPrivacyNotice.ts`), key `rmc_cv_editor_v1:${partitionId}`, envelope load/save validated via T005 schema, in-memory fallback + `memoryOnly` flag when access throws or stored value is corrupt/unknown-version (never silently overwrite corrupt data), debounced-save and flush primitives (≤1s, Q3)
- [X] T011 [P] Add storage tests in `src/client/lib/cvEditor/storage.test.ts` with fake Storage: round-trip per partition; two partitionIds isolated; quota/throw on write → memoryOnly, no crash; corrupt JSON → memoryOnly and stored bytes untouched; debounce coalesces (fake timers) and flush persists immediately
- [X] T012 [P] Create pure engine `src/client/utils/cvEditorPagination.ts`: mm↔px geometry (96dpi), content-area derivation, `paginate(measurements, contentHeightPx)` per contracts/pagination-print-export.md rules 1–6 (fill, move-whole, split oversized, heading keep-with-next, blank-page preservation, empty → one blank page)
- [X] T013 [P] Add engine tests in `src/client/utils/cvEditorPagination.test.ts` with numeric height fixtures: every rule 1–6 case, heading-at-foot push, oversized paragraph/code split across pages, consecutive breaks → blank pages, exact-fit boundary no spurious page
- [X] T014 [P] Create `src/client/lib/cvEditor/markdown.ts` (markdown-it `html:true` + `markdown-it-deflist`, export `renderMarkdown(source): string` for basic constructs only — extensions land in US5) and `src/client/lib/cvEditor/sanitize.ts` (DOMPurify config per research §3 + external-link `target`/`rel` post-pass)
- [X] T015 [P] Add tests `src/client/lib/cvEditor/markdown.test.ts` and `src/client/lib/cvEditor/sanitize.test.ts` (per-file jsdom env): headings/lists/code/links render; `<script>`, `on*` attrs, `javascript:` URLs, `<iframe>` stripped; presentational HTML kept; external links get `target="_blank" rel="noopener noreferrer"`
- [X] T016 Create stub container `src/client/containers/cv-editor/CvEditor/CvEditor.tsx` (placeholder text only; replaced by T025) so the route compiles from the first foundational commit
- [X] T017 Create thin route `src/routes/cv-editor.tsx` mirroring `src/routes/app.tsx`: `beforeLoad` checks `cvEditorEnabled` → redirect `/app` when false (contracts/route-auth-flag.md order: flag first, then auth guard with `returnTo=/cv-editor`), loader returns `authState`, component renders the CvEditor container with `partitionId`
- [X] T018 Add route tests in `src/routes/-cv-editor.test.tsx` (mock `#client/lib/featureFlags.ts` and `#client/api/authApi.ts`): flag off → redirect `/app`; flag on + unauthenticated → redirect `/` with `returnTo=/cv-editor`; expired → `auth_error=session_expired` preserved; authenticated → container receives `partitionId`

**Checkpoint**: Foundation ready — contracts/partition/storage/engine/pipeline/route compile and are unit-tested with the flag still off. User stories can begin.

---

## Phase 3: User Story 1 - Write Markdown and see a live, paginated preview (Priority: P1) 🎯 MVP

**Goal**: Signed-in user opens `/cv-editor`, types Markdown, sees a live
typeset preview split into discrete paper sheets, content restored
after reload (US1, FR-004–FR-008, FR-031 basic path).

**Independent Test**: Spec US1 independent test — type headings/lists/
bold/links/code, preview reflows live into correctly sized sheets with
source verbatim; reload restores content/settings; unauthenticated
visit redirects and returns (T018).

### Tests for User Story 1

- [X] T019 [P] [US1] Add store-hook tests in `src/client/hooks/useCvEditorStore.test.ts` (fake storage from T011, fake timers): first load auto-creates one empty resume with `DEFAULT_DOCUMENT_SETTINGS` (Q2); edits debounced-persist ≤1s; flush on switch/`pagehide` simulation persists latest; remount restores source+settings byte-identical; source never rewritten by edits (FR-005)
- [X] T020 [P] [US1] Add component tests in `src/client/containers/cv-editor/CvEditor/CvEditor.test.tsx` (measurement seam stubbed with fixed block heights): editor + preview sheets render; typing updates preview text; invalid Markdown (unclosed fence) keeps remainder + editor usable; empty document shows exactly one blank sheet; controls labelled (FR-038 baseline)

### Implementation for User Story 1

- [X] T021 [US1] Implement `src/client/hooks/useCvEditorStore.ts`: load envelope for `partitionId` via T010 (auto-create default resume when absent), active-resume state, source/settings setters with debounced save + pagehide/visibility flush (Q3), `memoryOnly` warning state — depends on T005/T010
- [X] T022 [P] [US1] Create `src/client/components/cv-editor/MarkdownEditor/MarkdownEditor.tsx`: pure controlled Mantine `Textarea` (monospace, labelled, spellcheck off), props `{ value, onChange, label }` (research §7)
- [X] T023 [P] [US1] Create `src/client/components/cv-editor/DocumentPreview/DocumentPreview.tsx`: pure paper sheets from settings prop (exact paper mm size, margins as padding/content area, `data-testid` sheet + content slot per page, `cv-page` class for US3 print reuse), props `{ settings, pageCount }` with materialised nodes attached via callback refs owned by T024
- [X] T024 [US1] Implement `src/client/hooks/usePagination.ts` (client-only): render T014 HTML into hidden measurer at content width, read block heights + splittable fragments (paragraph/code lines, list items), run T012 engine, materialise cloned nodes into T023 slots; sequence-guard discards stale results (FR-006); re-run on html/settings change
- [X] T025 [US1] Replace stub in `src/client/containers/cv-editor/CvEditor/CvEditor.tsx`: wire T021+T022+T023+T024, initial client-only load state (no resume content in SSR markup, FR-002), persistence warning Alert when `memoryOnly`
- [X] T026 [P] [US1] Add en + fi strings for editor/preview labels in `messages/en.json` and `messages/fi.json`, consumed via Paraglide in T022/T023/T025 (compile verified by `npm run typecheck`)

**Checkpoint**: US1 fully functional behind the flag — MVP demo/flip candidate later; preview is discrete sheets, reload-safe, source verbatim.

---

## Phase 4: User Story 2 - Page, typography, and appearance settings reshape the document (Priority: P1)

**Goal**: Paper, margins, font, size/line-height/spacing, theme colour
reshape preview and pagination immediately (US2, FR-023–FR-028).

**Independent Test**: Spec US2 independent test — multi-page fixture,
change each setting one at a time, verify geometry + page-break changes;
blocked font falls back readable and re-measures when available;
second resume's settings provably unchanged (multi-resume mechanics in
US4; store-level settings isolation asserted here).

### Tests for User Story 2

- [X] T027 [P] [US2] Add settings tests in `src/client/components/cv-editor/SettingsPanel/SettingsPanel.test.tsx`: controls emit in-range values only (Q4 bounds at both ends), paper Select offers A4/US Letter, font Select searchable over curated list
- [X] T028 [P] [US2] Add font-loader tests in `src/client/lib/cvEditor/fonts.test.ts`: list contains `Inter` + category spread; stylesheet URL built from family name only; unknown/failed family resolves to fallback descriptor without throwing (FR-027)

### Implementation for User Story 2

- [X] T029 [US2] Implement `src/client/lib/cvEditor/fonts.ts`: curated Google Fonts list (~40 families incl. Noto Sans/Serif, research §8), stylesheet-link loader seam (dedupe per family, css2 URL), `document.fonts.load` await returning `loaded|failed`, exported fallback font stack constant
- [X] T030 [P] [US2] Create `src/client/components/cv-editor/SettingsPanel/SettingsPanel.tsx`: pure Mantine panel — paper `Select`, margin `NumberInput`s (5–50mm), font `Select` (searchable), font-size `NumberInput` (8–24), line-height/spacing `Slider`s (1.0–2.0 / 0–24px), theme `ColorInput`; props `{ settings, fonts, onChange }`, all labelled
- [X] T031 [P] [US2] Implement `src/client/hooks/useDocumentFont.ts`: loads active family via T029, exposes `{ status: loaded|loading|failed, readyTick }`; failed → fallback stack (FR-027), later success bumps `readyTick`
- [X] T032 [US2] Wire settings through `src/client/containers/cv-editor/CvEditor/CvEditor.tsx` + `src/client/hooks/usePagination.ts`: settings change → store update (debounced save) + preview-root style vars (font/size/leading/spacing/theme) + re-measure; font `readyTick` change → re-measure with true metrics (FR-019)

**Checkpoint**: US2 works independently — every setting visibly repaginates; font failure degrades without blank text.

---

## Phase 5: User Story 3 - Export a PDF identical to the preview (Priority: P1)

**Goal**: One click downloads a PDF matching preview pages/breaks/
typography/colours/icons/math exactly (US3, FR-034, FR-035).

**Independent Test**: Spec US3 independent test — fixture with Letter,
custom margins/font/colour, icon, formula, `\newpage` → export →
page count/sizes/per-page text match preview; repeat A4; failed export
leaves editor intact with retry.

### Tests for User Story 3

- [X] T033 [P] [US3] Add print-export unit tests in `src/client/lib/cvEditor/printExport.test.ts`: filename sanitisation (trim/collapse, strip `/`+control chars, empty/all-invalid → `resume`, unicode kept); snapshot immutability (mutating source after snapshot does not change snapshot payload); injected print throw → typed failure result, no partial success

### Implementation for User Story 3

- [X] T034 [US3] Implement `src/client/lib/cvEditor/printExport.ts`: build immutable snapshot from current rendered pages + settings, suggested-filename derivation (research §12), print stylesheet builder (`@page` paper size, `.cv-page` mm sizing/`break-after`), export flow behind injected `{ print, setTitle }` seam — flush save and await font/icon readiness via container-provided promises
- [X] T035 [P] [US3] Extend `src/client/components/cv-editor/DocumentPreview/DocumentPreview.tsx` for print: sheets carry exact-mm print sizing, print-only root clone container, and `@media print` CSS hiding app chrome outside the print root (screen layout unchanged)
- [X] T036 [US3] Wire Export in `src/client/containers/cv-editor/CvEditor/CvEditor.tsx`: Mantine Export button (labelled, en/fi strings) → flush pending save → T034 flow with title set/restore in `finally`; pre-print failure → plain-language `role="alert"` error + immediate retry, editor/preview untouched (FR-035); add container test coverage for this wiring in `src/client/containers/cv-editor/CvEditor/CvEditor.test.tsx`

**Checkpoint**: US3 works independently — printable snapshot parity holds (headless proof in T062 quickstart §5).

---

## Phase 6: User Story 4 - Multiple resumes, stored locally per user (Priority: P2)

**Goal**: Create/switch/rename/delete several resumes with independent
content+settings+CSS, per-user partitioned, reload-safe, storage-failure
tolerant (US4, FR-030–FR-033; Q3/Q5 protocols).

**Independent Test**: Spec US4 independent test — two resumes survive
reload independently; second user in same profile sees none; delete
leaves other untouched; storage-blocked session edits with warning.

### Tests for User Story 4

- [X] T037 [P] [US4] Extend `src/client/hooks/useCvEditorStore.test.ts`: create → empty+defaults, no inheritance from active (Q2); switch flushes outgoing then activates target with convergence; rename trims, empty rejected-keeps-previous; delete active → next remaining or fresh default; delete non-active leaves others byte-identical; `activeResumeId` persists
- [X] T038 [P] [US4] Add cross-tab reducer tests in `src/client/lib/cvEditor/storage.test.ts`: incoming higher revision + clean local → adopt; incoming higher revision + dirty local → conflict action (no overwrite); stale incoming revision → ignored; Keep mine → save at incoming+1 (Q5)

### Implementation for User Story 4

- [X] T039 [US4] Extend `src/client/hooks/useCvEditorStore.ts`: `createResume`/`switchResume`/`renameResume`/`deleteResume` operations on the envelope (flush-before-switch/delete), plus pure cross-tab reducer (action: adopt | prompt | ignore) over `(localState, incomingEnvelope)`
- [X] T040 [P] [US4] Create `src/client/components/cv-editor/ResumeBar/ResumeBar.tsx`: pure resume list/select + create/rename/delete controls, props `{ resumes, activeId, onSelect, onCreate, onRename, onDelete }`
- [X] T041 [P] [US4] Create `src/client/components/cv-editor/CrossTabPrompt/CrossTabPrompt.tsx`: pure Mantine Modal, props `{ open, onKeepMine, onLoadLatest }`, focus-trapped, labelled
- [X] T042 [US4] Wire cross-tab sync in `src/client/hooks/useCvEditorStore.ts`: `storage` event listener on the feature key → T039 reducer → adopt silently or pause saving + expose conflict state; Keep mine saves at incoming revision+1, Load latest discards local edits (Q5)
- [X] T043 [US4] Integrate `src/client/containers/cv-editor/CvEditor/CvEditor.tsx`: ResumeBar, delete-confirm Modal, CrossTabPrompt, memoryOnly persistence-warning Alert — all resume ops via T039, en/fi strings added in `messages/en.json`/`messages/fi.json`

**Checkpoint**: US4 works independently — multi-resume CRUD, partition isolation, and cross-tab protocol verified by tests + quickstart §6.

---

## Phase 7: User Story 5 - Advanced document syntax renders faithfully (Priority: P2)

**Goal**: Front-matter header, Iconify, KaTeX, cross-references,
`\newpage`/`\\[h]`, definition lists, casing correction, safe raw HTML
in preview and PDF (US5, FR-009–FR-017).

**Independent Test**: Spec US5 independent test — one fixture exercising
every construct renders per contracts/markdown-rendering.md in preview;
casing fixture proves source preservation + explicit action behaviour.

### Tests for User Story 5

- [X] T044 [P] [US5] Extend `src/client/lib/cvEditor/markdown.test.ts` + `src/client/lib/cvEditor/sanitize.test.ts`: valid front matter (name/header/link/newLine) vs malformed (no fabricated header, body renders); KaTeX inline/block + invalid-TeX source fallback; cross-ref defined/undefined/`[~]`/duplicate-first-wins; consecutive `\newpage`; `\\[10px]` spacer + invalid height ignored; definition list; icon span survives sanitise with `data-icon`
- [X] T045 [P] [US5] Add casing tests `src/client/lib/cvEditor/casing.test.ts`: `Github`→`GitHub` in prose; code span/fence and link URL untouched; `@case-police-ignore` words and `@case-police-disable` honoured; explicit action returns changed list matching expected rewritten source byte-for-byte (SC-006); DOM walk variant (jsdom) skips `code/pre` and autolink text

### Implementation for User Story 5

- [X] T046 [US5] Extend `src/client/lib/cvEditor/markdown.ts` with in-feature plugins (research §2): front-matter split + header renderer; cross-reference plugin with deterministic registry/anchors (first definition wins, research §12); LaTeX-commands plugin (`\newpage` break marker, `\\[h]` spacer with invalid-height drop); KaTeX rendering via `katex.renderToString` (invalid → escaped source) + bundled KaTeX CSS import
- [X] T047 [P] [US5] Create `src/client/lib/cvEditor/icons.ts`: `@iconify/iconify` seam — `scanIcons(root): Promise<void>` (injectable in tests), failures leave placeholder spans untouched (research §9)
- [X] T048 [P] [US5] Create `src/client/lib/cvEditor/caseDictionary.ts`: vendored trimmed dictionary (software/product/brand/abbreviation corrections, incl. `github→GitHub`, `javascript→JavaScript`, `linkedin→LinkedIn`; research §10)
- [X] T049 [US5] Implement `src/client/lib/cvEditor/casing.ts`: pure source scanner `applyCasingToSource(source, dict)` tracking fenced/inline code and link destinations, ignore/disable parsing, returns `{ code, changed[] }`; DOM variant `applyCasingToDom(root, dict)` text-node walk skipping `code/pre`/autolink subtrees
- [X] T050 [US5] Integrate in `src/client/hooks/usePagination.ts`: casing DOM walk after sanitise before measuring; icon scan after materialisation, awaited before measurement settles and exposed as print-ready promise for T034
- [X] T051 [US5] Add explicit casing action in `src/client/containers/cv-editor/CvEditor/CvEditor.tsx`: labelled Mantine button → T049 source transform via store setter (the sole FR-005 exception) → report Alert with count/pairs; en/fi strings in `messages/en.json`/`messages/fi.json`

**Checkpoint**: US5 works independently — fixture document renders per contract in preview and through the US3 print path.

---

## Phase 8: User Story 6 - Custom CSS scoped to the document (Priority: P3)

**Goal**: Per-resume custom CSS applies live to preview+PDF only, invalid
CSS keeps last-valid styling with a visible error (US6, FR-029).

**Independent Test**: Spec US6 independent test — CSS styling headings and
attempting `body`/`*` changes only the document; invalid CSS flags error
beside input and retains last-valid styling; per-resume isolation holds.

### Tests for User Story 6

- [X] T052 [P] [US6] Add tests in `src/client/lib/cvEditor/customCss.test.ts`: selector rewrite (`h1`→scoped, comma lists each prefixed, `body`/`*` contained under scope class); `@media` recursed; `@keyframes` name suffixed; `@import` dropped; invalid CSS returns error result and previous compiled text retained by caller contract

### Implementation for User Story 6

- [X] T053 [US6] Implement `src/client/lib/cvEditor/customCss.ts`: pure `transformSelectorList(selectorText, scopeClass)` string rewrite + CSSOM `compileCustomCss(cssText, resumeId, scopeClass)` (detached style parse; invalid → `{ ok:false, error }` without throwing; `@media`/`@supports` recursion, `@keyframes` suffixing) per research §11
- [X] T054 [P] [US6] Create `src/client/components/cv-editor/CustomCssEditor/CustomCssEditor.tsx`: pure labelled Mantine Textarea with error text (`aria-describedby` wired), props `{ value, error, onChange }`
- [X] T055 [US6] Wire in `src/client/containers/cv-editor/CvEditor/CvEditor.tsx` + `src/client/hooks/usePagination.ts`: compile on CSS change (last-valid kept + error shown on failure), apply as scoped `<style>` inside preview/print root BEFORE measuring so CSS layout paginates (FR-019), store raw text per resume via saved envelope on switch

**Checkpoint**: US6 works independently — hostile selectors affect 0 elements outside the document (quickstart §7 DOM check).

---

## Phase 9: User Story 7 - Failures never lose work (Priority: P3)

**Goal**: Every failure fixture degrades gracefully — source preserved,
preview never blanks, editing continues, zero silent loss (US7,
FR-008/FR-033, SC-009).

**Independent Test**: Spec US7 independent test — each failure fixture
(invalid front matter/TeX/CSS, blocked font, unknown icon, oversized
block, storage failure, very long document) leaves source
byte-identical, preview usable, no crash.

### Tests for User Story 7

- [X] T056 [P] [US7] Add failure sweep in `src/client/containers/cv-editor/CvEditor/CvEditor.failures.test.tsx` (seams stubbed per failure): invalid Markdown/TeX/front-matter/CSS render remainder; blocked font → fallback metrics; unknown icon → placeholder; oversized block splits/own page; empty doc exports one blank page; storage-blocked → warning + in-session editing; rapid typing + mid-edit resume switch always converges to latest active resume (no stale render, FR-006); failed export → retry succeeds with editor intact
- [X] T057 [P] [US7] Add a11y suite `src/client/containers/cv-editor/CvEditor/CvEditor.a11y.test.tsx`: axe checks pass on editor/settings/CSS/error/conflict states; keyboard-only path covers edit → settings → resume switch/create/rename/delete → CSS error recovery → export → conflict prompt; focus visible, alerts announced (SC-011)

### Implementation for User Story 7

- [X] T058 [US7] Harden from T056/T057 findings across `src/client/hooks/usePagination.ts`, `src/client/hooks/useCvEditorStore.ts`, `src/client/lib/cvEditor/markdown.ts`, `src/client/lib/cvEditor/customCss.ts` only where fixtures are red (stale-result guard, graceful-degradation paths) — no behaviour change beyond spec
- [ ] T059 [US7] Manual assistive pass per quickstart.md §9 (keyboard + one screen-reader run over critical flows); fix labelling/announcement defects in `src/client/components/cv-editor/` components found during the pass and record results in the PR description

**Checkpoint**: US7 works independently — failure sweep green, a11y audit recorded, source-mutation count 0 across fixtures (SC-009).

---

## Phase 10: Polish & Cross-Cutting Concerns

**Purpose**: Release gates, manual end-to-end validation, flag flip, and
the XIII flag-removal chore. No story label.

- [X] T060 Run full gates pre-flip: `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build` — all green before flag flip
- [X] T061 Flip `cvEditorEnabled` to `true` in `src/client/lib/featureFlags.ts` and update flag-on expectations in `src/routes/-cv-editor.test.tsx` (route now passes authenticated users through; unauthenticated redirect unchanged)
- [ ] T062 Execute `specs/004-markdown-cv-editor/quickstart.md` §§1–9 end-to-end (incl. headless-Chromium print-to-PDF parity §5, second-user partition §6, CSS outside-element check §7); record pass/fail per section in the PR description, fix defects via the owning story's files
- [X] T063 Audit no-content-leak: grep `src/client/lib/cvEditor/`, `src/client/hooks/useCvEditorStore.ts`, `src/client/containers/cv-editor/` for logging/network calls carrying source/settings/CSS (only font/icon names may leave the browser, FR-036); remove any findings
- [X] T064 Re-run full gates post-flip (`npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run build`) and confirm `/cv-editor` reachable for a signed-in user with the flag on
- [ ] T065 [P] Post-release flag-removal chore (separate refactor commit after release is verified, Constitution XIII): delete `src/client/lib/featureFlags.ts`, remove the flag check from `src/routes/cv-editor.tsx`, update `src/routes/-cv-editor.test.tsx`, re-run gates

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately. T004 gates all route work.
- **Foundational (Phase 2)**: Depends on Setup. Blocks every story. T005→T010/T012/T014; T008→T009→T017.
- **User Stories (Phases 3–9)**: Depend on Foundational. Recommended order US1 → US2 → US3 → US4 → US5 → US6 → US7 (priority + shared-file constraints below).
- **Polish (Phase 10)**: Depends on US7 checkpoint; T065 is a post-release follow-up chore.

### User Story Dependencies

- **US1 (P1)**: After Foundational. No other story deps. MVP.
- **US2 (P1)**: After US1 (SettingsPanel mounts in the US1 container; re-measure extends US1 `usePagination`). Test fixtures may set settings via store before panel lands.
- **US3 (P1)**: After US1; functionally needs US2 settings only for fixture variety, and US5 icons/math for full parity — print path itself is story-complete at US3.
- **US4 (P2)**: After US1 (extends `useCvEditorStore` envelope ops).
- **US5 (P2)**: After US1 (extends `markdown.ts` + `usePagination`); parallel with US2/US3/US4 except shared-file sequencing below.
- **US6 (P3)**: After US2 (CSS must feed the measurement pipeline) and US1 container.
- **US7 (P3)**: After US1–US6 (sweep covers all paths).

### Within-Phase / Same-File Sequencing

- Tests written first and red before their implementation tasks (template convention); foundations T005/T008/T010/T012/T014 precede their tests' green runs.
- Deliberately sequential shared files (not parallel): `src/client/hooks/usePagination.ts` (T024 → T032 → T050 → T055), `src/client/containers/cv-editor/CvEditor/CvEditor.tsx` (T025 → T032/T036 → T043 → T051 → T055), `src/client/lib/cvEditor/markdown.ts` (T014 → T046), `src/client/hooks/useCvEditorStore.ts` (T021 → T039/T042), `messages/*.json` string additions per story.
- Commit after each task or logical group; each phase checkpoint must leave `main` working (flag off until T061).

### Parallel Opportunities

- Setup: T002 ∥ T003 (then T004).
- Foundational: T005 ∥ T008 ∥ T010 ∥ T012 ∥ T014 after T002/T003; T006 ∥ T011 ∥ T013 ∥ T015 test tasks parallel with implementation files landed.
- Per story: test tasks marked [P] parallel; pure component creations ([P], distinct files) parallel — e.g. US4 T040 ∥ T041, US5 T047 ∥ T048, US7 T056 ∥ T057.
- US2/US4/US5 tracks can proceed in parallel (different developers) provided shared-file sequencing above is respected at merge.

---

## Parallel Example: User Story 4

```bash
# Launch US4 tests together (different files):
Task: "Extend useCvEditorStore.test.ts multi-resume cases (T037)"
Task: "Add cross-tab reducer tests in storage.test.ts (T038)"

# Launch pure components together:
Task: "Create ResumeBar.tsx (T040)"
Task: "Create CrossTabPrompt.tsx (T041)"
# Then sequential wiring: T039 store ops → T042 cross-tab → T043 container
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1 + Phase 2 (T001–T018)
2. Complete Phase 3 (T019–T026)
3. **STOP and VALIDATE**: US1 tests green; manual editor/preview/reload check with flag temporarily on locally (not committed)
4. MVP demo: live paginated Markdown preview, reload-safe, behind flag on main

### Incremental Delivery

1. Setup + Foundational → contracts/partition/storage/engine/route ready (flag off)
2. US1 → core editor+preview (MVP)
3. US2 → settings reshape + font fallback
4. US3 → print-identical PDF export
5. US4 → multiple resumes, partition, cross-tab
6. US5 → advanced syntax + casing
7. US6 → scoped custom CSS
8. US7 → failure sweep + a11y audit
9. Polish → gates, quickstart §§1–9, flag flip (T061), post-release flag removal (T065)

### Parallel Team Strategy

With multiple developers after Phase 2: A takes US1, then US2→US3;
B takes US4 (after US1 store lands); C takes US5 components/libs then
US6. Merge order US1 → US2 → US3 → US4 → US5 → US6 → US7 because
`CvEditor.tsx`/`usePagination.ts` are touched by every story — sequence
merges, do not parallel-edit those files.

---

## Notes

- [P] tasks = different files, no dependencies; unmarked tasks may still be sequential by phase order.
- Verification: per-story checkpoints + T060/T062/T064 are the Definition of Done alongside FR-037's suite requirement.
- Keep tests network-free: fonts/icons/print behind injected seams (research §13); never let a fixture depend on wall-clock (fake timers) or test order.
- Flag discipline (XIII): no story phase flips `cvEditorEnabled`; only T061 does, after T060 gates pass.
