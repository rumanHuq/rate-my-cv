<!-- Sync Impact Report: Version change: 2.1.1 → 2.2.0 (MINOR: new principle XIII)
- Modified principles: None renamed or redefined
- Added sections: XIII. Trunk-Based Development (branching, scope slicing,
  commits/merges, quality gates, feature flags, releases from main tags)
- Removed sections: None
- Prior changes (retained): 2.1.1 VII naming clarification; 2.1.0 zone naming
  split; 2.0.0 VII redefined as zone architecture (Articles I–VIII);
  server-state decision resolved (Query/loaders own server data;
  client/store holds client-originated state)
- Templates requiring updates:
  ✅ .specify/templates/plan-template.md - Constitution Check prompt added
    (XIII: short-lived branch; named flag default-off + removal task)
  ✅ .specify/templates/spec-template.md - checked; stories already MUST be
    independently testable/deployable, aligned with XIII scope slicing
  ✅ .specify/templates/tasks-template.md - Polish phase flag-removal task
    type added; commit-after-task note already present, aligned
  ✅ .specify/templates/constitution-template.md - generic template, no change
  ✅ README.md - no branching/trunk references; verified, no change
  ✅ .specify/templates/commands/ - directory does not exist; none to update
- Follow-up TODOs (code migration chores per Article VIII.1, not this change):
  ⚠ Move src/{components,containers,services,schemas,serverFunctions} into
    src/client|server|shared zones; rename per Article VII zone conventions
    (client camelCase / Components+Containers PascalCase; server + shared kebab-case)
  ⚠ Add #client/#server/#shared aliases (package.json imports + tsconfig paths)
  ⚠ Encode Article I in dependency-cruiser (or equivalent) + CI; oxlint has no
    boundaries plugin
  ⚠ Create AGENTS.md/CLAUDE.md agent context file when Article VIII next amended
  ⚠ Pick feature-flag mechanism when first flagged feature lands (XIII);
    no speculative flag infrastructure before then (Principle IX)
-->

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

### VII. Project Structure & Code Organization

The codebase MUST follow the zone architecture below. Keywords MUST / MUST NOT /
SHOULD are used in the RFC 2119 sense. Generated files (e.g., route tree,
Paraglide output) and tool config files are exempt from naming rules and MUST
NOT be edited by hand.

#### Article I — The Dependency Rule

The codebase is divided into three zones under `src/`. Imports flow one way:

```text
client ──────►  shared  ◄────── server
```

1. `shared/` MUST NOT import from `client/` or `server/`.
2. `client/` MUST NOT import runtime code from `server/`. Type-only imports
   are also forbidden; use `shared/contracts` instead.
3. `server/` MUST NOT import from `client/`.
4. `shared/` MUST be platform-agnostic: no DOM, no Node APIs, no React, no
   Mantine, no environment access. It is plain TypeScript that could run in a
   browser, a server, or React Native.

**Rationale:** A second platform (React Native) is plausible. If boundaries are
enforced from day one, extracting `shared/` and `server/` into packages later
is a file move, not a rewrite. Convention-only boundaries erode within weeks.

**Enforcement:** These rules MUST be encoded in lint (`dependency-cruiser`,
`eslint-plugin-boundaries`, or `no-restricted-imports`) and run in CI. A rule
that exists only in this document is a suggestion.

#### Article II — Directory Layout

```text
src/
├── routes/                  # TanStack Start file routes (framework-mandated)
├── router.tsx               # Router/bootstrap (framework-mandated)
│
├── client/                  # Everything that renders or runs in the browser
│   ├── components/          # Pure presentational components (Article III)
│   │   ├── ui/              # Generic building blocks wrapping Mantine
│   │   ├── layout/          # Shells, page frames, navigation chrome
│   │   └── <feature>/       # Feature-specific presentational components
│   ├── containers/          # State-aware components (Article III)
│   │   └── <feature>/
│   ├── store/               # Client state: slices, selectors, store config
│   ├── api/                 # Client-side callers of the server (Article V)
│   ├── hooks/               # Reusable React hooks
│   ├── theme/               # Mantine theme extension (Article IV)
│   ├── lib/                 # Client-side singletons (query client, analytics)
│   └── utils/               # Client-only pure helpers
│
├── server/                  # Everything that runs only on the server
│   ├── transports/          # Thin adapters: HTTP/server-fn entry points
│   │   ├── web/             # Endpoints serving the web client
│   │   └── mobile/          # (Reserved. Do not create until mobile exists.)
│   ├── services/            # Business logic, transport-agnostic (Article V)
│   │   └── <feature>/
│   ├── repositories/        # Data access, only if a database is involved
│   ├── middleware/          # Auth, rate limiting, request context, logging
│   ├── config/              # Validated environment/config
│   ├── lib/                 # Server-side singletons (OpenRouter, DB, Redis)
│   └── utils/               # Server-only pure helpers
│
└── shared/                  # Platform-agnostic, importable by both sides
    ├── contracts/           # Request/response schemas + DTO types (Zod)
    │   └── <feature>/
    ├── tokens/              # Design tokens as plain data (Article IV)
    ├── types/               # Domain types
    ├── constants/
    └── utils/               # Pure, dependency-free helpers

tests/                       # Cross-cutting/e2e tests only; units colocated
```

