# Feature Specification: OpenRouter PKCE Authentication

**Feature Branch**: `[001-openrouter-pkce-auth]`

**Created**: 2026-12-15

**Status**: Draft

**Input**: Implement OpenRouter PKCE (Proof Key for Code Exchange) OAuth-style authentication flow to establish user authentication barrier for protected areas of the app.

## User Scenarios & Testing _(mandatory)_

<!--
  IMPORTANT: User stories should be PRIORITIZED as user journeys ordered by importance.
  Each user story/journey must be INDEPENDENTLY TESTABLE - meaning if you implement just ONE of them,
  you should still have a viable MVP (Minimum Viable Product) that delivers value.

  Assign priorities (P1, P2, P3, etc.) to each story, where P1 is the most critical.
  Think of each story as a standalone slice of functionality that can be:
  - Developed independently
  - Tested independently
  - Deployed independently
  - Demonstrated to users independently
-->

### User Story 1 - Landing page shows sign-in prompt to unauthenticated visitors (Priority: P1)

**User Story**: As an unauthenticated visitor, when I open the landing page, I see a clear prompt explaining that I need to authenticate with OpenRouter, with a single "Connect with OpenRouter" button.

**Why this priority**: This is the entry point for all users; without it, there is no authentication path. It must be the first experience for unauthenticated visitors.

**Independent Test**: Load the landing page without an active session and verify the sign-in prompt and "Connect with OpenRouter" button are visible.

**Acceptance Scenarios**:

1. **Given** the landing page loads without an active auth session, **when** the page renders, **then** the sign-in prompt explaining OpenRouter authentication is displayed.
2. **Given** the landing page loads without an active auth session, **when** the page renders, **then** a single "Connect with OpenRouter" button is displayed.
3. **Given** an authenticated user loads the landing page, **when** the page renders, **then** the sign-in prompt is hidden (user is redirected to protected page).

---

### User Story 2 - PKCE flow initiated on button click (Priority: P2)

**User Story**: As a visitor, when I click the button, I am sent to OpenRouter to approve access, and afterwards I am returned to the app automatically.

**Why this priority**: This implements the core PKCE authentication mechanism; without it, no user can authenticate.

**Independent Test**: Click the "Connect with OpenRouter" button and verify the browser redirects to OpenRouter's authorization page with PKCE code verifier and S256 challenge.

**Acceptance Scenarios**:

1. **Given** the user is on the landing page and clicks "Connect with OpenRouter", **when** the click handler executes, **then** the browser redirects to OpenRouter's authorization endpoint with PKCE parameters (code_challenge, code_challenge_method=S256, state, redirect_uri).
2. **Given** the user clicks "Connect with OpenRouter", **when** the redirect occurs, **then** the authorization URL includes required PKCE and OAuth parameters.

---

### User Story 3 - Successful authentication redirects to protected page (Priority: P3)

**User Story**: As a user who has just authenticated, I am redirected to the protected page (e.g. /app or /dashboard) without extra steps.

**Why this priority**: This is the primary outcome of the authentication flow; the user should land directly on the protected area after approving access.

**Independent Test**: Complete the OpenRouter PKCE flow and verify the user is redirected to the protected page (not the landing page) with an active session.

**Acceptance Scenarios**:

1. **Given** the user has approved access on OpenRouter's page, **when** the callback is processed, **then** the user is redirected to the protected page (e.g., /app or /dashboard).
2. **Given** the callback contains a valid authorization code and code verifier, **when** the exchange completes, **then** the user session is established and the user is redirected to the protected page.

---

### User Story 4 - Authenticated user bypasses landing page (Priority: P4)

**User Story**: As an authenticated user who revisits the landing page, I am sent straight to the protected page instead of seeing the sign-in prompt again.

**Why this priority**: This ensures a smooth UX for returning authenticated users; they should not see the authentication prompt if already logged in.

**Independent Test**: Return an authenticated user to the landing page and verify they are immediately redirected to the protected page.

**Acceptance Scenarios**:

1. **Given** a user has an active auth session, **when** they navigate to the landing page, **then** they are automatically redirected to the protected page without seeing the sign-in prompt.
2. **Given** the app detects an active session on any route change, **when** the user is on the landing page, **then** the redirect to the protected page occurs instantly.

---

### User Story 5 - Protected URL access redirects unauthenticated users (Priority: P5)

**User Story**: As an unauthenticated visitor who tries to open a protected URL directly, I am redirected to the landing page, and after signing in I land on the page I originally requested.

**Why this priority**: This enforces the authentication barrier; protected routes must be inaccessible without a valid session.

**Independent Test**: Try to access a protected URL without an active session and verify redirection to the landing page; after signing in, verify the original protected page loads.

**Acceptance Scenarios**:

