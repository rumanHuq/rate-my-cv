# Contract: Markdown Rendering (Preview + Print Source)

Spec: FR-004–FR-017, SC-005, SC-006 · Research §2, §3, §9, §10, §12

Pipeline: front-matter split → markdown-it (+deflist, in-feature plugins)
→ DOMPurify sanitise → casing text-node walk (rendering only) →
icon scan → measure/paginate. Source text is never mutated by rendering.

## Constructs and required output

| Construct | Output |
|---|---|
| Headings, paragraphs, nested lists, bold/italic, links, inline code, code blocks, `hr` | Standard semantic HTML (FR-004) |
| Front matter `--- name: … header: [{text, link?, newLine?}] ---` at byte 0 | `<h1>` name + header lines above body; linked items are anchors; `newLine` starts a new row; block not shown as body. Malformed/absent → no header, body only (FR-016) |
| `<span class="iconify" data-icon="collection:name"></span>` | Inline SVG icon at that position; unknown/unloaded → empty inline placeholder span, layout unbroken (FR-009) |
| `$…$` / `$$…$$` | KaTeX typeset HTML; invalid TeX → escaped source expression, never blank page (FR-010) |
| Definition `[~label]: text` (+ indented continuation paragraphs) | Labelled definition rendered at its location, anchor = first definition for that label |
| Reference `[~label]` | Superscript anchor to first definition, displaying label; undefined label or `[~]` → literal source text, no link (FR-011/012) |
| Duplicate `[~label]:` definitions | First wins for resolution; later duplicates render labelled, create no second target (research §12) |
| `\newpage` alone on a line | Explicit page-break marker consumed by pagination; consecutive lines → blank pages preserved (FR-013) |
| `\\[<height>]` e.g. `\\[10px]` | Spacer block of that height participating in pagination; unparseable height → ignored, render continues (FR-013) |
| Definition list (`term` + `: definition` lines) | `<dl>` term/definition layout (FR-015) |
| Brand casing in prose (`Github`) | Rendered `GitHub`; source byte-identical. Inside code spans/blocks and link URLs: unchanged. `@case-police-ignore <words>` / `@case-police-disable`: unchanged (FR-014) |
| Raw HTML | Presentational markup honoured; script/event-handler/`javascript:`/frame/object content stripped; external `http(s)` links `target=_blank rel="noopener noreferrer"` (FR-017) |
| Invalid/incomplete Markdown anywhere | Renderable remainder still displays; editor usable; page never blanks (FR-008) |

## Casing action (explicit, source-rewriting — the only FR-005 exception)

- Applies the same dictionary/ignore/disable rules to the source outside
  fenced code, inline code, and link destinations/autolinks.
- Returns changed-word list; UI reports count + pairs (SC-006).
- No matches or `@case-police-disable` present → source unchanged, UI
  reports zero changes.

## Determinism

Same source + settings → byte-identical HTML (fixtures, SC-012).
Icon SVG presence is asserted via the scan seam, never live network
(research §9/§13). Sanitiser config is part of this contract: changing
allowed tags/attrs requires updating this file + fixtures.
