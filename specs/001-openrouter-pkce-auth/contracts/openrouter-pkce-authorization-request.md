# Contract: OpenRouter PKCE Authorization Request

## Purpose

Defines the PKCE authorization request sent to OpenRouter's OAuth authorization endpoint when the user clicks "Connect with OpenRouter".

## Request URL

`GET https://openrouter.ai/api/auth/authorize`

## Query Parameters

| Parameter               | Type   | Required | Description                                                                                                                            |
| ----------------------- | ------ | -------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `response_type`         | string | Yes      | Must be "code" for authorization code flow                                                                                             |
| `client_id`             | string | Yes      | OpenRouter application client ID (configured in developer dashboard)                                                                   |
| `redirect_uri`          | string | Yes      | Must exactly match one of the redirect URIs configured in the OpenRouter dashboard. Absolute path format (e.g., `/api/auth/callback`). |
| `code_challenge`        | string | Yes      | S256 hash of the code verifier, base64url-encoded (43 characters)                                                                      |
| `code_challenge_method` | string | Yes      | Must be "S256"                                                                                                                         |
| `state`                 | string | Yes      | Opaque CSRF protection token; generated per flow, validated on callback                                                                |

## Validation Rules

1. `redirect_uri` must exactly match a registered redirect URI in the OpenRouter developer dashboard
2. `code_challenge_method` must be "S256" (S256 is the only supported method per this implementation)
3. `state` must be a high-entropy random string; validated against callback query parameter to prevent CSRF
4. All parameter values must be properly URL-encoded

## Security Requirements

- `state` parameter must be generated cryptographically securely (e.g., `crypto.randomUUID()` or `crypto.getRandomBytes(32).toString('base64url')`)
- `code_challenge` must be computed as: `S256(SHA-256(codeVerifier))` base64url-encoded
- `redirect_uri` must use the same scheme/host/port as the app (or as registered in OpenRouter dashboard)
- `client_id` must correspond to a valid OpenRouter application

## Example Request

```
GET https://openrouter.ai/api/auth/authorize?
response_type=code &
client_id=your-client-id &
redirect_uri=/api/auth/callback &
code_challenge=example-challenge &
code_challenge_method=S256 &
state=example-state
```
