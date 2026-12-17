// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { CvEditor } from "./CvEditor.tsx";

beforeAll(() => {
  window.matchMedia = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

beforeEach(() => window.localStorage.clear());
afterEach(() => cleanup());

const renderEditor = () =>
  render(
    <MantineProvider>
      <CvEditor partitionId="user:test" />
    </MantineProvider>,
  );

const previewText = () =>
  screen
    .getAllByTestId("cv-page")
    .map((el) => el.textContent ?? "")
    .join("\n");

describe("CvEditor US1: live paginated preview", () => {
  it("renders labelled editor and one blank sheet for an empty document", async () => {
    renderEditor();
    const editor = await screen.findByLabelText("Markdown");
    expect(editor).toBeTruthy();
    await waitFor(() => expect(screen.getAllByTestId("cv-page")).toHaveLength(1));
  });

  it("updates the preview live as Markdown is typed, source stays verbatim", async () => {
    renderEditor();
    const editor = await screen.findByLabelText("Markdown");
    fireEvent.change(editor, { target: { value: "# Hello\n\nSome **bold** text" } });
    await waitFor(() => expect(previewText()).toContain("Hello"));
    expect(previewText()).toContain("bold");
    expect((editor as HTMLTextAreaElement).value).toBe("# Hello\n\nSome **bold** text");
  });

  it("keeps editor usable and renders the remainder for invalid Markdown", async () => {
    renderEditor();
    const editor = await screen.findByLabelText("Markdown");
    fireEvent.change(editor, { target: { value: "Before\n\n```\nunclosed code" } });
    await waitFor(() => expect(previewText()).toContain("Before"));
    expect(editor).toBeTruthy();
    fireEvent.change(editor, { target: { value: "Recovered" } });
    await waitFor(() => expect(previewText()).toContain("Recovered"));
  });
});

describe("CvEditor US3: print export", () => {
  it("exports with the resume name as title during print, then restores it", async () => {
    document.title = "Rate My CV";
    const titlesDuringPrint: string[] = [];
    window.print = vi.fn(() => {
      titlesDuringPrint.push(document.title);
    });
    renderEditor();
    const editor = await screen.findByLabelText("Markdown");
    fireEvent.change(editor, { target: { value: "# Printable" } });
    await waitFor(() => expect(previewText()).toContain("Printable"));
    fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    await waitFor(() => expect(window.print).toHaveBeenCalledTimes(1));
    expect(titlesDuringPrint).toEqual(["Untitled resume"]);
    expect(document.title).toBe("Rate My CV");
  });

  it("shows a plain error and keeps editing working when print fails", async () => {
    window.print = vi.fn(() => {
      throw new Error("print unavailable");
    });
    renderEditor();
    const editor = await screen.findByLabelText("Markdown");
    fireEvent.change(editor, { target: { value: "Still here" } });
    await waitFor(() => expect(previewText()).toContain("Still here"));
    fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("Export failed");
    fireEvent.change(editor, { target: { value: "Edited after failure" } });
    await waitFor(() => expect(previewText()).toContain("Edited after failure"));
  });
});

describe("CvEditor US4: resume bar flow", () => {
  it("rename, create, and switch between resumes", async () => {
    renderEditor();
    const editor = await screen.findByLabelText("Markdown");
    fireEvent.change(editor, { target: { value: "# Alpha doc" } });
    await waitFor(() => expect(previewText()).toContain("Alpha doc"));

    const nameInput = screen.getByLabelText("Resume name");
    fireEvent.change(nameInput, { target: { value: "Alpha" } });
    fireEvent.click(screen.getByRole("button", { name: "Rename" }));
    expect(await screen.findByRole("button", { name: "Alpha" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "New resume" }));
    await waitFor(() => expect((editor as HTMLTextAreaElement).value).toBe(""));
    fireEvent.change(editor, { target: { value: "# Beta doc" } });
    await waitFor(() => expect(previewText()).toContain("Beta doc"));

    fireEvent.click(screen.getByRole("button", { name: "Alpha" }));
    await waitFor(() => expect((editor as HTMLTextAreaElement).value).toBe("# Alpha doc"));
  });
});
