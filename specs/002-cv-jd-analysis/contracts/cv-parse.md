# Contract: CV Parse

`POST /api/cv/parse` — thin route → `transports/web/cv-parse` → parse service.
Health of a run depends on this succeeding first; there is no preview/editor
step in v1 (FR-004): extracted text returns to the client and is held in
container memory only until the analysis run sends it back.

## Request

- Authenticated session + same-origin CSRF check required (FR-029/FR-032).
- `multipart/form-data`, single field `file`.
- Accepted types: PDF, DOCX, ODT, Markdown (`.md`), TXT — validated by
  content type/sniffing and extension together, never filename alone.
- Max size: 10 MB (FR-005). Parse timeout: 15 seconds.

## Response 200

```json
{
  "text": "extracted CV text…",
  "charCount": 4821,
  "warnings": []
}
```

Schema: `cvParseResponseSchema` in
`src/shared/contracts/cv-analysis/analysis.schema.ts`.

Rules:

- `text` is plain text only. Markdown is returned as its raw text content;
  no markup is ever rendered as active content anywhere (FR-004).
- `warnings` carries non-fatal extraction notes as metadata-only strings
  (counts/pages/error codes — never content excerpts); warnings that leave
  no usable text are errors instead (below).
- The server does not persist the file or text after responding (FR-030).

## Errors

All errors: `{ "error": "<code>", "message": "<message>" }`. The `message`
MUST be the exact contract exemplar for that code below — implementation must
not substitute provider, parser, or stack wording (clarified FR-005/FR-006);
changing an exemplar requires updating this contract.

| Status | Code               | Message                                                                                                              | Meaning                                                                            |
| ------ | ------------------ | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 401    | `unauthenticated`  | `Please sign in to continue.`                                                                                        | No valid session → sign-in redirect                                                |
| 403    | `csrf_rejected`    | `This action was blocked for security reasons. Please try again from the app.`                                       | Forged/cross-site request; nothing parsed                                          |
| 400    | `unsupported_type` | `This file type isn't supported. Please upload a PDF, DOCX, ODT, Markdown (.md), or TXT file.`                       | Not PDF/DOCX/ODT/MD/TXT (including legacy `.doc`)                                  |
| 413    | `file_too_large`   | `This file is larger than 10 MB. Please upload a smaller CV file.`                                                   | Over 10 MB                                                                         |
| 422    | `empty_text`       | `We couldn't read any text from this file. If this is a scanned PDF, please upload a text-based version of your CV.` | No usable text extracted (e.g. scanned/image-only PDF) — no run may start (FR-006) |
| 422    | `parse_failed`     | `We couldn't read this file. Please try a different file or save it again in a supported format.`                    | Corrupt/unreadable file or parse timeout                                           |
