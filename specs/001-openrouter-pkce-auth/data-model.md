# Data Model: OpenRouter PKCE Authentication

## Entities

### User Session

- **Description**: A transient server-side session representing the authenticated user, established after a successful OpenRouter PKCE exchange. Contains minimal identity data required to verify authentication state.
- **Fields**:
  - `sessionId`: string (http-only cookie value, session identifier)
  - `userId`: string | null (optional user identifier from OpenRouter, if retrieved)
  - `authenticatedAt`: date (timestamp of authentication)
  - `apiKeyHash`: string (hash of the obtained OpenRouter API key, never stored raw)
  - `expiresAt`: date (session expiration time; null for session-per-request)
- **Constraints**:
  - Session exists only for duration of the PKCE flow and is discarded after successful token exchange (FR-004)
  - API key MUST NOT be exposed in URLs, browser history, or logs (FR-007)
  - On sign out, stored credential/session is fully removed (FR-008)

### Code Verifier

- **Description**: A cryptographically random string generated for each PKCE flow, used to exchange the authorization code for tokens. Generated fresh per flow and discarded immediately after use.
- **Fields**:
  - `value`: string (base64url-encoded, 32-128 characters recommended)
  - `generatedAt`: date (timestamp of generation)
  - `flowId`: string (correlates code verifier with specific authentication flow)
- **Lifecycle**:
  - Generated fresh per authentication flow initiation
  - Kept only for the duration of the flow (FR-004)
  - Discarded immediately after successful token exchange (FR-004)
  - Never stored persistently; ephemeral to the authentication session

### Code Challenge

- **Description**: The S256-derived hash of the code verifier, sent to OpenRouter's authorization page and validated during the token exchange.
- **Fields**:
  - `value`: string (S256 hash, base64url-encoded, 43 characters = 32 bytes SHA-256)
  - `verifierHash`: string (raw SHA-256 hash bytes, for validation)
  - `method`: string ("S256" - the only supported method)
- **Relationships**:
  - `codeVerifier`: One-to-one relationship; `value` = SHA-256(verifier) base64url-encoded
  - Generated together during flow initiation

### Authentication State

- **Description**: Boolean flag stored server-side (or in a secure, http-only cookie) indicating whether a user has completed the OpenRouter PKCE flow and has a valid API key.
- **Fields**:
  - `isAuthenticated`: boolean (whether user has valid session)
  - `sessionToken`: string (opaque session identifier, http-only cookie value)
  - `lastActivityAt`: date (timestamp of last authenticated activity)
- **Lifecycle**:
  - Set to `true` after successful token exchange and session establishment
  - Set to `false` (session removed) on sign out
  - Preserved on page refresh (User Story 6 edge case)
  - Invalidated when key becomes expired/revoked (with automatic refresh attempt per Q5 clarification)

## Relationships

### User Session ↔ Code Verifier

- **One-to-one, ephemeral**: A code verifier is generated when a User Session is initiated for the PKCE flow. The code verifier is discarded after the token exchange that establishes the session.

### User Session ↔ Code Challenge

- **One-to-one, ephemeral**: The code challenge (S256 hash of verifier) is derived from and correlated with the code verifier during the same flow initiation.

### Authentication State ↔ User Session

- **One-to-one**: Authentication state is derived from the presence and validity of a User Session. When a valid session exists, `isAuthenticated` is `true`; otherwise `false`.

### Code Verifier ↔ Code Challenge

- **Deterministic relationship**: `codeChallenge` = S256(SHA-256(codeVerifier)) base64url-encoded. The code verifier and code challenge are generated together during flow initiation and used together in the token exchange.

## Validation Rules (from Requirements)

### FR-004: Code verifier duration

- Code verifier MUST be kept only for the duration of the flow and discarded after the successful token exchange.

### FR-007: API key exposure

- The obtained API key MUST NOT be exposed in URLs, browser history, or client-visible error messages.
- Stored as hash only (`apiKeyHash`); raw API key never persisted to database or logs.

### FR-008: Sign out removal

- Sign out MUST fully remove the stored credential/session from the server/client.
- On sign out: `apiKeyHash` cleared, `sessionId` invalidated, cookie deleted.

### FR-001: Authentication state detection

- The landing page MUST detect authentication state and show the sign-in prompt only to unauthenticated users.
- Front-end checks: presence of valid `sessionToken` http-only cookie.

### FR-006: Protected route guarding

- All protected routes MUST be guarded; unauthenticated access MUST redirect to the landing page.
- Route protection: check authentication state before rendering protected content.

## State Transitions

| From State       | Trigger                                    | To State                        | Notes                                                                            |
| ---------------- | ------------------------------------------ | ------------------------------- | -------------------------------------------------------------------------------- |
| Unauthenticated  | User clicks "Connect with OpenRouter"      | Auth in progress                | Redirect to OpenRouter auth page; generate code verifier + challenge             |
| Auth in progress | User authorizes/rejects on OpenRouter page | Unauthenticated / Authenticated | Denied: return to landing page with message; Approved: exchange code for API key |
| Auth in progress | Successful token exchange                  | Authenticated                   | Establish session, redirect to protected page; discard code verifier             |
| Auth in progress | Invalid/expired code                       | Unauthenticated                 | Show error state; provide retry option                                           |
| Authenticated    | Page refresh                               | Authenticated                   | Session preserved; refresh does not log user out                                 |
| Authenticated    | Sign out initiated                         | Unauthenticated                 | Clear session, remove cookie, redirect to landing page                           |
| Authenticated    | Key revoked/expiring (auto-refresh)        | Authenticated / Unauthenticated | Attempt automatic refresh; if fails, treat as unauthenticated                    |
