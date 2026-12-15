# Research: OpenRouter PKCE Authentication

## Dependencies & Best Practices

### @openrouter/sdk v1.5.x

- **Research needed**: SDK usage patterns for PKCE flow, authentication state management, and API key handling.
- **Preliminary findings**: SDK provides helpers for OAuth flows; code verifier/challenge generation may need custom implementation per PKCE spec (RFC 7636).
- **Best practice**: Use SDK for token exchange but generate PKCE parameters (code_challenge, code_challenge_method=S256) manually or via Web Crypto API.

### @tanstack/ai-openrouter v1.2.x

- **Research needed**: Integration patterns with TanStack AI client for OpenRouter, message formatting, and response schema.
- **Preliminary findings**: TanStack AI client supports OpenRouter provider; requires proper schema validation with Zod.
- **Best practice**: Wrap OpenRouter SDK calls within TanStack AI client calls for consistent AI output validation.

### Mantine UI ^9.9.1

- **Research needed**: Authentication UI component patterns, form validation, and accessibility (WCAG 2.1 AA compliance clarified during spec refinement).
- **Preliminary findings**: Mantine provides AuthButton, Input, and Form components that support accessible out-of-the-box when used with proper labels and error handling.
- **Best practice**: Use Mantine Form component with Zod schema for authentication flow validation; leverage Mantine's theming and styling mechanics (constitution Principle XI).

### Zod ^4.3.6

- **Research needed**: Schema validation for PKCE parameters, authorization code exchange, and session data.
- **Preliminary findings**: Zod is the single source of truth for LLM output, API boundaries, and CV data model (constitution Principle I).
- **Best practice**: Define Zod schemas for code verifier, code challenge, token exchange response, and session state; validate all LLM-generated and API-derived data.

## Integration Patterns

### OpenRouter OAuth PKCE Flow

- **Research needed**: Standard PKCE implementation patterns, redirect URI configuration, and callback URL handling for OpenRouter.
- **Key parameters**:
  - `code_challenge`: S256 hash of code verifier (generated via `crypto.subtle.digest('SHA-256', verifier)`)
  - `code_challenge_method`: "S256"
  - `redirect_uri`: Must match configured callback in OpenRouter developer dashboard
  - `state`: CSRF protection token
  - `client_id`: OpenRouter application client ID
- **Best practice**:
  - Generate fresh code verifier per flow (cryptographically random)
  - Discard code verifier immediately after successful token exchange (FR-004)
  - Store only code challenge (not verifier) in redirect URL
  - Use absolute paths for redirect URIs (e.g., `/api/auth/callback` clarified during spec refinement)

### Callback Route Design

- **Research needed**: Secure callback URL handling, authorization code exchange, and error handling for PKCE flow.
- **Best practice**:
  - Route: `/api/auth/callback` (clarified during spec refinement)
  - Extract `code` and `state` from query parameters
  - Validate `state` against initial authorization request (CSRF protection)
  - Exchange `code` + `code_verifier` for API key via OpenRouter token endpoint
  - Discard `code_verifier` after exchange
  - Establish server-side session on success; redirect to protected page
  - Handle errors: access denied, invalid/expired code, missing code verifier

### Session Storage (Secure HTTP-Only Cookie)

- **Research needed**: Cookie-based session management, HTTP-only flag, and same-site security.
- **Best practice** (clarified during spec refinement: Choice C):
  - Set `HttpOnly` flag on session cookie
  - Set `SameSite=Strict` or `Lax` depending on redirect needs
  - Set `Secure` flag for HTTPS-only environments
  - Rotate session ID on authentication
  - Invalidate cookie on sign-out (FR-008)

## State Transitions

- **Unauthenticated**: Landing page shows sign-in prompt (User Story 1)
- **Auth in progress**: Redirect to OpenRouter authorization page
- **Authenticated**: Redirected to protected page after successful PKCE exchange (User Story 3)
- **Denied/cancelled**: Return to landing page with friendly message (Edge Case)
- **Invalid/expired code**: Show error state, no session created, retry option (Edge Case)
- **Revoked key**: Automatic refresh attempt; treat as unauthenticated if refresh fails (Q5 answer: B)
- **Session refresh/refresh**: Preserved on page refresh (User Story 6 edge case)

## Open Issues / Research Gaps

1. Exact OpenRouter SDK methods for PKCE flow vs. manual implementation
2. Token refresh endpoint and automatic refresh implementation pattern
3. Mantine component specifics for authentication form and button UX
4. Optimal WCAG 2.1 AA compliance techniques for OAuth redirect flows
5. Session cookie configuration for this specific tech stack (React + TanStack Router + Vite)
