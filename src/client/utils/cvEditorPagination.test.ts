import { describe, expect, it } from "vitest";
import {
  contentAreaPx,
  mmToPx,
  paginate,
  paperSizePx,
  type MeasuredBlock,
} from "./cvEditorPagination.ts";
import { DEFAULT_DOCUMENT_SETTINGS } from "#shared/contracts/cv-editor/index.ts";

const block = (
  id: string,
  heightPx: number,
  extra: Partial<MeasuredBlock> = {},
): MeasuredBlock => ({
  id,
  heightPx,
  ...extra,
});

describe("geometry", () => {
  it("converts mm at 96dpi and derives content area from margins", () => {
    expect(mmToPx(25.4)).toBeCloseTo(96);
    const a4 = paperSizePx("A4");
    expect(a4.widthPx).toBeCloseTo(mmToPx(210));
    expect(a4.heightPx).toBeCloseTo(mmToPx(297));
    const area = contentAreaPx(DEFAULT_DOCUMENT_SETTINGS);
    expect(area.widthPx).toBeCloseTo(mmToPx(210 - 30));
    expect(area.heightPx).toBeCloseTo(mmToPx(297 - 30));
  });
});

describe("paginate (contracts/pagination-print-export.md rules 1–6)", () => {
  it("fills pages in order without loss (rule 1)", () => {
    const pages = paginate([block("a", 60), block("b", 60), block("c", 60)], 100);
    expect(pages.map((p) => p.items.map((i) => i.blockId))).toEqual([["a"], ["b"], ["c"]]);
  });

  it("moves a whole block that fits a fresh page (rule 2)", () => {
    const pages = paginate([block("a", 80), block("b", 50)], 100);
    expect(pages).toHaveLength(2);
    expect(pages[1].items).toEqual([{ blockId: "b", fragmentFrom: 0, fragmentTo: 1 }]);
  });

  it("splits oversized blocks by fragments (rule 3)", () => {
    const pages = paginate([block("p", 150, { fragments: [50, 50, 50] })], 100);
    expect(pages).toHaveLength(2);
    expect(pages[0].items).toEqual([{ blockId: "p", fragmentFrom: 0, fragmentTo: 2 }]);
    expect(pages[1].items).toEqual([{ blockId: "p", fragmentFrom: 2, fragmentTo: 3 }]);
  });

  it("places an unsplittable oversized fragment alone intact (rule 3)", () => {
    const pages = paginate([block("a", 40), block("img", 300), block("b", 40)], 100);
    expect(pages.map((p) => p.items.map((i) => i.blockId))).toEqual([["a"], ["img"], ["b"]]);
  });

  it("never strands a heading alone at a page foot (rule 4)", () => {
    const pages = paginate(
      [block("p1", 80), block("h", 10, { keepWithNext: true }), block("p2", 50)],
      100,
    );
    // Heading would fit (80+10<=100) but heading+first fragment (50) would not.
    expect(pages.map((p) => p.items.map((i) => i.blockId))).toEqual([["p1"], ["h", "p2"]]);
  });

  it("keeps heading when heading + next first fragment fit", () => {
    const pages = paginate(
      [block("p1", 40), block("h", 10, { keepWithNext: true }), block("p2", 40)],
      100,
    );
    expect(pages).toHaveLength(1);
    expect(pages[0].items.map((i) => i.blockId)).toEqual(["p1", "h", "p2"]);
  });

  it("preserves blank pages for consecutive breaks (rule 5)", () => {
    const brk = (id: string): MeasuredBlock => ({ id, heightPx: 0, breakBefore: true });
    const pages = paginate([block("a", 10), brk("b1"), brk("b2"), block("c", 10)], 100);
    expect(pages.map((p) => p.items.map((i) => i.blockId))).toEqual([["a"], [], ["c"]]);
  });

  it("leading break yields a blank first page; empty doc yields one blank page (rules 5–6)", () => {
    const brk: MeasuredBlock = { id: "b", heightPx: 0, breakBefore: true };
    expect(paginate([brk, block("a", 10)], 100).map((p) => p.items.map((i) => i.blockId))).toEqual([
      [],
      ["a"],
    ]);
    expect(paginate([], 100)).toEqual([{ items: [] }]);
  });

  it("exact-fit boundary creates no spurious trailing page", () => {
    const pages = paginate([block("a", 100), block("b", 100)], 100);
    expect(pages).toHaveLength(2);
  });
});
