// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CURATED_FONTS, isCuratedFont, loadGoogleFont } from "./fonts.ts";

beforeEach(() => {
  document.head.innerHTML = "";
});

describe("curated fonts (004 research §8)", () => {
  it("contains the Inter default and spans categories", () => {
    expect(isCuratedFont("Inter")).toBe(true);
    const categories = new Set(CURATED_FONTS.map((f) => f.category));
    expect(categories).toEqual(new Set(["sans-serif", "serif", "monospace", "display"]));
    expect(CURATED_FONTS.length).toBeGreaterThanOrEqual(40);
  });

  it("unknown family resolves failed without creating a stylesheet", async () => {
    await expect(loadGoogleFont("No Such Font XYZ")).resolves.toBe("failed");
    expect(document.head.querySelector("link")).toBeNull();
  });

  it("curated family injects a css2 link carrying only the family name and loads", async () => {
    const fonts = { load: vi.fn(async () => [{}]) } as unknown as FontFaceSet;
    await expect(loadGoogleFont("Open Sans", { fonts })).resolves.toBe("loaded");
    const link = document.head.querySelector("link");
    expect(link?.getAttribute("href")).toContain("family=Open+Sans");
    expect(link?.getAttribute("href")).not.toContain("key");
  });

  it("empty face list and timeout both resolve failed (fallback path)", async () => {
    const empty = { load: vi.fn(async () => []) } as unknown as FontFaceSet;
    await expect(loadGoogleFont("Inter", { fonts: empty })).resolves.toBe("failed");
    const hanging = {
      load: vi.fn(() => new Promise<FontFace[]>(() => {})),
    } as unknown as FontFaceSet;
    await expect(loadGoogleFont("Inter", { fonts: hanging, timeoutMs: 10 })).resolves.toBe(
      "failed",
    );
  });
});
