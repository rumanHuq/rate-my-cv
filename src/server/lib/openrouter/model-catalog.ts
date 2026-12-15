import { getOpenRouterClient } from "#server/lib/openrouter/client.ts";

/**
 * Raw catalogue entry as needed by the catalogue service. Pricing and
 * modality details stay server-side; clients only ever see ModelOption DTOs.
 */
export interface RawModelCatalogEntry {
  id: string;
  name: string;
  contextLength: number | null;
  /** Provider-reported maximum output capacity; null when unreported. Server-side only (FR-033). */
  maxCompletionTokens: number | null;
  pricing: { prompt: string; completion: string };
  architecture: { inputModalities: string[]; outputModalities: string[] };
  supportedParameters: string[];
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const cacheHolder = globalThis as {
  __openRouterCatalogCache?: { entries: RawModelCatalogEntry[]; expiresAt: number };
};

/**
 * Fetch the text-output model catalogue via the SDK client, cached in memory
 * for 5 minutes (no user data in the cache). Survives hot reload via
 * globalThis, mirroring client.ts.
 */
export async function fetchModelCatalog(origin: string): Promise<RawModelCatalogEntry[]> {
  const cached = cacheHolder.__openRouterCatalogCache;
  if (cached && cached.expiresAt > Date.now()) return cached.entries;

  const client = getOpenRouterClient(origin);
  const entries: RawModelCatalogEntry[] = [];
  const pageIterator = await client.models.list({ outputModalities: "text" });
  for await (const page of pageIterator) {
    for (const model of page.result.data) {
      entries.push({
        id: model.id,
        name: model.name,
        contextLength: model.contextLength,
        maxCompletionTokens: model.topProvider.maxCompletionTokens ?? null,
        pricing: { prompt: model.pricing.prompt, completion: model.pricing.completion },
        architecture: {
          inputModalities: [...model.architecture.inputModalities],
          outputModalities: [...model.architecture.outputModalities],
        },
        supportedParameters: [...model.supportedParameters],
      });
    }
  }

  cacheHolder.__openRouterCatalogCache = { entries, expiresAt: Date.now() + CACHE_TTL_MS };
  return entries;
}

export function clearModelCatalogCacheForTests(): void {
  delete cacheHolder.__openRouterCatalogCache;
}
