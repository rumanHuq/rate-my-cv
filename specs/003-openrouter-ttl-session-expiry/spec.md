# Feature Specification: OpenRouter TTL Session Expiry

**Feature Branch**: `[003-openrouter-ttl-session-expiry]`

**Created**: 2026-12-15

**Status**: Draft

**Input**: User description: "001-openrouter-pkce-auth session is now persistent. I want the session to live that is same as openrouter ttl, app should automatically log out after that if refresh token is not provided by openrouter api"

## Clarifications

### Session 2026-12-15

- Q: What session duration applies if OpenRouter reports no lifetime/TTL? → A: No fixed fallback duration. The session stays persistent while in motion; free models are fetched during the authenticated session using the OpenRouter credential, and if that fetch fails with an auth error, the user is force-logged-out. See FR-001 and FR-010.
- Q: What happens if OpenRouter provides a refresh token? → A: Not contextual any longer — out of scope. This feature implements no refresh/renewal; a refresh token neither extends the session nor changes end-of-lifetime logout. See FR-007.
- Q: What happens at sign-in if checking the credential lifetime with OpenRouter is unavailable (network/outage)? → A: Fail closed — no session is established; the landing page shows a recoverable error with a retry path. See FR-011.
- Q: Must forced logout revoke a session token copied to another browser/device? → A: No — clearing the cookie (discarding the credential in this browser) is sufficient; a copied token remains usable only until its own recorded expiry. Accepted tradeoff of the stateless sealed-session design. See Assumptions.
- Q: Does an OpenRouter auth rejection outside the model fetch (e.g., during analysis) also force logout? → A: Yes — any OpenRouter auth rejection on a call made with the session credential (model fetch, analysis) forces logout. See FR-010.
- Q: If the provider-side key expiry changes after sign-in, does the session adopt the new instant? → A: No — session expiry is fixed at sign-in from the originally reported lifetime; later provider edits do not extend or shorten it (an edit that invalidates the key still forces logout via FR-010). See FR-003.
- Q: What happens when an unbounded session reaches the browser persistent-cookie ceiling (~400 days)? → A: Accepted silently — the browser drops the cookie and the user simply signs in again. This is a platform ceiling, not an app expiry rule, and gets no warning UI. See Assumptions.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Session lives exactly as long as the OpenRouter credential (Priority: P1)

**User Story**: As a signed-in user, my session stays valid until the OpenRouter credential lifetime reported at sign-in runs out — across browser closes, restarts, and page refreshes — and no longer than that.

**Why this priority**: This is the core change: persistence is now bounded by the provider's lifetime instead of an app-chosen fixed duration. It removes both forced early re-authentication and sessions that outlive the credential they rely on.

**Independent Test**: Sign in with a credential carrying a known reported lifetime, close and reopen the browser before that lifetime elapses, and confirm direct access to protected pages with no re-authentication; repeat at/after the lifetime boundary and confirm access is refused.

**Acceptance Scenarios**:

1. **Given** the user signed in and OpenRouter reported a credential lifetime, **When** the user closes and reopens the browser before that lifetime elapses, **Then** the user reaches protected pages directly, without seeing the sign-in prompt.
2. **Given** the user signed in and OpenRouter reported a credential lifetime, **When** the user refreshes a protected page before that lifetime elapses, **Then** the session remains valid and the page loads normally.
3. **Given** the reported lifetime has elapsed, **When** the user next visits any page, **Then** the session is no longer treated as valid, regardless of browser state.

---

### User Story 2 - Automatic sign-out at end of TTL without a refresh token (Priority: P2)

**User Story**: As a user whose OpenRouter sign-in provided no way to renew the credential, I am signed out automatically when the credential lifetime ends, and I understand that my session expired and how to reconnect.

**Why this priority**: Without a renewal path, a session that outlives its credential is a security and correctness hazard: protected actions would fail unpredictably against the provider instead of ending cleanly in the app.

**Independent Test**: Sign in with a credential that has a short reported lifetime and no refresh token, wait past the lifetime, then visit a protected page and confirm the user is treated as signed out, lands on the sign-in prompt with an expiry explanation, and can reconnect.

**Acceptance Scenarios**:

1. **Given** sign-in completed without a refresh token and the reported lifetime has elapsed, **When** the user visits a protected page, **Then** access is refused and the user is directed to the sign-in prompt.
2. **Given** the session expired with no refresh token, **When** the sign-in prompt is shown, **Then** it explains the session expired and offers the normal reconnect action.
3. **Given** the session expired with no refresh token, **When** the user reconnects successfully, **Then** a new session is established under the newly reported credential lifetime.

---

### User Story 3 - Early session endings still apply (Priority: P3)

**User Story**: As a signed-in user, signing out myself — or OpenRouter rejecting my credential — ends my session immediately, even if the reported lifetime has not yet elapsed, including sessions with no reported lifetime.

