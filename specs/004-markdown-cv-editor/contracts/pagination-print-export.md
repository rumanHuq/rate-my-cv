# Contract: Pagination Engine + Print/PDF Export

Spec: FR-007, FR-018–FR-029, FR-034, FR-035, SC-001–SC-004 ·
Research §4, §5, §8, §11

## Geometry

- Paper (mm): A4 210×297 · Letter 215.9×279.4. CSS px = mm × 96/25.4.
- Content area: paper minus 2×horizontal (width) and 2×vertical (height)
  margins. Settings ranges guarantee a positive area (data-model.md).
- Each preview sheet is exactly paper-sized, margins visible as empty
  space, content area distinct (FR-007).

## Engine contract (pure)

Input: ordered `MeasuredBlock[]` (heights/fragments, §data-model) +
content height. Output: `PageAssignment[]`.

Required behaviour (SC-002 fixtures):

1. Blocks fill pages in order; fragments of a splittable block split at
   fragment boundaries; no content clipped, duplicated, or lost.
2. A block that fits a fresh page but not the remaining space moves
   whole to the next page (whitespace left behind is correct).
3. A block taller than a full content area splits (paragraph/code lines,
   list items, table rows); a truly unsplittable fragment goes alone on
   its page intact (research §12).
4. A heading is never stranded alone at a page foot: heading + first
   fragment of the following block must fit together, else the heading
   moves with it (exception: explicit break or document end follows).
5. Each `\newpage` forces a new page; N consecutive → N−1 blank pages
   between content (blank pages preserved, never collapsed).
6. Empty input → exactly one blank page.
7. Recompute triggers: content, paper, margins, typography, theme,
   custom CSS, font-load completion. Latest inputs always win (no stale
   assignment ever displayed, FR-006).

DOM measurement (browser-only) supplies heights at the *currently
loaded* font; `document.fonts.load` completion re-measures (FR-019/027).
Unit fixtures inject numeric heights — engine tests need no DOM (SC-012).

## Print/export contract

- Export snapshots current source+settings+CSS, flushes pending save,
  awaits font load + icon scan, then prints the materialised pages:
  `@page { size: <paper>; margin: 0 }`, `.cv-page { width/height: paper
  in mm; break-after: page }` (last page `break-after: auto`).
- Suggested filename: sanitised resume name, fallback `resume`
  (research §12), via temporary `document.title`.
- Outcomes: print invoked → user saves via Chromium print dialog
  (cancel = no file, never a partial/corrupt file presented as success);
  pre-print failure (font/icon/snapshot error) → plain-language error,
  editor+preview intact, immediate retry (FR-035).
- Parity (SC-003): page count, order, per-page text content, and page
  dimensions identical to preview for identical snapshot, verified in
  `quickstart.md` via headless Chromium print-to-PDF.

## Settings → layout effects (all recalc pagination live)

Paper (FR-023) · margins 5–50mm (FR-024) · font family from curated list
(FR-025, research §8) · font-size 8–24px, line-height 1.0–2.0,
paragraph-spacing 0–24px (FR-026) · theme colour on document accents
only (FR-028) · scoped custom CSS (FR-029, research §11).
