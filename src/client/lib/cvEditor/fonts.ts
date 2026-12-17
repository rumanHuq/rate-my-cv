/**
 * Curated Google Fonts catalogue + loader (004 research §8). Bundled
 * metadata only — deterministic and offline-selectable; the css2
 * stylesheet request carries the family name and nothing else (FR-036).
 * Unknown/unloadable families resolve to "failed" so callers fall back
 * to the system stack instead of rendering blank text (FR-027).
 */

export interface FontOption {
  family: string;
  category: "sans-serif" | "serif" | "monospace" | "display";
}

const sans = (family: string): FontOption => ({ family, category: "sans-serif" });
const serif = (family: string): FontOption => ({ family, category: "serif" });
const mono = (family: string): FontOption => ({ family, category: "monospace" });
const display = (family: string): FontOption => ({ family, category: "display" });

export const CURATED_FONTS: FontOption[] = [
  sans("Inter"),
  sans("Roboto"),
  sans("Open Sans"),
  sans("Lato"),
  sans("Montserrat"),
  sans("Poppins"),
  sans("Source Sans 3"),
  sans("Noto Sans"),
  sans("DM Sans"),
  sans("Work Sans"),
  sans("Manrope"),
  sans("Public Sans"),
  sans("Fira Sans"),
  sans("PT Sans"),
  sans("Ubuntu"),
  sans("Raleway"),
  sans("Barlow"),
  sans("Rubik"),
  sans("IBM Plex Sans"),
  sans("Karla"),
  sans("Mulish"),
  sans("Heebo"),
  sans("Noto Sans JP"),
  serif("Merriweather"),
  serif("Playfair Display"),
  serif("Lora"),
  serif("Source Serif 4"),
  serif("PT Serif"),
  serif("Noto Serif"),
  serif("IBM Plex Serif"),
  serif("Crimson Pro"),
  serif("Libre Baskerville"),
  serif("Bitter"),
  serif("Noto Serif JP"),
  mono("Roboto Mono"),
  mono("Source Code Pro"),
  mono("JetBrains Mono"),
  mono("IBM Plex Mono"),
  mono("Fira Code"),
  mono("Space Mono"),
  display("Oswald"),
  display("Bebas Neue"),
  display("DM Serif Display"),
  display("Abril Fatface"),
];

export function isCuratedFont(family: string): boolean {
  return CURATED_FONTS.some((f) => f.family === family);
}

export function documentFontStack(fontFamily: string): string {
  return `"${fontFamily}", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
}

export type FontLoadResult = "loaded" | "failed";

export interface FontLoaderDeps {
  document?: Document;
  fonts?: FontFaceSet;
  timeoutMs?: number;
}

function slug(family: string): string {
  return family.toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([
    promise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

export async function loadGoogleFont(
  family: string,
  deps: FontLoaderDeps = {},
): Promise<FontLoadResult> {
  if (!isCuratedFont(family)) return "failed";
  const doc = deps.document ?? (typeof document !== "undefined" ? document : undefined);
  if (!doc) return "failed";
  const linkId = `rmc-font-${slug(family)}`;
  if (!doc.getElementById(linkId)) {
    const link = doc.createElement("link");
    link.id = linkId;
    link.rel = "stylesheet";
    const familyParam = encodeURIComponent(family).replace(/%20/g, "+");
    link.href = `https://fonts.googleapis.com/css2?family=${familyParam}:wght@400;700&display=swap`;
    (doc.head ?? doc.body).appendChild(link);
  }
  const fontsApi = deps.fonts ?? doc.fonts;
  if (!fontsApi || typeof fontsApi.load !== "function") return "failed";
  try {
    const faces = await withTimeout(fontsApi.load(`16px "${family}"`), deps.timeoutMs ?? 3000);
    return faces !== null && faces.length > 0 ? "loaded" : "failed";
  } catch {
    return "failed";
  }
}

/** True when the browser reports the family usable (late-availability check). */
export function isFontAvailable(family: string, deps: FontLoaderDeps = {}): boolean {
  const doc = deps.document ?? (typeof document !== "undefined" ? document : undefined);
  const fontsApi = deps.fonts ?? doc?.fonts;
  try {
    return fontsApi?.check(`16px "${family}"`) ?? false;
  } catch {
    return false;
  }
}
