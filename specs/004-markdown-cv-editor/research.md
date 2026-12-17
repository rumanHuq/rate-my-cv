# Research: Markdown CV Editor (004)

Findings from the reference implementation (Renovamen/oh-my-cv, inspected
2026-12-16), the existing codebase, and library evaluation. Each decision
names the alternative rejected, per Constitution IX (new dependencies need
recorded justification). Spec: [spec.md](./spec.md) incl. Clarifications
2026-12-16 (Q1–Q5).

## §1 Per-user storage partition identity

- **Decision**: Add `partitionId: string | null` to `authStateSchema`
  (`src/shared/contracts/auth/auth.schema.ts`), computed in
  `getAuthState` (`src/server/services/auth/auth-session-service.ts`):
  `user:${userId}` when `userId` present, else
  `key:${apiKeyHash.slice(0, 16)}` (`apiKeyHash` is already the SHA-256 hex
  digest of the key, line ~133 of that service). Null when unauthenticated.
  The `/cv-editor` loader passes it to the container; localStorage keys are
  `rmc_cv_editor_v1:${partitionId}`.
- **Rationale**: FR-031/SC-007 require strict per-user partition. `userId`
  is nullable in the exchange contract, so keying on it alone either
  crashes or shares one anonymous partition across distinct null-userId
  accounts (SC-007 failure). `apiKeyHash` is stable for the same account+key
  across sign-ins (US4 acceptance 5) with no new persisted server state.
- **Alternatives considered**: (a) Client-side `userId ?? "anonymous"` —
  rejected, leaks resumes between null-userId accounts. (b) `sessionId` —
  rejected, changes every sign-in, orphaning stored resumes. (c) New server
  profile entity — rejected, spec forbids server resume storage (FR-031/036)
  and there is no database. Known limitation: rotating the OpenRouter key
  for a null-userId account changes its partition (resumes hidden, never
  leaked).

## §2 Markdown rendering pipeline

- **Decision**: `markdown-it` (sync string→HTML, `html: true`) +
  `markdown-it-deflist` (FR-015) + `katex` (FR-010). In-feature
  `markdown-it` plugins written for this feature: front-matter split
  (pre-parse), cross-references (FR-011/012), LaTeX commands `\newpage` /
  `\\[h]` (FR-013), external-link attributes (FR-017). Add deps:
  `markdown-it`, `@types/markdown-it` (dev), `markdown-it-deflist`,
  `katex`. Versions pinned by `npm install` at implementation (latest
  stable; reference uses markdown-it-deflist ^3, katex ^0.16).
- **Rationale**: Reference parity — Oh My CV itself is markdown-it based
  (`@ohmycv/markdown-it-cross-ref`, `@ohmycv/markdown-it-katex`,
  `@ohmycv/markdown-it-latex-cmds`, `markdown-it-deflist`,
  `markdown-it-link-attributes` in site/package.json). Sync HTML-string
  output suits the measure→paginate→materialise design (§4): each
  top-level block is rendered/cloned as DOM in the browser on the client
  only (FR-002). Our own three thin plugins avoid depending on unpublished/
  workspace-only `@ohmycv/*` packages and let us pin FR-011–FR-013
  semantics (duplicate labels, invalid heights) directly.
- **Alternatives considered**: (a) unified/remark/rehype — capable, but
  larger dep surface and async tree→React rendering fights block slicing.
  (b) Existing `streamdown` dep — rejected: streaming-chat React renderer,
  no block-level HTML materialisation for pagination/print, plugin model
  does not fit FR-009–FR-017. (c) Adopting `@ohmycv/*` packages verbatim —
  rejected: Vue-site workspace packages, unpinned maintenance, and their
  semantics (e.g. duplicate-ref handling) are not ours to test.

## §3 Raw-HTML sanitisation

