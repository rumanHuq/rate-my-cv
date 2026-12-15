# Tasks: OpenRouter PKCE Authentication

**Input**: Design documents from `/specs/001-openrouter-pkce-auth/`

**Prerequisites**: plan.md (required), spec.md (required for user stories), research.md, data-model.md, contracts/

**Tests**: The examples below include test tasks. Tests are OPTIONAL - only include them if explicitly requested in the feature specification.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- **Single project**: `src/`, `tests/` at repository root
- **Web app**: `backend/src/`, `frontend/src/`

<!--
  ============================================================================
  IMPORTANT: The tasks below are SAMPLE TASKS for illustration purposes only.

  The /speckit.tasks command MUST replace these with actual tasks based on:
  - User stories from spec.md (with their priorities P1, P2, P3...)
  - Feature requirements from plan.md
  - Entities from data-model.md
  - Endpoints from contracts/

  Tasks MUST be organized by user story so each story can be:
  - Implemented independently
  - Tested independently
  - Delivered as an MVP increment

  DO NOT keep these sample tasks in the generated tasks.md file.
  ============================================================================
-->

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Project initialization and basic structure

- [x] T001 Create project structure per implementation plan
- [x] T002 Initialize Node.js 26 project with npm dependencies (constitution Principle XII)
- [x] T003 [P] Configure linting and formatting tools (constitution Principle VI)
- [x] T004 [P] Set up Vite development server with TanStack Start
- [x] T005 [P] Install project dependencies via npm install

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core infrastructure that MUST be complete before ANY user story can be implemented

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [x] T006 [P] [US1] Implement authentication state detection in landing page (FR-001)
- [x] T007 [P] [US1] Create Connect with OpenRouter button component (Mantine)
- [x] T008 [P] [US1] Set up OAuth redirect URI `/api/auth/callback` route
- [x] T009 [P] [US1] Implement PKCE code verifier/challenge generation (Web Crypto API)
- [x] T010 [P] [US1] Set up secure HTTP-only cookie for session storage (constitution Principle III)
- [x] T011 [P] [US1] Implement sign-out functionality (FR-008)

---

## Phase 3: User Story 1 - Landing page shows sign-in prompt (Priority: P1) 🎯 MVP

**Goal**: Verify unauthenticated visitors see the sign-in prompt.

**Independent Test**: Load the landing page without an active session and verify the sign-in prompt and "Connect with OpenRouter" button are visible.

- [x] T012 [P] [US1] Implement landing page sign-in prompt visibility
- [x] T013 [P] [US1] Implement "Connect with OpenRouter" button click handler
- [x] T014 [P] [US1] Verify sign-in prompt hides when authenticated user loads page
- [x] T015 [ ] [US1] Write acceptance test for sign-in prompt display

---

## Phase 4: User Story 2 - PKCE flow initiated on button click (Priority: P2)

**Goal**: Verify clicking "Connect with OpenRouter" redirects to OpenRouter authorization page.

**Independent Test**: Click the "Connect with OpenRouter" button and verify the browser redirects to OpenRouter's authorization page with PKCE code verifier and S256 challenge.

- [x] T016 [P] [US2] Implement OpenRouter redirect with PKCE parameters (code_challenge, S256, state, redirect_uri)
- [x] T017 [P] [US2] Verify authorization URL includes all required PKCE and OAuth parameters
- [x] T018 [ ] [US2] Write test for PKCE flow initiation

---

## Phase 5: User Story 3 - Successful authentication redirects to protected page (Priority: P3)

**Goal**: Verify after approving access, user is redirected to the protected page.

**Independent Test**: Complete the OpenRouter PKCE flow and verify the user is redirected to the protected page (not the landing page) with an active session.

- [x] T019 [P] [US3] Implement callback route `/api/auth/callback` with code exchange
- [x] T020 [P] [US3] Implement token exchange (authorization code + code verifier → API key)
- [x] T021 [P] [US3] Establish authenticated session on successful exchange (FR-005)
- [x] T022 [P] [US3] Redirect user to protected page after authentication
- [x] T023 [ ] [US3] Write test for successful authentication flow

---

## Phase 6: User Story 4 - Authenticated user bypasses landing page (Priority: P4)

**Goal**: Verify authenticated user revisiting landing page is sent straight to protected page.

**Independent Test**: Return an authenticated user to the landing page and verify they are immediately redirected to the protected page.

- [x] T024 [P] [US4] Implement session detection on route change
- [x] T025 [P] [US4] Implement automatic redirect from landing page to protected page for authenticated users
- [x] T026 [ ] [US4] Write test for authenticated user bypass