**Why this priority**: Aligning session length to the credential lifetime must not weaken existing endings: manual sign-out and credential revocation from the 001 feature remain in force. For sessions with no reported lifetime, OpenRouter calls made during the active session are the live check: an auth rejection on any of them proves the credential is no longer accepted, so the session must end then.

**Independent Test**: Sign in, then sign out before the reported lifetime elapses and confirm the session is gone; separately, invalidate the credential before the lifetime elapses and confirm the user is treated as signed out; separately again, with a session carrying no reported lifetime, make a credential-bearing OpenRouter call (free-model fetch or analysis) fail with an auth error and confirm forced sign-out.

**Acceptance Scenarios**:

1. **Given** an active session before its lifetime elapses, **When** the user signs out, **Then** the session credential is fully removed and the user is treated as signed out.
2. **Given** an active session before its lifetime elapses, **When** the underlying credential becomes invalid or revoked, **Then** the user is treated as signed out and prompted to reconnect.
3. **Given** an active session (with or without a reported lifetime) making an OpenRouter call with the session credential (free-model fetch or analysis), **When** OpenRouter rejects that call with an auth error, **Then** the user is force-logged-out: the session credential is discarded and the user is directed to sign in again.
4. **Given** an active session fetching free models, **When** the fetch fails for a non-auth reason (e.g., connectivity or provider outage), **Then** the session is NOT ended; the user sees a recoverable error with a retry path.
5. **Given** an analysis run in progress with the session credential, **When** OpenRouter rejects the analysis call with an auth error, **Then** the run ends, the user is force-logged-out, and the user is directed to sign in again; non-auth analysis errors keep their existing recoverable handling and do not end the session.

---

### Edge Cases

- **OpenRouter reports no credential lifetime**: The session has no fixed expiry from sign-in and stays persistent while in motion; it ends only via sign-out, revocation, or an auth error on the free-model fetch during the session (FR-001, FR-010). The previous app-fixed duration does not apply as a fallback.
- **OpenRouter provides a refresh token**: Out of scope — this feature implements no renewal. The session still ends at the reported lifetime (or by FR-010), and no behavior depends on a refresh token (FR-007).
- **Credential-bearing OpenRouter call fails with an auth error mid-session** (free-model fetch or analysis): Force logout immediately — discard the session credential and direct the user to sign in again (FR-010). This applies whether or not a lifetime was reported, and even before any reported lifetime elapses. An analysis run rejected this way ends without a result.
- **Credential-bearing OpenRouter call fails for a non-auth reason**: Session retained; user sees a recoverable error and can retry (FR-010). Connectivity failures, provider outages, and rate limiting must not log the user out, on either the model fetch or analysis.
- **Reported lifetime already elapsed or non-positive at sign-in**: No usable session is established; the user sees a recoverable error/retry outcome instead of a session that is dead on arrival.
- **Lifetime check unavailable at sign-in**: Sign-in fails closed with a recoverable error and retry path; no session is created with a guessed lifetime (FR-011).
- **Expiry passes while the browser is closed**: On the next visit after reopening, the user is treated as signed out (Story 2); no expired session is revived by the restart.
- **User is active at the exact expiry moment**: The current page may finish rendering, but the next protected action after the lifetime elapses is treated as signed out.
- **Multiple tabs or devices**: Expiry applies per session; signing in again in one place establishes a new session under its own reported lifetime and does not extend an expired session elsewhere.
- **Provider expiry edited after sign-in**: Session keeps its sign-in recorded expiry (FR-003); extending the key in OpenRouter does not extend the session, and shortening it does not shorten the session unless the key stops being accepted, which forces logout under FR-010.
- **Unbounded session reaches the browser cookie ceiling (~400 days)**: The browser drops the cookie; on next visit the user is treated as signed out and signs in again. No expiry notice and no warning beforehand.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: On successful sign-in, the system MUST record the credential lifetime reported by OpenRouter, when one is reported, and set the session expiry to that lifetime measured from sign-in completion. When no lifetime is reported, the session MUST have no fixed expiry from sign-in: it remains persistent until it ends via FR-005, FR-006, or FR-010. No app-imposed fixed duration (including any previous fixed session duration) applies as a fallback.
- **FR-002**: The session MUST remain valid across browser close/restart, page refresh, and application restart until it ends under FR-001 (reported-lifetime expiry, or an FR-005/FR-006/FR-010 ending). No app-imposed fixed duration may shorten or extend the session beyond the reported credential lifetime.
- **FR-003**: At or after the recorded expiry instant, the system MUST treat the session as expired: the session credential is discarded and the user is treated as signed out on the next interaction. This feature provides no refresh token and no renewal path, so expiry always ends the session. The recorded expiry is fixed at sign-in: provider-side changes to the key's expiry afterwards MUST NOT extend or shorten the session (a change that invalidates the key still ends it via FR-010).
- **FR-004**: After expiry or forced sign-out, attempts to reach protected pages MUST be refused and directed to the sign-in prompt, which MUST explain that the session ended (expired or credential rejected) and offer reconnection.
- **FR-005**: Manual sign-out at any time MUST immediately and fully remove the session credential (retained from the 001 feature).
- **FR-006**: If the underlying credential becomes invalid or revoked, the user MUST be treated as signed out and prompted to reconnect (retained from the 001 feature).
- **FR-007**: Refresh/renewal is out of scope: the system MUST NOT implement token refresh or session renewal in this feature, and a refresh token, if OpenRouter ever provides one, MUST NOT extend the session beyond the endings in FR-001.
- **FR-008**: A reported lifetime that is non-positive or already elapsed at sign-in MUST NOT produce a usable session; the user receives a recoverable outcome with a retry path.
- **FR-009**: Credentials MUST remain server-side only: never exposed in URLs, browser-visible storage, client-visible messages, or logs.
- **FR-010**: While a session is active, OpenRouter calls made with the session credential (free-model fetch, analysis) act as the live credential check. If any such call fails with an auth error (OpenRouter rejects the credential), the system MUST force logout: discard the session credential, treat the user as signed out, end any in-progress analysis without a result, and direct the user to sign in again. Failures that are not auth errors MUST NOT end the session; the user sees the existing recoverable, retryable error handling instead.
- **FR-011**: If the credential lifetime cannot be determined at sign-in because OpenRouter is unreachable or errors, sign-in MUST fail closed: no session is established, and the user sees a recoverable error with a retry path. A session MUST NOT be created with a guessed lifetime.

