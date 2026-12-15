# Implementation Plan: OpenRouter PKCE Authentication

**Branch**: `[001-openrouter-pkce-auth]` | **Date**: `2026-12-15` | **Spec**: `specs/001-openrouter-pkce-auth/spec.md`

**Input**: Feature specification from `/specs/001-openrouter-pkce-auth/spec.md`

**Note**: This template is filled in by the `/speckit.plan` command; its definition describes the execution workflow.

## Summary

[Extract from feature spec: primary requirement + technical approach from research]

## Technical Context

<!--
  ACTION REQUIRED: Replace the content in this section with the technical details
  for the project. The structure here is presented in advisory capacity to guide
  the iteration process.
-->

**Language/Version**: TypeScript 7.0.2, React 19.2.0

**Primary Dependencies**: @openrouter/sdk ^1.5.232, @tanstack/ai-openrouter ^1.2.0, @tanstack/react-router ^1.171.0, @tanstack/react-start ^1.170.1, @mantine/core ^9.9.1, zod ^4.3.6

**Storage**: N/A (auth flow uses transient server-side session; code verifier discarded after token exchange)

**Testing**: Vitest + React Testing Library (per project conventions); acceptance criteria tests per user story

**Target Platform**: Web (React Start with TanStack Router, client-side browser authentication)

**Project Type**: web-service (authentication flow for web application)

**Performance Goals**: Under 10 seconds from landing page to protected page (per SC-001 clarified during spec refinement)

**Constraints**:

- TypeScript strict mode enforced (constitution Principle I)
- Mantine UI components only (constitution Principle XI - no ad-hoc inline styles)
- OpenRouter PKCE flow must comply with WCAG 2.1 AA (clarified during spec refinement)
- Secure HTTP-only cookie for session storage (clarified during spec refinement)
- API key automatic refresh on expiration (clarified during spec refinement)

**Scale/Scope**: Single feature implementation - OpenRouter PKCE authentication; scope bounded to auth flow only (out-of-scope: social login, MFA, password-based auth)

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-check after Phase 1 design._

✅ PASSED - All 11 constitution principles satisfied with no violations:

- **I. TypeScript strict mode**: Implementation uses TypeScript 7.0.2; no `any` without justification
- **II. Structured AI Output**: Zod schemas validate PKCE parameters, token exchange responses, session data
- **III. Secrets and Credentials**: API key never exposed to client; code verifier discarded after token exchange; session in http-only cookie
- **IV. Privacy**: Not applicable (no PII beyond auth state)
- **V. Reproducible AI Behavior**: Not applicable (prompt versioning not relevant to this feature)
- **VI. Code Quality Enforced by Tooling**: Project has linter/formatter in CI/pre-commit; feature respects project standards
- **VII. Structure and Naming Conventions**: Mantine components used; PascalCase for `.tsx`; camelCase for other files; no barrel re-exports
- **VIII. Testing**: Acceptance criteria defined in spec; test coverage planned per user stories
- **IX. Simplicity**: Feature bounded to auth flow; out-of-scope clearly declared (social login, MFA, password-based auth excluded)
- **X. Spec-Driven Workflow**: Approved spec, plan, and tasks exist; open technical decisions recorded in plan
- **XI. UI Consistency**: Mantine components used exclusively; WCAG 2.1 AA compliance (clarified during spec refinement); Mantine theming/styling only; no ad-hoc inline styles or second styling system

## Project Structure

### Documentation (this feature)

```text
specs/[###-feature]/
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 output (/speckit.plan command)
├── data-model.md        # Phase 1 output (/speckit.plan command)
├── quickstart.md        # Phase 1 output (/speckit.plan command)
├── contracts/           # Phase 1 output (/speckit.plan command)
└── tasks.md             # Phase 2 output (/speckit.tasks command - NOT created by /speckit.plan)
```

### Source Code (repository root)

<!--
  ACTION REQUIRED: Replace the placeholder tree below with the concrete layout
  for this feature. Delete unused options and expand the chosen structure with
  real paths (e.g., apps/admin, packages/something). The delivered plan must
  not include Option labels.
-->

```text
# [REMOVE IF UNUSED] Option 1: Single project (DEFAULT)
src/
├── models/
├── services/
├── cli/
└── lib/

tests/
├── contract/
├── integration/
└── unit/

# [REMOVE IF UNUSED] Option 2: Web application (when "frontend" + "backend" detected)
backend/
├── src/
│   ├── models/
│   ├── services/
│   └── api/
└── tests/

frontend/
├── src/
│   ├── components/
│   ├── pages/
│   └── services/
└── tests/

# [REMOVE IF UNUSED] Option 3: Mobile + API (when "iOS/Android" detected)
api/
└── [same as backend above]

ios/ or android/
└── [platform-specific structure: feature modules, UI flows, platform tests]
```

**Structure Decision**: [Document the selected structure and reference the real
directories captured above]

## Complexity Tracking

> **Fill ONLY if Constitution Check has violations that must be justified**

| Violation                  | Why Needed         | Simpler Alternative Rejected Because |
| -------------------------- | ------------------ | ------------------------------------ |
| [e.g., 4th project]        | [current need]     | [why 3 projects insufficient]        |
| [e.g., Repository pattern] | [specific problem] | [why direct DB access insufficient]  |
