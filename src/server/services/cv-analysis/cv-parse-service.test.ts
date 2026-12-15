import { describe, expect, it } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { CvParseError, parseCvFile } from "#server/services/cv-analysis/cv-parse-service.ts";

const enc = (s: string) => new TextEncoder().encode(s);

function minimalPdf(text: string): Uint8Array {
  const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return enc(pdf);
}

function docxBytes(): Uint8Array {
  const document = `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Jane Engineer</w:t></w:r></w:p><w:p><w:r><w:t>React developer</w:t></w:r></w:p></w:body></w:document>`;
  return zipSync({
    "[Content_Types].xml": strToU8(
      `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    ),
    "_rels/.rels": strToU8(
      `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    ),
    "word/document.xml": strToU8(document),
  });
}

function odtBytes(): Uint8Array {
  const content = `<?xml version="1.0"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"><office:body><office:text><text:h text:outline-level="1">Jane Engineer</text:h><text:p>Built <text:span>React</text:span> apps</text:p><table:table><table:table-row><table:table-cell><text:p>Skill</text:p></table:table-cell><table:table-cell><text:p>TypeScript</text:p></table:table-cell></table:table-row></table:table></office:text></office:body></office:document-content>`;
  return zipSync({
    mimetype: strToU8("application/vnd.oasis.opendocument.text"),
    "content.xml": strToU8(content),
  });
}

async function expectCode(
  input: Parameters<typeof parseCvFile>[0],
  code: string,
  options?: Parameters<typeof parseCvFile>[1],
) {
  let caught: unknown;
  try {
    await parseCvFile(input, options);
  } catch (e) {
    caught = e;
  }
  expect(caught).toBeInstanceOf(CvParseError);
  expect(caught).toMatchObject({ code });
}

describe("parseCvFile", () => {
  it("extracts TXT and Markdown as plain text", async () => {
    const txt = await parseCvFile({
      buffer: enc("Hello CV"),
      fileName: "cv.txt",
      mimeType: "text/plain",
    });
    expect(txt.text).toContain("Hello CV");
    expect(txt.charCount).toBe(txt.text.length);
    const md = await parseCvFile({
      buffer: enc("# Jane\n\n- React <script>x</script>"),
      fileName: "cv.md",
      mimeType: "text/markdown",
    });
    expect(md.text).toContain("# Jane");
    expect(md.warnings.join(" ")).not.toContain("<script>");
  });

  it("extracts PDF text", async () => {
    const pdf = await parseCvFile({
      buffer: minimalPdf("Jane Engineer"),
      fileName: "cv.pdf",
      mimeType: "application/pdf",
    });
    expect(pdf.text).toContain("Jane");
  });

  it("extracts DOCX text", async () => {
    const docx = await parseCvFile({ buffer: docxBytes(), fileName: "cv.docx" });
    expect(docx.text).toContain("Jane Engineer");
  });

  it("extracts ODT text with paragraph lines", async () => {
    const odt = await parseCvFile({ buffer: odtBytes(), fileName: "cv.odt" });
    expect(odt.text).toContain("Jane Engineer");
    expect(odt.text).toContain("Built React apps");
    expect(odt.text).toContain("TypeScript");
  });

  it("rejects empty/scanned PDF with empty_text", async () => {
    await expectCode(
      { buffer: minimalPdf(""), fileName: "scan.pdf", mimeType: "application/pdf" },
      "empty_text",
    );
  });

  it("rejects over-10MB, unsupported .doc, and corrupt files", async () => {
    await expectCode(
      { buffer: new Uint8Array(10 * 1024 * 1024 + 1), fileName: "big.txt", mimeType: "text/plain" },
      "file_too_large",
    );
    await expectCode(
      { buffer: enc("legacy"), fileName: "cv.doc", mimeType: "application/msword" },
      "unsupported_type",
    );
    await expectCode(
      { buffer: enc("%PDF garbage"), fileName: "bad.pdf", mimeType: "application/pdf" },
      "parse_failed",
    );
  });

  it("times out slow parses", async () => {
    await expectCode(
      { buffer: minimalPdf("Jane Engineer"), fileName: "cv.pdf", mimeType: "application/pdf" },
      "parse_failed",
      { timeoutMs: 0 },
    );
  });
});
