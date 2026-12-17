import { loadIcons, scan } from "@iconify/iconify";

/**
 * Iconify seam (004 FR-009, research §9): scans a rendered root for
 * `.iconify[data-icon]` spans and replaces them with inline SVG.
 * Failures leave the empty placeholder spans in place. Requests (made
 * by the Iconify runtime) carry icon names only (FR-036).
 */
export async function scanIcons(root: HTMLElement): Promise<void> {
  const spans = root.querySelectorAll<HTMLElement>(".iconify[data-icon]");
  if (spans.length === 0) return;
  const names = Array.from(spans)
    .map((span) => span.dataset.icon)
    .filter((name): name is string => Boolean(name));
  scan(root);
  try {
    await loadIcons(names);
  } catch {
    // Placeholder spans remain; layout must not break (FR-009).
  }
}
