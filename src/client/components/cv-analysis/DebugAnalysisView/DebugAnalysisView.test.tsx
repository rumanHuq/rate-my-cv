// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import * as axeCore from "axe-core";
import {
  DebugAnalysisView,
  type DebugAnalysisViewProps,
} from "#client/components/cv-analysis/DebugAnalysisView/DebugAnalysisView.tsx";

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
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
});

afterEach(() => cleanup());

const timing = {
  startedAt: 1000,
  firstFieldAt: 1600,
  finishedAt: null,
  deliveryMode: "progressive" as const,
};

function renderView(props: Partial<DebugAnalysisViewProps> = {}) {
  const view = render(
    <MantineProvider>
      <DebugAnalysisView
        data={null}
        isFinal={false}
        error={null}
        isLoading={false}
        modelId="provider/model"
        rubricVersion="1.0.0"
        timing={timing}
        rawParts={[]}
        {...props}
      />
    </MantineProvider>,
  );
  return view;
}

describe("DebugAnalysisView", () => {
  it("renders final summary and complete sections", () => {
    renderView({
      isFinal: true,
      data: {
        summary: { jobTitle: "Engineer", verdict: "Strong fit.", fitLevel: "good" },
        categories: [{ id: "skills", score: 80, rationale: "Solid", strengths: ["React"] }],
        keywords: { matched: [{ term: "React", evidence: "Built React apps" }], missing: [] },
        gaps: [
          {
            severity: "high",
            requirement: "Rust",
            status: "not_found",
            evidence: null,
            advice: "If you have Rust, add it like this…",
            example: null,
          },
        ],
        atsChecks: [],
        rewrites: [],
      } as never,
      timing: { ...timing, finishedAt: 3000 },
    });
    expect(screen.getByText("Strong fit.")).toBeTruthy();
    expect(screen.getByText(/If you have Rust/)).toBeTruthy();
    expect(screen.getByText(/Not found in CV/)).toBeTruthy();
  });

  it("renders strengths, gap example placeholders, keyword context, and ATS fixes", () => {
    renderView({
      isFinal: true,
      data: {
        summary: { jobTitle: "Engineer", verdict: "Fit.", fitLevel: "fair" },
        categories: [{ id: "skills", score: 55, rationale: "Mixed", strengths: ["React depth"] }],
        keywords: {
          matched: [],
          missing: [{ term: "Rust", importance: "high", context: "Required in JD" }],
        },
        gaps: [
          {
            severity: "medium",
            requirement: "Rust",
            status: "not_found",
            evidence: null,
            advice: "If you have Rust, add it like this…",
            example: "Built [N] services in Rust",
          },
        ],
        atsChecks: [
          {
            check: "Headings",
            passed: false,
            detail: "Non-standard",
            fix: "Use standard headings",
          },
        ],
        rewrites: [
          {
            section: "Experience",
            original: "Did things",
            improved: "Shipped [N] features",
            reason: "Quantify",
          },
        ],
      } as never,
    });
    expect(screen.getByText(/Strength: React depth/)).toBeTruthy();
    expect(screen.getByText(/Required in JD/)).toBeTruthy();
    expect(screen.getByText(/Built \[N\] services in Rust/)).toBeTruthy();
    expect(screen.getByText(/Use standard headings/)).toBeTruthy();
    expect(screen.getByText(/Shipped \[N\] features/)).toBeTruthy();
  });

  it("omits incomplete trailing gap items while streaming", () => {
    renderView({
      isLoading: true,
      data: {
        summary: { verdict: "Partial verdict" },
        gaps: [{ severity: "high" }],
      } as never,
    });
    expect(screen.getByText("Partial verdict")).toBeTruthy();
    expect(screen.queryByText(/Not found in CV/)).toBeNull();
  });

  it("shows error raw text only after debug toggle expansion", () => {
    renderView({
      error: {
        message: "Validation failed exemplar",
        rawText: "RAW-MODEL-TEXT",
        code: "structured-output-parse-failed",
      },
    });
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByText(/Validation failed exemplar/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /raw|debug/i }));
    expect(screen.getByText(/RAW-MODEL-TEXT/)).toBeTruthy();
  });

  it("has no critical/serious axe violations", async () => {
    const { container } = renderView({ isLoading: true });
    const results = await axeCore.run(container);
    const serious = results.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    );
    expect(serious).toEqual([]);
  });
});
