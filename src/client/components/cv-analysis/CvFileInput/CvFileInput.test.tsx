// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import * as axeCore from "axe-core";
import { CvFileInput } from "#client/components/cv-analysis/CvFileInput/CvFileInput.tsx";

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

function view(props: Partial<Parameters<typeof CvFileInput>[0]> = {}) {
  return render(
    <MantineProvider>
      <CvFileInput value={null} onChange={vi.fn()} error={null} {...props} />
    </MantineProvider>,
  );
}

describe("CvFileInput", () => {
  it("renders a labeled file input", () => {
    view();
    expect(screen.getByLabelText(/CV file/i)).toBeTruthy();
  });

  it("shows the exemplar error message in an alert", () => {
    view({
      error:
        "We couldn't read any text from this file. If this is a scanned PDF, please upload a text-based version of your CV.",
    });
    expect(screen.getByRole("alert").textContent).toContain("couldn't read any text");
  });

  it("has no critical/serious axe violations", async () => {
    const { container } = view({
      error: "This file is larger than 10 MB. Please upload a smaller CV file.",
    });
    const results = await axeCore.run(container);
    expect(
      results.violations.filter((v) => v.impact === "critical" || v.impact === "serious"),
    ).toEqual([]);
  });
});
