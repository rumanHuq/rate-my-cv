/**
 * Custom CSS scoping (004 FR-029, research §11): user CSS is parsed with
 * CSSOM and every selector is rewritten under the document scope class,
 * so `body`/`*` rules can never reach application chrome. `@import` and
 * `@font-face` are dropped; `@keyframes` names are suffixed per resume.
 * Invalid input reports an error and the caller keeps the last-valid
 * compiled stylesheet in effect.
 *
 * Pure core: `transformSelectorList` + `serializeCssRules` operate on
 * plain serialized rules, so fixtures need no browser CSSOM.
 */

export type SerializedRule =
  | { kind: "style"; selectorText: string; cssText: string }
  | { kind: "media"; conditionText: string; rules: SerializedRule[] }
  | { kind: "supports"; conditionText: string; rules: SerializedRule[] }
  | { kind: "keyframes"; name: string; rules: { selectorText: string; cssText: string }[] }
  | { kind: "other"; cssText: string };

export const DOCUMENT_SCOPE = ".rmc-cv-doc";

function splitSelectorList(selectorText: string): string[] {
  const parts: string[] = [];
  let depthParen = 0;
  let depthBracket = 0;
  let quote: string | null = null;
  let current = "";
  for (let i = 0; i < selectorText.length; i++) {
    const ch = selectorText[i];
    if (quote) {
      current += ch;
      if (ch === quote && selectorText[i - 1] !== "\\") quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === "(") depthParen += 1;
    else if (ch === ")") depthParen -= 1;
    else if (ch === "[") depthBracket += 1;
    else if (ch === "]") depthBracket -= 1;
    else if (ch === "," && depthParen === 0 && depthBracket === 0) {
      parts.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) parts.push(current);
  return parts;
}

export function transformSelectorList(
  selectorText: string,
  scope: string = DOCUMENT_SCOPE,
): string {
  return splitSelectorList(selectorText)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((selector) => {
      if (selector === ":root" || selector === "html" || selector === "body") return scope;
      const stripped = selector.replace(/^(html|body)\s+/, "");
      return `${scope} ${stripped}`;
    })
    .join(", ");
}

export function serializeCssRules(
  rules: SerializedRule[],
  scope: string = DOCUMENT_SCOPE,
  keyframeSuffix = "",
): string {
  return rules
    .map((rule) => {
      switch (rule.kind) {
        case "style":
          return `${transformSelectorList(rule.selectorText, scope)} { ${rule.cssText} }`;
        case "media":
          return `@media ${rule.conditionText} { ${serializeCssRules(rule.rules, scope, keyframeSuffix)} }`;
        case "supports":
          return `@supports ${rule.conditionText} { ${serializeCssRules(rule.rules, scope, keyframeSuffix)} }`;
        case "keyframes": {
          const frames = rule.rules.map((f) => `${f.selectorText} { ${f.cssText} }`).join(" ");
          return `@keyframes ${rule.name}${keyframeSuffix} { ${frames} }`;
        }
        case "other":
          return "";
      }
    })
    .filter(Boolean)
    .join("\n");
}

/** Converts a browser CSSRuleList to serialized rules (drops nothing yet). */
export function serializedFromCssRules(ruleList: CSSRuleList): SerializedRule[] {
  const out: SerializedRule[] = [];
  for (const rule of Array.from(ruleList)) {
    switch (rule.constructor.name) {
      case "CSSStyleRule": {
        const r = rule as CSSStyleRule;
        out.push({ kind: "style", selectorText: r.selectorText, cssText: r.style.cssText });
        break;
      }
      case "CSSMediaRule": {
        const r = rule as CSSMediaRule;
        out.push({
          kind: "media",
          conditionText: r.conditionText,
          rules: serializedFromCssRules(r.cssRules),
        });
        break;
      }
      case "CSSSupportsRule": {
        const r = rule as CSSSupportsRule;
        out.push({
          kind: "supports",
          conditionText: r.conditionText,
          rules: serializedFromCssRules(r.cssRules),
        });
        break;
      }
      case "CSSKeyframesRule": {
        const r = rule as CSSKeyframesRule;
        out.push({
          kind: "keyframes",
          name: r.name,
          rules: Array.from(r.cssRules).map((frame) => {
            const f = frame as CSSKeyframeRule;
            return { selectorText: f.keyText, cssText: f.style.cssText };
          }),
        });
        break;
      }
      default:
        out.push({ kind: "other", cssText: rule.cssText });
    }
  }
  return out;
}

export interface CssParseSource {
  parse: (cssText: string) => SerializedRule[] | null;
}

const browserSource: CssParseSource = {
  parse(cssText) {
    if (typeof document === "undefined") return null;
    const style = document.createElement("style");
    style.textContent = cssText;
    document.head.appendChild(style);
    try {
      const sheet = style.sheet;
      if (!sheet) return null;
      return serializedFromCssRules(sheet.cssRules);
    } catch {
      return null;
    } finally {
      style.remove();
    }
  },
};

export type CompileCustomCssResult = { ok: true; cssText: string } | { ok: false; error: string };

/**
 * CSSOM is forgiving (it silently drops unclosed/invalid rules), so the
 * while-typing invalid states FR-029 must flag are detected up front:
 * unbalanced braces, or a declaration chunk without a colon.
 */
function hasCssSyntaxError(cssText: string): boolean {
  const withoutComments = cssText.replace(/\/\*[\s\S]*?\*\//g, "");
  const structural = withoutComments.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""');
  let depth = 0;
  for (const ch of structural) {
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth < 0) return true;
    }
  }
  if (depth !== 0) return true;
  for (const match of withoutComments.matchAll(/\{([^{}]*)\}/g)) {
    for (const decl of match[1].split(";")) {
      const trimmed = decl.trim();
      if (trimmed && !trimmed.includes(":")) return true;
    }
  }
  return false;
}

export function compileCustomCss(
  cssText: string,
  options: { scope?: string; keyframeSuffix?: string; source?: CssParseSource } = {},
): CompileCustomCssResult {
  if (!cssText.trim()) return { ok: true, cssText: "" };
  if (hasCssSyntaxError(cssText)) return { ok: false, error: "Could not parse CSS." };
  const rules = (options.source ?? browserSource).parse(cssText);
  if (!rules) return { ok: false, error: "Could not parse CSS." };
  const stripped = cssText.replace(/\/\*[\s\S]*?\*\//g, "").trim();
  if (rules.length === 0 && stripped.length > 0) {
    return { ok: false, error: "Could not parse CSS." };
  }
  return {
    ok: true,
    cssText: serializeCssRules(
      rules,
      options.scope ?? DOCUMENT_SCOPE,
      options.keyframeSuffix ?? "",
    ),
  };
}