- **Decision**: `dompurify` (client-side; jsdom window in unit tests)
  applied to markdown-it HTML before it ever reaches the DOM. Config:
  allow presentational tags + `class`; on `span.iconify` allow
  `data-icon`; forbid `script/iframe/object/embed/form/base/meta/link`,
  all `on*` attributes, `style` attributes carrying `url(`/`expression(`
  (plain presentational inline styles allowed), and `javascript:`/`data:`
  URLs in `href`/`src`. Post-pass: external `http(s)` anchors get
  `target="_blank" rel="noopener noreferrer"` (FR-017). Stored source is
  never rewritten (FR-005); sanitisation is render-only.
- **Rationale**: FR-017 requires honouring presentational HTML while
  neutralising active content, including pasted Markdown. DOMPurify is the
  maintained browser standard for exactly this; own-written sanitiser is a
  security liability. Runs client-only under the existing jsdom devDep in
  tests (per-file `// @vitest-environment jsdom`).
- **Alternatives considered**: (a) markdown-it `html:false` — rejected,
  breaks icon spans (FR-009) and presentational HTML (FR-017). (b) Own
  allowlist walker — rejected, XSS surface. (c) Server-side sanitise —
  rejected, content must never leave the browser (FR-031/033/036).

## §4 Pagination: measurement seam + pure engine

- **Decision**: Three layers. (1) DOM adapter (client only): renders the
  sanitised document into a hidden measurer at content-area width
  (paper width − 2×horizontal margin, CSS px at 96dpi), applies casing
  (§10 text-node walk) and scoped custom CSS (§11), loads fonts/icons,
  then reads block heights (`getBoundingClientRect`), line-fragment
  heights for splittable blocks (paragraph/code via `Range` rects, list
  items, table rows), explicit-break markers and keep-with-next flags.
  (2) Pure engine `paginate(measurements, contentHeightPx)`: sequential
  fill returning page assignments (block id + fragment range per page);
  heading keep-with-next, oversized-block splitting, consecutive
  `\newpage` blank pages, `\\[h]` spacers as measured blocks.
  (3) Materialiser: clones assigned block/fragment DOM into discrete
  page sheets (FR-007).
- **Rationale**: FR-018 mandates a dedicated measured engine, not CSS
  overflow columns. The numeric seam makes SC-002/SC-012 deterministic in
  the existing node-environment Vitest with zero DOM: fixtures inject
  heights and assert page assignment exactly. Font-load completion is an
  explicit re-measure trigger (FR-019/027); adapter re-runs and the pure
  engine recomputes. Empty document → one assignment with zero blocks →
  one blank page (US7-4).
- **Alternatives considered**: (a) Paged.js — rejected: it performs its
  own fragmentation (conflicts with our assignments and duplicate
  materialisation for print, §5), hard to fixture-test deterministically.
  (b) Reference `@ohmycv/vue-smart-pages` — Vue-only. (c) CSS `@page`/
  columns letting Chromium break the scrolling column — rejected by
  FR-018 and cannot show discrete preview sheets reliably.

## §5 PDF export via print CSS

- **Decision**: Snapshot the current Rendered Pages DOM into a hidden
  print root; set `document.title` to the sanitised resume name (§12,
  fallback `resume`); inject a print stylesheet with an `@page` rule
  (`size: A4|Letter; margin: 0`) and each `.cv-page` sized exactly to the
  paper (mm) with `break-after: page` (last page `auto`); await
  `document.fonts.load` for the document font + icon scan (§9), then call
  `window.print()`; restore title/root in `finally`. Failures before
  print surface as a plain-language error with retry (FR-035); the editor
  state is untouched. Bundled KaTeX fonts/CSS (§2) print offline-capable.
- **Rationale**: Only Chromium print keeps preview/PDF parity at 100%
  (FR-034/SC-003): selectable text, real fonts, SVG icons, KaTeX layout,
  custom CSS — identical DOM, browser paginates 1 sheet = 1 page. This
  matches the reference app's print-based export. Headless validation
  uses Chromium `--print-to-pdf` in `quickstart.md` to assert page count,
  page size, and extracted text per page.
