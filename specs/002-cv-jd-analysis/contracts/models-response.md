# Contract: Model List

`GET /api/models` — thin route → `transports/web/model-list` → catalogue service.

## Request

| Param              | Values                            | Notes                                                                  |
| ------------------ | --------------------------------- | ---------------------------------------------------------------------- |
| `includeNonStrict` | `true \| false` (default `false`) | When false, only strict structured-output models are returned (FR-002) |

Authentication: valid session required (FR-029). No key material is ever
returned.

## Response 200

```json
{
  "models": [
    {
      "id": "provider/example-model:free",
      "label": "Example Model",
      "contextLength": 131072,
      "capabilityTier": "structured"
    }
  ],
  "defaultModelId": "provider/example-model:free"
}
```

Schema: `modelListResponseSchema` in
`src/shared/contracts/cv-analysis/analysis.schema.ts`.

Rules:

- Only free (zero prompt/completion pricing), text-in/text-out models with
  `contextLength ≥ 32,000` appear (FR-001, SC-002).
- `capabilityTier`: `structured` = strict structured outputs supported;
  `json-mode` = response-format fallback only. Models with no
  structured-output support are excluded from the response entirely and are
  never selectable (clarified FR-002). Default response contains `structured`
  only; `includeNonStrict=true` also includes `json-mode`.
- `defaultModelId` is deterministic (clarified FR-003): among models
  selectable under FR-002 in the current list context, the one with the
  largest reported maximum output capacity first (models with no reported
  capacity rank below any with a reported capacity), then context length
  descending, then model id ascending. If the client's selected model is
  absent from a refreshed list, the client adopts `defaultModelId` and
  notifies the user (FR-003).
- Catalogue is fetched server-side and cached 5 minutes; clients never see
  pricing/modalities/parameter details.

## Errors

| Status | Body                                                                                                                        | Meaning                                                        |
| ------ | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| 401    | `{ "error": "unauthenticated", "message": "Please sign in to continue." }`                                                  | No valid session; client redirects to sign-in                  |
| 401    | `{ "error": "session_expired", "message": "Your session has ended. Please sign in with OpenRouter again." }`                 | Credential auth-rejected by OpenRouter (003 FR-010); session cookie cleared, client lands with expiry notice |
| 502    | `{ "error": "catalog_unavailable", "message": "We couldn't load the model list right now. Please try again in a moment." }` | Upstream catalogue fetch failed; retry offered, no run started |

Bodies carry the exact exemplar `message` for the code (clarified error
wording standard); changing one requires updating this contract.
