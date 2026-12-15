# Contract: Session Lifetime at Sign-In

**Purpose**: How session expiry and cookie lifetime are determined when a user
completes the OpenRouter PKCE sign-in (001 flow, callback step extended).
Implements spec FR-001, FR-002, FR-008, FR-009.

## Flow

1. Exchange authorization code for API key (unchanged 001 behavior).
2. Fetch current-key info with the new key (`GET /auth/key` equivalent via
   SDK `apiKeys.getCurrentKeyMetadata`, keyed per-call client built in
   `server/lib/openrouter`). Only `expiresAt` is retained.
3. Establish session + cookie per the outcome table; discard PKCE cookies.

## Outcomes

| Key-info outcome | Session record `expiresAt` | Cookie `Max-Age` | User result |
| ---------------- | -------------------------- | ---------------- | ----------- |
| Future expiry instant | That instant (ISO) | Seconds remaining until instant | Redirect to return-to/protected page, signed in |
| No expiration (null) | `null` | 400 days (container bound) | Redirect to return-to/protected page, signed in |
| Expiry already elapsed | — no session — | — | Landing redirect, recoverable error (`invalid`/`exchange_failed` outcome), retry offered |
| Auth error (401) | — no session — | — | Landing redirect, `exchange_failed`, retry offered |
| Unavailable (network/5xx/timeout) | — no session — | — | Landing redirect, `exchange_failed`, retry offered |

Fail-closed rationale: research.md §2. A session is never created with a
guessed lifetime.

## Invariants

- `expiresAt` in the record is the provider-reported instant verbatim; the
  app never extends, caps, or substitutes it (FR-001/FR-002).
- Record validity: `null` → never expires by time; ISO instant → invalid at
  or after that instant, enforced on every session read (existing `getSession`).
- Cookie attributes unchanged from 001 (HttpOnly, Path=/, SameSite=Lax,
  Secure on HTTPS) except `Max-Age` derivation above.
- The API key and key-info payload (beyond `expiresAt`) never appear in
  cookies visible to scripts, URLs, client responses, or logs (FR-009).

## Superseded 001 assumptions

001 contract `openrouter-token-exchange-response.md` listed optional
`expires_in` / `refresh_token` exchange fields. Verified absent in the pinned
SDK wire contract (research.md §1); lifetime source is the current-key call,
and no refresh token exists or is handled (spec FR-007).
