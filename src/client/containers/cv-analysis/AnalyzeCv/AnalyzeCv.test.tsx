// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { CvAnalysisApiError } from "#client/api/cvAnalysisApi.ts";
import { AnalyzeCv } from "#client/containers/cv-analysis/AnalyzeCv/AnalyzeCv.tsx";
import { ERROR_MESSAGES } from "#shared/contracts/cv-analysis/analysis.schema.ts";

const hoisted = vi.hoisted(() => ({
  navigate: vi.fn(async () => undefined),
  signOutRequest: vi.fn(async () => undefined),
  fetchModelList: vi.fn(),
  chatError: null as (Error & { code?: string }) | null,
}));

vi.mock("@tanstack/ai-react", () => ({
  useChat: () => ({
    sendMessage: vi.fn(),
    isLoading: false,
    partial: null,
    final: null,
    error: hoisted.chatError,
    messages: [],
    stop: vi.fn(),
  }),
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => hoisted.navigate,
}));

vi.mock("#client/api/authApi.ts", () => ({
  signOutRequest: hoisted.signOutRequest,
  fetchAuthState: vi.fn(),
}));

vi.mock("#client/api/cvAnalysisApi.ts", () => {
  class CvAnalysisApiError extends Error {
    readonly status: number;
    readonly code: string;
    constructor(status: number, code: string, message: string) {
      super(message);
      this.name = "CvAnalysisApiError";
      this.status = status;
      this.code = code;
    }
  }
  return {
    CvAnalysisApiError,
    fetchModelList: hoisted.fetchModelList,
    parseCvFile: vi.fn(),
    createAnalysisConnection: () => ({}),
  };
});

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

beforeEach(() => {
  hoisted.navigate.mockClear();
  hoisted.signOutRequest.mockClear();
  hoisted.chatError = null;
  hoisted.fetchModelList.mockResolvedValue({ models: [], defaultModelId: null });
});

afterEach(() => cleanup());

const renderPage = () =>
  render(
    <MantineProvider>
      <AnalyzeCv />
    </MantineProvider>,
  );

describe("AnalyzeCv session_expired handling (003 FR-010)", () => {
  it("stream session_expired: signs out client-side, then navigates with expiry notice", async () => {
    hoisted.chatError = Object.assign(new Error(ERROR_MESSAGES.session_expired), {
      code: "session_expired",
    });
    renderPage();
    await waitFor(() => expect(hoisted.signOutRequest).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(hoisted.navigate).toHaveBeenCalledWith({
        to: "/",
        search: { auth_error: "session_expired" },
      }),
    );
  });

  it("model-fetch session_expired: navigates with expiry notice (server already cleared cookie)", async () => {
    hoisted.fetchModelList.mockRejectedValue(
      new CvAnalysisApiError(401, "session_expired", ERROR_MESSAGES.session_expired),
    );
    renderPage();
    await waitFor(() =>
      expect(hoisted.navigate).toHaveBeenCalledWith({
        to: "/",
        search: { auth_error: "session_expired" },
      }),
    );
    expect(hoisted.signOutRequest).not.toHaveBeenCalled();
  });

  it("plain unauthenticated stream error keeps today's plain landing navigation", async () => {
    hoisted.chatError = Object.assign(new Error("401 Unauthorized"), { code: "401" });
    renderPage();
    await waitFor(() => expect(hoisted.navigate).toHaveBeenCalledWith({ to: "/" }));
    expect(hoisted.signOutRequest).not.toHaveBeenCalled();
  });
});
