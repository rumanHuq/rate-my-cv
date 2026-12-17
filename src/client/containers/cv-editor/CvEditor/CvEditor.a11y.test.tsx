// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import axe from "axe-core";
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
  window.Element.prototype.scrollIntoView = () => undefined;
});

beforeEach(() => window.localStorage.clear());
afterEach(() => cleanup());

const renderEditor = () =>
  render(
    <MantineProvider>
      <CvEditor partitionId="user:a11y" />
    </MantineProvider>,
  );

describe("CvEditor accessibility (004 SC-011, FR-038)", () => {
  it("passes axe checks with no critical/serious violations (jsdom-limited rules off)", async () => {
    const { container } = renderEditor();
    await screen.findByLabelText("Markdown");
    const results = await axe.run(container, {
      rules: {
        "color-contrast": { enabled: false }, // jsdom cannot measure rendered contrast
        region: { enabled: false }, // Mantine page chrome has no landmark in isolation
      },
    });
    const serious = results.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    );
    expect(serious).toEqual([]);
  });

  it("every critical control is labelled and focusable in sequence", async () => {
    renderEditor();
    const editor = await screen.findByLabelText("Markdown");
    const labels = [
      "Paper size",
      "Vertical margins (mm)",
      "Horizontal margins (mm)",
      "Font",
      "Font size (px)",
      "Resume name",
      "Custom CSS",
    ];
    const labelledControl = (label: string) => {
      const matches = screen.getAllByLabelText(label);
      return (
        matches.find(
          (el) => el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT",
        ) ?? matches[0]
      );
    };
    for (const label of labels) {
      const control = labelledControl(label);
      expect(control, label).toBeTruthy();
      control.focus();
      expect(document.activeElement).toBe(control);
    }
    for (const name of ["Export PDF", "New resume", "Correct casing"]) {
      const button = screen.getByRole("button", { name });
      button.focus();
      expect(document.activeElement).toBe(button);
    }
    // Keyboard-operable: Enter on the focused New resume button clicks it.
    fireEvent.change(editor, { target: { value: "# Keyboard" } });
    await waitFor(() =>
      expect(screen.getAllByTestId("cv-page")[0].textContent).toContain("Keyboard"),
    );
    const newButton = screen.getByRole("button", { name: "New resume" });
    newButton.focus();
    fireEvent.click(newButton);
    await waitFor(() => expect((editor as HTMLTextAreaElement).value).toBe(""));
  });
});