### Key Entities _(include if feature involves data)_

- **User Session**: The persistent signed-in state established after a successful OpenRouter sign-in (001 feature). Extended here with an expiry derived from the reported credential lifetime when one is reported; a session with no reported lifetime carries no expiry instant and ends only via sign-out, revocation, or auth-error forced logout.
- **Credential Lifetime**: The duration OpenRouter reports for the issued credential at sign-in, when reported; the authority for how long that session may live. It may be absent.
- **Credential-Bearing OpenRouter Call**: Any OpenRouter call made with the session credential during an active session (free-model fetch, analysis). Its outcome class — success, auth error, or other failure — decides forced logout under FR-010.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: In tests using shortened reported lifetimes, 100% of sessions remain valid across browser restart before the lifetime elapses and are invalid at or after the lifetime boundary.
- **SC-002**: 0 sessions remain usable at or after their recorded expiry.
- **SC-003**: 100% of protected-page attempts after expiry or forced sign-out are refused and land on the sign-in prompt with an explanation and a working reconnect path.
- **SC-004**: 100% of returning users whose session has not ended (lifetime not elapsed, or no lifetime reported) reach protected pages with zero re-authentication steps.
- **SC-005**: 0 credentials appear in URLs, browser-visible storage, client-visible messages, or logs across all tested flows.
- **SC-006**: 100% of credential-bearing OpenRouter calls (free-model fetch, analysis) failing with an auth error during an active session result in forced logout; 0 non-auth failures (connectivity, provider outage, rate limiting) on those calls result in logout.

## Assumptions

- The 001 OpenRouter PKCE sign-in flow is reused unchanged except for how session lifetime is determined; this feature changes persistence duration and expiry behavior only.
- OpenRouter's sign-in response is the authority for credential lifetime when it reports one; the app does not invent or override that lifetime. When none is reported, FR-001 applies (persistent until an FR-005/FR-006/FR-010 ending) — the previous app-fixed session duration is superseded and is not a fallback.
- Session persistence is scoped to the same browser profile used at sign-in; cross-device session roaming is out of scope.
- Expiry (reported lifetime) is enforced when the user next interacts with the app; no background timer logs out an idle open page (the next protected action after expiry is treated as signed out). Forced logout under FR-010 happens in direct response to the auth-rejected credential-bearing call itself.
- Free-model fetching and analysis during an authenticated session are existing behavior (002 feature) performed with the session credential; their auth rejections are distinguishable from connectivity, provider-outage, and rate-limit failures. CV parsing performs no OpenRouter call (local extraction only), so it has no auth-rejection trigger today; FR-010 covers any future credential-bearing OpenRouter call.
- No refresh token is provided by the current OpenRouter sign-in exchange, and refresh/renewal is out of scope for this feature regardless (FR-007).
- Manual sign-out, credential revocation handling, and protected-route guarding from the 001 feature remain in effect.
- Sessions are stateless sealed credentials (001 design): sign-out and forced logout discard the credential by clearing the cookie in the current browser. A token copied to another browser/device is not revoked server-side and remains usable only until its own recorded expiry (or secret rotation). This residual validity is an accepted tradeoff; true per-token revocation would require server-side session state and is out of scope.
- Browsers discard persistent cookies after roughly 400 days regardless of app intent. An unbounded session therefore ends silently at that platform ceiling (the user simply signs in again); this is not an app expiry rule and carries no warning UI.
