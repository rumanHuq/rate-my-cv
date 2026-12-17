import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  createDefaultResume,
  createEmptyEnvelope,
  DEFAULT_RESUME_NAME,
  type CvEditorStoreEnvelope,
  type DocumentSettings,
  type Resume,
} from "#shared/contracts/cv-editor/index.ts";
import {
  createDebouncedSaver,
  loadCvEditorEnvelope,
  reduceIncomingEnvelope,
  saveCvEditorEnvelope,
  type CvStoragePort,
} from "#client/lib/cvEditor/storage.ts";

/**
 * Envelope state for the CV editor (004): load/auto-create, debounced
 * save with exit flush (Q3), resume CRUD, cross-tab sync (Q5).
 * Storage failures degrade to memory-only editing with a warning
 * (FR-033); corrupt stored data is never silently overwritten.
 */

export interface UseCvEditorStoreArgs {
  partitionId: string | null;
  storage?: CvStoragePort | null;
}

export interface UseCvEditorStore {
  status: "loading" | "ready";
  envelope: CvEditorStoreEnvelope | null;
  activeResume: Resume | null;
  memoryOnly: boolean;
  conflict: CvEditorStoreEnvelope | null;
  setSource: (source: string) => void;
  updateSettings: (patch: Partial<DocumentSettings>) => void;
  setCustomCss: (customCss: string) => void;
  createResume: () => void;
  switchResume: (id: string) => void;
  renameResume: (id: string, name: string) => void;
  deleteResume: (id: string) => void;
  keepMine: () => void;
  loadLatest: () => void;
  flush: () => void;
}

function activeOf(envelope: CvEditorStoreEnvelope): Resume {
  return envelope.resumes.find((r) => r.id === envelope.activeResumeId) ?? envelope.resumes[0];
}