- **Alternatives considered**: (a) html2canvas+jsPDF raster export —
  rejected: no selectable text (fails US3 per-page text comparison
  fidelity), blurry, custom-CSS/icon rendering diverges. (b) pdf-lib/
  pdfmake hand-drawing — rejected: cannot honour arbitrary user CSS/HTML.
  (c) Server-side Puppeteer — rejected: resume content must never reach
  the server (FR-031/036, Constitution IV). Known limitation, accepted:
  Chromium shows its print dialog where the user confirms "Save as PDF"
  (destination = the download; suggested filename from `document.title`);
  cancelling produces no file, never a corrupt file presented as success.

## §6 Persistence: localStorage envelope + cross-tab protocol

- **Decision**: One Zod-validated JSON envelope per partition at key
  `rmc_cv_editor_v1:${partitionId}`: `{ version: 1, revision,
  activeResumeId, resumes[] }` (schema in `contracts/cv-editor-storage.md`,
  data-model.md). Repository port behind a `Storage`-like interface
  (precedent: `src/client/lib/cvAnalysisPrivacyNotice.ts`), in-memory
  fallback when access throws (private browsing/quota — FR-033 warning,
  retry on next change). Saves debounced ≤1s, flush on
  pagehide/visibility-hidden/resume switch (Clarification Q3). Cross-tab:
  native `storage` events + monotonic `revision`; clean tabs adopt,
  diverged tabs pause and prompt Keep mine / Load latest (Q5). Resume
  `updatedAt`/`createdAt` ISO strings; ids via `crypto.randomUUID()`.
- **Rationale**: Resume payloads are small text (acceptance ≤5 pages,
  SC-001); synchronous localStorage keeps the load/flush paths simple and
  gives cross-tab notification for free (IndexedDB has no storage event).
  Single-envelope writes are atomic per setItem and make revision
  comparison trivial. SSR never touches it (FR-002); invalid/corrupt
  stored JSON falls back to a fresh default resume without crashing
  (source is user data, but an unparseable envelope cannot be trusted —
  preserved in memory-only mode rather than overwritten silently: keep
  raw string aside under a `:corrupt-{ts}` key? No — simpler: surface
  persistence warning and edit in memory; tasks decide detail).
- **Alternatives considered**: (a) IndexedDB/localforage (reference
  choice) — rejected: async transactions + BroadcastChannel needed for
  Q5 sync, new dependency, no benefit at this payload scale, quota
  handling still required. (b) Per-resume keys — rejected: index/revision
  bookkeeping and partial-write states. (c) In-memory only — rejected by
  FR-031.

## §7 Source editor component

- **Decision**: Mantine `Textarea` (monospace via theme token override on
  the preview-exempt editor pane, `autosize`, spellcheck off) as the
  Markdown source editor. Plain-text editing only; no syntax highlighting
  in v1.
- **Rationale**: Spec requires a Markdown *source* editor (Assumptions:
  not WYSIWYG) — it does not require Monaco. Textarea is keyboard/AT
  friendly by default (FR-038), SSR-safe, testable with Testing Library,
  zero new dependencies (Constitution IX/XI).
- **Alternatives considered**: (a) Monaco (reference choice) — rejected:
  ~MBs of editor payload, accessibility/keyboard quirks, SSR/hydration
  friction in TanStack Start. (b) CodeMirror `@uiw/react-textarea-code-editor`
  — rejected for v1: highlighting is polish, not in spec; can be added
  behind the same container API later without contract changes.

## §8 Font selection: curated list, no API key

- **Decision**: Bundled curated list (~40 Google Fonts families: popular
  text/serif/mono/display + Noto Sans/Serif families for broad glyph
  coverage; default `Inter` per Clarification Q2) as plain data in the
  cv-editor client lib. Selection loads
  `https://fonts.googleapis.com/css2?family=<Family>:wght@400;700&display=swap`
  via a dynamically inserted stylesheet link, awaits
  `document.fonts.load`, then re-measures (§4). Load failure → system
  fallback stack + fallback-metric pagination; late availability
  re-measures (FR-027).
