# Quickstart: OpenRouter PKCE Authentication Validation

## Purpose

End-to-end validation scenarios to prove the OpenRouter PKCE authentication feature works. This guide provides runnable steps to verify the authentication flow.

## Prerequisites

- Node.js >= 26 (required runtime per constitution Principle XII)
- npm (bundled with Node 26) — pnpm, yarn and bun MUST NOT be used or mentioned
- OpenRouter developer application configured with:
  - Client ID
  - Redirect URI registered: `http://localhost:3000/api/auth/callback` (or your local dev setup)
- Environment variables set (see `.env.local` or ask team)

## Environment Setup

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
# Copy .env.example if available, or set these:
# OPENROUTER_CLIENT_ID=your-client-id
# OPENROUTER_REDIRECT_URI=http://localhost:3000/api/auth/callback
# (Add any other OpenRouter config as needed)

# 3. Start the development server
npm run dev
```

## Validation Scenarios

### Scenario 1: Landing Page Shows Sign-In Prompt (User Story 1 P1)

**Goal**: Verify unauthenticated visitors see the sign-in prompt.

**Steps**:

1. Start the dev server (`npm run dev`)
2. Open http://localhost:3000 in a browser
3. Verify the sign-in prompt is visible explaining OpenRouter authentication is required
4. Verify the "Connect with OpenRouter" button is displayed

**Expected Outcome**: Sign-in prompt and "Connect with OpenRouter" button visible on landing page.

**Acceptance Criteria** (from FR-001): The landing page MUST detect authentication state and show the sign-in prompt only to unauthenticated users.

---

### Scenario 2: PKCE Flow Initiated on Button Click (User Story 2 P2)

**Goal**: Verify clicking "Connect with OpenRouter" redirects to OpenRouter authorization page with PKCE parameters.

**Steps**:

1. On the landing page, click "Connect with OpenRouter"
2. Verify the browser redirects to OpenRouter's authorization endpoint
3. Verify the authorization URL includes PKCE parameters:
   - `code_challenge` (S256)
   - `code_challenge_method=S256`
   - `state` (CSRF token)
   - `redirect_uri`
   - `client_id`

**Expected Outcome**: Browser redirects to OpenRouter auth page with PKCE parameters in URL.

**Acceptance Criteria** (from FR-002): Clicking the "Connect with OpenRouter" button MUST start the OpenRouter PKCE flow (generate a code verifier and S256 challenge, redirect to OpenRouter's authorization page with a callback URL).

---

### Scenario 3: Successful Authentication Redirects to Protected Page (User Story 3 P3)

**Goal**: Verify after approving access, user is redirected to the protected page.

**Steps**:

1. Complete the OpenRouter authorization approval (click "Authorize" or similar)
2. Verify the browser redirects back to the app
3. Verify the user is redirected to the protected page (e.g., `/app` or `/dashboard`), NOT the landing page
4. Verify the user has an active session (no sign-in prompt visible)

**Expected Outcome**: User lands on the protected page with active session established.

**Acceptance Criteria** (from FR-005): On successful exchange, the app MUST establish an authenticated session and redirect to the protected page.

---

### Scenario 4: Protected Route Redirects Unauthenticated Users (User Story 5 P5)

**Goal**: Verify trying to access a protected URL directly redirects to landing page.

**Steps**:

1. While not authenticated, try to access a protected route directly (e.g., `/app`)
2. Verify the user is redirected to the landing page
3. Complete the OpenRouter authentication flow (Scenarios 2-3)
4. Verify the user is redirected to the originally requested protected URL

**Expected Outcome**: Unauthenticated access to protected route redirects to landing page; after signing in, user lands on the originally requested page.

**Acceptance Criteria** (from FR-006): All protected routes MUST be guarded; unauthenticated access MUST redirect to the landing page.

---

### Scenario 5: Sign Out Clears Session (User Story 6 P6)

**Goal**: Verify signing out clears the session and returns to landing page.

**Steps**:

1. Ensure user is authenticated (complete flow Scenarios 2-3)
2. Click "Sign out" (or navigate to sign-out route)
3. Verify the session is cleared (sign-in prompt appears on landing page)
4. Verify the user is treated as unauthenticated on subsequent page loads

**Expected Outcome**: Session cleared, user redirected to landing page with sign-in prompt.

**Acceptance Criteria** (from FR-008): Sign out MUST fully remove the stored credential/session from the server/client.

---

### Scenario 6: Edge Case - User Denies Access (Edge Case)

**Goal**: Verify when user denies access or closes the OpenRouter page.

**Steps**:

1. Initiate the PKCE flow (Scenario 2)
2. On the OpenRouter authorization page, click "Deny" or close the tab/window
3. Verify the app returns to the landing page with a friendly, non-technical message (e.g., "OpenRouter authentication was cancelled")
4. Verify a retry option ("Connect with OpenRouter") is displayed

**Expected Outcome**: User returned to landing page with cancellation message and retry option.

**Acceptance Criteria** (Edge Case in Edge Cases & Error Handling): User denies access or closes the OpenRouter page: The app returns to the landing page with a friendly, non-technical message and a retry option.

---

### Scenario 7: Edge Case - Invalid/Expired Code (Edge Case)

**Goal**: Verify when callback arrives with a missing/invalid/expired code.

**Steps**:

1. Initiate the PKCE flow (Scenario 2)
2. Manually construct a callback request with an invalid or expired code parameter
3. Observe the error state on the landing page
4. Verify no session is created and a retry option is provided

**Expected Outcome**: Error state shown on landing page; no session created; retry option available.

**Acceptance Criteria** (Edge Case in Edge Cases & Error Handling): Callback arrives with a missing/invalid/expired code: The app shows an error state on the landing page, does not create a session, and provides a retry option.

---

### Scenario 8: Edge Case - Double-Click/Button Mash (Edge Case)

**Goal**: Verify per-session code verifier store handles concurrent initiations.

**Steps**:

1. Initiate the PKCE flow by clicking "Connect with OpenRouter" once
2. Before the first flow completes, click "Connect with OpenRouter" again (double-click or multiple tabs)
3. Verify only the first initiation succeeds; subsequent attempts are blocked or reset

**Expected Outcome**: Only the first PKCE flow succeeds; subsequent attempts are handled gracefully.

**Acceptance Criteria** (Edge Case in Edge Cases & Error Handling): User double-clicks the button or opens multiple tabs: The flow uses a per-session code verifier store; concurrent initiations are handled such that only the first succeeds, and subsequent attempts are blocked or reset to prevent state corruption.

---

## Commands Summary

| Action                   | Command                                              |
| ------------------------ | ---------------------------------------------------- |
| Install dependencies     | `npm install`                                        |
| Start development server | `npm run dev`                                        |
| Run tests                | `npm test` (or `vitest run` per project conventions) |
| Build for production     | `npm run build`                                      |

## References

- **Data Model**: `data-model.md` - Entity definitions, fields, relationships, and validation rules
- **Authorization Contract**: `contracts/openrouter-pkce-authorization-request.md` - PKCE authorization request parameters
- **Token Exchange Contract**: `contracts/openrouter-token-exchange-response.md` - Token exchange response format
- **Session Cookie Contract**: `contracts/auth-session-cookie.md` - Session cookie configuration and lifecycle
- **Functional Requirements**: `specs/001-openrouter-pkce-auth/spec.md#functional-requirements` - FR-001 through FR-008
- **Success Criteria**: `specs/001-openrouter-pkce-auth/spec.md#success-criteria` - SC-001 through SC-004
