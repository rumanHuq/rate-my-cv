# Contract: Analyze Forced Logout

**Purpose**: `POST /api/analyze` behavior when OpenRouter auth-rejects the
session credential. Implements spec FR-010 as generalized by clarification
Q3 = B (any credential-bearing call). Companion to
[model-list-credential-check.md](./model-list-credential-check.md); mechanics
in research.md §8.

## Layer 1 — Pre-call credential check (before streaming starts)

In the analyze transport, after auth + CSRF and forwarded-props validation,
before the analysis service starts the run:

| Verdict | Response | Run effect |
| ------- | -------- | ---------- |
| `valid` | SSE stream begins (existing) | Proceeds |
| `unavailable` | SSE stream begins (existing) | Proceeds; Layer 2 still applies |
| `auth_error` | `401` + `session_expired` error body + `Set-Cookie` clearing session cookie | Run never starts; no result |

401 body (exact exemplar, shared cv-analysis contract):

```json
{ "error": "session_expired", "message": "Your session has ended. Please sign in with OpenRouter again." }
```

## Layer 2 — Stream auth classification (defense in depth)

If the upstream chat call itself is auth-rejected (revocation race, or
pre-check `unavailable` followed by upstream 401):

- Server classifier maps the `RUN_ERROR` chunk to code `session_expired`
  with the same exemplar message (existing annotation path; non-auth kinds
  — validation/rate/truncated/upstream — unchanged).
- Response headers are already sent, so the server cannot clear the cookie
  here. The client, on code `session_expired`, calls the existing client
  sign-out (clears cookie), then navigates to
  `/?auth_error=session_expired`. The run ends with no result (spec
  Story 3 scenario 5).
- Client matching order matters: `session_expired` code must be recognized
  before the existing `401 → unauthenticated` mapping, which remains for
  session-gate rejections (no valid session cookie at all).

## Invariants

- `unavailable` verdict or non-auth stream errors never end the session and
  never block a run (SC-006); existing 002 error exemplars/statuses for
  validation, rate limit, truncation, context, and catalogue failures are
  unchanged.
- No key material in bodies, chunks, or logs; verdict logging is
  metadata-only (event + verdict/status).
- Cv-parse (`POST /api/cv/parse`) is untouched: it makes no OpenRouter call;
  its 401 remains the plain session-gate `unauthenticated` outcome.
