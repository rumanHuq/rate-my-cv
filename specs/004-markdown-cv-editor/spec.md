# Feature Specification: Markdown CV Editor

**Feature Branch**: `[004-markdown-cv-editor]`

**Created**: 2026-12-16

**Status**: Draft

**Input**: User description: "apply ./spec-prompt.md" — Integrate a full-featured Markdown CV/resume editor inspired by Oh My CV (https://ohmycv.app/, https://github.com/Renovamen/oh-my-cv), accessible at `/cv-editor` for authenticated users: Markdown editor with live paginated preview, rendering extensions (Iconify icons, KaTeX math, cross-references, casing correction, explicit line/page breaks, custom CSS), automatic pagination engine, page configuration (A4 / US Letter, margins), typography (Google Fonts) and appearance customization, PDF export matching the preview, integrated into the existing TanStack Start application as an isolated feature domain respecting SSR/hydration, with deterministic automated tests for rendering and pagination.

## Clarifications

### Session 2026-12-16

- Q: Where do per-resume settings live? → A: Option A — per-resume settings and CSS stored beside source in separate local record; front matter = name/header only, never rewritten by UI settings changes.
- Q: Default settings for a newly created resume? → A: Option A — fixed defaults for every new resume: A4, 15mm vertical + 15mm horizontal margins, Inter, 14px, 1.4 line-height, 6px paragraph spacing, theme #2563eb.
- Q: Persistence timing guarantee? → A: Option A modified — debounced save (≤1s) of source + settings + CSS, flush on pagehide/visibility-hidden/resume switch; normal reload restores latest change, hard-crash data loss within debounce window accepted.
- Q: Numeric ranges for typography/margin settings? → A: Option A — margins 5–50mm (vertical + horizontal); font-size 8–24px; line-height 1.0–2.0; paragraph spacing 0–24px.
- Q: Same resume open in two tabs (concurrent edits)? → A: Option A — cross-tab sync: clean tabs adopt latest save; diverged/dirty tab pauses saving and prompts Keep mine / Load latest, never silent overwrite.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Write Markdown and see a live, paginated preview (Priority: P1)

**User Story**: As a signed-in user, I open the editor at `/cv-editor`, type my resume in Markdown, and watch a typeset preview update beside my edits — broken into discrete pages with visible page boundaries at my selected paper size.

**Why this priority**: This is the core value of the feature. Everything else (settings, extensions, PDF export) exists to make this preview correct and exportable. It is also the first independently shippable slice.

**Independent Test**: Sign in, open `/cv-editor`, type a resume with headings, paragraphs, nested lists, bold/italic, links and code, and confirm the preview reflows live into one or more correctly-sized pages while the Markdown source stays exactly as typed. Then reload the page and confirm the writing is still there.

**Acceptance Scenarios**:

1. **Given** a signed-in user, **When** they open `/cv-editor`, **Then** they see a Markdown editor and a live document preview, with no separate application, embedded frame, or sign-in prompt.
2. **Given** an unauthenticated user opening `/cv-editor` directly, **When** the page loads, **Then** they are redirected to sign-in and returned to `/cv-editor` after signing in (existing authentication behaviour).
3. **Given** text in the editor, **When** the user types, deletes, or pastes Markdown, **Then** the preview updates to match within the SC-001 bound, showing headings, paragraphs, ordered/unordered/nested lists, bold/italic, hyperlinks, inline code, code blocks, and horizontal separators.
4. **Given** content longer than one page, **When** the preview renders, **Then** each page is shown as a discrete sheet at the selected paper size with its margins visible as empty space around the content area; content flows onto additional pages with nothing clipped or lost.
5. **Given** invalid or incomplete Markdown (e.g. an unclosed code fence), **When** the preview renders, **Then** the editor and the renderable remainder of the document stay usable, and the source text is never altered or discarded by rendering.
6. **Given** a resume typed in the editor, **When** the user reloads the page in the same browser profile, **Then** the same content and settings are restored exactly (FR-031).

---

### User Story 2 - Page, typography, and appearance settings reshape the document (Priority: P1)

**User Story**: As a signed-in user, I choose paper size (A4 or US Letter), page margins, a Google Font, font size, line height, paragraph spacing, and a theme colour for my resume, and see the preview — including pagination — recalculate immediately for each change.

**Why this priority**: Pagination is meaningless without the settings that drive it. Settings are what turn a generic Markdown preview into a printable CV, and they must behave identically in the PDF.

**Independent Test**: Start from a known multi-page fixture, change paper size, margins, font, font size, line height, and theme colour one at a time, and verify the preview's page geometry and page breaks change accordingly; switch to a second resume and verify its settings are unchanged.

**Acceptance Scenarios**:

1. **Given** a resume, **When** the user selects A4 or US Letter, **Then** preview pages take that size (A4: 210 × 297 mm; US Letter: 215.9 × 279.4 mm) and content repaginates to the new content area.
2. **Given** a resume, **When** the user adjusts vertical or horizontal margins, **Then** the content area grows or shrinks symmetrically on both edges and pagination recalculates; margin values are constrained so the content area always remains positive.
3. **Given** a resume, **When** the user picks a different Google Font, font size, line height, or paragraph spacing, **Then** the preview typography changes and pagination recalculates — including a recalculation once the selected font has actually loaded.
4. **Given** a font that cannot load (offline, unknown, or blocked), **When** the preview renders, **Then** it falls back to a readable system font stack, renders with fallback metrics, and recalculates again if the font later becomes available; no text renders blank.
5. **Given** a theme colour, **When** the user changes it, **Then** document accents (headings, links, rules) change colour in the preview (and later in the PDF), while the surrounding application chrome is unaffected.
6. **Given** two resumes, **When** settings are changed on one, **Then** the other's paper, margins, typography, theme colour, and custom CSS are unchanged.

---

### User Story 3 - Export a PDF identical to the preview (Priority: P1)

**User Story**: As a signed-in user, I click export and download a PDF whose page count, page sizes, page breaks, typography, colours, icons, and mathematics match the paginated preview exactly.

**Why this priority**: The PDF is the deliverable users actually send to employers. A preview that exports differently is a broken promise, so preview/PDF parity is a P1 correctness property, not polish.

**Independent Test**: Build a fixture resume using specific settings (Letter, custom margins, custom font, theme colour, an icon, a formula, a `\newpage`), export it, and compare page count, page sizes, and per-page content against the preview; repeat with A4.

**Acceptance Scenarios**:

1. **Given** a resume in the editor, **When** the user exports, **Then** a PDF file downloads (named after the resume where a name exists) with exactly the preview's pages, in the preview's order.
2. **Given** an exported PDF, **When** its pages are inspected, **Then** each page's dimensions match the selected paper size, and content breaks across pages exactly as in the preview — no clipped lines, no missing blocks, no extra blank pages.
3. **Given** a resume using a selected font, theme colour, custom CSS, Iconify icons, and KaTeX mathematics, **When** exported, **Then** the PDF preserves those renderings.
4. **Given** an export that fails, **When** the error is shown, **Then** the editor and preview remain intact with all content and settings, and the user can retry immediately.

---

### User Story 4 - Multiple resumes, stored locally per user (Priority: P2)

**User Story**: As a signed-in user, I keep several resumes in the editor — creating, switching between, renaming, and deleting them — with each resume's content and settings independent, restored after reload, and invisible to anyone else who signs in on the same browser.

**Why this priority**: Users tailor CVs per role. The reference application is local-first with multiple resumes; matching that model also keeps CV content (personal data) off the server entirely, consistent with the privacy rules of the earlier analysis feature.

**Independent Test**: Create two resumes with different content and settings, reload, verify both survive independently; sign out and in as a different user in the same browser profile and verify neither resume is visible; delete one resume and verify the other is untouched.

**Acceptance Scenarios**:

1. **Given** the editor, **When** the user creates a resume, **Then** a new empty resume becomes active without disturbing existing ones.
2. **Given** multiple resumes, **When** the user switches, renames, or deletes one, **Then** only that resume is affected; deleting the active resume activates another remaining resume (or a new empty one if none remain).
3. **Given** resumes stored by one authenticated user, **When** a different user signs in within the same browser profile, **Then** none of the first user's resumes are listed or reachable.
4. **Given** browser storage is unavailable or full (private browsing, quota exceeded), **When** the user edits, **Then** editing continues for the session in memory, a clear warning states work will not persist, and nothing crashes or is silently lost mid-session.
5. **Given** a signed-out editor page or expired session, **When** authentication is restored, **Then** locally stored resumes for that user are still intact and selectable.

---

### User Story 5 - Advanced document syntax renders faithfully (Priority: P2)

**User Story**: As a signed-in user writing an academic or technical CV, I can use the reference application's specialized syntax — a front-matter header (name and contact line), Iconify icons, KaTeX mathematics, cross-references to publications, `\\[10px]` line breaks, `\newpage` page breaks, and brand-name casing correction — and see all of it rendered in preview and PDF.

**Why this priority**: These extensions are the difference between a generic Markdown preview and Oh My CV parity. They are explicitly required by the feature request, and several interact with pagination (page breaks, math and icon sizes), so they must be specified precisely.

**Independent Test**: Render one fixture exercising every construct (front-matter header with an icon and link, inline and block math, a defined and an undefined cross-reference, `\\[10px]`, `\newpage`, `Github` in prose and in a code block, a definition list) and verify each rendering rule in preview and in exported PDF.

**Acceptance Scenarios**:

1. **Given** front matter at the very start of the document (`---`, a `name`, and a `header` list whose items may carry `text`, an optional `link`, and an optional `newLine: true`, closed by `---`), **When** the document renders, **Then** the name appears as the document title heading and the header items appear above the body in order — linked items clickable, `newLine` items starting a new header row — and the front matter itself is not shown as body text.
2. **Given** an icon written as `<span class="iconify" data-icon="collection:name"></span>`, **When** the document renders, **Then** the named Iconify icon appears inline at that position in preview and PDF; an unknown or unloadable icon degrades to an empty inline placeholder without breaking layout or rendering.
3. **Given** inline math `$...$` or block math `$$...$$`, **When** the document renders, **Then** the mathematics is typeset in preview and PDF; invalid mathematics shows the source expression readably instead of crashing or blanking the page.
4. **Given** a cross-reference definition `[~P1]: ...` (whose text may continue over following indented paragraphs) and an inline reference `[~P1]` elsewhere, **When** the document renders, **Then** the reference appears as a superscript link displaying its label and pointing to the definition, and the definition renders at its own location marked with its label.
5. **Given** an inline reference with no matching definition, or an empty label `[~]`, **When** the document renders, **Then** the literal source text is shown with no dead link and no crash.
6. **Given** `\newpage` on its own line, **When** the document paginates, **Then** following content starts at the top of a new page (consecutive `\newpage` lines produce blank pages); given `\\[10px]`, **Then** vertical space of the given height is inserted at that point and participates in pagination.
7. **Given** the word `Github` in prose, **When** the document renders or exports, **Then** it displays as `GitHub` while the editor source is unchanged; the same word inside a code span/block or a link URL is left untouched. Clicking the explicit correct-casing action applies the same corrections to the source itself and reports what changed.
8. **Given** `@case-police-ignore <word>` markers or an `@case-police-disable` marker in the source, **When** casing correction runs (in rendering or via the action), **Then** the named words — respectively, all words in that document — are left exactly as written.
9. **Given** a definition list (a term line followed by `: definition` lines), **When** the document renders, **Then** term and definition are laid out as a definition list in preview and PDF.
10. **Given** raw HTML in the Markdown, **When** the document renders, **Then** presentational markup is honoured, but script content, event handlers, `javascript:` URLs, and embedded frames/objects are never executed or rendered as active content; external `http(s)` links open in a new tab without exposing the application page to the target.

---

### User Story 6 - Custom CSS scoped to the document (Priority: P3)

**User Story**: As a signed-in user, I add my own CSS for a resume and see it applied live to the document preview — and only to the document, never to the editor, the application chrome, or the landing page.

**Why this priority**: Custom CSS is an explicit requirement and the escape hatch for layouts Markdown cannot express, but unscoped CSS could break or restyle the whole application, so scoping and failure behaviour must be guaranteed.

**Independent Test**: Apply CSS that styles document headings and also attempts broad selectors (e.g. `body`, `*`), and verify the document changes while the editor and app chrome do not; then enter invalid CSS and verify the last valid styling remains with a visible error indication.

**Acceptance Scenarios**:

1. **Given** custom CSS saved on a resume, **When** the preview renders, **Then** the styles apply inside the document preview and exported PDF, live as the user types.
2. **Given** custom CSS containing selectors that would match application elements, **When** the preview renders, **Then** no element outside the document preview is affected — the editor, toolbar, navigation, and landing page render unchanged.
3. **Given** invalid CSS, **When** the user types it, **Then** an error is indicated next to the CSS input, the last valid CSS remains in effect, and the editor stays fully usable.
4. **Given** two resumes with different custom CSS, **When** the user switches resumes, **Then** each resume's CSS applies only to its own document.

---

### User Story 7 - Failures never lose work (Priority: P3)

**User Story**: As a signed-in user, when something goes wrong — bad syntax, a failing font or icon, full storage, an expired session, a failed export — I keep my content and settings, see a plain explanation, and can continue editing.

**Why this priority**: The editor holds the user's only copy of their resume (local-first storage). Any failure that blanks the preview, rewrites the source, or silently discards content destroys trust in the tool.

**Independent Test**: Feed each failure fixture (invalid front matter, invalid TeX, invalid CSS, blocked font, unknown icon, oversized block, storage failure, very long document) and verify the source is byte-identical afterwards, the preview never blanks entirely, and editing continues.

**Acceptance Scenarios**:

1. **Given** any rendering failure in one part of the document, **When** the preview updates, **Then** the rest of the document still renders, the editor source is preserved verbatim, and the page never blanks or crashes.
2. **Given** rapid typing or a resume switch mid-edit, **When** previews recalculate, **Then** the displayed preview always converges to the latest source and settings of the active resume — never a stale page from a previous resume or an older keystroke.
3. **Given** a single block taller than a full page's content area (a long paragraph or code block), **When** pagination runs, **Then** the content is split across pages or placed intact on its own page — never silently clipped.
4. **Given** an empty document, **When** it renders and exports, **Then** the preview shows exactly one blank page and the PDF contains exactly one blank page of the selected size.

---

### Edge Cases

- **Unauthenticated direct visit / expired session mid-edit**: redirected to sign-in per existing authentication; locally stored resumes for the returning user remain intact (FR-001, FR-031).
- **Duplicate cross-reference labels**: must not crash or emit duplicate targets; references resolve deterministically and identically in preview and PDF.
- **Cross-reference definition placement**: definitions render where written (typically a Publications section at the end); references may appear before their definitions.
- **Consecutive `\newpage` lines / element at page top**: each `\newpage` advances one page, so blank pages are preserved rather than collapsed.
- **Margins/font size/line height pushed to extremes**: settings are constrained so the content area stays positive and legible; the document never paginates into zero-width pages.
- **Very long documents (many pages)**: pagination still completes without losing or duplicating content, within the SC-001 responsiveness bound for acceptance-sized fixtures.
- **Font or icon services unreachable**: fallback font stack and empty icon placeholders; editing, pagination, and PDF export continue.
- **Storage quota exceeded or private browsing**: in-memory session editing with a persistence warning (FR-033); on recovery, saving resumes without user intervention beyond a normal edit.
- **Script-bearing Markdown or CSS** (including pasted content): active content is neutralized in preview and PDF; the stored source remains untouched.
- **Casing dictionary collisions** (e.g. `Github` inside a URL, code, or an ignored word): left unchanged per FR-014.
- **Invalid front matter** (malformed YAML, wrong types): body still renders; no header is fabricated; source preserved.
- **Export during active editing**: export snapshots the current source and settings; subsequent typing does not mutate a PDF already downloading.
- **Same resume in multiple tabs**: clean tabs adopt the latest save from other tabs; a tab with unsaved/diverged edits pauses saving and prompts Keep mine / Load latest — never a silent overwrite (FR-031).

## Requirements _(mandatory)_

### Functional Requirements

#### Access, integration, and rendering model

- **FR-001**: The editor MUST be served at `/cv-editor` inside the existing application (no separate application, deployment, development server, or iframe embed) and MUST require an authenticated session; unauthenticated visits MUST redirect to sign-in and return the user to `/cv-editor` afterwards, reusing the existing authentication behaviour unchanged.
- **FR-002**: The page MUST load and hydrate without errors or visible content mismatches in the existing server-rendered application; browser-only capabilities (DOM measurement, browser storage, font/icon loading, PDF generation) MUST be exercised only on the client, and stored resumes MUST NOT influence the initial server-rendered markup.
- **FR-003**: CV-editor components and logic MUST form a distinct feature domain, isolated from unrelated application state; removing or disabling the feature must not affect sign-in, landing, or CV analysis.

#### Editing and live preview

- **FR-004**: Authenticated users MUST be able to write and edit multiline Markdown supporting headings, paragraphs, ordered and unordered lists including nesting, bold and italic, hyperlinks, inline code, code blocks, horizontal separators, and the specialized syntax of FR-009–FR-017.
- **FR-005**: The Markdown source MUST remain the authoritative, editable representation of the resume and MUST be preserved verbatim: rendering, pagination, settings changes, and preview/export MUST NOT rewrite it. The sole permitted source-modifying operation is the explicit correct-casing action (FR-014).
- **FR-006**: The preview MUST update live as content or settings change (within the SC-001 bound; brief debouncing is permitted) and MUST always converge to the latest source/settings of the active resume, never a stale render.
- **FR-007**: The preview MUST display discrete pages with visible boundaries at the selected paper size, with margins shown as empty space around a distinct content area, and MUST support documents spanning multiple pages.
- **FR-008**: Invalid or incomplete Markdown, mathematics, front matter, or CSS MUST degrade gracefully: the renderable remainder still displays, the editor remains usable, and the source is preserved (see also FR-013, FR-016, FR-029).

#### Rendering extensions

- **FR-009**: Iconify icons written as `<span class="iconify" data-icon="collection:name"></span>` MUST render inline as the named icon in preview and PDF. Unknown icons or failed icon loads MUST degrade to a harmless inline placeholder without breaking layout.
- **FR-010**: KaTeX mathematics MUST render for inline (`$...$`) and block (`$$...$$`) expressions in preview and PDF. Invalid expressions MUST fall back to displaying the source expression and MUST NOT blank the page.
- **FR-011**: Document cross-references MUST follow the reference syntax: a definition `[~label]: text` (optionally continuing over following indented paragraphs) renders at its location as a definition marked with its label, and an inline reference `[~label]` renders as a superscript link displaying the label and targeting that definition, identically in preview and PDF.
- **FR-012**: References with no matching definition and empty-label references `[~]` MUST render as their literal source text with no link. Duplicate labels MUST resolve deterministically and consistently between preview and PDF.
- **FR-013**: `\newpage` on its own line MUST force following content to the top of the next page (consecutive occurrences producing blank pages), and `\\[<height>]` (e.g. `\\[10px]`) MUST insert vertical space of the given height at that point; both MUST participate in pagination, and unparseable heights MUST be ignored without failing the render.
- **FR-014**: Brand-name casing correction MUST use a known-names dictionary (covering cases such as `Github` → `GitHub`) and MUST apply automatically in preview and PDF rendering without altering the editor source. An explicit correct-casing action MUST additionally apply the same corrections to the source itself and report the changes made. Corrections MUST NOT be applied inside code spans or blocks or link URLs, MUST honour `@case-police-ignore <words>` for the named words and `@case-police-disable` for the document, and MUST NOT alter any other text.
- **FR-015**: Definition lists (term line followed by `: definition` lines) MUST render as term/definition lists in preview and PDF.
- **FR-016**: YAML front matter at the very start of the document (`name`, and `header` items with `text`, optional `link`, optional `newLine`) MUST render as a title heading plus header line(s) above the body — linked items as links, `newLine` items beginning a new header row — and MUST NOT appear as body text. Malformed front matter MUST NOT prevent body rendering and MUST NOT fabricate a header.
- **FR-017**: Presentational raw HTML in the Markdown MUST be honoured in preview and PDF, but script content, event-handler attributes, `javascript:` URLs, and embedded frame/object content MUST be neutralized so active content never executes in preview or PDF. External `http(s)` links in the document MUST open in a new tab with opener isolation.

#### Pagination

- **FR-018**: Pagination MUST be computed by a dedicated engine from measured rendered content — distributing block content across discrete pages — rather than by passive CSS overflow of a single scrolling column.
- **FR-019**: Page breaks MUST be determined by paper size, margins, font family, font size, line height, paragraph spacing, theme/custom-CSS layout effects, rendered block dimensions, explicit breaks (FR-013), and font-load completion.
- **FR-020**: Content MUST distribute over as many pages as needed with no content clipped, duplicated, or lost. Paragraphs, headings, and lists crossing a page boundary MUST split or move to the next page intact; a heading MUST NOT be stranded alone at a page foot while its following content continues on the next page.
- **FR-021**: A single block taller than one page's content area MUST be split across pages (where splittable, e.g. paragraphs and code blocks) or placed intact on its own page(s); it MUST NOT be silently clipped.
- **FR-022**: Pagination MUST recalculate whenever content, paper, margins, typography, theme, custom CSS, or loaded fonts change, and the preview's pagination MUST match the PDF's pagination for identical source and settings (FR-034).

#### Page configuration, typography, and appearance

- **FR-023**: Each resume MUST independently support A4 (210 × 297 mm) and US Letter (215.9 × 279.4 mm) paper sizes, applied to preview pages and PDF pages alike.
- **FR-024**: Each resume MUST independently support configurable vertical and horizontal margins of 5–50mm each, applied symmetrically to both edges, with values constrained so the content area remains positive; changes MUST recalculate pagination.
- **FR-025**: Users MUST be able to select the document font by name from Google Fonts; the selection MUST apply consistently to preview and PDF.
- **FR-026**: Each resume MUST independently support font size (8–24px), line-height (1.0–2.0), and paragraph-spacing (0–24px) settings; each MUST affect the preview live and recalculate pagination.
- **FR-027**: When a selected font cannot load, the document MUST render with a readable fallback font stack and fallback-metric pagination, and MUST recalculate with correct metrics if the font later becomes available; text MUST NOT render blank while fonts load or fail.
- **FR-028**: Each resume MUST independently support a theme colour applied to document accents (headings, links, rules) in preview and PDF, without restyling application chrome.
- **FR-029**: Each resume MUST independently support custom CSS that applies live to its document preview and PDF output, scoped strictly to that document: CSS selectors MUST NOT match or alter any element outside the document preview (editor, toolbar, navigation, landing page). Invalid CSS MUST be flagged beside the CSS input, the last valid CSS MUST remain in effect, and the editor MUST remain usable.

#### Resumes and persistence

- **FR-030**: Users MUST be able to maintain multiple resumes — create, switch between, rename, and delete them — with each resume's Markdown source, settings, and custom CSS fully independent of the others (FR-006 convergence applies on every switch). A newly created resume MUST start with empty source and the fixed defaults in Document Settings, identical for every new resume; it MUST NOT inherit settings from another resume.
- **FR-031**: Resumes MUST persist locally in the user's browser on the client only, partitioned per authenticated user: they MUST survive reload in the same browser profile, MUST NOT be visible to a different user in the same profile, MUST NOT be transmitted to or stored by the server, and MUST NOT be logged. Saves MUST be debounced to ≤1s after the last source/settings/CSS change and MUST flush pending changes on pagehide, visibility-hidden, and resume switch, so a normal reload restores the latest change; data loss confined to the debounce window on hard crash/kill without pagehide is accepted. Tabs MUST observe other tabs' saves of the same resume: a clean tab MUST adopt the latest saved source/settings/CSS, and a tab with unsaved or diverged edits MUST pause saving and prompt Keep mine / Load latest — a tab MUST NOT silently overwrite another tab's save. Per-resume settings and custom CSS MUST be stored in a separate local record beside the Markdown source; they MUST NOT be stored in, or rewritten into, the Markdown front matter, which contains only `name`/`header` (FR-016).
- **FR-032**: Deleting the active resume MUST activate another remaining resume, or a new empty resume if none remain; deletion MUST affect only the deleted resume.
- **FR-033**: If browser storage is unavailable, denied, or full, editing MUST continue in memory for the session with a clear warning that work will not persist; the editor MUST NOT crash and in-session content MUST NOT be lost. Resume content, custom CSS, and settings MUST never be sent to the server as part of any request, and no resume content may appear in logs or diagnostics.

#### PDF export

- **FR-034**: Users MUST be able to export the active resume as a downloadable PDF file whose page count, page order, page dimensions, page breaks, typography, theme colours, custom CSS, icons, and mathematics match the paginated preview for the same source and settings, with no unintended clipping.
- **FR-035**: Export MUST snapshot the current source and settings, MUST be named after the resume where one exists, and MUST fail gracefully — plain-language error, editor and preview intact, retry possible — without producing a partial or corrupt download presented as success.

#### Quality, privacy, and accessibility

- **FR-036**: External requests caused by fonts and icons MUST carry only the font/icon names needed to fetch them; no resume content, settings, or CSS may leave the browser (FR-033). There MUST be no server-side resume storage, syncing, or sharing in this feature.
- **FR-037**: The feature MUST ship with automated tests covering its acceptance criteria, prioritizing deterministic fixtures for document rendering (FR-009–FR-017) and pagination page assignment (FR-018–FR-022), plus export/preview parity checks; repeated runs of the fixture suite MUST produce identical results.
- **FR-038**: All editor flows (editing, settings, resume switching, custom CSS, export, error states) MUST be completable by keyboard alone, with labelled controls, visible focus, and accessible error announcements, meeting WCAG 2.1 AA without bypassing the design system's accessibility features.

### Key Entities _(include if feature involves data)_

- **Resume**: One user-owned document held only in browser storage, partitioned by authenticated user. Carries a name (user-set, renameable), the verbatim Markdown source (authoritative), its own document settings and custom CSS, and local created/updated timestamps. Resume count is user-controlled; there is no server record.
- **Document Settings**: Per-resume plain-data configuration stored beside the source in a separate local record, never in front matter — paper size (A4 or US Letter), vertical margin, horizontal margin, font selection, font size, line height, paragraph spacing, theme colour. Fixed defaults for every newly created resume: A4, 15mm vertical + 15mm horizontal margins, Inter, 14px font size, 1.4 line-height, 6px paragraph spacing, theme `#2563eb`. Allowed ranges: margins 5–50mm each, font size 8–24px, line-height 1.0–2.0, paragraph spacing 0–24px. Values are constrained to keep a positive content area.
- **Custom CSS**: Per-resume stylesheet text, applied only inside that resume's document preview and PDF; the last valid version remains effective while invalid input is corrected.
- **Front-Matter Header**: Optional document-start metadata in the Markdown source (`name` plus ordered `header` items of `text`, optional `link`, optional `newLine`) that renders as the title heading and header lines above the body. Part of the authoritative source; malformed values render no fabricated header.
- **Cross-Reference**: A labelled pair — one `[~label]:` definition (possibly multi-paragraph) rendering a labelled definition at its location, and any number of `[~label]` inline references rendering superscript links to it. Undefined references remain literal text.
- **Rendered Pages**: The derived, disposable result of rendering + pagination for a snapshot of source and settings: an ordered list of discrete pages at the selected paper size. Preview pages and PDF pages are two presentations of the same Rendered Pages.
- **PDF Export**: A derived downloadable file generated from a snapshot of the active resume's Rendered Pages; recreated per export, never stored server-side.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: In acceptance fixtures of up to 5 pages, the preview reflects the latest edit or setting change within 500 ms, and the editor remains responsive to typing throughout recalculation. Resume switches never display another resume's content in the active preview.
- **SC-002**: Across deterministic pagination fixtures (paragraph/lists/headings crossing boundaries, explicit breaks, oversized blocks, each paper size and margin/font-size/line-height variant), 100% of fixtures match the expected page assignment: every block's content appears exactly once, in order, not clipped, and headings are never stranded alone at a page foot.
- **SC-003**: Exported PDFs match the preview in 100% of parity fixtures: identical page counts and order, page dimensions equal to A4 or US Letter within normal PDF tolerance, and identical per-page text content.
- **SC-004**: In 100% of settings fixtures, changing paper size, margins, font, font size, line height, paragraph spacing, or theme colour produces the predicted preview geometry and pagination, and the second resume's settings and output are provably unchanged.
- **SC-005**: In 100% of advanced-syntax fixtures, each construct renders as specified: icon present for a known `data-icon` (and graceful placeholder for an unknown one), KaTeX output for valid math and readable source fallback for invalid math, superscript cross-reference linked to its labelled definition (literal text when undefined), blank pages preserved for consecutive `\newpage`, `\\[10px]` vertical space present, definition list laid out, front-matter title/header rendered (body-only rendering for malformed front matter).
- **SC-006**: Casing fixtures pass in 100% of cases: `Github` renders as `GitHub` in prose with the source byte-identical, code spans/blocks and link URLs containing such words are unchanged, `@case-police-ignore` words and `@case-police-disable` documents are unchanged, and the explicit correct-casing action rewrites only dictionary matches in the source and reports the change count.
- **SC-007**: Persistence fixtures pass in 100% of cases: resumes, settings, and CSS survive reload in the same browser profile at any reload instant (debounced save ≤1s + flush on pagehide/visibility-hidden/switch; hard-crash loss limited to the ≤1s debounce window is accepted and excluded); 0 resumes of one user are visible to a different user in the same profile; switching/deleting/renaming one resume leaves others byte-identical; multi-tab fixtures show clean tabs adopting the latest save and diverged tabs prompting Keep mine / Load latest with 0 silent overwrites; with storage blocked, the session still edits without crash and shows the persistence warning.
- **SC-008**: CSS-scoping fixtures show 0 styled elements outside the document preview (editor, toolbar, navigation, landing page unchanged) while document styles apply; invalid-CSS fixtures keep the last valid styling in effect with an error indicated in 100% of attempts.
- **SC-009**: Failure fixtures (invalid Markdown/TeX/front matter/CSS, blocked font, unknown icon, failed export, script-bearing content) result in 0 crashes, 0 fully blank previews, 0 executed scripts, and 0 cases of source mutation, across 100% of attempts; the editor remains usable after each.
- **SC-010**: 100% of unauthenticated `/cv-editor` visits redirect to sign-in and return to `/cv-editor` after authentication; 0 hydration errors or server-rendered resume content occur in acceptance page loads.
- **SC-011**: 100% of critical flows (edit, settings, resume switch/create/rename/delete, custom CSS, export, error recovery) are completable keyboard-only and pass WCAG 2.1 AA checks (visible focus, contrast, labels, announcements), verified by both automated accessibility checks in tests and a manual keyboard/screen-reader audit.
- **SC-012**: The deterministic rendering, pagination, and export-parity fixture suites pass 100% and produce identical results on repeated runs; 0 fixtures depend on network availability, wall-clock timing, or test order.

## Assumptions

- Authentication (OpenRouter PKCE sign-in, protected routes, sign-out, session expiry) is delivered by `001-openrouter-pkce-auth` and reused unchanged; `/cv-editor` adopts the same guard-and-return behaviour as the existing protected page, and the authenticated user's identity partitions locally stored resumes. This feature adds no new server endpoints for resume data.
- **Persistence model (key default)**: Following the reference application, storage is local-first — multiple resumes with independent settings, held in browser storage on the client only, never on the server. This matches the application's existing no-database architecture and the privacy stance of `002-cv-jd-analysis` (CV content is personal data, never persisted server-side or logged). Cloud backup/sync, cross-device continuity, sharing/collaboration, and resume file import/export (other than PDF output) are out of scope for v1; a future feature may add them. Per-resume settings and custom CSS are stored beside the source in a separate local record, never in front matter; UI settings changes therefore never rewrite source (FR-005, FR-031).
- Reference behaviour was inspected in the Oh My CV repository to pin exact syntax: cross-references (`[~label]:` definitions, `[~label]` references), `\newpage` and `\\[height]`, Iconify `<span class="iconify" data-icon="collection:name"></span>`, front-matter `name`/`header[]` (with `text`/`link`/`newLine`), definition lists, casing-correction markers (`@case-police-ignore`, `@case-police-disable`), and the settings set (paper, vertical/horizontal margins, font, font size, line height, paragraph spacing, theme colour). Where the feature request's wording ("automatic casing corrections") and the reference implementation differ, this spec requires both behaviours (automatic in rendering with source preserved, plus an explicit source-correcting action) so neither reading is lost.
- Raw HTML follows the reference's permissive stance (presentational markup honoured) narrowed by FR-017: active content is always neutralized. Custom CSS carries the same self-authored risk profile as the reference and is contained by document scoping (FR-029).
- A single document font selection applies document-wide in v1 (no separate Latin/CJK font controls as in the reference); glyphs outside the chosen font fall back to system fonts per FR-027.
- Primary target is desktop Chromium-based browsers (the reference application's recommendation, and the browsers where font loading, pagination measurement, and PDF generation are most predictable); other modern browsers are best-effort. Users have network access for Google Fonts and Iconify assets; offline behaviour is FR-027/FR-009 degradation, not full offline support. PWA/offline mode, preview zoom controls, resume templates gallery, and comments are out of scope for v1.
- The editor is a Markdown source editor with a separate typeset preview (not a WYSIWYG surface); the Markdown source is the single editable representation at all times.
- Working language follows the existing application localization setup; new user-facing strings are added through the same mechanisms. No content is sent to any AI/model service by this feature.
- Decisions deferred to the planning stage: exact rendering/pagination/PDF libraries and versions, how pagination measurement is deterministic in tests (including any browser-only measurement seams), the storage mechanism and quota handling, and the precise marker/dictionary data for casing correction — each must be recorded in the plan and must not change the behaviours above. Any new dependency needs the justification required by the constitution's simplicity principle.
- Deployment assumptions are inherited unchanged: single long-running instance (per `002-cv-jd-analysis`); since resumes are client-stored, server restarts do not affect them, only the sign-in session.
