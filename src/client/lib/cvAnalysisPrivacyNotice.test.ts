import { describe, expect, it } from "vitest";
import {
  PRIVACY_NOTICE_STORAGE_KEY,
  acknowledgePrivacyNotice,
  hasAcknowledgedPrivacyNotice,
  resetPrivacyNoticeMemoryForTests,
} from "#client/lib/cvAnalysisPrivacyNotice.ts";

function fakeStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  };
}

const throwingStorage = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
};

describe("cvAnalysisPrivacyNotice", () => {
  it("round-trips acknowledgement under the scoped key only", () => {
    resetPrivacyNoticeMemoryForTests();
    const storage = fakeStorage();
    expect(hasAcknowledgedPrivacyNotice(storage)).toBe(false);
    acknowledgePrivacyNotice(storage);
    expect(hasAcknowledgedPrivacyNotice(storage)).toBe(true);
    expect([...storage.map.keys()]).toEqual([PRIVACY_NOTICE_STORAGE_KEY]);
    expect(storage.map.get(PRIVACY_NOTICE_STORAGE_KEY)).toBe("1");
  });

  it("falls back to in-memory acknowledgement when storage throws", () => {
    resetPrivacyNoticeMemoryForTests();
    expect(hasAcknowledgedPrivacyNotice(throwingStorage)).toBe(false);
    acknowledgePrivacyNotice(throwingStorage);
    expect(hasAcknowledgedPrivacyNotice(throwingStorage)).toBe(true);
    resetPrivacyNoticeMemoryForTests();
    expect(hasAcknowledgedPrivacyNotice(throwingStorage)).toBe(false);
  });
});