1. **Given** an unauthenticated user attempts to access a protected URL directly, **when** the request is made, **then** the user is redirected to the landing page.
2. **Given** the user signs in at the landing page, **when** the session is established, **then** the user is redirected to the originally requested protected URL.

---

### User Story 6 - Authenticated user can sign out (Priority: P6)

**User Story**: As an authenticated user, I can sign out, which clears my session and returns me to the landing page.

**Why this priority**: Provides a way for users to terminate their session; essential for account management.

**Independent Test**: Initiate sign out and verify the session is cleared and the user is redirected to the landing page.

**Acceptance Scenarios**:

1. **Given** an authenticated user initiates sign out, **when** the sign out completes, **then** the stored credential/session is fully removed.
2. **Given** the user is signed out, **when** they access any page, **then** they are treated as unauthenticated and see the sign-in prompt on the landing page.

---

## Edge Cases & Error Handling

- **User denies access or closes the OpenRouter page**: The app returns to the landing page with a friendly, non-technical message (e.g., "OpenRouter authentication was cancelled") and a retry option ("Connect with OpenRouter").
- **Callback arrives with a missing/invalid/expired code**: The app shows an error state on the landing page, does not create a session, and provides a retry option.
- **Callback visited directly without an in-progress flow (missing code verifier)**: The request is treated as invalid, and the user is redirected to the landing page.
- **User double-clicks the button or opens multiple tabs**: The flow uses a per-session code verifier store; concurrent initiations are handled such that only the first succeeds, and subsequent attempts are blocked or reset to prevent state corruption.
- **Stored key later becomes invalid/revoked**: The user is treated as unauthenticated and prompted to reconnect with OpenRouter.
- **Page refresh on a protected page**: The user's session is preserved; the refresh does not log the user out.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: The landing page MUST detect authentication state and show the sign-in prompt only to unauthenticated users.
- **FR-002**: Clicking the "Connect with OpenRouter" button MUST start the OpenRouter PKCE flow (generate a code verifier and S256 challenge, redirect to OpenRouter's authorization page with a callback URL).
- **FR-003**: The callback route MUST receive the authorization code and exchange it (with the code verifier) for the user's OpenRouter API key.
- **FR-004**: The code verifier MUST be kept only for the duration of the flow and discarded after the successful token exchange.
- **FR-005**: On successful exchange, the app MUST establish an authenticated session and redirect to the protected page.
- **FR-006**: All protected routes MUST be guarded; unauthenticated access MUST redirect to the landing page.
- **FR-007**: The obtained API key MUST NOT be exposed in URLs, browser history, or client-visible error messages.
- **FR-008**: Sign out MUST fully remove the stored credential/session from the server/client.

## Key Entities _(include if feature involves data)_

- **User Session**: A transient server-side session representing the authenticated user, established after a successful OpenRouter PKCE exchange. Contains minimal identity data required to verify authentication state.
- **Code Verifier**: A cryptographically random string generated for each PKCE flow, used to exchange the authorization code for tokens. Generated fresh per flow and discarded immediately after use.
- **Code Challenge**: The S256-derived hash of the code verifier, sent to OpenRouter's authorization page and validated during the token exchange.
- **Authentication State**: Boolean flag stored server-side (or in a secure, http-only cookie) indicating whether a user has completed the OpenRouter PKCE flow and has a valid API key.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: A new visitor can go from the landing page to the protected page in under **10 seconds** with one click plus OpenRouter's approval (clarified during spec refinement, target tightened from 30 seconds).
- **SC-002**: 100% of protected routes are inaccessible without authentication.
- **SC-003**: No credential appears in URLs, browser history, or logs.
- **SC-004**: All error paths end in a recoverable state (user can retry the authentication flow).

## Assumptions

- Users have stable internet connectivity and a browser that supports standard cryptographic operations (S256 SHA-256 hashing).
- OpenRouter's OAuth endpoints and PKCE flow are available and functional at the time of testing.
- The app can store session data server-side using a **secure HTTP-only cookie** between page requests (clarified during spec refinement).
- Redirect URLs can be configured in the OpenRouter developer application to match the app's callback URL (`/api/auth/callback`, clarified during spec refinement).
- Users complete the OpenRouter authorization approval within a **reasonable time window**; the complete flow (landing page → OpenRouter approval → protected page) targets **under 10 seconds** (clarified during spec refinement, tightened from 30s per SC-001).
- The app's backend can keep the code verifier securely for the duration of the PKCE flow (discarded immediately after token exchange).
- Browser redirect and cookie behaviors follow standard web specifications.
- Users can revoke OpenRouter access at any time; the app handles revoked keys by **automatically attempting refresh before treating the user as unauthenticated** (clarified during spec refinement).
- Authentication UI must comply with **WCAG 2.1 AA** accessibility standards (clarified during spec refinement).
