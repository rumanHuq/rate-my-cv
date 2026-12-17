// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { renderMarkdown } from "./markdown.ts";
import { sanitizeHtml } from "./sanitize.ts";

describe("basic markdown rendering (004 T014)", () => {
  it("renders headings, lists, emphasis, links and code", () => {
    const html = renderMarkdown(
      "# Ada\n\n- one\n- two\n\n**bold** [site](https://example.com) `code`\n\n```\nraw <x>\n```\n",
    );
    expect(html).toContain("<h1>Ada</h1>");
    expect(html).toContain("<li>two</li>");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain("<code>code</code>");
    expect(html).toContain("raw &lt;x&gt;");
  });

  it("renders definition lists via deflist plugin", () => {
    const html = renderMarkdown("Term\n:   The definition.\n");
    expect(html).toContain("<dt>Term</dt>");
    expect(html).toContain("<dd>The definition.</dd>");
  });
});

describe("sanitisation (004 FR-017, T015)", () => {
  it("strips script, handlers, javascript: URLs and frames", () => {
    const dirty =
      '<p onclick="evil()">hi</p><script>alert(1)</script>' +
      '<a href="javascript:alert(1)">x</a><iframe src="https://e.example"></iframe>' +
      '<object data="x"></object>';
    const clean = sanitizeHtml(dirty);
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("onclick");
    expect(clean).not.toContain("javascript:");
    expect(clean).not.toContain("<iframe");
    expect(clean).not.toContain("<object");
    expect(clean).toContain("hi");
  });

  it("honours presentational HTML and icon spans", () => {
    const clean = sanitizeHtml(
      '<span class="iconify" data-icon="mdi:account"></span><p><em>styled</em></p>',
    );
    expect(clean).toContain('data-icon="mdi:account"');
    expect(clean).toContain('class="iconify"');
    expect(clean).toContain("<em>styled</em>");
  });

  it("opens external links in a new tab with opener isolation", () => {
    const clean = sanitizeHtml('<a href="https://example.com">x</a> <a href="/local">y</a>');
    expect(clean).toContain('target="_blank"');
    expect(clean).toContain('rel="noopener noreferrer"');
  });

  it("drops style attributes carrying url()/expression()", () => {
    const clean = sanitizeHtml('<p style="background:url(javascript:x)">a</p>');
    expect(clean).not.toContain("url(javascript");
  });
});

describe("advanced syntax (004 US5, FR-009–FR-017)", () => {
  it("renders front-matter name/header with links and newLine rows", () => {
    const source = [
      "---",
      "name: Ada Lovelace",
      "header:",
      "  - text: London",
      "  - text: ada@example.com",
      "    link: mailto:ada@example.com",
      "  - text: Second row",
      "    newLine: true",
      "---",
      "",
      "Body text.",
    ].join("\n");
    const html = renderMarkdown(source);
    expect(html).toContain('<h1 class="cv-frontmatter-name">Ada Lovelace</h1>');
    expect(html).toContain('href="mailto:ada@example.com"');
    expect(html).toContain("Second row");
    expect(html).toContain("Body text.");
    expect(html).not.toContain("name: Ada");
  });

  it("malformed front matter renders the body without a fabricated header", () => {
    const noClosing = renderMarkdown("---\nname: Nobody\n\nBody only.");
    expect(noClosing).not.toContain("cv-frontmatter-name");
    expect(noClosing).toContain("Body only.");
    const malformed = renderMarkdown("---\n- just a list item\n---\n\nKept body.");
    expect(malformed).not.toContain("cv-frontmatter-name");
    expect(malformed).toContain("Kept body.");
  });

  it("typesets KaTeX and falls back to source for invalid math", () => {
    const valid = renderMarkdown("Energy $E=mc^2$ end.");
    expect(valid).toContain("katex");
    const invalid = renderMarkdown("Bad $\\frac{$ end.");
    expect(invalid).toContain("\\frac{");
    expect(invalid).not.toContain("katex-error");
  });

  it("KaTeX output survives sanitisation", () => {
    const html = sanitizeHtml(renderMarkdown("Block $$x^2$$ end."));
    expect(html).toContain("katex");
  });

  it("resolves cross-references: defined, undefined, empty, duplicate-first-wins", () => {
    const source = [
      "See [~P1] and [~ZZ] and [~].",
      "",
      "[~P1]: First paper",
      "",
      "[~P1]: Duplicate should not re-anchor",
    ].join("\n");
    const html = renderMarkdown(source);
    expect(html).toContain('<sup class="cv-ref"><a href="#cv-ref-p1">P1</a></sup>');
    expect(html).toContain("[~ZZ]");
    expect(html).toContain("[~]");
    expect(html.match(/id="cv-ref-p1"/g)).toHaveLength(1);
    expect(html).toContain("First paper");
    expect(html).toContain("Duplicate should not re-anchor");
  });

  it("renders \\newpage markers and \\\\[h] spacers; invalid heights ignored", () => {
    const html = renderMarkdown("One\n\n\\newpage\n\nTwo \\\\[10px] gap and \\\\[junk] here.\n");
    expect(html).toContain('data-cv-break="page"');
    expect(html).toContain('data-cv-spacer="10px"');
    expect(html).not.toContain("junk");
  });

  it("preserves icon spans through rendering and sanitisation", () => {
    const html = sanitizeHtml(
      renderMarkdown('Mail <span class="iconify" data-icon="mdi:email"></span> me'),
    );
    expect(html).toContain('data-icon="mdi:email"');
    expect(html).toContain('class="iconify"');
  });
});
