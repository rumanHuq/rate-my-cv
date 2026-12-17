import { useCallback, useEffect, useRef, useState } from "react";
import type { DocumentSettings } from "#shared/contracts/cv-editor/index.ts";
import { contentAreaPx, paginate, type MeasuredBlock } from "#client/utils/cvEditorPagination.ts";
import { documentFontStack } from "#client/lib/cvEditor/fonts.ts";
import { applyCasingToDom } from "#client/lib/cvEditor/casing.ts";
import { scanIcons } from "#client/lib/cvEditor/icons.ts";

/**
 * Browser-only measurement + materialisation (004 research §4, FR-018).
 * Renders sanitised HTML into a hidden measurer at content-area width,
 * measures block/fragment heights, runs the pure engine, and returns
 * per-page fragment HTML strings for DocumentPreview. Stale async
 * results are discarded via a sequence guard (FR-006).
 */

type FragmentKind = "whole" | "lines" | "items" | "rows";

interface InternalBlock {
  block: MeasuredBlock;
  element: HTMLElement;
  kind: FragmentKind;
  /** For "lines": one Range per visual/textual line. */
  lines?: Range[];
  /** For "items": li elements. For "rows": tr elements. */
  parts?: HTMLElement[];
  thead?: HTMLElement | null;
}

export interface UsePaginationArgs {
  html: string;
  settings: DocumentSettings;
  customCssText?: string | null;
  /** False while fonts load (US2); previous pages stay displayed. */
  canMeasure?: boolean;
  /** Bump to force re-measurement (font-load completion, FR-019). */
  measureTick?: number;
  /** Seam for tests / US5: post-materialise hook (icon scan). */
  afterMaterialise?: (root: HTMLElement) => Promise<void>;
}

export interface UsePaginationResult {
  pages: string[][];
  /** Resolves when the latest measurement has settled (print awaits this). */
  whenSettled: () => Promise<void>;
}

function serializeShell(el: HTMLElement, fill: (shell: HTMLElement) => void): string {
  const shell = el.cloneNode(false) as HTMLElement;
  fill(shell);
  const wrap = el.ownerDocument.createElement("div");
  wrap.appendChild(shell);
  return wrap.innerHTML;
}

/** Visual line ranges via per-character rects; null when no layout (jsdom). */
function getVisualLineRanges(el: HTMLElement): Range[] | null {
  const doc = el.ownerDocument;
  const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  interface Line {
    top: number;
    startNode: Text;
    startOffset: number;
    endNode: Text;
    endOffset: number;
    height: number;
  }
  const lines: Line[] = [];
  for (const node of nodes) {
    for (let i = 0; i < node.length; i++) {
      const range = doc.createRange();
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      if (typeof range.getBoundingClientRect !== "function") return null;
      const rect = range.getBoundingClientRect();
      if (rect.height === 0 && rect.top === 0) return null; // no layout available
      const last = lines[lines.length - 1];
      if (!last || Math.abs(rect.top - last.top) > 2) {
        lines.push({
          top: rect.top,
          startNode: node,
          startOffset: i,
          endNode: node,
          endOffset: i + 1,
          height: rect.height,
        });
      } else {
        last.endNode = node;
        last.endOffset = i + 1;
        last.height = Math.max(last.height, rect.height);
      }
    }
  }
  if (lines.length <= 1) return null;
  return lines.map((line) => {
    const range = doc.createRange();
    range.setStart(line.startNode, line.startOffset);
    range.setEnd(line.endNode, line.endOffset);
    return range;
  });
}

/** Textual line ranges (split on \n) — used for <pre> code blocks. */
function getTextLineRanges(el: HTMLElement): Range[] | null {
  const doc = el.ownerDocument;
  const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  const ranges: Range[] = [];
  let lineStart: { node: Text; offset: number } | null = null;
  let lineHasChars = false;
  const pushLine = (endNode: Text, endOffset: number) => {
    if (!lineStart) return;
    const range = doc.createRange();
    range.setStart(lineStart.node, lineStart.offset);
    range.setEnd(endNode, endOffset);
    ranges.push(range);
  };
  for (const node of nodes) {
    const text = node.data;
    for (let i = 0; i < text.length; i++) {
      if (!lineStart) lineStart = { node, offset: i };
      if (text[i] === "\n") {
        if (lineHasChars) pushLine(node, i);
        lineStart = null;
        lineHasChars = false;
      } else {
        lineHasChars = true;
      }
    }
  }
  if (lineStart && lineHasChars) {
    const last = nodes[nodes.length - 1];
    if (last) pushLine(last, last.length);
  }
  return ranges.length > 1 ? ranges : null;
}

