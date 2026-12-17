// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { CvEditor } from "./CvEditor.tsx";

vi.mock("#client/lib/cvEditor/icons.ts", () => ({
  scanIcons: vi.fn(async () => undefined),
}));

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

const realLocalStorage = window.localStorage;
beforeEach(() => {
  window.localStorage.clear();
  document.title = "";
});
afterEach(() => {
  cleanup();
  Object.defineProperty(window, "localStorage", { value: realLocalStorage, configurable: true });
  vi.restoreAllMocks();
});

const renderEditor = () =>
  render(
    <MantineProvider>
      <CvEditor partitionId="user:failures" />
    </MantineProvider>,
  );

const previewText = () =>
  screen
    .getAllByTestId("cv-page")
    .map((el) => el.textContent ?? "")
    .join("\n");

const typeMarkdown = async (value: string) => {
  const editor = await screen.findByLabelText("Markdown");
  fireEvent.change(editor, { target: { value } });
  return editor;
};

describe("CvEditor US7 failure sweep (SC-009)", () => {
  it("malformed front matter still renders body; source preserved", async () => {
    renderEditor();
    const editor = await typeMarkdown("---\n- not a header\n---\n\nBody survives.");
    await waitFor(() => expect(previewText()).toContain("Body survives."));
    expect((editor as HTMLTextAreaElement).value).toContain("not a header");
  });

  it("invalid TeX shows readable source instead of blanking", async () => {
    renderEditor();
    await typeMarkdown("Formula $\\frac{$ broken");
    await waitFor(() => expect(previewText()).toContain("\\frac{"));
  });

  it("invalid CSS keeps last-valid styling and flags the error beside the input", async () => {
    renderEditor();
    await screen.findByLabelText("Markdown");
    const css = screen.getByLabelText("Custom CSS");
    fireEvent.change(css, { target: { value: "h1 { color: rgb(255, 0, 0); }" } });
    await waitFor(() => {
      const styles = Array.from(document.querySelectorAll("style")).map((s) => s.textContent ?? "");
      expect(styles.join("\n")).toContain(".rmc-cv-doc h1");
    });
    fireEvent.change(css, { target: { value: "h1 { color:" } });
    expect(await screen.findByText(/Invalid CSS/)).toBeTruthy();
    const styles = Array.from(document.querySelectorAll("style")).map((s) => s.textContent ?? "");
    expect(styles.join("\n")).toContain("rgb(255, 0, 0)");
  });

  it("unknown icon degrades to a placeholder span; editing continues", async () => {
    renderEditor();
    await typeMarkdown('Mail <span class="iconify" data-icon="no:such-icon-xyz"></span> end');
    await waitFor(() => expect(previewText()).toContain("Mail"));
    expect(document.querySelector('.iconify[data-icon="no:such-icon-xyz"]')).toBeTruthy();
  });

  it("oversized single block is not clipped in preview; empty doc exports one blank page", async () => {
    window.print = vi.fn();
    renderEditor();
    const longText = `start-token ${"word ".repeat(400)} end-token`;
    await typeMarkdown(longText);
    await waitFor(() => expect(previewText()).toContain("start-token"));
    expect(previewText()).toContain("end-token");
    await typeMarkdown("");
    fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    await waitFor(() => expect(window.print).toHaveBeenCalled());
  });

  it("blocked storage: warning shown, editing continues in memory", async () => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: {
        getItem: () => {
          throw new Error("denied");
        },
        setItem: () => {
          throw new Error("denied");
        },
        removeItem: () => undefined,
        clear: () => undefined,
        key: () => null,
        length: 0,
      },
    });
    renderEditor();
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("will not be saved");
    await typeMarkdown("In memory only");
    await waitFor(() => expect(previewText()).toContain("In memory only"));
  });

  it("rapid typing converges to the latest source, never stale", async () => {
    renderEditor();
    const editor = await screen.findByLabelText("Markdown");
    fireEvent.change(editor, { target: { value: "token-one" } });
    fireEvent.change(editor, { target: { value: "token-two" } });
    fireEvent.change(editor, { target: { value: "token-three" } });
    await waitFor(() => expect(previewText()).toContain("token-three"));
    expect(previewText()).not.toContain("token-one");
  });

  it("switching resumes mid-edit converges to the newly active resume", async () => {
    renderEditor();
    const editor = await screen.findByLabelText("Markdown");
    fireEvent.change(editor, { target: { value: "# First resume" } });
    await waitFor(() => expect(previewText()).toContain("First resume"));
    fireEvent.click(screen.getByRole("button", { name: "New resume" }));
    fireEvent.change(editor, { target: { value: "# Second resume" } });
    await waitFor(() => expect(previewText()).toContain("Second resume"));
    const firstButton = screen
      .getAllByRole("button")
      .find((b) => b.textContent === "Untitled resume");
    fireEvent.click(firstButton!);
    await waitFor(() => expect((editor as HTMLTextAreaElement).value).toContain("First resume"));
  });

  it("failed export keeps work intact and retry succeeds", async () => {
    const print = vi
      .fn()
      .mockImplementationOnce(() => {
        throw new Error("nope");
      })
      .mockImplementation(() => undefined);
    window.print = print;
    renderEditor();
    await typeMarkdown("Export me");
    await waitFor(() => expect(previewText()).toContain("Export me"));
    fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    await waitFor(() => expect(print).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
});
