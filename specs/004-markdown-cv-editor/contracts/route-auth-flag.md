# Contract: `/cv-editor` Route, Auth Guard, Feature Flag

Spec: FR-001, FR-002, FR-030–032 · Research §1, §14 · Constitution XIII

## Route

- Path: `/cv-editor`, file route `src/routes/cv-editor.tsx` (thin:
  guard + flag check + container delegation, mirroring `src/routes/app.tsx`).
- Loader returns `authState` (incl. new `partitionId`, research §1);
  container receives `{ partitionId }` only — never raw session data.

## Outcomes (evaluated in this order)

| # | Condition | Outcome |
|---|---|---|
| 1 | Feature flag `cvEditorEnabled === false` | Redirect to `/app` (existing protected page). No editor chrome rendered. |
| 2 | Unauthenticated / expired session | Redirect to `/` with `returnTo=/cv-editor` (+ `auth_error=session_expired` when expired), identical to `/app` guard behaviour. After sign-in the user returns to `/cv-editor`. |
| 3 | Authenticated + flag on | Editor renders. Stored envelope for this `partitionId` unchanged by the guard; SSR markup contains no resume content (FR-002). |

## Flag

- `src/client/lib/featureFlags.ts` exports named const `cvEditorEnabled`,
  initially `false`; final delivery slice sets `true`.
- Removal task (Constitution XIII): after release, delete the flag module
  and the route check — recorded in `tasks.md` at tasks phase.
- Tests mock the module (`vi.mock`) to exercise both states (SC-010).
