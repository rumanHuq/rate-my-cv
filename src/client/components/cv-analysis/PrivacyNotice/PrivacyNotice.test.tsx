// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import * as axeCore from "axe-core";
import { PrivacyNotice } from "#client/components/cv-analysis/PrivacyNotice/PrivacyNotice.tsx";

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

describe("PrivacyNotice", () => {
  it("explains OpenRouter/provider sending and logging/training, acknowledges on click", () => {
    const onAcknowledge = vi.fn();
    render(
      <MantineProvider>
        <PrivacyNotice onAcknowledge={onAcknowledge} />
      </MantineProvider>,
    );
    expect(screen.getByText(/OpenRouter/)).toBeTruthy();
    expect(screen.getByText(/underlying model provider/i)).toBeTruthy();
    expect(screen.getByText(/log or train/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /understand|acknowledge/i }));
    expect(onAcknowledge).toHaveBeenCalledTimes(1);
  });

  it("has no critical/serious axe violations", async () => {
    const { container } = render(
      <MantineProvider>
        <PrivacyNotice onAcknowledge={() => {}} />
      </MantineProvider>,
    );
    const results = await axeCore.run(container);
    expect(
      results.violations.filter((v) => v.impact === "critical" || v.impact === "serious"),
    ).toEqual([]);
  });
});
