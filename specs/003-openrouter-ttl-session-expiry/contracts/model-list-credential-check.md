# Contract: Model-List Credential Check (Forced Logout)

**Purpose**: `GET /api/models` behavior when the free-model fetch runs during
an active session. Implements spec FR-004, FR-010 (research.md §3, §5).

## Request

`GET /api/models?includeNonStrict=<bool>` with the sealed session cookie
(existing 002 endpoint; route unchanged). Catalogue itself remains the
public, 5-minute-cached fetch — unchanged.

## Credential check (new, before serving catalogue)

Validate the session credential via current-key metadata (keyed per-call
client in `server/lib/openrouter`; verdict decided in `server/services/auth/`):

| Verdict | Response | Session effect |
| ------- | -------- | -------------- |
| `valid` | `200` model list (existing shape) | None |
| `auth_error` (OpenRouter 401) | `401` + `session_expired` error body + `Set-Cookie` clearing session cookie | **Force logout**: credential discarded; user signed out |
| `unavailable` (network/5xx/timeout) | `200` model list (existing shape) | None — never logout on non-auth failure |

## Error bodies (exact exemplars from shared contracts)

| Status | Body | When |
| ------ | ---- | ---- |
| 401 | `{ "error": "session_expired", "message": "Your session has ended. Please sign in with OpenRouter again." }` | Auth-error verdict; cookie also cleared |
| 401 | `{ "error": "unauthenticated", "message": "Please sign in to continue." }` | No valid session at auth gate (existing) |
| 502 | `{ "error": "catalog_unavailable", "message": "We couldn't load the model list right now. Please try again in a moment." }` | Catalogue fetch failed (existing) |

## Client behavior

- `CvAnalysisApiError` carries `status` + `code` (existing).
- `code === "session_expired"` → navigate to `/?auth_error=session_expired`;
  landing shows the same-worded alert above with the reconnect button
  (existing `AuthError` plumbing, enum extended).
- Plain 401 `unauthenticated` → navigate to `/` (existing behavior).
- Non-auth failures → inline retryable model error (existing behavior).

## Invariants

- The check runs on every model-list request, including catalogue cache hits;
  verdicts are never cached (research.md §3).
- Logs carry metadata only (event, verdict, status) — never the key or
  key-info payload beyond `expiresAt` handling at sign-in.
- `unavailable` never blocks the catalogue and never ends a session (SC-006).
