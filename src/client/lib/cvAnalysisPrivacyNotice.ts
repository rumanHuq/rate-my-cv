/**
 * Privacy-notice acknowledgement storage (FR-008): acknowledgement ONLY —
 * never CV, job-description, or result data. Falls back to an in-memory flag
 * (current page session) when browser storage is unavailable/throws.
 */
export const PRIVACY_NOTICE_STORAGE_KEY = "rmc_cv_analysis_privacy_notice_v1";

export interface PrivacyNoticeStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

let memoryAcknowledged = false;

function resolveStorage(explicit?: PrivacyNoticeStorage | null): PrivacyNoticeStorage | null {
  if (explicit !== undefined) return explicit;
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function hasAcknowledgedPrivacyNotice(storage?: PrivacyNoticeStorage | null): boolean {
  if (memoryAcknowledged) return true;
  const s = resolveStorage(storage);
  if (!s) return false;
  try {
    return s.getItem(PRIVACY_NOTICE_STORAGE_KEY) === "1";
  } catch {
    return memoryAcknowledged;
  }
}

export function acknowledgePrivacyNotice(storage?: PrivacyNoticeStorage | null): void {
  memoryAcknowledged = true;
  const s = resolveStorage(storage);
  if (!s) return;
  try {
    s.setItem(PRIVACY_NOTICE_STORAGE_KEY, "1");
  } catch {
    // In-memory fallback already recorded above.
  }
}

export function resetPrivacyNoticeMemoryForTests(): void {
  memoryAcknowledged = false;
}