- **Rationale**: Reference `@ohmycv/google-fonts-loader` requires a
  Google Fonts API key and a live catalog fetch — incompatible with
  Constitution III (no secrets in client), FR-036 (only font names may
  leave the browser — a stylesheet request carries only the family name),
  and SC-012 (fixtures must not depend on network). Curated metadata is
  deterministic, searchable in a Mantine `Select`, and list growth is a
  data-only change.
- **Alternatives considered**: (a) Live catalog API search — rejected:
  needs API key, nondeterministic list, offline-broken. (b) Free-text
  family entry — rejected: undiscoverable, typo-prone, "unknown font"
  fixture becomes the common path. (c) Bundling font files — rejected:
  bundle size/licensing per family; css2 API serves subsetted WOFF2.

## §9 Icons

- **Decision**: `@iconify/iconify` npm package. After each preview render
  (client only), `scan()` the preview root for `.iconify[data-icon]`
  spans, replacing them with inline SVG; `loadIcons()` promise awaited
  before pagination measurement settles and before print (§5). Unknown/
  failed icons remain empty inline placeholder spans (FR-009). Requests
  to the Iconify API carry icon names only (FR-036).
- **Rationale**: Standard, framework-agnostic implementation of the exact
  `<span class="iconify" data-icon="collection:name">` syntax FR-009
  pins (reference site bundles `@iconify/json` at build time for its Vue
  app; runtime scan is the React equivalent without shipping the full
  icon corpus). Inline SVG prints identically in preview and PDF.
- **Alternatives considered**: (a) `@iconify/react` — equivalent API,
  React-component shaped; our DOM is materialised imperatively (§4), so
  the imperative package fits better. (b) Build-time `@iconify/json`
  subset bundling — rejected: corpus size, and unused-icon tree-shaking
  per user content is impossible before typing. (c) CDN script tag —
  rejected: unpinned third-party script execution in app origin.

## §10 Casing correction: dictionary + segmentation

- **Decision**: Curated plain-record dictionary in the cv-editor client
  lib (core software/product/brand/abbreviation corrections relevant to
  CVs — e.g. `github→GitHub`, `javascript→JavaScript`,
  `linkedin→LinkedIn`; derived from the reference `case-police` presets
  (antfu/case-police via `@ohmycv/case-police`) but vendored as a trimmed
  data table, not a dependency). One pure function, two callers:
  (1) rendering: DOM text-node walk post-sanitisation, skipping
  `code/pre` subtrees and anchor subtrees whose text is a URL/autolink;
  (2) explicit action: source scanner tracking fenced/inline code spans
  and link destinations, applying replacements only outside them,
  returning `{ code, changed[] }` for the report. `@case-police-ignore
  <words>` (comma/space separated, case-insensitive) and
  `@case-police-disable` honoured in both paths (reference semantics).
- **Rationale**: FR-014/SC-006 pin observable behaviour, not dictionary
  exhaustiveness. A vendored trimmed table keeps bundle size sane and
  fixtures deterministic; dictionary growth is data-only. Shared core
  guarantees preview/action agreement (single segmentation rule set).
- **Alternatives considered**: (a) `case-police` npm package incl. full
  preset JSONs — rejected: bundle weight for thousands of irrelevant
  entries, and its whole-string replace has no code/link segmentation
  (would rewrite code blocks if applied naively). (b) Applying casing at
  markdown-it token level — rejected: token text ≠ rendered segmentation
  for links/code-after-sanitisation; DOM walk is authoritative.

## §11 Custom CSS scoping

