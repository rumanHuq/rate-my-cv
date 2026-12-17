import { useEffect, useState } from "react";
import { isFontAvailable, loadGoogleFont } from "#client/lib/cvEditor/fonts.ts";

type FontStatus = "loading" | "loaded" | "failed";

/**
 * Loads the document font and signals re-measurement points (004 FR-019/
 * FR-027): status transitions loading → loaded|failed, and `readyTick`
 * bumps whenever metrics may have changed (initial load completion and
 * late availability after an earlier failure). State is keyed by family
 * and derived during render — no synchronous setState in the effect.
 */
export function useDocumentFont(fontFamily: string) {
  const [loadState, setLoadState] = useState<{ family: string; status: FontStatus; tick: number }>(
    () => ({ family: fontFamily, status: "loading", tick: 0 }),
  );

  useEffect(() => {
    let cancelled = false;
    void loadGoogleFont(fontFamily).then((result) => {
      if (cancelled) return;
      setLoadState((prev) =>
        prev.family === fontFamily
          ? { family: fontFamily, status: result, tick: prev.tick + 1 }
          : prev,
      );
    });

    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    const onLoadingDone = () => {
      if (cancelled) return;
      if (isFontAvailable(fontFamily)) {
        setLoadState((prev) =>
          prev.family === fontFamily && prev.status !== "loaded"
            ? { family: fontFamily, status: "loaded", tick: prev.tick + 1 }
            : prev,
        );
      }
    };
    if (fonts && typeof fonts.addEventListener === "function") {
      fonts.addEventListener("loadingdone", onLoadingDone);
    }
    return () => {
      cancelled = true;
      if (fonts && typeof fonts.removeEventListener === "function") {
        fonts.removeEventListener("loadingdone", onLoadingDone);
      }
    };
  }, [fontFamily]);

  const current = loadState.family === fontFamily ? loadState : null;
  const status: FontStatus = current?.status ?? "loading";
  return { status, readyTick: current?.tick ?? 0, isLoading: status === "loading" };
}
