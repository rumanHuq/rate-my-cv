# Contract: OpenRouter Token Exchange Response

## Purpose

Defines the response from exchanging the authorization code + code verifier for the user's OpenRouter API key.

## Request Method

`POST https://openrouter.ai/api/auth/token`

## Request Body

| Parameter       | Type   | Required | Description                                                              |
| --------------- | ------ | -------- | ------------------------------------------------------------------------ |
| `grant_type`    | string | Yes      | Must be "authorization_code"                                             |
| `code`          | string | Yes      | Authorization code received from the redirect callback                   |
| `code_verifier` | string | Yes      | PKCE code verifier, same value used in the initial authorization request |

## Response Parameters

| Parameter       | Type    | Description                                                        |
| --------------- | ------- | ------------------------------------------------------------------ |
| `api_key`       | string  | The OpenRouter API key for authenticating API requests             |
| `expires_in`    | integer | Seconds until the API key expires (if applicable)                  |
| `token_type`    | string  | Token type (typically "Bearer")                                    |
| `refresh_token` | string  | (Optional) Refresh token for obtaining a new API key, if supported |

## Validation Rules

1. `code` must match the authorization code received in the callback query parameter
2. `code_verifier` must match the original code verifier generated for this PKCE flow (FR-004: discarded after successful exchange)
3. The combination of `code` + `code_verifier` must be valid and not expired
4. Successful exchange establishes an authenticated session (FR-005)

## Security Requirements

- `code_verifier` MUST be discarded immediately after the successful token exchange (FR-004)
- The response `api_key` MUST NOT be logged, printed, or exposed in any client-visible error messages (FR-007)
- `api_key` must be stored server-side only; never committed to client-side code or local storage
- If the exchange fails, the user is redirected to the landing page with an error state (Edge Case: callback with missing/invalid/expired code)

## Error Response Codes

| Status Code | Error Condition                                                       |
| ----------- | --------------------------------------------------------------------- |
| 400         | Invalid authorization code, mismatched code verifier, or expired code |
| 401         | Invalid client credentials                                            |
| 500         | Server-side error during token exchange                               |

## Example Successful Response

```json
{
  "api_key": "sk-or-...",
  "expires_in": 3600,
  "token_type": "Bearer",
  "refresh_token": "rsh-or-..."
}
```
