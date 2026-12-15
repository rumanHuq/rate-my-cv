// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import * as axeCore from "axe-core";
import {
  ModelSelector,
  type ModelSelectorProps,
} from "#client/components/cv-analysis/ModelSelector/ModelSelector.tsx";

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

const baseProps: ModelSelectorProps = {
  models: [
    {
      id: "a/structured",
      label: "Structured Model",
      contextLength: 128000,
      capabilityTier: "structured",
    },
    { id: "b/json", label: "Json Model", contextLength: 64000, capabilityTier: "json-mode" },
  ],
  value: "a/structured",
  onChange: vi.fn(),
  includeNonStrict: false,
  onIncludeNonStrictChange: vi.fn(),
  fallbackNotice: null,
};

function view(props: Partial<ModelSelectorProps> = {}) {
  return render(
    <MantineProvider>
      <ModelSelector {...baseProps} {...props} />
    </MantineProvider>,
  );
}

describe("ModelSelector", () => {
  it("renders a labeled model select and non-strict toggle", () => {
    view();
    expect(screen.getByRole("combobox")).toBeTruthy();
    expect(screen.getByLabelText(/JSON-mode|non-strict/i)).toBeTruthy();
  });

  it("shows fallback notice and empty state", () => {
    view({ fallbackNotice: "Your selected model is no longer available. Using Structured Model." });
    expect(screen.getByText(/no longer available/)).toBeTruthy();
    cleanup();
    view({ models: [], value: null });
    expect(screen.getByText(/No eligible free models/)).toBeTruthy();
  });

  it("has no critical/serious axe violations", async () => {
    const { container } = view({ fallbackNotice: "Your selected model is no longer available." });
    const results = await axeCore.run(container);
    expect(
      results.violations.filter((v) => v.impact === "critical" || v.impact === "serious"),
    ).toEqual([]);
  });
});
