<!-- Sync Impact Report: Version change: 1.0.0 → 1.1.0 (MINOR: 5 new principles added: VI. Code Quality Enforced by Tooling, VII. Structure and Naming Conventions, VIII. Testing, IX. Simplicity, X. Spec-Driven Workflow)
- Modified principles: Original template had 5 principles (I-V); updated constitution has 10 principles (I-X). Principles I-V carried forward with updated wording; Principles VI-X are new additions.
- Added sections: VI. Code Quality Enforced by Tooling, VII. Structure and Naming Conventions, VIII. Testing, IX. Simplicity, X. Spec-Driven Workflow
- Removed sections: None
- Templates requiring updates:
  ✅ .specify/templates/plan-template.md - Constitution Check section aligned (references constitution file generically)
  ✅ .specify/templates/spec-template.md - Scope/requirements aligned (testing discipline reflected in acceptance criteria)
  ✅ .specify/templates/tasks-template.md - Task categorization updated for new principle-driven task types (observability, versioning, testing discipline)
  ⚠ .specify/templates/constitution-template.md - Template itself updated; future congnatiosn should use this updated template
  ⚠ README.md - Provider references updated from Anthropic/Claude to OpenRouter (API key env var, LLM provider)
- Follow-up TODOs: None (all placeholders resolved)

-- >

# Rate My CV Constitution
<!-- Spec Constitution for the "Rate My CV" web application -->

## Core Principles

### I. Type Safety
TypeScript strict mode is enforced across the entire codebase; `any` is prohibited without a justifying comment explaining the trade-off. Zod schemas are the single source of truth for LLM output, API boundaries, and the CV data model, and no validation layer bypasses them.

### II. Structured AI Output
Every LLM call returns output that is schema-validated; free-text parsing of LLM responses is strictly forbidden. All AI-generated data must pass Zod validation before it is used anywhere in the application.

### III. Secrets and Credentials
User keys and secrets remain server-side and are never logged, printed, or exposed to the client under any circumstances. Environment variable access is restricted, and any secret reference in code triggers a CI fail.

### IV. Privacy
CV and job description content is classified as PII; the system collects only what is strictly necessary for ATS analysis, never logs raw content, and provides a mechanism for complete user-initiated deletion.

### V. Reproducible AI Behavior
Prompts and scoring rubrics are versioned in dedicated modules; every AI result record includes the model name and rubric version that generated it. Changes to prompts or rubrics produce new version identifiers.

### VI. Code Quality Enforced by Tooling
A linter and formatter are mandatory, configured in the repo, and run in CI and as a pre-commit hook. Lint and type errors must be zero—warnings must not accumulate. Disabling a rule requires an inline comment explaining why; blanket file-level disables are forbidden. Naming and structure rules from Principle VII must be enforced by lint rules wherever tooling allows.

### VII. Structure and Naming Conventions
UI splits into `src/components/` (reusable, presentational) and `src/containers/` (page-level, data-aware). Every component or container lives in a directory named identically to its entry file (e.g., `src/containers/Home/Home.tsx`, `src/components/DatePicker/DatePicker.tsx`). `index.ts`/`.tsx` files and barrel re-exports are forbidden—imports must use the real file path. React `.tsx` files and their directories use PascalCase; all other files (utilities, hooks, schemas, server functions, services, config) use camelCase. Files belonging to one component (tests, styles, local types) live in its directory and share its name (e.g., `DatePicker.test.tsx`). TanStack Start route files, including API routes, follow the router's own naming rules and are exempt from camelCase, but they must stay thin—wiring up the route and delegating to containers or server functions. Business logic MUST NOT live in route files. Generated files and tool config files are exempt from naming rules and MUST NOT be edited by hand.

### VIII. Testing
Critical logic and server functions are tested with the LLM and auth mocked; no feature ships without tests for its acceptance criteria. Every new feature must have test coverage that verifies the acceptance criteria, and tests must pass before a feature is considered complete.

### IX. Simplicity
The smallest viable solution is always preferred; implementation follows vertical slices that end-to-end a single user journey. Every new dependency must be justified with a clear benefit that outweighs the long-term maintenance cost.

### X. Spec-Driven Workflow
No implementation begins without an approved spec, plan, and tasks. Open technical decisions are resolved and recorded in the plan before work proceeds. The spec, plan, and task files live in `/specs/` and are versioned alongside the codebase.

## Governance
Amendments require a documented rationale and a semantic version bump. The constitution is the source of truth for all principles listed above. Every plan must pass a constitution check before implementation. Complexity and scope changes must be justified against the principles.

**Version**: 1.1.0 | **Ratified**: 2026-12-15 | **Last Amended**: 2026-12-15