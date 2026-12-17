# Contract: Local Persistence + Cross-Tab Sync

Spec: FR-005, FR-030–033, SC-007 · Clarifications Q1/Q3/Q5 ·
Research §6 · Data model: [../data-model.md](../data-model.md)

## Storage record

- Key: `rmc_cv_editor_v1:${partitionId}` (one envelope per user).
- Value: JSON of `CvEditorStoreEnvelope`
  `{ version: 1, revision, activeResumeId, resumes[] }`, Zod-validated
  on read and write. Settings/CSS live beside `source` in the record —
  never inside Markdown front matter (Q1).
- Nothing is sent to the server, logged, or included in any request
  (FR-031/033/036). No other localStorage keys are written by this feature.

## Save protocol

1. Any source/settings/CSS/resume change marks the tab **dirty** and
   (re)arms a ≤1s debounce; expiry persists the whole envelope with
   `revision + 1` and fresh `updatedAt` on the changed resume.
2. Flush pending dirty state immediately on: `pagehide`,
   `visibilitychange → hidden`, resume switch, resume delete, and before
   print export.
3. Normal reload at any instant therefore restores the latest change;
   loss is confined to the ≤1s window on hard crash/kill with no
   pagehide (Q3, accepted, excluded from SC-007).

## Cross-tab protocol (Q5)

- Tabs listen to `storage` events for this feature's key.
- Incoming envelope with `revision > local revision`:
  - local tab **clean** → adopt incoming envelope silently (preview
    converges per FR-006).
  - local tab **dirty/diverged** → pause saving, show prompt:
    **Keep mine** (save local state at `incoming.revision + 1`) or
    **Load latest** (discard local edits, adopt incoming).
- A tab must never silently overwrite another tab's newer save.
- Resume switch/delete in another tab: if the locally active resume was
  deleted remotely and local tab is clean → adopt; if dirty → same prompt.

## Failure outcomes

| Condition | Behaviour |
|---|---|
| `localStorage` access throws (private mode, disabled) | Memory-only mode: editing continues, persistence warning shown (FR-033); no crash |
| Quota exceeded on write | Memory-only mode + warning; retry persist on next change; in-session content never lost |
| Stored JSON unparseable / schema-invalid / unknown `version` | Do **not** overwrite; memory-only mode + warning, session edits proceed on a fresh in-memory envelope |
| Storage recovers | Next debounced save persists normally with no user action beyond editing |

## Determinism for tests

Repository sits behind an injected `Storage`-like port (precedent
`cvAnalysisPrivacyNotice.ts`); fakes simulate quota/throws/corruption and
fake timers drive debounce/flush assertions. Cross-tab handling is a pure
reducer over `(localState, incomingEnvelope) → action`.
