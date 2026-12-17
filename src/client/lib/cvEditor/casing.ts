import { CASE_DICTIONARY } from "./caseDictionary.ts";

/**
 * Brand-name casing correction (004 FR-014, research §10). One rule set,
 * two callers: the explicit source action (`applyCasingToSource`, the
 * only operation allowed to rewrite source) and rendering-time DOM text
 * correction (`applyCasingToDom`). Code spans/blocks and link URLs are
 * never touched; `@case-police-ignore/-disable` markers are honoured.
 */

export interface ChangedCase {
  from: string;
  to: string;
  index: number;
}

export interface CasingResult {
  code: string;
  changed: ChangedCase[];
}

const DISABLE_KEY = "@case-police-disable";
// eslint-disable-next-line prefer-named-capture-group -- reference regex shape
const IGNORE_RE = /@case-police-ignore\s+([^\s]+)/g;
const UTF8_BOUNDARY = /[\u0080-\uFFFF]/;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function buildCasingRegex(dictionary: Record<string, string>): RegExp {
  const keys = Object.keys(dictionary)
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp);
  return new RegExp(`\\b(${keys.join("|")})\\b`, "gi");
}

function parseIgnoreWords(source: string): Set<string> {
  const ignore = new Set<string>();
  for (const match of source.matchAll(IGNORE_RE)) {
    for (const word of match[1].split(",").map((w) => w.trim().toLowerCase())) {
      if (word) ignore.add(word);
    }
  }
  return ignore;
}

function shouldCorrect(from: string, code: string, index: number, ignore: Set<string>): boolean {
  if (!/[A-Z]/.test(from) || !/[a-z]/.test(from)) return false;
  if (ignore.has(from.toLowerCase())) return false;
  const head = code.charAt(index - 1);
  const tail = code.charAt(index + from.length);
  if (UTF8_BOUNDARY.test(head) || UTF8_BOUNDARY.test(tail)) return false;
  return true;
}

interface Span {
  start: number;
  end: number;
}

function protectedSpans(source: string): Span[] {
  const spans: Span[] = [];
  // Fenced code blocks (line-based).
  let fenceStart: number | null = null;
  let lineOffset = 0;
  for (const line of source.split("\n")) {
    const trimmed = line.trimStart();
    if (/^(```|~~~)/.test(trimmed)) {
      if (fenceStart === null) {
        fenceStart = lineOffset;
      } else {
        spans.push({ start: fenceStart, end: lineOffset + line.length });
        fenceStart = null;
      }
    }
    lineOffset += line.length + 1;
  }
  if (fenceStart !== null) spans.push({ start: fenceStart, end: source.length });
  // Inline code spans.
  for (const m of source.matchAll(/`+[^`\n]*?`+/g)) {
    spans.push({ start: m.index, end: m.index + m[0].length });
  }
  // Link destinations: ](url "title")
  for (const m of source.matchAll(/\]\(\s*([^\s)]+)/g)) {
    const urlStart = m.index + m[0].indexOf(m[1], 2);
    spans.push({ start: urlStart, end: urlStart + m[1].length });
  }
  // Autolinks and bare URLs (link URLs are never corrected, FR-014).
  for (const m of source.matchAll(/<(?:https?:\/\/|www\.)[^>\s]+>/gi)) {
    spans.push({ start: m.index, end: m.index + m[0].length });
  }
  for (const m of source.matchAll(/\b(?:https?:\/\/|www\.)[^\s)]+/gi)) {
    spans.push({ start: m.index, end: m.index + m[0].length });
  }
  return spans.sort((a, b) => a.start - b.start);
}

function applyToSegment(
  segment: string,
  baseOffset: number,
  full: string,
  regex: RegExp,
  dictionary: Record<string, string>,
  ignore: Set<string>,
  changed: ChangedCase[],
): string {
  return segment.replace(regex, (whole: string, _p1: string, offset: number) => {
    const index = baseOffset + offset;
    if (!shouldCorrect(whole, full, index, ignore)) return whole;
    const to = dictionary[whole.toLowerCase()];
    if (!to || to === whole) return whole;
    changed.push({ from: whole, to, index });
    return to;
  });
}

export function applyCasingToSource(
  source: string,
  dictionary: Record<string, string> = CASE_DICTIONARY,
): CasingResult {
  if (source.includes(DISABLE_KEY)) return { code: source, changed: [] };
  const ignore = parseIgnoreWords(source);
  const regex = buildCasingRegex(dictionary);
  const changed: ChangedCase[] = [];
  const spans = protectedSpans(source);
  let out = "";
  let cursor = 0;
  for (const span of spans) {
    if (span.start < cursor) continue; // nested/overlapping protected span
    out += applyToSegment(
      source.slice(cursor, span.start),
      cursor,
      source,
      regex,
      dictionary,
      ignore,
      changed,
    );
    out += source.slice(span.start, span.end);
    cursor = span.end;
  }
  out += applyToSegment(source.slice(cursor), cursor, source, regex, dictionary, ignore, changed);
  return { code: out, changed };
}

function isUrlLikeText(text: string): boolean {
  const t = text.trim();
  return /^(https?:\/\/|www\.)/i.test(t) || /^[^\s]+\.[^\s]+$/.test(t);
}

/** Rendering-time correction on a sanitised DOM subtree (source untouched). */
export function applyCasingToDom(
  root: HTMLElement,
  dictionary: Record<string, string> = CASE_DICTIONARY,
): void {
  const allText = root.textContent ?? "";
  if (allText.includes(DISABLE_KEY)) return;
  const ignore = parseIgnoreWords(allText);
  const regex = buildCasingRegex(dictionary);
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  for (const node of nodes) {
    const parent = node.parentElement;
    if (!parent || parent.closest("pre, code, script, style")) continue;
    const anchor = parent.closest("a");
    if (anchor && isUrlLikeText(node.data)) continue;
    const text = node.data;
    node.data = text.replace(regex, (whole: string, _p1: string, offset: number) => {
      if (!shouldCorrect(whole, text, offset, ignore)) return whole;
      return dictionary[whole.toLowerCase()] ?? whole;
    });
  }
}
