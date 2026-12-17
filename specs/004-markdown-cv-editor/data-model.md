# Data Model: Markdown CV Editor (004)

Spec: [spec.md](./spec.md) (Clarifications 2026-12-16, Q1–Q5) ·
Research: [research.md](./research.md) (§6 storage, §1 partition)

All persisted shapes are Zod schemas in
`src/shared/contracts/cv-editor/cv-editor.schema.ts` (single source of
truth, Constitution I). Types are inferred (`z.infer`), never duplicated.

## Entities

### Resume (persisted)

| Field | Type | Rules |
|---|---|---|
| `id` | string (UUID) | `crypto.randomUUID()` at create; immutable |
| `name` | string | Default `Untitled resume`; renameable; trimmed; duplicates allowed; empty after trim → keep previous (UI validation) |
| `source` | string | Verbatim Markdown; authoritative. Only the explicit casing action may rewrite it (FR-005/FR-014) |
| `settings` | DocumentSettings | Stored beside source in the same local record; never in front matter (Q1, FR-031) |
| `customCss` | string | Per-resume; last-valid applied form derived at render (research §11); raw text stored as typed |
| `createdAt` | string (ISO 8601) | Set once at create |
| `updatedAt` | string (ISO 8601) | Bumped on every persisted change |

### DocumentSettings (persisted, embedded in Resume)

| Field | Type | Default (Q2) | Allowed range (Q4) |
|---|---|---|---|
| `paperSize` | `"A4" \| "Letter"` | `A4` | — (A4 210×297mm; Letter 215.9×279.4mm) |
| `marginVerticalMm` | number | 15 | 5–50 |
| `marginHorizontalMm` | number | 15 | 5–50 |
| `fontFamily` | string | `Inter` | Must be in curated Google Fonts list (research §8); unknown values fall back at load (FR-027), never crash |
| `fontSizePx` | number | 14 | 8–24 |
| `lineHeight` | number | 1.4 | 1.0–2.0 |
| `paragraphSpacingPx` | number | 6 | 0–24 |
| `themeColor` | string | `#2563eb` | `#RRGGBB` hex |

Exported const `DEFAULT_DOCUMENT_SETTINGS` in the schema module is the
only default source (FR-030: every new resume starts empty + these
values, no inheritance). Ranges double as Zod `.min/.max` refinements;
content area stays positive for every in-range combination on both
paper sizes (worst case: Letter 215.9 − 2×50 = 115.9mm wide,
279.4 − 2×50 = 179.4mm high).

### CvEditorStoreEnvelope (persisted, one per partition)

| Field | Type | Rules |
|---|---|---|
| `version` | literal `1` | Unknown version → treat as unreadable envelope (research §6 recovery path) |
| `revision` | integer ≥ 0 | Monotonic; +1 per persisted save. Cross-tab conflict basis (Q5) |
| `activeResumeId` | string \| null | Null only transiently before first create; invariant: envelope always has ≥1 resume after load (auto-create) |
| `resumes` | Resume[] | Order = creation order; deletion of active activates next remaining, else creates fresh default resume (FR-032) |

Storage key: `rmc_cv_editor_v1:${partitionId}` (research §1).
Envelope is validated with the Zod schema on every read; parse failure →
in-memory mode with persistence warning (never silently overwrite).

### AuthState.partitionId (extended, not cv-editor-owned)

`string | null` added to `authStateSchema`: `user:${userId}` or
`key:${apiKeyHash.slice(0,16)}` when authenticated, else null
(research §1). Partition indexes nothing server-side; it is only a
client storage-key namespace.

### FrontMatterHeader (derived, never stored separately)

Parsed view of the optional YAML block at the very start of `source`:
`{ name?: string, header?: { text: string, link?: string,
newLine?: boolean }[] }`. Malformed → `undefined` (no fabricated
header, body still renders, FR-016). Part of the authoritative source;
changing it means editing source text.

### CrossReferenceRegistry (derived per render)

Built during markdown rendering: map `label → { definitionAnchorId,
firstDefinitionNode }`. First definition wins (research §12);
`[~]` empty label and undefined labels render literally (FR-012).
Anchor ids deterministic per document: `cv-ref-<label>` slugified
(duplicates share the first anchor).

### RenderedPages / PageAssignment (derived, disposable)

```text
MeasuredBlock  { blockId, topLevelIndex, heightPx,
                 fragments?: { fragmentIndex, heightPx }[],  // splittable blocks
                 breakBefore: boolean,                        // \newpage
                 spacerBeforePx: number,                      // \\[h]
                 keepWithNext: boolean }                      // headings
PageAssignment { pageIndex, items: { blockId, fragmentFrom, fragmentTo }[] }
RenderedPages  { paperSize, contentArea: { widthPx, heightPx }, pages: PageAssignment[] }
```

CSS px at 96dpi: `mm → px = mm × 96 / 25.4`. Paper px: A4
793.7×1122.5, Letter 815.9×1056. Content height = paper height −
2×`marginVerticalMm` (converted). Empty document → exactly one page
with zero items (US7-4). Preview sheets and print pages are two
presentations of the same `RenderedPages` (spec Key Entities).

### PrintSnapshot (derived, per export)

Immutable clone of the materialised pages DOM + document font name +
sanitised suggested filename (`resume` fallback, research §12).
Export snapshots source+settings at click time (FR-035); later typing
cannot mutate it.

### FontOption (static data)

`{ family: string, category: "sans-serif" | "serif" | "monospace" |
"display" }` in the bundled curated list (research §8). Default entry
`Inter` must exist. Runtime load state per selected family:
`unloaded → loading → loaded | failed` (failed = fallback stack,
re-measure on later success, FR-027).

### CrossTabState (runtime, per tab)

```text
clean      — in-memory envelope revision == stored revision; adopt
             incoming storage events silently
dirty      — unsaved edits exist (within debounce window or diverged);
             incoming storage event with higher revision ⇒ pause saves,
             prompt Keep mine / Load latest (Q5)
conflict   — prompt shown; Keep mine ⇒ save with revision = incoming + 1;
             Load latest ⇒ discard local edits, adopt incoming envelope
memoryOnly — storage unavailable/full/corrupt: edit in memory, warning
             shown, retry persist on next change (FR-033)
```

### Resume lifecycle (state transitions)

```text
(none)        --first load-->            auto-created(active, empty, defaults)
create        -->                       new resume active (flush pending save first)
switch        -->                       flush pending save of outgoing, then activate target
rename        -->                       name updated (trimmed, non-empty)
delete active -->                       next remaining in creation order becomes active,
                                        or fresh default resume if none remain
delete other  -->                       only that resume removed; others byte-identical
expired auth  -->                       editor unreachable (route guard); stored
                                        envelope untouched for returning user
```

## Relationships

- One partition (`partitionId`) → one envelope → many resumes.
- One resume → one DocumentSettings, one `customCss`, one `source`.
- One render of one resume snapshot → one registry → one RenderedPages.
- One export click → one PrintSnapshot.
- No relationship to any server entity; no resume data ever leaves the
  client (FR-031/033/036).
