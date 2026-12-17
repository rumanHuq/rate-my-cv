// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  compileCustomCss,
  serializeCssRules,
  transformSelectorList,
  type CssParseSource,
  type SerializedRule,
} from "./customCss.ts";

describe("transformSelectorList (004 FR-029 scoping)", () => {
  it("prefixes element and universal selectors under the document scope", () => {
    expect(transformSelectorList("h1")).toBe(".rmc-cv-doc h1");
    expect(transformSelectorList("*")).toBe(".rmc-cv-doc *");
    expect(transformSelectorList("body")).toBe(".rmc-cv-doc");
    expect(transformSelectorList(":root")).toBe(".rmc-cv-doc");
    expect(transformSelectorList("body .x")).toBe(".rmc-cv-doc .x");
  });

  it("prefixes each selector in a list, respecting parens/brackets/strings", () => {
    expect(transformSelectorList("h1, h2 > a, li:nth-child(2n+1)")).toBe(
      ".rmc-cv-doc h1, .rmc-cv-doc h2 > a, .rmc-cv-doc li:nth-child(2n+1)",
    );
    expect(transformSelectorList('[data-x="a,b"], p')).toBe(
      '.rmc-cv-doc [data-x="a,b"], .rmc-cv-doc p',
    );
  });
});

describe("serializeCssRules", () => {
  it("recurses media, renames keyframes, drops other at-rules", () => {
    const rules: SerializedRule[] = [
      { kind: "style", selectorText: "h1", cssText: "color: red;" },
      {
        kind: "media",
        conditionText: "(max-width: 600px)",
        rules: [{ kind: "style", selectorText: "p", cssText: "font-size: 9px;" }],
      },
      {
        kind: "keyframes",
        name: "spin",
        rules: [{ selectorText: "from", cssText: "transform: rotate(0deg);" }],
      },
      { kind: "other", cssText: "@import url(evil.css);" },
    ];
    const out = serializeCssRules(rules, ".rmc-cv-doc", "-r1");
    expect(out).toContain(".rmc-cv-doc h1 { color: red; }");
    expect(out).toContain("@media (max-width: 600px) { .rmc-cv-doc p { font-size: 9px; } }");
    expect(out).toContain("@keyframes spin-r1 { from { transform: rotate(0deg); } }");
    expect(out).not.toContain("@import");
  });
});

describe("compileCustomCss", () => {
  const fakeSource: CssParseSource = {
    parse: (css) =>
      css.includes("BROKEN")
        ? null
        : [{ kind: "style", selectorText: "h2", cssText: "color: blue;" }],
  };

  it("empty CSS compiles to empty; broken input errors without throwing", () => {
    expect(compileCustomCss("", { source: fakeSource })).toEqual({ ok: true, cssText: "" });
    const bad = compileCustomCss("BROKEN {{{", { source: fakeSource });
    expect(bad.ok).toBe(false);
  });

  it("serializes parsed rules through the injected source", () => {
    const result = compileCustomCss("h2 { color: blue; }", { source: fakeSource });
    expect(result).toEqual({ ok: true, cssText: ".rmc-cv-doc h2 { color: blue; }" });
  });

  it("browser CSSOM path compiles a simple rule in jsdom", () => {
    const result = compileCustomCss("h1 { color: red; }");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.cssText).toContain(".rmc-cv-doc h1");
  });
});
