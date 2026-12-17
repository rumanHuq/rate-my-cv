import {
  PAPER_SIZES,
  type DocumentSettings,
  type PaperSize,
} from "#shared/contracts/cv-editor/index.ts";

/**
 * Print/PDF export snapshot + flow (004 research §5, FR-034/FR-035).
 * The preview's materialised pages are printed 1 sheet = 1 physical
 * page via @page; document.title carries the suggested filename while
 * the Chromium print dialog is open. The snapshot is immutable: typing
 * after export starts cannot mutate it.
 */

export interface PrintSnapshot {
  filenameBase: string;
  paperSize: PaperSize;
  pages: string[][];
  settings: DocumentSettings;
}

/** Resume name → suggested PDF base name (research §12). */
export function suggestedPdfFilenameBase(name: string): string {
  const cleaned = name
    // eslint-disable-next-line no-control-regex -- intentionally stripping C0/DEL controls from filenames
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[/\\:*?"<>|]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > 0 ? cleaned : "resume";
}

export function buildPrintSnapshot(input: {
  name: string;
  pages: string[][];
  settings: DocumentSettings;
}): PrintSnapshot {
  return {
    filenameBase: suggestedPdfFilenameBase(input.name),
    paperSize: input.settings.paperSize,
    pages: input.pages.map((page) => [...page]),
    settings: { ...input.settings },
  };
}

export function buildPrintStylesheet(paperSize: PaperSize): string {
  const paper = PAPER_SIZES[paperSize];
  return `@page { size: ${paper.widthMm}mm ${paper.heightMm}mm; margin: 0; }`;
}

export interface PrintExportDeps {
  print: () => void;
  setTitle: (title: string) => void;
  getTitle: () => string;
}

/**
 * Runs the print step with the suggested filename as document title.
 * Title is always restored; a throwing print propagates to the caller
 * (which surfaces a plain-language retryable error) after restore.
 */
export function runPrintExport(snapshot: PrintSnapshot, deps: PrintExportDeps): void {
  const previousTitle = deps.getTitle();
  try {
    deps.setTitle(snapshot.filenameBase);
    deps.print();
  } finally {
    deps.setTitle(previousTitle);
  }
}
