// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { DEFAULT_DOCUMENT_SETTINGS } from "#shared/contracts/cv-editor/index.ts";
import type { CvStoragePort } from "#client/lib/cvEditor/storage.ts";
import { useCvEditorStore } from "./useCvEditorStore.ts";

function fakeStorage(): CvStoragePort & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

const key = "rmc_cv_editor_v1:user:a";
const stored = (port: ReturnType<typeof fakeStorage>) =>
  JSON.parse(port.data.get(key) ?? "{}") as {
    revision: number;
    resumes: { source: string; settings: unknown }[];
  };

beforeEach(() => vi.useRealTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useCvEditorStore (004 US1)", () => {
  it("auto-creates one empty default resume on first load, then persists it", async () => {
    const port = fakeStorage();
    const { result } = renderHook(() => useCvEditorStore({ partitionId: "user:a", storage: port }));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.activeResume?.source).toBe("");
    expect(result.current.activeResume?.settings).toEqual(DEFAULT_DOCUMENT_SETTINGS);
    expect(stored(port).resumes).toHaveLength(1);
  });

  it("debounces saves ≤1s, then persists the verbatim source", async () => {
    const port = fakeStorage();
    const { result } = renderHook(() => useCvEditorStore({ partitionId: "user:a", storage: port }));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    const rev0 = stored(port).revision;
    vi.useFakeTimers();
    act(() => result.current.setSource("# Hi\n\nkeep **verbatim** — text"));
    act(() => vi.advanceTimersByTime(999));
    expect(stored(port).resumes[0].source).toBe("");
    act(() => vi.advanceTimersByTime(1));
    expect(stored(port).revision).toBe(rev0 + 1);
    expect(stored(port).resumes[0].source).toBe("# Hi\n\nkeep **verbatim** — text");
    vi.useRealTimers();
  });

  it("flushes pending edits on pagehide (instant reload safety, Q3)", async () => {
    const port = fakeStorage();
    const { result } = renderHook(() => useCvEditorStore({ partitionId: "user:a", storage: port }));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    vi.useFakeTimers();
    act(() => result.current.setSource("unsaved yet"));
    act(() => window.dispatchEvent(new Event("pagehide")));
    expect(stored(port).resumes[0].source).toBe("unsaved yet");
    vi.useRealTimers();
  });

  it("restores source and settings on remount from the same storage", async () => {
    const port = fakeStorage();
    const first = renderHook(() => useCvEditorStore({ partitionId: "user:a", storage: port }));
    await waitFor(() => expect(first.result.current.status).toBe("ready"));
    act(() => first.result.current.setSource("# Restored"));
    act(() => first.result.current.updateSettings({ fontSizePx: 20 }));
    act(() => first.result.current.flush());
    first.unmount();

    const second = renderHook(() => useCvEditorStore({ partitionId: "user:a", storage: port }));
    await waitFor(() => expect(second.result.current.status).toBe("ready"));
    expect(second.result.current.activeResume?.source).toBe("# Restored");
    expect(second.result.current.activeResume?.settings.fontSizePx).toBe(20);
  });
});

function dispatchStorageEvent(port: ReturnType<typeof fakeStorage>) {
  const newValue = port.data.get(key) ?? null;
  let event: Event;
  try {
    event = new StorageEvent("storage", { key, newValue });
  } catch {
    event = new Event("storage") as StorageEvent;
    Object.defineProperties(event, {
      key: { value: key },
      newValue: { value: newValue },
    });
  }
  act(() => window.dispatchEvent(event));
}

describe("useCvEditorStore US4: multi-resume, partition, cross-tab", () => {
  it("create resets to defaults, switch restores, rename trims, delete activates next/fresh", async () => {
    const port = fakeStorage();
    const { result } = renderHook(() => useCvEditorStore({ partitionId: "user:a", storage: port }));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    const firstId = result.current.activeResume!.id;
    act(() => result.current.setSource("# First"));
    act(() => result.current.updateSettings({ fontSizePx: 20 }));
    act(() => result.current.flush());

    act(() => result.current.createResume());
    const secondId = result.current.activeResume!.id;
    expect(secondId).not.toBe(firstId);
    expect(result.current.activeResume?.source).toBe("");
    expect(result.current.activeResume?.settings).toEqual(DEFAULT_DOCUMENT_SETTINGS);

    act(() => result.current.setSource("# Second"));
    act(() => result.current.flush());
    act(() => result.current.switchResume(firstId));
    expect(result.current.activeResume?.source).toBe("# First");
    expect(result.current.activeResume?.settings.fontSizePx).toBe(20);

    act(() => result.current.renameResume(firstId, "  Alpha  "));
    expect(result.current.envelope?.resumes.find((r) => r.id === firstId)?.name).toBe("Alpha");
    act(() => result.current.renameResume(firstId, "   "));
    expect(result.current.envelope?.resumes.find((r) => r.id === firstId)?.name).toBe("Alpha");

    act(() => result.current.deleteResume(firstId));
    expect(result.current.envelope?.resumes.map((r) => r.id)).toEqual([secondId]);
    expect(result.current.activeResume?.source).toBe("# Second");

    act(() => result.current.deleteResume(secondId));
    expect(result.current.envelope?.resumes).toHaveLength(1);
    expect(result.current.activeResume?.source).toBe("");
  });

  it("partitions are isolated per user on the same storage", async () => {
    const port = fakeStorage();
    const a = renderHook(() => useCvEditorStore({ partitionId: "user:a", storage: port }));
    await waitFor(() => expect(a.result.current.status).toBe("ready"));
    act(() => a.result.current.setSource("A private CV"));
    act(() => a.result.current.flush());

    const b = renderHook(() => useCvEditorStore({ partitionId: "user:b", storage: port }));
    await waitFor(() => expect(b.result.current.status).toBe("ready"));
    expect(b.result.current.activeResume?.source).toBe("");
    expect(port.data.get("rmc_cv_editor_v1:user:b")).not.toContain("A private CV");
  });

  it("cross-tab: clean tab adopts, dirty tab prompts, Keep mine saves diverged edits", async () => {
    const port = fakeStorage();
    const tabA = renderHook(() => useCvEditorStore({ partitionId: "user:a", storage: port }));
    await waitFor(() => expect(tabA.result.current.status).toBe("ready"));
    const tabB = renderHook(() => useCvEditorStore({ partitionId: "user:a", storage: port }));
    await waitFor(() => expect(tabB.result.current.status).toBe("ready"));

    act(() => tabA.result.current.setSource("From A"));
    act(() => tabA.result.current.flush());
    dispatchStorageEvent(port);
    await waitFor(() => expect(tabB.result.current.activeResume?.source).toBe("From A"));

    act(() => tabB.result.current.setSource("B divergent"));
    act(() => tabA.result.current.setSource("A newer"));
    act(() => tabA.result.current.flush());
    dispatchStorageEvent(port);
    await waitFor(() => expect(tabB.result.current.conflict).not.toBeNull());
    expect(tabB.result.current.activeResume?.source).toBe("B divergent");

    act(() => tabB.result.current.keepMine());
    expect(tabB.result.current.conflict).toBeNull();
    expect(stored(port).resumes[0].source).toBe("B divergent");
  });
});
