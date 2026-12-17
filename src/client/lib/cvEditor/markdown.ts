import MarkdownIt from "markdown-it";
import deflist from "markdown-it-deflist";
import katex from "katex";
import "katex/dist/katex.min.css";

/**
 * Markdown rendering pipeline (004 research §2): markdown-it sync
 * HTML-string output with in-feature plugins for the Oh-My-CV syntax
 * set (FR-009–FR-017). Sanitisation is a separate step (`sanitize.ts`)
 * applied by callers before anything reaches the DOM.
 */

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function slugifyRef(label: string): string {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug.length > 0 ? slug : "ref";
}

/* ---------------- Front matter (FR-016) ---------------- */

interface FrontMatterItem {
  text: string;
  link?: string;
  newLine?: boolean;
}
interface FrontMatter {
  name?: string;
  header?: FrontMatterItem[];
}

function unquote(value: string): string {
  const v = value.trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    return v.slice(1, -1);
  }
  return v;
}

function parseFrontMatterBlock(inner: string): FrontMatter | null {
  let name: string | undefined;
  const header: FrontMatterItem[] = [];
  let inHeader = false;
  let malformed = false;
  for (const rawLine of inner.split(/\r?\n/)) {
    const line = rawLine.replace(/\r$/, "");
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const itemMatch = line.match(/^\s*-\s+text:\s*(.*)$/);
    const nameMatch = line.match(/^name:\s*(.*)$/);
    const headerMatch = line.match(/^header:\s*$/);
    const linkMatch = line.match(/^\s+link:\s*(.*)$/);
    const newLineMatch = line.match(/^\s+newLine:\s*(.*)$/);
    if (inHeader && itemMatch) {
      header.push({ text: unquote(itemMatch[1]) });
    } else if (inHeader && linkMatch && header.length > 0) {
      header[header.length - 1].link = unquote(linkMatch[1]);
    } else if (inHeader && newLineMatch && header.length > 0) {
      const v = newLineMatch[1].trim();
      if (v === "true") header[header.length - 1].newLine = true;
      else if (v === "false") header[header.length - 1].newLine = false;
      else malformed = true;
    } else if (!inHeader && nameMatch) {
      name = unquote(nameMatch[1]);
    } else if (!inHeader && headerMatch) {
      inHeader = true;
    } else {
      malformed = true;
    }
  }
  const validHeader = header.filter((item) => item.text.trim().length > 0);
  const hasName = name !== undefined && name.trim().length > 0;
  if (malformed && !hasName) return null;
  if (!hasName && validHeader.length === 0) return null;
  return {
    ...(hasName ? { name } : {}),
    ...(validHeader.length > 0 ? { header: validHeader } : {}),
  };
}

function splitFrontMatter(source: string): { frontMatter: FrontMatter | null; body: string } {
  if (!/^---\r?\n/.test(source)) return { frontMatter: null, body: source };
  const rest = source.slice(source.indexOf("\n") + 1);
  const closing = rest.match(/^---\s*$/m);
  if (!closing || closing.index === undefined) return { frontMatter: null, body: source };
  const inner = rest.slice(0, closing.index);
  const body = rest.slice(closing.index + closing[0].length).replace(/^\r?\n/, "");
  return { frontMatter: parseFrontMatterBlock(inner), body };
}

function frontMatterHtml(fm: FrontMatter): string {
  const parts: string[] = [];
  if (fm.name) parts.push(`<h1 class="cv-frontmatter-name">${escapeHtml(fm.name)}</h1>`);
  if (fm.header && fm.header.length > 0) {
    const rows: FrontMatterItem[][] = [[]];
    for (const item of fm.header) {
      if (item.newLine && rows[rows.length - 1].length > 0) rows.push([]);
      rows[rows.length - 1].push(item);
    }
    for (const row of rows) {
      const inner = row
        .map((item) =>
          item.link
            ? `<a href="${escapeHtml(item.link)}">${escapeHtml(item.text)}</a>`
            : escapeHtml(item.text),
        )
        .join(" ");
      parts.push(`<div class="cv-frontmatter-row">${inner}</div>`);
    }
  }
  return parts.join("\n");
}

/* ---------------- Cross-references (FR-011/012) ---------------- */

interface RefDef {
  label: string;
  body: string;
}
interface RefRegistryEntry {
  slug: string;
  firstIndex: number;
}

const REF_DEF_RE = /^ {0,3}\[~([^\]]+)\]:[ \t]?(.*)$/;

function extractRefDefinitions(source: string): {
  text: string;
  defs: RefDef[];
  registry: Map<string, RefRegistryEntry>;
} {
  const lines = source.split("\n");
  const defs: RefDef[] = [];
  const registry = new Map<string, RefRegistryEntry>();
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const match = lines[i].match(REF_DEF_RE);
    const label = match?.[1].trim() ?? "";
    if (!match || label.length === 0) {
      out.push(lines[i]);
      i += 1;
      continue;
    }
    const bodyLines = [match[2]];
    let j = i + 1;
    while (j < lines.length) {
      const next = lines[j];
      if (/^\s*$/.test(next)) {
        // Blank line belongs to the definition only if indented content follows.
        let k = j + 1;
        while (k < lines.length && /^\s*$/.test(lines[k])) k += 1;
        if (k < lines.length && (/^ {2,}\S/.test(lines[k]) || lines[k].startsWith("\t"))) {
          bodyLines.push("");
          j += 1;
          continue;
        }
        break;
      }
      if (/^ {2,}/.test(next) || next.startsWith("\t")) {
        bodyLines.push(next.replace(/^ {1,2}/, "").replace(/^\t/, ""));
        j += 1;
        continue;
      }
      break;
    }
    const index = defs.length;
    defs.push({ label, body: bodyLines.join("\n") });
    if (!registry.has(label)) registry.set(label, { slug: slugifyRef(label), firstIndex: index });
    out.push(
      "",
      `<div data-cv-ref-def="${index}" data-cv-ref-label="${escapeHtml(label)}"></div>`,
      "",
    );
    i = j;
  }
  return { text: out.join("\n"), defs, registry };
}