function measureBlocks(root: HTMLElement, lineHeightPx: number): InternalBlock[] {
  const out: InternalBlock[] = [];
  const elements = Array.from(root.children) as HTMLElement[];
  elements.forEach((el, index) => {
    const id = `b${index}`;
    if (el.dataset.cvBreak === "page") {
      out.push({ block: { id, heightPx: 0, breakBefore: true }, element: el, kind: "whole" });
      return;
    }
    if (el.dataset.cvSpacer) {
      const h = el.getBoundingClientRect().height;
      out.push({ block: { id, heightPx: h }, element: el, kind: "whole" });
      return;
    }
    const total = el.getBoundingClientRect().height;
    const keepWithNext = /^H[1-6]$/.test(el.tagName);

    if (el.tagName === "UL" || el.tagName === "OL") {
      const items = Array.from(el.children) as HTMLElement[];
      if (items.length > 1) {
        out.push({
          block: {
            id,
            heightPx: total,
            fragments: items.map((li) => li.getBoundingClientRect().height),
          },
          element: el,
          kind: "items",
          parts: items,
        });
        return;
      }
    }
    if (el.tagName === "TABLE") {
      const thead = el.querySelector("thead") as HTMLElement | null;
      const bodyRows = Array.from(el.querySelectorAll("tbody tr, tr")).filter(
        (tr) => !(tr.parentElement?.tagName === "THEAD"),
      ) as HTMLElement[];
      if (bodyRows.length > 1) {
        out.push({
          block: {
            id,
            heightPx: total,
            fragments: bodyRows.map((tr) => tr.getBoundingClientRect().height),
          },
          element: el,
          kind: "rows",
          parts: bodyRows,
          thead,
        });
        return;
      }
    }
    if (el.tagName === "PRE") {
      const lines = getTextLineRanges(el);
      if (lines) {
        out.push({
          block: { id, heightPx: total, fragments: lines.map(() => lineHeightPx) },
          element: el,
          kind: "lines",
          lines,
        });
        return;
      }
    }
    if (/^(P|H[1-6]|BLOCKQUOTE|DIV|LI|DD|DT)$/.test(el.tagName)) {
      const lines = getVisualLineRanges(el);
      if (lines) {
        out.push({
          block: {
            id,
            heightPx: total,
            keepWithNext,
            fragments: lines.map((r) => r.getBoundingClientRect().height || lineHeightPx),
          },
          element: el,
          kind: "lines",
          lines,
        });
        return;
      }
    }
    out.push({ block: { id, heightPx: total, keepWithNext }, element: el, kind: "whole" });
  });
  return out;
}

function renderFragment(ib: InternalBlock, from: number, to: number): string {
  const el = ib.element;
  if (ib.kind === "whole" || (!ib.parts && !ib.lines)) return el.outerHTML;
  if (ib.kind === "lines" && ib.lines) {
    const first = ib.lines[from];
    const last = ib.lines[to - 1];
    if (!first || !last) return el.outerHTML;
    const doc = el.ownerDocument;
    const range = doc.createRange();
    range.setStart(first.startContainer, first.startOffset);
    range.setEnd(last.endContainer, last.endOffset);
    const contents = range.cloneContents();
    return serializeShell(el, (shell) => shell.appendChild(contents));
  }
  if (ib.kind === "items" && ib.parts) {
    return serializeShell(el, (shell) => {
      ib.parts!.slice(from, to).forEach((part) => shell.appendChild(part.cloneNode(true)));
    });
  }
  if (ib.kind === "rows" && ib.parts) {
    return serializeShell(el, (shell) => {
      if (ib.thead) shell.appendChild(ib.thead.cloneNode(true));
      const tbody = el.ownerDocument.createElement("tbody");
      ib.parts!.slice(from, to).forEach((row) => tbody.appendChild(row.cloneNode(true)));
      shell.appendChild(tbody);
    });
  }
  return el.outerHTML;
}

export function usePagination(args: UsePaginationArgs): UsePaginationResult {
  const { html, settings, customCssText, canMeasure = true, measureTick, afterMaterialise } = args;
  const [pages, setPages] = useState<string[][]>([]);
  const seqRef = useRef(0);
  const settledRef = useRef<Promise<void>>(Promise.resolve());
  const settingsKey = JSON.stringify(settings);

  useEffect(() => {
    if (!canMeasure) return;
    const seq = ++seqRef.current;
    let cancelled = false;
    let resolveSettled: () => void = () => {};
    settledRef.current = new Promise<void>((resolve) => {
      resolveSettled = resolve;
    });
    const parsedSettings = JSON.parse(settingsKey) as DocumentSettings;
    const area = contentAreaPx(parsedSettings);
    const lineHeightPx = parsedSettings.fontSizePx * parsedSettings.lineHeight;

    const run = async () => {
      const doc = document;
      const root = doc.createElement("div");
      root.className = "rmc-cv-doc rmc-cv-measurer";
      root.style.width = `${area.widthPx}px`;
      root.style.fontFamily = documentFontStack(parsedSettings.fontFamily);
      root.style.fontSize = `${parsedSettings.fontSizePx}px`;
      root.style.lineHeight = String(parsedSettings.lineHeight);
      root.style.setProperty("--rmc-cv-theme", parsedSettings.themeColor);
      root.style.setProperty("--rmc-cv-para-spacing", `${parsedSettings.paragraphSpacingPx}px`);
      if (customCssText) {
        const styleEl = doc.createElement("style");
        styleEl.textContent = customCssText;
        root.appendChild(styleEl);
      }
      root.innerHTML = html;
      doc.body.appendChild(root);
      try {
        // Rendering-time casing (source untouched, FR-014) then icon scan,
        // both before measuring so layout effects paginate correctly.
        try {
          applyCasingToDom(root);
        } catch {
          // Rendering must never blank the preview (FR-008).
        }
        await (afterMaterialise ?? scanIcons)(root);
        if (cancelled || seq !== seqRef.current) return; // stale
        const measured = measureBlocks(root, lineHeightPx);
        const assignments = paginate(
          measured.map((m) => m.block),
          Math.max(1, area.heightPx),
        );
        const byId = new Map(measured.map((m) => [m.block.id, m]));
        const nextPages = assignments.map((page) =>
          page.items.map((item) => {
            const ib = byId.get(item.blockId);
            return ib ? renderFragment(ib, item.fragmentFrom, item.fragmentTo) : "";
          }),
        );
        if (!cancelled && seq === seqRef.current) setPages(nextPages);
      } finally {
        root.remove();
        resolveSettled();
      }
    };
    void run();
    return () => {
      cancelled = true;
      resolveSettled();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- settingsKey covers settings
  }, [html, settingsKey, customCssText, canMeasure, measureTick]);

  const whenSettled = useCallback(() => settledRef.current, []);
  return { pages, whenSettled };
}