Rules:

1. There MUST NOT be a top-level `src/lib` or `src/utils`. Each zone owns its
   own, because the zone determines what code may depend on.
2. Folders are created when the first real file needs them, not in advance.
   Reserved folders (e.g., `transports/mobile/`) MUST NOT be created empty.
3. A feature name MUST be identical across `components/<feature>`,
   `containers/<feature>`, `services/<feature>`, and `contracts/<feature>` so
   a feature can be located and deleted in one pass.
4. Path aliases (`#client/*`, `#server/*`, `#shared/*`) MUST be used for
   cross-zone and cross-folder imports. Relative imports are for siblings and
   children only; `../../..` chains are forbidden.
5. Barrel files (`index.ts` re-exports) SHOULD NOT be used; they cause circular
   imports and defeat tree-shaking. Exception: `shared/contracts/<feature>/index.ts`
   as a deliberate public surface.

#### Article III — Components and Containers

Components (`client/components/`):

- MUST be pure with respect to application state: output is determined by props.
- MUST NOT import from `client/store`, `client/api`, `client/containers`, or
  the router. MUST NOT fetch data, dispatch actions, or read global state.
- MAY hold ephemeral UI-only state (open/closed, hover, input focus).
- MUST use the design system (Mantine, via theme) for all styling. Hard-coded
  colors, font sizes, and spacing are forbidden; use theme tokens.
- Communicate upward only through callback props (`onSubmit`, `onSelect`).
- MUST be testable by rendering with props alone.

Containers (`client/containers/`):

- Are the only place connecting components to state: selectors, dispatch,
  data-fetching hooks, router params.
- SHOULD contain minimal markup; select, transform, pass props down.
- MUST NOT contain business rules; those belong in `server/services` or, if
  purely client-side, in selectors.
- Each container SHOULD render one primary component.

Routes (`src/routes/`): thin — declare path, loader/guards, render a
container. No JSX layout logic, no business logic in route files.

Anti-sprawl:

- `components/ui/` holds only feature-agnostic building blocks. A component
  mentioning a domain concept belongs in `components/<feature>/`.
- A component used by exactly one container SHOULD live beside its feature,
  not in `ui/`. Promote to `ui/` on the second distinct consumer.
- One component per file; file name matches the exported component.

**Server state vs client state (resolved):** server-derived data is owned by
the data-fetching layer (TanStack Query/loaders); `client/store` holds only
client-originated state (UI preferences, drafts, wizard progress). Server data
MUST NOT be duplicated into `client/store`.

#### Article IV — Theme and Design Tokens

1. Raw design values (palette, fonts, spacing, radii) live in `shared/tokens/`
   as plain TypeScript data with no library imports.
2. `client/theme/` consumes tokens to build the Mantine theme (`createTheme`).
   Component overrides live in `client/theme/components/`.
3. Components MUST NOT reference token files directly; they use Mantine theme
   access (`theme.colors`, style props, CSS variables).