---

## Phase 7: User Story 5 - Protected URL access redirects unauthenticated users (Priority: P5)

**Goal**: Verify unauthenticated visitor trying to open protected URL directly is redirected to landing page.

**Independent Test**: Try to access a protected URL without an active session and verify redirection to the landing page; after signing in, verify the original protected page loads.

- [x] T026 [P] [US5] Implement protected route guarding (FR-006)
- [x] T027 [P] [US5] Implement unauthenticated redirect to landing page
- [x] T028 [P] [US5] Implement post-sign-in redirect to originally requested URL
- [x] T029 [ ] [US5] Write test for protected route authorization

---

## Phase 8: User Story 6 - Authenticated user can sign out (Priority: P6)

**Goal**: Verify signing out clears the session and returns to landing page.

**Independent Test**: Initiate sign out and verify the session is cleared and the user is redirected to the landing page.

- [x] T030 [P] [US6] Implement sign-out that fully removes stored credential/session (FR-008)
- [x] T031 [P] [US6] Verify session cleared and user sees sign-in prompt on landing page
- [x] T032 [ ] [US6] Write test for sign-out functionality

---

## Phase 9: Edge Cases & Error Handling

**Purpose**: Handle negative scenarios and boundary conditions

- [x] T033 [P] [Edge] User denies access or closes the OpenRouter page
- [x] T034 [P] [Edge] Callback arrives with missing/invalid/expired code
- [x] T035 [P] [Edge] Callback visited directly without in-progress flow (missing code verifier)
- [x] T036 [P] [Edge] User double-clicks button or opens multiple tabs (per-session code verifier store)
- [x] T037 [P] [Edge] Stored key later becomes invalid/revoked

---

## Phase 10: Polish & Cross-Cutting Concerns

- [x] T038 [P] Documentation updates in specs/ and tutorials/
- [x] T039 Code cleanup and refactoring
- [x] T040 [P] Performance validation under 10 seconds (SC-001 target)
- [x] T041 [P] Security review: no credential exposure in URLs, history, or logs (FR-007, FR-003)
- [x] T042 [P] WCAG 2.1 AA compliance validation for auth UI (constitution Principle XI)
- [x] T043 [P] Constitution check validation for all principles (especially XII. Tooling & Runtime)
- [x] T044 Run quickstart.md validation end-to-end

---

## Parallel Opportunities

- All Setup tasks marked [P] can run in parallel
- All Foundational tasks marked [P] can run in parallel (within Phase 2)
- Once Foundational phase completes, all user stories can start in parallel (if team capacity allows)
- All tests for a user story marked [P] can run in parallel
- Different user stories can be worked on in parallel by different team members

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies - can start immediately
- **Foundational (Phase 2)**: Depends on Setup completion - BLOCKS all user stories
- **User Stories (Phase 3+)**: All depend on Foundational phase completion
  - User stories can then proceed in parallel (if staffed)
  - Or sequentially in priority order (P1 → P2 → P3 → P4 → P5 → P6)
- **Polish (Final Phase)**: Depends on all desired user stories being complete

### User Story Dependencies

- **User Story 1 (P1)**: Can start after Foundational (Phase 2) - No dependencies on other stories
- **User Story 2 (P2)**: Can start after Foundational (Phase 2) - May integrate with US1 but should be independently testable
- **User Story 3 (P3)**: Can start after Foundational (Phase 2) - May integrate with US1/US2 but should be independently testable
- **User Story 4 (P4)**: Can start after Foundational (Phase 2) - May integrate with US1/US2/US3
- **User Story 5 (P5)**: Can start after Foundational (Phase 2) - May integrate with US1/US2/US3/US4
- **User Story 6 (P6)**: Can start after Foundational (Phase 2) - May integrate with all previous stories

### Within Each User Story

- Models before services
- Services before endpoints
- Core implementation before integration
- Story complete before moving to next priority

### Parallel Opportunities

- All Setup tasks marked [P] can run in parallel
- All Foundational tasks marked [P] can run in parallel (within Phase 2)
- Once Foundational phase completes, all user stories can start in parallel (if team capacity allows)
- All tests for a user story marked [P] can run in parallel
- Models within a story marked [P] can run in parallel
- Different user stories can be worked on in parallel by different team members

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- Each user story should be independently completable and testable
- Verify tests fail before implementing
- Commit after each task or logical group
- Stop at any checkpoint to validate story independently
- Avoid: vague tasks, same file conflicts, cross-story dependencies that break independence