/* ---------------- LaTeX commands (FR-013) ---------------- */

const HEIGHT_RE = /^\d+(\.\d+)?(px|mm|pt|em|rem)$/;

function transformLatexCommands(source: string): string {
  const lines = source.split("\n");
  let inFence = false;
  return lines
    .map((line) => {
      const trimmed = line.trim();
      if (trimmed.startsWith("```") || trimmed.startsWith("~~~")) {
        inFence = !inFence;
        return line;
      }
      if (inFence) return line;
      if (trimmed === "\\newpage") return '<div data-cv-break="page"></div>';
      const onlySpacer = trimmed.match(/^\\\\\[([^\]]+)\]$/);
      if (onlySpacer) {
        return HEIGHT_RE.test(onlySpacer[1])
          ? `<div data-cv-spacer="${onlySpacer[1]}" style="height:${onlySpacer[1]}"></div>`
          : "";
      }
      return line.replace(/\\\\\[([^\]]+)\]/g, (_m, h: string) =>
        HEIGHT_RE.test(h)
          ? `<span data-cv-spacer="${h}" style="display:block;height:${h}"></span>`
          : "",
      );
    })
    .join("\n");
}

/* ---------------- Renderer factory ---------------- */

function renderMath(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex, {
      displayMode,
      throwOnError: true,
      strict: false,
    });
  } catch {
    return escapeHtml(displayMode ? `$$${tex}$$` : `$${tex}$`);
  }
}

function createRenderer(registry: Map<string, RefRegistryEntry>): InstanceType<typeof MarkdownIt> {
  const md = new MarkdownIt({ html: true, linkify: true, typographer: false });
  md.use(deflist);

  md.inline.ruler.before("text", "cv_xref", (state, _silent) => {
    const start = state.pos;
    const src = state.src;
    if (src[start] !== "[" || src[start + 1] !== "~") return false;
    const end = src.indexOf("]", start + 2);
    if (end < 0) return false;
    const token = state.push("cv_xref_ref", "", 0);
    token.content = src.slice(start + 2, end);
    token.markup = src.slice(start, end + 1);
    state.pos = end + 1;
    return true;
  });

  md.inline.ruler.before("text", "cv_katex", (state, _silent) => {
    const start = state.pos;
    const src = state.src;
    if (src[start] !== "$") return false;
    if (src[start + 1] === "$") {
      const end = src.indexOf("$$", start + 2);
      if (end < 0) return false;
      const token = state.push("cv_math_block", "div", 0);
      token.content = src.slice(start + 2, end);
      token.markup = "$$";
      state.pos = end + 2;
      return true;
    }
    const end = src.indexOf("$", start + 1);
    if (end < 0) return false;
    const tex = src.slice(start + 1, end);
    if (!tex || tex.includes("\n")) return false;
    const token = state.push("cv_math_inline", "span", 0);
    token.content = tex;
    token.markup = "$";
    state.pos = end + 1;
    return true;
  });

  md.renderer.rules.cv_math_inline = (tokens, idx) => renderMath(tokens[idx].content, false);
  md.renderer.rules.cv_math_block = (tokens, idx) => renderMath(tokens[idx].content, true);
  md.renderer.rules.cv_xref_ref = (tokens, idx) => {
    const label = tokens[idx].content.trim();
    const entry = label ? registry.get(label) : undefined;
    if (!entry) return escapeHtml(tokens[idx].markup);
    return `<sup class="cv-ref"><a href="#cv-ref-${entry.slug}">${escapeHtml(label)}</a></sup>`;
  };

  return md;
}

/* ---------------- Public API ---------------- */

export function renderMarkdown(source: string): string {
  const { frontMatter, body } = splitFrontMatter(source);
  const { text, defs, registry } = extractRefDefinitions(body);
  const md = createRenderer(registry);
  let html = md.render(transformLatexCommands(text));

  defs.forEach((def, index) => {
    const placeholder = `<div data-cv-ref-def="${index}" data-cv-ref-label="${escapeHtml(def.label)}"></div>`;
    const entry = registry.get(def.label);
    const isFirst = entry?.firstIndex === index;
    const rendered = md.render(def.body);
    const wrapperOpen = isFirst
      ? `<div class="cv-ref-def" id="cv-ref-${entry.slug}">`
      : `<div class="cv-ref-def" data-cv-ref-def-label="${escapeHtml(def.label)}">`;
    const replacement = `${wrapperOpen}<span class="cv-ref-label">${escapeHtml(def.label)}</span>${rendered}</div>`;
    html = html.replace(placeholder, replacement);
  });

  const header = frontMatter ? frontMatterHtml(frontMatter) : "";
  return header ? `${header}\n${html}` : html;
}
