import { afterEach, describe, expect, it, vi } from "vitest";
import { createEmptyEnvelope } from "#shared/contracts/cv-editor/index.ts";
import {
  createDebouncedSaver,
  cvEditorStorageKey,
  loadCvEditorEnvelope,
  reduceIncomingEnvelope,
  saveCvEditorEnvelope,
  type CvStoragePort,
} from "./storage.ts";

function fakeStorage(initial: Record<string, string> = {}): CvStoragePort & {
  data: Map<string, string>;
} {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

const NOW = "2026-12-16T00:00:00.000Z";
const envelope = () => createEmptyEnvelope({ id: "r1", nowIso: NOW });

afterEach(() => vi.useRealTimers());

describe("cv-editor storage (004 T010/T011)", () => {
  it("round-trips an envelope under the partition key", () => {
    const port = fakeStorage();
    expect(saveCvEditorEnvelope("user:a", envelope(), port)).toBe(true);
    const loaded = loadCvEditorEnvelope("user:a", port);
    expect(loaded.status).toBe("ok");
    if (loaded.status === "ok") expect(loaded.envelope.resumes[0].id).toBe("r1");
    expect(port.data.has(cvEditorStorageKey("user:a"))).toBe(true);
  });

  it("isolates partitions from each other", () => {
    const port = fakeStorage();
    saveCvEditorEnvelope("user:a", envelope(), port);
    expect(loadCvEditorEnvelope("user:b", port).status).toBe("empty");
  });

  it("quota throw on write returns false without crashing", () => {
    const port: CvStoragePort = {
      getItem: () => null,
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    expect(saveCvEditorEnvelope("user:a", envelope(), port)).toBe(false);
  });

  it("unavailable storage (null port) loads as unavailable and saves false", () => {
    expect(loadCvEditorEnvelope("user:a", null).status).toBe("unavailable");
    expect(saveCvEditorEnvelope("user:a", envelope(), null)).toBe(false);
  });

  it("corrupt stored JSON is reported and never overwritten by a load", () => {
    const key = cvEditorStorageKey("user:a");
    const port = fakeStorage({ [key]: "{not json" });
    const loaded = loadCvEditorEnvelope("user:a", port);
    expect(loaded.status).toBe("corrupt");
    expect(port.data.get(key)).toBe("{not json");
  });

  it("schema-invalid stored value is corrupt, not ok", () => {
    const key = cvEditorStorageKey("user:a");
    const port = fakeStorage({ [key]: JSON.stringify({ version: 99 }) });
    expect(loadCvEditorEnvelope("user:a", port).status).toBe("corrupt");
  });

  it("debounced saver coalesces and flush persists immediately", () => {
    vi.useFakeTimers();
    const save = vi.fn();
    const saver = createDebouncedSaver(save, 1000);
    saver.schedule();
    saver.schedule();
    saver.schedule();
    expect(save).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(save).toHaveBeenCalledTimes(1);
    saver.schedule();
    saver.flush();
    expect(save).toHaveBeenCalledTimes(2);
    expect(saver.pending()).toBe(false);
  });

  it("cross-tab reducer: adopt clean, prompt dirty, ignore stale (Q5)", () => {
    const incoming = { ...envelope(), revision: 5 };
    expect(reduceIncomingEnvelope({ localRevision: 3, dirty: false, incoming }).kind).toBe("adopt");
    expect(reduceIncomingEnvelope({ localRevision: 3, dirty: true, incoming }).kind).toBe("prompt");
    expect(reduceIncomingEnvelope({ localRevision: 5, dirty: false, incoming }).kind).toBe(
      "ignore",
    );
    expect(reduceIncomingEnvelope({ localRevision: 7, dirty: true, incoming }).kind).toBe("ignore");
  });
});
