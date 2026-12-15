import { unzipSync } from "fflate";
import { ERROR_MESSAGES } from "#shared/contracts/cv-analysis/analysis.schema.ts";

/**
 * CV text extraction (FR-004–FR-006). One service behind distinct extractors;
 * strict type/size validation, 15-second timeout, empty-text failure.
 * Extracted text is returned to the caller only — never persisted or logged
 * (metadata-only logger calls: format, sizes, error codes).
 */
export type CvParseErrorCode =
  | "unsupported_type"
  | "file_too_large"
  | "empty_text"
  | "parse_failed";

export class CvParseError extends Error {
  readonly code: CvParseErrorCode;
  constructor(code: CvParseErrorCode) {
    super(ERROR_MESSAGES[code]);
    this.name = "CvParseError";
    this.code = code;
  }
}

export interface ParseLogger {
  info: (meta: Record<string, unknown>) => void;
  warn: (meta: Record<string, unknown>) => void;
  error: (meta: Record<string, unknown>) => void;
}

export interface ParseCvInput {
  buffer: Uint8Array;
  fileName: string;
  mimeType?: string;
}

export interface ParseCvOptions {
  timeoutMs?: number;
  logger?: Partial<ParseLogger>;
}

export interface CvParseResult {
  text: string;
  charCount: number;
  warnings: string[];
}

export const MAX_CV_BYTES = 10 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 15_000;

type Format = "pdf" | "docx" | "odt" | "text";

function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot >= 0 ? fileName.slice(dot + 1).toLowerCase() : "";
}

function hasMagic(bytes: Uint8Array, magic: string): boolean {
  if (bytes.length < magic.length) return false;
  for (let i = 0; i < magic.length; i++) {
    if (bytes[i] !== magic.charCodeAt(i)) return false;
  }
  return true;
}

function detectFormat(input: ParseCvInput): Format {
  const ext = extensionOf(input.fileName);
  const mime = (input.mimeType ?? "").toLowerCase();

  if (ext === "doc") throw new CvParseError("unsupported_type");

  if (hasMagic(input.buffer, "%PDF")) {
    if (ext === "pdf" || mime === "application/pdf" || ext === "") return "pdf";
    throw new CvParseError("unsupported_type");
  }

  const isZip = input.buffer.length >= 2 && input.buffer[0] === 0x50 && input.buffer[1] === 0x4b;
  if (isZip) {
    let names: string[];
    try {
      names = Object.keys(unzipSync(input.buffer));
    } catch {
      throw new CvParseError("parse_failed");
    }
    if (names.includes("word/document.xml")) return "docx";
    if (names.includes("content.xml")) return "odt";
    throw new CvParseError("unsupported_type");
  }

  if (
    ext === "txt" ||
    ext === "md" ||
    mime.startsWith("text/plain") ||
    mime.startsWith("text/markdown")
  ) {
    return "text";
  }

  throw new CvParseError("unsupported_type");
}

async function extractPdf(bytes: Uint8Array): Promise<string> {
  const { extractText } = await import("unpdf");
  const result = await extractText(bytes.slice());
  return Array.isArray(result.text) ? result.text.join("\n") : result.text;
}

async function extractDocx(bytes: Uint8Array): Promise<string> {
  const mammoth = (await import("mammoth")).default;
  const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
  return result.value;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function stripTags(xml: string): string {
  return decodeXmlEntities(xml.replace(/<[^>]+>/g, ""))
    .replace(/\s+/g, " ")
    .trim();
}

function extractOdt(bytes: Uint8Array): string {
  const files = unzipSync(bytes);
  const contentBytes = files["content.xml"];
  if (!contentBytes) throw new CvParseError("parse_failed");
  const xml = new TextDecoder("utf-8").decode(contentBytes);

  // Document-order scan: table cells become tab-joined row lines, standalone
  // paragraphs/headings become lines. Cell tokens consume their inner
  // paragraphs, so they are not emitted twice.
  const tokenPattern =
    /<table:table-cell\b[^>]*>([\s\S]*?)<\/table:table-cell>|<table:table-row\b[^>]*>|<\/table:table-row>|<text:(?:p|h)\b[^>]*>([\s\S]*?)<\/text:(?:p|h)>/g;
  const lines: string[] = [];
  let rowCells: string[] = [];
  for (const match of xml.matchAll(tokenPattern)) {
    const token = match[0];
    if (match[1] !== undefined) {
      const inner = match[1];
      const parts = [...inner.matchAll(/<text:(?:p|h)\b[^>]*>([\s\S]*?)<\/text:(?:p|h)>/g)].map(
        (m) => stripTags(m[1] ?? ""),
      );
      rowCells.push(parts.length > 0 ? parts.join(" ") : stripTags(inner));
    } else if (token.startsWith("</table:table-row")) {
      const line = rowCells
        .filter((c) => c.length > 0)
        .join("\t")
        .trim();
      if (line.length > 0) lines.push(line);
      rowCells = [];
    } else if (token.startsWith("<table:table-row")) {
      rowCells = [];
    } else if (match[2] !== undefined) {
      const line = stripTags(match[2]);
      if (line.length > 0) lines.push(line);
    }
  }
  return lines.join("\n");
}

async function extract(format: Format, bytes: Uint8Array): Promise<string> {
  switch (format) {
    case "pdf":
      return extractPdf(bytes);
    case "docx":
      return extractDocx(bytes);
    case "odt":
      return extractOdt(bytes);
    case "text": {
      try {
        return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch {
        throw new CvParseError("parse_failed");
      }
    }
  }
}

async function withTimeout<T>(work: Promise<T>, timeoutMs: number): Promise<T> {
  if (timeoutMs <= 0) throw new CvParseError("parse_failed");
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new CvParseError("parse_failed")), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function parseCvFile(
  input: ParseCvInput,
  options: ParseCvOptions = {},
): Promise<CvParseResult> {
  const logger: ParseLogger = {
    info: options.logger?.info ?? (() => {}),
    warn: options.logger?.warn ?? (() => {}),
    error: options.logger?.error ?? (() => {}),
  };
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const ext = extensionOf(input.fileName);
  const started = Date.now();

  try {
    if (input.buffer.length > MAX_CV_BYTES) throw new CvParseError("file_too_large");
    const format = detectFormat(input);
    const text = (await withTimeout(extract(format, input.buffer), timeoutMs)).replace(
      /\r\n/g,
      "\n",
    );
    if (text.trim().length === 0) throw new CvParseError("empty_text");
    const result: CvParseResult = { text, charCount: text.length, warnings: [] };
    logger.info({
      event: "cv_parse",
      format,
      ext,
      byteLength: input.buffer.length,
      charCount: result.charCount,
      warningCount: 0,
      durationMs: Date.now() - started,
    });
    return result;
  } catch (err) {
    const code: CvParseErrorCode = err instanceof CvParseError ? err.code : "parse_failed";
    logger.error({ event: "cv_parse", ext, code, durationMs: Date.now() - started });
    if (err instanceof CvParseError) throw err;
    throw new CvParseError("parse_failed");
  }
}
