# Contract: Authentication Session Cookie

## Purpose

Defines the secure HTTP-only cookie used to store the authentication state and session identity.

## Cookie Configuration

| Attribute  | Value                                     | Description                                                                                     |
| ---------- | ----------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `name`     | `session` (or per project convention)     | Cookie name                                                                                     |
| `value`    | Opaque session identifier (random string) | Maps to the server-side session record                                                          |
| `httpOnly` | `true`                                    | Prevents client-side JavaScript access (constitution Principle III: secrets remain server-side) |
| `secure`   | `true`                                    | Only sent over HTTPS (constitution Principle III: secrets never exposed to client)              |
| `sameSite` | `Strict`                                  | Prevents CSRF via cross-site requests (constitution Principle XI: UI consistency and security)  |
| `path`     | `/`                                       | Available across the entire application                                                         |
| `maxAge`   | Derived at sign-in (003)                  | Seconds until provider-reported key expiry, else 400-day container bound; cleared on sign-out/forced logout |
| `domain`   | (None, or app domain)                     | If set, matches the application domain                                                          |

## Lifecycle

### Set on Authentication

- Cookie is set when a user successfully completes the OpenRouter PKCE flow (FR-005)
- Cookie value = server-generated session identifier
- HttpOnly, Secure, SameSite=Strict flags are set

### Read by Application

- Front-end checks for cookie presence to determine authentication state (FR-001)
- TanStack Start route files (exempt from camelCase naming rules) check for cookie and wire up the route, delegating to containers or server functions (constitution Principle VII)
- Business logic MUST NOT live in route files (constitution Principle VII)

### Clear on Sign Out

- On sign out initiation: stored credential/session is fully removed from server/client (FR-008)
- Cookie is deleted by setting `maxAge=0` or `expires=Past`
- User is redirected to the landing page

### Preserved on Page Refresh

- User's session is preserved; the refresh does not log the user out (User Story 6 edge case)
- Cookie persists across page refreshes within the session timeout

## Security Constraints (from Constitution)

- Constitution Principle III: User keys and secrets remain server-side and are never logged, printed, or exposed to the client under any circumstances.
- Environment variable access is restricted, and any secret reference in code triggers a CI fail.
- Constitution Principle I: TypeScript strict mode enforced; `any` prohibited without justifying comment.
- The session identifier value does not itself constitute a "secret" in the constitution sense (it's a reference, not a key), but the associated API key must remain server-side.

## Example Set-Cookie Header

```
Set-Cookie: session=ghx7k3b9q2; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=86400
```