4. Font loading is a client concern (`client/theme/fonts`); font names are tokens.
5. Color palettes MUST define a full shade scale (Mantine's 10 shades) and be
   checked for contrast in both light and dark color schemes.

**Rationale:** Mantine does not run on React Native. Plain-data tokens let a
future mobile app reuse brand values without inheriting a web-only library.

#### Article V — Server Architecture (Backend-for-Frontend)

```text
transport (web | mobile)  →  service  →  repository / lib
   thin adapter               business      data & external clients
```

Transports (`server/transports/<platform>/`):

- Parse/validate input using schemas from `shared/contracts`.
- Authenticate/authorize through `server/middleware`.
- Call exactly one service method, then shape the platform response contract.
- MUST NOT contain business logic, call `lib/` clients directly, or query data.
- Platform differences (auth scheme, payload shape, pagination) live here only.

Services (`server/services/<feature>/`):

- Contain all business logic. MUST be transport-agnostic: no `Request`,
  `Response`, cookies, or headers in service signatures; pass plain typed
  arguments including an explicit auth context object.
- Obtain external clients only through `server/lib/`.
- MUST be unit-testable without HTTP.

Server functions vs HTTP endpoints:

- TanStack Start server functions are RPC bound to the web client. They are
  NOT a public API and MUST NOT be treated as one. Web-only use is permitted,
  as thin adapters calling a service.
- Anything a non-web client will consume MUST be a versioned HTTP endpoint
  (e.g., `/api/mobile/v1/...`) with a contract in `shared/contracts`.

Contracts (`shared/contracts/<feature>/`):

- Every client/server request and response has a schema; types are inferred
  from schemas, never hand-duplicated.
- Per-platform shapes where they differ (`web.ts`, `mobile.ts`); shared domain
  types go in `shared/types`. Breaking a published mobile contract requires a
  new version path.

Client API layer (`client/api/`): the only place the client talks to the
server. Components/containers never call `fetch` directly; typed via
`shared/contracts`.

Platform timing: `transports/mobile/` is created when the first mobile
requirement exists. Until then, building it is speculative and forbidden.

**Rationale:** BFF layers rot when each platform endpoint grows its own copy
of business logic. "Transports are thin, services are shared" is the single
most important protection against that.

#### Article VI — `lib/` and `utils/`

`lib/` (per zone): construction/configuration of external things (OpenRouter
client, Redis, DB, query client). Feature code imports the ready instance; it
MUST NOT instantiate these itself. One primary instance/factory per file;
config read from `server/config`, never `process.env` inline. Singletons MUST
be safe under hot reload/serverless re-initialization (module-level cache).
Rationale: one place to configure, one place to mock.

`utils/` (per zone): small, pure, stateless helpers. No I/O, no module-level
state, no clients. Name by behavior (`is-secure-request.ts` server,
`isSecureRequest.ts` client) or group by domain (`url.ts`, `date.ts`); never
`helpers.ts`, `misc.ts`, or `common.ts`.
A single-call-site helper SHOULD stay inline until a second use or it is
non-obvious. Utils MUST have unit tests.

#### Article VII — Naming and Files

File naming follows the zone. Components/Containers filenames are the sole
exception on the client.

| Kind                                                                                | Convention                                                                                                                              |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Client components (`client/components/**`)                                          | `PascalCase.tsx`, matching export name; directory identical to file (e.g., `ConnectWithOpenRouter/ConnectWithOpenRouter.tsx`)           |
| Client containers (`client/containers/**`)                                          | `PascalCase.tsx`, matching export name; directory identical to file (e.g., `Landing/Landing.tsx`)                                       |
| Client non-component modules (hooks, store, api, lib, utils, theme)                 | `camelCase.ts` (hooks: `useThing.ts`)                                                                                                   |
| Server modules (transports, services, repositories, middleware, config, lib, utils) | `kebab-case.ts`                                                                                                                         |
| Shared modules                                                                      | `kebab-case.ts`                                                                                                                         |
| Schemas                                                                             | `<zone-base-name>.schema.ts` (client: `authState.schema.ts`; server/shared: `auth-state.schema.ts`); inferred types exported as `Thing` |
| Tests                                                                               | Colocated: `<source-base>.test.ts(x)` beside the source, base follows source naming                                                     |
| Env/config                                                                          | Validated once in `server/config`; typed; fail fast at boot                                                                             |

**Secrets:** server env vars MUST NOT be reachable from `client/` or `shared/`.
Only explicitly public variables may be read by the client, and only through a
single `client/lib/env` module.

TanStack Start route files follow the router's own naming rules and are exempt
from the conventions above, but MUST stay thin per Article III.

#### Article VIII — Change Management

1. Structural refactors with no behavior change are chores, not features: no
   spec/plan/tasks required; green tests and a `refactor:` commit, with file
   moves separated from logic edits.
2. Amending this article requires updating the agent context file
   (`CLAUDE.md`/`AGENTS.md`) in the same change.
3. New top-level folders under `src/` or new zones require a constitution
   amendment.
4. Any exception to Article I requires an inline comment explaining why and a
   linked issue to remove it. There is no silent exception.

Open decisions (adopted defaults): (1) data-fetcher owns server data, store
owns client state; (2) single package now, split `shared/`/`server/` only
when mobile starts; (3) type-sliced `client/`, reconsider if `components/`
exceeds ~30 top-level folders; (4) repositories layer only if a database
exists, otherwise services call `lib/` directly; (5) per-platform auth
(cookie session web, bearer mobile) decided before first mobile endpoint.

### VIII. Testing

Critical logic and server functions are tested with the LLM and auth mocked; no feature ships without tests for its acceptance criteria. Every new feature must have test coverage that verifies the acceptance criteria, and tests must pass before a feature is considered complete.

### IX. Simplicity

The smallest viable solution is always preferred; implementation follows vertical slices that end-to-end a single user journey. Every new dependency must be justified with a clear benefit that outweighs the long-term maintenance cost.

### X. Spec-Driven Workflow

No implementation begins without an approved spec, plan, and tasks. Open technical decisions are resolved and recorded in the plan before work proceeds. The spec, plan, and task files live in `/specs/` and are versioned alongside the codebase.

### XI. UI Consistency

UI MUST be built from Mantine components wherever an equivalent exists. Custom components are created only when Mantine has no suitable one, and the reason is noted in the plan. Styling MUST use Mantine's own theming and styling mechanism. Ad-hoc inline styles and a second styling system MUST NOT be introduced without a recorded justification. **Accessibility provided by Mantine MUST NOT be bypassed or overridden.**

### XII. Tooling & Runtime

Node.js 26 is the required runtime. No other Node version may be referenced in any document, config, or CI. npm (the version bundled with Node 26) is the only package manager; pnpm, yarn and bun MUST NOT be used or mentioned in any commands, docs, scripts, or CI. All install and run commands in docs use npm (`npm ci`, `npm install`, `npm run <script>`). The project must declare `"engines": {"node": ">=26"}` in `package.json` and commit `package-lock.json` to version control.

### XIII. Trunk-Based Development

`main` is the trunk and the single source of truth. It MUST always be in a
releasable state.

**Branching**

- Feature branches created by `/speckit.specify` (e.g. `001-user-dashboard`)
  MUST be short-lived: hours or a day or two, never weeks.
- Branch from `main`; SHOULD merge back to `main` at least once per day
  where possible; rebase on `main` frequently to avoid drift.
- Long-lived branches MUST NOT exist: no `develop`, no release branches,
  no per-feature integration branches.
- Branches MUST be deleted immediately after merging.

**Scope of Work**

- Specs, plans, and tasks MUST be sliced into small, independently
  mergeable increments. A feature that cannot ship in a day or two MUST be
  split into multiple specs.
- Each task in `tasks.md` MUST leave `main` in a working state when merged.
- Incomplete user-facing work MUST be hidden behind a feature flag, not
  held on a branch.

**Commits and Merges**

- Commit small and often, at least after each completed task.
- Squash or fast-forward merges SHOULD be preferred to keep trunk history
  linear.
- Direct commits to `main` MUST NOT happen except for trivial fixes
  (typos, docs). All other changes MUST go through a short-lived branch
  and a pull request.
- Pull requests MUST be small, reviewed quickly, and merged the same day.

**Quality Gates**

- CI MUST pass on every PR before merge. A broken `main` is the team's
  top priority to fix.
- New code MUST include tests that run in CI. Failing or skipped tests
  MUST NOT be merged.
- Spec artifacts (`spec.md`, `plan.md`, `tasks.md`) MUST be merged to
  `main` together with the code they describe.

**Feature Flags**

- Unfinished or risky features MUST be merged behind flags that default
  to off.
- Each flag MUST be named in the plan, and the plan MUST include a task to
  remove the flag once the feature is fully released.

**Releases**

- Releases MUST be cut from `main` by tagging a commit. No release
  branches.
- Fixes MUST be made on `main` and deployed forward (roll-forward over
  rollback where possible).

**Rationale:** Small, frequent integration reduces merge conflicts, keeps
feedback fast, and keeps the codebase continuously deployable.

## Governance

Amendments require a documented rationale and a semantic version bump:
MAJOR for backward-incompatible governance/principle removals or
redefinitions, MINOR for new principles/sections or materially expanded
guidance, PATCH for clarifications and non-semantic refinements. The
constitution is the source of truth for all principles listed above.
Every plan must pass a constitution check (including Principle XIII)
before implementation, and spec artifacts are merged with the code they
describe. Complexity and scope changes must be justified against the
principles.

**Version**: 2.2.0 | **Ratified**: 2026-12-15 | **Last Amended**: 2026-12-16
