import { describe, expect, it, vi } from "vitest";
import { DEFAULT_DOCUMENT_SETTINGS } from "#shared/contracts/cv-editor/index.ts";
import {
  buildPrintSnapshot,
  buildPrintStylesheet,
  runPrintExport,
  suggestedPdfFilenameBase,
} from "./printExport.ts";

describe("suggestedPdfFilenameBase (research §12)", () => {
  it.each([
    ["  My   CV ", "My CV"],
    ['a/b\\c:d*e?f"g<h>i|j', "abcdefghij"],
    ["", "resume"],
    ["   ", "resume"],
    ["Résumé — final", "Résumé — final"],
    ["tab\tnamex", "tabnamex"],
  ])("%j → %j", (input, expected) => {
    expect(suggestedPdfFilenameBase(input)).toBe(expected);
  });
});

describe("buildPrintSnapshot + stylesheet", () => {
  it("deep-copies pages and settings (snapshot immutability)", () => {
    const pages = [["<p>a</p>"]];
    const snapshot = buildPrintSnapshot({
      name: "Ada CV",
      pages,
      settings: { ...DEFAULT_DOCUMENT_SETTINGS },
    });
    pages[0].push("<p>late edit</p>");
    pages.push(["<p>new page</p>"]);
    expect(snapshot.pages).toEqual([["<p>a</p>"]]);
    expect(snapshot.filenameBase).toBe("Ada CV");
    expect(snapshot.paperSize).toBe("A4");
  });

  it("stylesheet pins @page to the paper size with zero margin", () => {
    expect(buildPrintStylesheet("A4")).toBe("@page { size: 210mm 297mm; margin: 0; }");
    expect(buildPrintStylesheet("Letter")).toBe("@page { size: 215.9mm 279.4mm; margin: 0; }");
  });
});

describe("runPrintExport", () => {
  it("sets the title during print and restores it afterwards", () => {
    let title = "Rate My CV";
    const seen: string[] = [];
    const snapshot = buildPrintSnapshot({
      name: "Ada CV",
      pages: [[]],
      settings: { ...DEFAULT_DOCUMENT_SETTINGS },
    });
    runPrintExport(snapshot, {
      print: () => seen.push(title),
      setTitle: (t) => {
        title = t;
      },
      getTitle: () => title,
    });
    expect(seen).toEqual(["Ada CV"]);
    expect(title).toBe("Rate My CV");
  });

  it("restores the title and propagates when print throws", () => {
    let title = "Original";
    const snapshot = buildPrintSnapshot({
      name: "Ada CV",
      pages: [[]],
      settings: { ...DEFAULT_DOCUMENT_SETTINGS },
    });
    expect(() =>
      runPrintExport(snapshot, {
        print: vi.fn(() => {
          throw new Error("print unavailable");
        }),
        setTitle: (t) => {
          title = t;
        },
        getTitle: () => title,
      }),
    ).toThrow("print unavailable");
    expect(title).toBe("Original");
  });
});
