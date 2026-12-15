import type { RawModelCatalogEntry } from "#server/lib/openrouter/model-catalog.ts";
import {
  modelOptionSchema,
  modelListResponseSchema,
} from "#shared/contracts/cv-analysis/analysis.schema.ts";
import type {
  ModelListResponse,
  ModelOption,
} from "#shared/contracts/cv-analysis/analysis.schema.ts";

/**
 * Catalogue eligibility and tiering (FR-001–FR-003). Models with no
 * structured-output support are excluded entirely — never returned, never
 * selectable (clarified FR-002/SC-002).
 */
export const MIN_CONTEXT_LENGTH = 32_000;

function isFree(entry: RawModelCatalogEntry): boolean {
  return entry.pricing.prompt === "0" && entry.pricing.completion === "0";
}

function isTextInOut(entry: RawModelCatalogEntry): boolean {
  return (
    entry.architecture.inputModalities.includes("text") &&
    entry.architecture.outputModalities.includes("text")
  );
}

export function toModelOption(entry: RawModelCatalogEntry): ModelOption | null {
  if (!isFree(entry) || !isTextInOut(entry)) return null;
  if (entry.contextLength === null || entry.contextLength < MIN_CONTEXT_LENGTH) return null;

  const params = entry.supportedParameters;
  const capabilityTier = params.includes("structured_outputs")
    ? "structured"
    : params.includes("response_format")
      ? "json-mode"
      : null;
  if (!capabilityTier) return null;

  return modelOptionSchema.parse({
    id: entry.id,
    label: entry.name,
    contextLength: entry.contextLength,
    capabilityTier,
  });
}

/** Display order: context length descending, then model id ascending. */
function sortOptions(options: ModelOption[]): ModelOption[] {
  return [...options].sort(
    (a, b) => b.contextLength - a.contextLength || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

interface RankedModelOption {
  model: ModelOption;
  /** Server-side only; never part of the client ModelOption DTO (FR-033). */
  maxCompletionTokens: number | null;
}

function toRankedModelOption(entry: RawModelCatalogEntry): RankedModelOption | null {
  const model = toModelOption(entry);
  return model ? { model, maxCompletionTokens: entry.maxCompletionTokens ?? null } : null;
}

/**
 * Default-model rank (clarified FR-003): largest reported maximum output
 * capacity first (unreported below any reported), then context descending,
 * then model id ascending.
 */
function compareDefaultRank(a: RankedModelOption, b: RankedModelOption): number {
  const aMax = a.maxCompletionTokens;
  const bMax = b.maxCompletionTokens;
  if (aMax !== null || bMax !== null) {
    if (aMax === null) return 1;
    if (bMax === null) return -1;
    if (aMax !== bMax) return bMax - aMax;
  }
  return (
    b.model.contextLength - a.model.contextLength ||
    (a.model.id < b.model.id ? -1 : a.model.id > b.model.id ? 1 : 0)
  );
}

function filterRankedOptions(
  entries: readonly RawModelCatalogEntry[],
  opts: { includeNonStrict: boolean },
): RankedModelOption[] {
  const mapped = entries.map(toRankedModelOption).filter((o): o is RankedModelOption => o !== null);
  return opts.includeNonStrict
    ? mapped
    : mapped.filter((o) => o.model.capabilityTier === "structured");
}

function resolveDefaultRanked(ranked: readonly RankedModelOption[]): string | null {
  return [...ranked].sort(compareDefaultRank)[0]?.model.id ?? null;
}

export function filterModelOptions(
  entries: readonly RawModelCatalogEntry[],
  opts: { includeNonStrict: boolean },
): ModelOption[] {
  return sortOptions(filterRankedOptions(entries, opts).map((o) => o.model));
}

export interface ResolvedRunModel {
  model: ModelOption;
  /** Server-side reported maximum output capacity (null when unreported); feeds FR-033 allowance. */
  maxCompletionTokens: number | null;
  fellBack: boolean;
}

/**
 * Resolve the model for a run: the requested id when currently eligible
 * (structured or json-mode), otherwise the FR-003 default. Null when
 * nothing eligible exists (409).
 */
export function resolveRunModel(
  entries: readonly RawModelCatalogEntry[],
  requestedId: string,
): ResolvedRunModel | null {
  const all = filterRankedOptions(entries, { includeNonStrict: true });
  const requested = all.find((o) => o.model.id === requestedId);
  if (requested) {
    return {
      model: requested.model,
      maxCompletionTokens: requested.maxCompletionTokens,
      fellBack: false,
    };
  }

  const defaultId = resolveDefaultRanked(all);
  if (!defaultId) return null;
  const fallback = all.find((o) => o.model.id === defaultId);
  return fallback
    ? { model: fallback.model, maxCompletionTokens: fallback.maxCompletionTokens, fellBack: true }
    : null;
}

export function buildModelListResponse(
  entries: readonly RawModelCatalogEntry[],
  opts: { includeNonStrict: boolean },
): ModelListResponse {
  const ranked = filterRankedOptions(entries, opts);
  return modelListResponseSchema.parse({
    models: sortOptions(ranked.map((o) => o.model)),
    defaultModelId: resolveDefaultRanked(ranked),
  });
}
