// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { DEFAULT_DOCUMENT_SETTINGS } from "#shared/contracts/cv-editor/index.ts";
import { CURATED_FONTS } from "#client/lib/cvEditor/fonts.ts";
import { SettingsPanel } from "./SettingsPanel.tsx";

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

afterEach(() => cleanup());

describe("SettingsPanel (004 US2)", () => {
  it("renders labelled controls at default values and emits margin changes", async () => {
    const onChange = vi.fn();
    render(
      <MantineProvider>
        <SettingsPanel
          settings={DEFAULT_DOCUMENT_SETTINGS}
          fonts={CURATED_FONTS}
          onChange={onChange}
        />
      </MantineProvider>,
    );
    expect(screen.getAllByLabelText("Paper size").length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText("Font").length).toBeGreaterThan(0);
    const vertical = screen.getAllByLabelText("Vertical margins (mm)")[0];
    fireEvent.change(vertical, { target: { value: "20" } });
    fireEvent.blur(vertical);
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ marginVerticalMm: 20 })),
    );
  });

  it("offers both paper sizes", async () => {
    render(
      <MantineProvider>
        <SettingsPanel
          settings={DEFAULT_DOCUMENT_SETTINGS}
          fonts={CURATED_FONTS}
          onChange={vi.fn()}
        />
      </MantineProvider>,
    );
    fireEvent.click(screen.getAllByLabelText("Paper size")[0]);
    expect(await screen.findByText("US Letter (215.9 × 279.4 mm)")).toBeTruthy();
    expect(screen.getByText("A4 (210 × 297 mm)")).toBeTruthy();
  });
});
