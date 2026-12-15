# Data Model: OpenRouter TTL Session Expiry

**Feature**: [spec.md](./spec.md) | **Date**: 2026-12-15

Extends the 001 sealed-cookie session; no new storage. All shapes are Zod
schemas in `src/shared/contracts/auth/` (single source of truth, Constitution I).

## Entities

### Server Session Record (server-only, sealed into the session cookie)

Existing record (`serverSessionRecordSchema`, `auth-session-service.ts`) with
one change: `expiresAt` widened from `string` to `string | null`.

| Field | Type | Rules |
| ----- | ---- | ----- |
| `sessionId` | string, min 1 | Random per sign-in (unchanged) |
| `userId` | string \| null | From exchange response (unchanged) |
| `apiKey` | string, min 1 | Server-only; never serialized/logged (unchanged) |
| `apiKeyHash` | string, min 1 | Unchanged |
| `authenticatedAt` | string (ISO) | Sign-in completion instant (unchanged) |
| `expiresAt` | string (ISO) \| null | **New**: provider-reported credential expiry instant, or `null` for unbounded. Non-null values in the past make the record invalid (FR-008). |

Backward compatibility: records issued before this feature carry a string
`expiresAt` (previous fixed duration) and remain valid until that instant;
the widened schema accepts old and new records. No migration.

### Public User Session (`userSessionSchema`, client-safe)

Same widening: `expiresAt: string | null`. Never contains the API key.
`null` means "no provider expiry" — clients must not render a countdown
from it.

### Credential Lifetime (`currentKeyInfoSchema`, new shared auth contract)

Normalized view of the OpenRouter current-key response, extracted at the
`server/lib/openrouter` boundary. Only this field is retained; all other
SDK fields (label, usage, budgets, limits) are discarded unlogged.

| Field | Type | Rules |
| ----- | ---- | ----- |
| `expiresAt` | string (ISO) \| null | `null` when OpenRouter reports no expiration (SDK `expiresAt` null/undefined) |

### Credential Verdict (service-level union, `server/services/auth/`)

Result of validating a session credential against OpenRouter:

| Verdict | Meaning | Session effect |
| ------- | ------- | -------------- |
| `valid` | OpenRouter accepted the key | Continue |
| `auth_error` | OpenRouter rejected the key (401) | Force logout (FR-010) — from model-list check or analyze pre-call check |
| `unavailable` | Check could not complete (network/5xx/timeout) | No session change (FR-010); on analyze, stream auth classification (Layer 2, research §8) still applies |

Analysis stream errors gain one kind: `session_expired` in
`AnalysisErrorKind` (auth branch of the existing classifier), annotated onto
`RUN_ERROR` chunks with the shared exemplar. All existing kinds unchanged.

### Auth Error Enum (`authErrorSchema`, shared auth contract)

Existing: `denied | invalid | missing_verifier | state_mismatch | exchange_failed`.
**Added**: `session_expired` — landing `auth_error` value for expiry/forced
sign-out notices (FR-004). Landing search validation derives from this enum.

### CV-Analysis Error Code (`ERROR_MESSAGES`, shared cv-analysis contract)

Existing codes unchanged. **Added**: `session_expired` →
`"Your session has ended. Please sign in with OpenRouter again."` — the exact
exemplar body returned by `GET /api/models` on forced logout (research §5).
Wording deliberately identical to the landing alert for `session_expired`.

## Cookie Derivation Rules

At sign-in (callback), cookie `Max-Age` is derived from the session record:

| Record `expiresAt` | Cookie `Max-Age` |
| ------------------ | ---------------- |
| ISO instant in future | Seconds remaining until that instant (floor ≥ 1) |
| `null` | `SESSION_CONTAINER_MAX_AGE_SECONDS` = 400 days (browser persistent-cookie ceiling; container bound only, research §4) |
| Present but elapsed | No session/cookie issued (FR-008) |

Forced logout and sign-out clear the cookie (`Max-Age=0`) as today.

## State Transitions

```text
Unauthenticated
  └─ sign-in (exchange ok + key-info ok) ─► Active-TTL        (expiresAt set)
  └─ sign-in (exchange ok + key-info null) ─► Active-Unbounded (expiresAt null)
  └─ sign-in (key-info elapsed/auth/unavailable) ─► Unauthenticated (error redirect)

Active-TTL ── instant reaches expiresAt ──► Expired (next interaction: signed out)
Active-TTL ── auth_error verdict (model fetch or analyze pre-check) ──► Forced sign-out
Active-Unbounded ── auth_error verdict (model fetch or analyze pre-check) ──► Forced sign-out
Active-* ── auth-rejected stream chunk (analyze, Layer 2) ──► Forced sign-out (client clears cookie)
Active-* ── manual sign-out / credential revoked ──► Signed out
```

Expired and forced-sign-out states are terminal for that record: the sealed
cookie is discarded/cleared and reconnecting creates a fresh record.
