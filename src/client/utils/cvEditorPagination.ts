import {
  PAPER_SIZES,
  type DocumentSettings,
  type PaperSize,
} from "#shared/contracts/cv-editor/index.ts";

/**
 * Pure pagination engine (004 research §4, FR-018). DOM measurement is a
 * browser-only adapter feeding this module numeric heights; the engine
 * itself is deterministic and unit-tested without a DOM (SC-002/SC-012).
 */

const PX_PER_INCH = 96;
const MM_PER_INCH = 25.4;

export function mmToPx(mm: number): number {
  return (mm * PX_PER_INCH) / MM_PER_INCH;
}

export function paperSizePx(paperSize: PaperSize): { widthPx: number; heightPx: number } {
  const paper = PAPER_SIZES[paperSize];
  return { widthPx: mmToPx(paper.widthMm), heightPx: mmToPx(paper.heightMm) };
}

export function contentAreaPx(settings: DocumentSettings): { widthPx: number; heightPx: number } {
  const paper = paperSizePx(settings.paperSize);
  return {
    widthPx: paper.widthPx - 2 * mmToPx(settings.marginHorizontalMm),
    heightPx: paper.heightPx - 2 * mmToPx(settings.marginVerticalMm),
  };
}

export interface MeasuredBlock {
  id: string;
  heightPx: number;
  /** Per-fragment heights for splittable blocks; defaults to [heightPx]. */
  fragments?: number[];
  /** Explicit page break before this block (`\newpage` marker: height 0). */
  breakBefore?: boolean;
  /** Headings: must not sit alone at a page foot (FR-020). */
  keepWithNext?: boolean;
}

export interface PageItem {
  blockId: string;
  /** Inclusive fragment index. */
  fragmentFrom: number;
  /** Exclusive fragment index. */
  fragmentTo: number;
}

export interface PageAssignment {
  items: PageItem[];
}

export function paginate(blocks: MeasuredBlock[], contentHeightPx: number): PageAssignment[] {
  const pages: PageAssignment[] = [];
  let current: PageItem[] = [];
  let remaining = contentHeightPx;
  let pageHasContent = false;
  let trailingBlankPending = false;

  const startNewPage = () => {
    pages.push({ items: current });
    current = [];
    remaining = contentHeightPx;
    pageHasContent = false;
  };

  const addFragment = (blockId: string, fragmentIndex: number) => {
    const last = current[current.length - 1];
    if (last && last.blockId === blockId && last.fragmentTo === fragmentIndex) {
      last.fragmentTo = fragmentIndex + 1;
    } else {
      current.push({ blockId, fragmentFrom: fragmentIndex, fragmentTo: fragmentIndex + 1 });
    }
  };

  blocks.forEach((block, index) => {
    if (block.breakBefore) {
      startNewPage();
      trailingBlankPending = true;
      if (block.heightPx <= 0) return; // pure break marker
    }
    const fragments = block.fragments ?? [block.heightPx];

    if (block.keepWithNext && pageHasContent) {
      const next = blocks[index + 1];
      if (next && !next.breakBefore && block.heightPx <= remaining) {
        const firstOfNext = next.fragments?.[0] ?? next.heightPx;
        if (remaining < block.heightPx + firstOfNext) startNewPage();
      }
    }

    fragments.forEach((fragHeight, fragIndex) => {
      if (fragHeight > remaining && pageHasContent) startNewPage();
      // Oversized fragment on an empty page is placed intact alone (FR-021).
      addFragment(block.id, fragIndex);
      pageHasContent = true;
      trailingBlankPending = false;
      remaining -= fragHeight;
      if (fragHeight > contentHeightPx) startNewPage();
    });
  });

  if (current.length > 0 || pages.length === 0 || trailingBlankPending) {
    pages.push({ items: current });
  }
  return pages;
}
