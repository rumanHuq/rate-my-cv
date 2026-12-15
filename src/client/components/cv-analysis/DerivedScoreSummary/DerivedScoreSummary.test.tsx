// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import * as axeCore from "axe-core";
import { DerivedScoreSummary } from "#client/components/cv-analysis/DerivedScoreSummary/DerivedScoreSummary.tsx";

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

function view(props: Parameters<typeof DerivedScoreSummary>[0]) {
  return render(
    <MantineProvider>
      <DerivedScoreSummary {...props} />
    </MantineProvider>,
  );
}

describe("DerivedScoreSummary", () => {
  it("renders score, band, and priorities", () => {
    view({ score: 82, band: "good", priorities: ["Rust", "skills"] });
    expect(screen.getByText(/82/)).toBeTruthy();
    expect(screen.getByText(/good/)).toBeTruthy();
    expect(screen.getByText(/Rust/)).toBeTruthy();
  });

  it("renders pending state for null score", () => {
    view({ score: null, band: null, priorities: [] });
    expect(screen.getByText(/pending|No score yet/i)).toBeTruthy();
  });

  it("has no critical/serious axe violations", async () => {
    const { container } = view({ score: 82, band: "good", priorities: ["Rust"] });
    const results = await axeCore.run(container);
    expect(
      results.violations.filter((v) => v.impact === "critical" || v.impact === "serious"),
    ).toEqual([]);
  });
});
