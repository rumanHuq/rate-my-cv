import { OpenRouter } from "@openrouter/sdk";
import { currentKeyInfoSchema, type CurrentKeyInfo } from "#shared/contracts/auth/index.ts";
import { getServerConfig } from "#server/config/server-config.ts";

/**
 * Current-key metadata via a per-call keyed SDK client (Article VI; mirrors
 * text-adapter.ts). The user's key is used for this one call and never
 * stored, cached, or logged here. Only the credential expiry instant is
 * retained; every other key-info field is discarded (003 research §1).
 */
export type KeyInfoOutcome =
  | { status: "ok"; info: CurrentKeyInfo }
  | { status: "auth_error" }
  | { status: "unavailable" };

export interface KeyInfoDeps {
  /** Test seam returning the SDK-shaped current-key data for a key. */
  getKeyData?: (input: { origin: string; apiKey: string }) => Promise<{
    expiresAt?: Date | string | null;
  }>;
}

async function defaultGetKeyData(input: { origin: string; apiKey: string }) {
  const client = new OpenRouter({
    apiKey: input.apiKey,
    httpReferer: input.origin,
    appTitle: getServerConfig().openRouterAppTitle,
  });
  const res = await client.apiKeys.getCurrentKeyMetadata();
  return res.data;
}

/**
 * The SDK error classes are not exported from the package root in the pinned
 * version, so auth classification is structural: HTTP 401 surfaces as an
 * `UnauthorizedResponseError` (name) / statusCode 401 (OpenRouterError base).
 */
function isAuthError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const record = err as { name?: unknown; statusCode?: unknown };
  return record.statusCode === 401 || record.name === "UnauthorizedResponseError";
}

function toIsoExpiresAt(value: Date | string | null | undefined): string | null {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" && value.length > 0) return value;
  return null;
}

export async function fetchCurrentKeyInfo(
  input: { origin: string; apiKey: string },
  deps: KeyInfoDeps = {},
): Promise<KeyInfoOutcome> {
  try {
    const data = await (deps.getKeyData ?? defaultGetKeyData)(input);
    const info = currentKeyInfoSchema.parse({ expiresAt: toIsoExpiresAt(data.expiresAt) });
    return { status: "ok", info };
  } catch (err) {
    return isAuthError(err) ? { status: "auth_error" } : { status: "unavailable" };
  }
}