- **Decision**: User CSS parsed with CSSOM (`document.styleSheets` on a
  detached `<style>`) on change; valid result is selector-rewritten —
  every style-rule selector prefixed with the preview root class
  (`.rmc-cv-doc`), `@media`/`@supports` recursed, `@keyframes` names
  suffixed per resume id, `@import` dropped — then applied as a
  `<style data-cv-editor-css>` scoped to the preview/print root.
  Invalid input: keep last-valid stylesheet in effect, flag error beside
  the CSS input (FR-029). Applied before measurement so CSS layout
  effects paginate (FR-019).
- **Rationale**: Prefix-rewriting is the same containment strategy as the
  reference `@ohmycv/dynamic-css`; it guarantees `body`/`*` selectors in
  user CSS cannot reach app chrome (US6/SC-008: 0 outside elements).
  CSSOM parsing gives spec-accurate invalid detection for free.
- **Alternatives considered**: (a) Shadow DOM preview — rejected: breaks
  print materialisation (§5), font/icon injection, and Range measurement
  ergonomics. (b) Iframe preview — rejected by FR-001 spirit (no embeds
  for the editor itself; print/scaling pain). (c) Regex prefixing —
  rejected: breaks on strings/comments/nesting; CSSOM is correct.

## §12 Small spec gaps resolved here (recorded for tasks/fixtures)

- **Duplicate cross-reference labels**: first definition wins for
  resolution; references link to the first definition's anchor; later
  duplicates still render as labelled definitions at their location but
  create no second target. Deterministic in preview and PDF (FR-012).
- **PDF/print filename**: resume name → trim, collapse whitespace,
  strip path separators and control characters; empty or all-invalid →
  `resume`; suggested PDF name is that value (via `document.title`).
  Unnamed-new-resume default display name is `Untitled resume` (renameable,
  duplicates allowed — no uniqueness rule in spec).
- **Oversized unsplittable fragment** (taller than one content area, e.g.
  a huge image): placed alone on its own page intact in preview (FR-021);
  print may overflow it onto an extra physical page — accepted limitation,
  not in acceptance fixtures (code blocks split by line per §4).
- **Table header repeat**: not repeated across pages in v1 (split between
  rows only).

## §13 Deterministic testing seams

- **Decision**: Vitest (existing config, node env default, jsdom devDep
  already installed). Pure modules carry the fixtures: Zod schemas/
  defaults (Q2/Q4 values), casing scanner, cross-ref registry, pagination
  engine (numeric heights), storage repository (fake `Storage` +
  fake timers for debounce), CSS selector rewriter (jsdom CSSOM subset or
  injected CSS parser behaviour — fixture at rule-text level), markdown
  rendering (node + per-file jsdom env for DOMPurify). Browser-only seams
  (measurement adapter, font loading, Iconify scan, print) sit behind
  injected interfaces in the container; manual/headless-Chromium
  validation lives in `quickstart.md`, not the unit suite (no network, no
  wall-clock — SC-012).
- **Rationale**: Constitution VIII (colocated tests, mocked boundaries)
  and SC-012 (identical repeated runs offline). Mirrors existing patterns:
  deps-injection in auth services, fake-storage interface in
  `cvAnalysisPrivacyNotice.ts`.

## §14 Feature flag (Constitution XIII)

- **Decision**: `cvEditorEnabled` const (initially `false`) in new
  `src/client/lib/featureFlags.ts`; `/cv-editor` route checks it in
  `beforeLoad` — disabled redirects to `/app`. Slices land behind the
  flag; final slice flips it to `true`; `tasks.md` gains the XIII
  flag-removal task for post-release cleanup.
- **Rationale**: Constitution XIII requires a named default-off flag for
  unfinished work merged to trunk, and its follow-up TODO says to pick a
  mechanism at first flagged feature. A compile-time module const needs
  no env plumbing (public env vars would need a new client env module),
  is unit-testable via module mock, and removal is one import deletion.
- **Alternatives considered**: (a) Public env var `VITE_CV_EDITOR_ENABLED`
  read through a new `client/lib/env` module — viable but adds config
  surface for a single boolean. (b) Server config — rejected: feature is
  client-only, server must not learn resume-related state.