export function useCvEditorStore({ partitionId, storage }: UseCvEditorStoreArgs): UseCvEditorStore {
  const [envelope, setEnvelope] = useState<CvEditorStoreEnvelope | null>(null);
  const [memoryOnly, setMemoryOnly] = useState(false);
  const [conflict, setConflict] = useState<CvEditorStoreEnvelope | null>(null);

  const envelopeRef = useRef<CvEditorStoreEnvelope | null>(null);
  const dirtyRef = useRef(false);
  const corruptBlockedRef = useRef(false);
  const conflictRef = useRef<CvEditorStoreEnvelope | null>(null);
  const saveNowRef = useRef<() => boolean>(() => false);

  const applyEnvelope = useCallback((next: CvEditorStoreEnvelope) => {
    envelopeRef.current = next;
    setEnvelope(next);
  }, []);

  const saveNow = useCallback((): boolean => {
    if (!partitionId || corruptBlockedRef.current || conflictRef.current) return false;
    const current = envelopeRef.current;
    if (!current) return false;
    const active = activeOf(current);
    const stamped: CvEditorStoreEnvelope = {
      ...current,
      revision: current.revision + 1,
      resumes: current.resumes.map((r) =>
        r.id === active.id ? { ...r, updatedAt: new Date().toISOString() } : r,
      ),
    };
    if (!saveCvEditorEnvelope(partitionId, stamped, storage ?? undefined)) {
      setMemoryOnly(true);
      return false;
    }
    applyEnvelope(stamped);
    dirtyRef.current = false;
    setMemoryOnly(false);
    return true;
  }, [applyEnvelope, partitionId, storage]);

  useEffect(() => {
    saveNowRef.current = saveNow;
  }, [saveNow]);
  // eslint-disable-next-line react/refs -- saver callback only runs from timers after mount, never during render
  const [saver] = useState(() => createDebouncedSaver(() => saveNowRef.current(), 1000));

  const commit = useCallback(
    (
      mutate: (env: CvEditorStoreEnvelope) => CvEditorStoreEnvelope,
      save: "debounce" | "now" | "none" = "debounce",
    ) => {
      const current = envelopeRef.current;
      if (!current) return;
      const next = mutate(current);
      applyEnvelope(next);
      dirtyRef.current = true;
      if (save === "now") saver.flush();
      else if (save === "debounce" && !conflictRef.current) saver.schedule();
    },
    [applyEnvelope, saver],
  );

  const mutateActive = useCallback(
    (patch: (resume: Resume) => Resume, save: "debounce" | "now" | "none" = "debounce") =>
      commit(
        (env) => ({
          ...env,
          resumes: env.resumes.map((r) => (r.id === activeOf(env).id ? patch(r) : r)),
        }),
        save,
      ),
    [commit],
  );

  // Load once per partition. setState-in-effect is intentional here: the
  // envelope comes from an external system (browser storage) that must
  // not be read during SSR/render (FR-002 hydration), so the effect is
  // the correct synchronization point.
  /* eslint-disable react/set-state-in-effect -- one-time storage load, see above */
  useEffect(() => {
    if (!partitionId) {
      corruptBlockedRef.current = false;
      setMemoryOnly(true);
      applyEnvelope(createEmptyEnvelope());
      return;
    }
    const loaded = loadCvEditorEnvelope(partitionId, storage ?? undefined);
    if (loaded.status === "ok") {
      corruptBlockedRef.current = false;
      const env = loaded.envelope;
      if (env.resumes.length === 0) {
        const fresh = createEmptyEnvelope();
        applyEnvelope(fresh);
        setMemoryOnly(!saveCvEditorEnvelope(partitionId, fresh, storage ?? undefined));
      } else {
        const fixed = env.resumes.some((r) => r.id === env.activeResumeId)
          ? env
          : { ...env, activeResumeId: env.resumes[0].id };
        corruptBlockedRef.current = false;
        applyEnvelope(fixed);
        setMemoryOnly(false);
      }
    } else if (loaded.status === "empty") {
      corruptBlockedRef.current = false;
      const fresh = createEmptyEnvelope();
      applyEnvelope(fresh);
      setMemoryOnly(!saveCvEditorEnvelope(partitionId, fresh, storage ?? undefined));
    } else {
      // unavailable | corrupt: edit in memory; corrupt bytes stay untouched.
      corruptBlockedRef.current = loaded.status === "corrupt";
      setMemoryOnly(true);
      applyEnvelope(createEmptyEnvelope());
    }
    dirtyRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per partition
  }, [partitionId]);
  /* eslint-enable react/set-state-in-effect */

  // Exit flush (Q3).
  useEffect(() => {
    const onPageHide = () => saver.flush();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") saver.flush();
    };
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [saver]);

  // Cross-tab sync (Q5): clean tabs adopt, diverged tabs prompt.
  useEffect(() => {
    if (!partitionId) return;
    const onStorage = (event: StorageEvent) => {
      if (!event.key || !event.newValue) return;
      let incoming: CvEditorStoreEnvelope;
      try {
        incoming = JSON.parse(event.newValue) as CvEditorStoreEnvelope;
      } catch {
        return;
      }
      const local = envelopeRef.current;
      if (!local) return;
      const action = reduceIncomingEnvelope({
        localRevision: local.revision,
        dirty: dirtyRef.current || saver.pending(),
        incoming,
      });
      if (action.kind === "adopt") {
        saver.cancel();
        dirtyRef.current = false;
        conflictRef.current = null;
        setConflict(null);
        applyEnvelope(action.envelope);
      } else if (action.kind === "prompt") {
        saver.cancel();
        conflictRef.current = action.envelope;
        setConflict(action.envelope);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [applyEnvelope, partitionId, saver]);

  const flush = useCallback(() => {
    if (saver.pending()) saver.flush();
    else if (dirtyRef.current) saveNow();
  }, [saveNow, saver]);

  const keepMine = useCallback(() => {
    const incoming = conflictRef.current;
    conflictRef.current = null;
    setConflict(null);
    if (incoming && envelopeRef.current) {
      applyEnvelope({ ...envelopeRef.current, revision: incoming.revision });
    }
    dirtyRef.current = true;
    saveNow();
  }, [applyEnvelope, saveNow]);

  const loadLatest = useCallback(() => {
    const incoming = conflictRef.current;
    conflictRef.current = null;
    setConflict(null);
    saver.cancel();
    dirtyRef.current = false;
    if (incoming) applyEnvelope(incoming);
  }, [applyEnvelope, saver]);

  return useMemo<UseCvEditorStore>(
    () => ({
      status: envelope ? "ready" : "loading",
      envelope,
      activeResume: envelope ? activeOf(envelope) : null,
      memoryOnly,
      conflict,
      setSource: (source) => mutateActive((r) => ({ ...r, source })),
      updateSettings: (patch) =>
        mutateActive((r) => ({ ...r, settings: { ...r.settings, ...patch } })),
      setCustomCss: (customCss) => mutateActive((r) => ({ ...r, customCss })),
      createResume: () => {
        saver.cancel();
        const resume = createDefaultResume();
        commit(
          (env) => ({
            ...env,
            resumes: [...env.resumes, resume],
            activeResumeId: resume.id,
          }),
          "none",
        );
        saveNow();
      },
      switchResume: (id) => {
        saver.cancel();
        commit((env) => ({ ...env, activeResumeId: id }), "none");
        saveNow();
      },
      renameResume: (id, name) => {
        const trimmed = name.trim();
        if (!trimmed) return;
        commit((env) => ({
          ...env,
          resumes: env.resumes.map((r) =>
            r.id === id ? { ...r, name: trimmed || DEFAULT_RESUME_NAME } : r,
          ),
        }));
      },
      deleteResume: (id) => {
        saver.cancel();
        commit((env) => {
          const remaining = env.resumes.filter((r) => r.id !== id);
          if (remaining.length === 0) {
            const fresh = createDefaultResume();
            return { ...env, resumes: [fresh], activeResumeId: fresh.id };
          }
          const activeId = env.activeResumeId === id ? remaining[0].id : env.activeResumeId;
          return { ...env, resumes: remaining, activeResumeId: activeId };
        }, "none");
        dirtyRef.current = true;
        saveNow();
      },
      keepMine,
      loadLatest,
      flush,
    }),
    [
      commit,
      envelope,
      memoryOnly,
      conflict,
      mutateActive,
      saveNow,
      saver,
      flush,
      keepMine,
      loadLatest,
    ],
  );
}
