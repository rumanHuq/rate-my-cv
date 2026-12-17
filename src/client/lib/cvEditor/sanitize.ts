import DOMPurify from "dompurify";

/**
 * Render-only sanitisation of markdown-it HTML (004 FR-017, research §3):
 * presentational markup is honoured, active content never executes.
 * The stored Markdown source is never rewritten by this module.
 * Call sites are client-only (window present); unit tests run in jsdom.
 */

const purifier = typeof window !== "undefined" ? DOMPurify(window) : null;

purifier?.addHook("uponSanitizeElement", (node) => {
  const el = node as Element;
  if (el.tagName === "A") {
    const href = el.getAttribute("href") ?? "";
    if (/^https?:\/\//i.test(href)) {
      el.setAttribute("target", "_blank");
      el.setAttribute("rel", "noopener noreferrer");
    }
  }
});

purifier?.addHook("uponSanitizeAttribute", (node, data) => {
  if (data.attrName === "style" && /(url\s*\(|expression\s*\(|javascript:)/i.test(data.attrValue)) {
    (node as Element).removeAttribute("style");
    return false;
  }
  return true;
});

const FORBID_TAGS = [
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "form",
  "base",
  "meta",
  "link",
  "frame",
  "frameset",
  "applet",
  "title",
];

export function sanitizeHtml(html: string): string {
  if (!purifier) return html;
  return purifier.sanitize(html, {
    USE_PROFILES: { html: true, svg: true, mathMl: true },
    FORBID_TAGS,
    // Icon spans (FR-009) and KaTeX MathML annotations must survive.
    ADD_ATTR: ["data-icon", "encoding", "target"],
    ADD_TAGS: ["annotation", "semantics"],
  });
}
