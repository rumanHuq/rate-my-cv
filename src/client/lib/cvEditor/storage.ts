import {
  cvEditorStoreEnvelopeSchema,
  type CvEditorStoreEnvelope,
} from "#shared/contracts/cv-editor/index.ts";

/**
 * Persistence port for the CV editor envelope (004 research §6).
 * One Zod-validated JSON record per user partition in localStorage;
 * in-memory session state (held by the store hook) is the fallback when
 * storage is unavailable/full or the stored value is corrupt. Nothing
 * here ever touches the network or logs content (FR-031/033/036).
 */

export interface CvStoragePort {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem?: (key: string) => void;
}

export function cvEditorStorageKey(partitionId: string): string {
  return `rmc_cv_editor_v1:${partitionId}`;
}

function resolveStorage(explicit?: CvStoragePort | null): CvStoragePort | null {
  if (explicit !== undefined) return explicit;
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export type LoadCvEditorResult =
  | { status: "ok"; envelope: CvEditorStoreEnvelope }
  | { status: "empty" }
  | { status: "unavailable" }
  | { status: "corrupt"; raw: string };

export function loadCvEditorEnvelope(
  partitionId: string,
  port?: CvStoragePort | null,
): LoadCvEditorResult {
  const storage = resolveStorage(port);
  if (!storage) return { status: "unavailable" };
  let raw: string | null;
  try {
    raw = storage.getItem(cvEditorStorageKey(partitionId));
  } catch {
    return { status: "unavailable" };
  }
  if (raw === null) return { status: "empty" };
  const parsed = cvEditorStoreEnvelopeSchema.safeParse(parseSafe(raw));
  if (!parsed.success) return { status: "corrupt", raw };
  return { status: "ok", envelope: parsed.data };
}

function parseSafe(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
/** Returns true when persisted. False = keep editing in memory (FR-033). */
export function saveCvEditorEnvelope(
  partitionId: string,
  envelope: CvEditorStoreEnvelope,
  port?: CvStoragePort | null,
): boolean {
  const storage = resolveStorage(port);
  if (!storage) return false;
  if (!cvEditorStoreEnvelopeSchema.safeParse(envelope).success) return false;
  try {
    storage.setItem(cvEditorStorageKey(partitionId), JSON.stringify(envelope));
    return true;
  } catch {
    return false;
  }
}

/**
 * Cross-tab decision (Q5): a newer incoming envelope is adopted by a
 * clean tab, prompts a diverged tab, and stale revisions are ignored.
 * Pure — the store hook owns the side effects.
 */
export type CrossTabAction =
  | { kind: "adopt"; envelope: CvEditorStoreEnvelope }
  | { kind: "prompt"; envelope: CvEditorStoreEnvelope }
  | { kind: "ignore" };

export function reduceIncomingEnvelope(input: {
  localRevision: number;
  dirty: boolean;
  incoming: CvEditorStoreEnvelope;
}): CrossTabAction {
  if (input.incoming.revision <= input.localRevision) return { kind: "ignore" };
  return input.dirty
    ? { kind: "prompt", envelope: input.incoming }
    : { kind: "adopt", envelope: input.incoming };
}

/** Debounced saver with flush (Q3: ≤1s debounce, flush on exit/switch). */
export function createDebouncedSaver(
  save: () => void,
  delayMs = 1000,
): { schedule: () => void; flush: () => void; cancel: () => void; pending: () => boolean } {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const clear = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };
  return {
    schedule() {
      clear();
      timer = setTimeout(() => {
        timer = null;
        save();
      }, delayMs);
    },
    flush() {
      if (timer !== null) {
        clear();
        save();
      }
    },
    cancel: clear,
    pending: () => timer !== null,
  };
}
