import { describe, expect, it } from "vitest";
import {
  buildModelListResponse,
  filterModelOptions,
  resolveRunModel,
  toModelOption,
} from "#server/services/cv-analysis/model-catalog-service.ts";
import type { RawModelCatalogEntry } from "#server/lib/openrouter/model-catalog.ts";

const entry = (over: Partial<RawModelCatalogEntry>): RawModelCatalogEntry => ({
  id: "provider/model",
  name: "Model",
  contextLength: 64000,
  maxCompletionTokens: null,
  pricing: { prompt: "0", completion: "0" },
  architecture: { inputModalities: ["text"], outputModalities: ["text"] },
  supportedParameters: ["structured_outputs"],
  ...over,
});

describe("toModelOption", () => {
  it("maps a free structured model", () => {
    expect(toModelOption(entry({}))?.capabilityTier).toBe("structured");
  });

  it("maps response_format-only to json-mode", () => {
    expect(toModelOption(entry({ supportedParameters: ["response_format"] }))?.capabilityTier).toBe(
      "json-mode",
    );
  });

  it("excludes paid, non-text, and below-32k models", () => {
    expect(toModelOption(entry({ pricing: { prompt: "0.1", completion: "0" } }))).toBeNull();
    expect(
      toModelOption(
        entry({ architecture: { inputModalities: ["text"], outputModalities: ["image"] } }),
      ),
    ).toBeNull();
    expect(toModelOption(entry({ contextLength: 31999 }))).toBeNull();
    expect(toModelOption(entry({ contextLength: null }))).toBeNull();
  });

  it("excludes models with no structured-output support entirely", () => {
    expect(toModelOption(entry({ supportedParameters: [] }))).toBeNull();
    expect(toModelOption(entry({ supportedParameters: ["temperature"] }))).toBeNull();
  });
});

describe("filterModelOptions / resolveRunModel", () => {
  const entries = [
    entry({ id: "b/small-structured", contextLength: 32000 }),
    entry({ id: "a/big-structured", contextLength: 128000 }),
    entry({ id: "c/json", contextLength: 64000, supportedParameters: ["response_format"] }),
    entry({ id: "d/none", contextLength: 999000, supportedParameters: [] }),
  ];

  it("defaults to structured only, sorted context desc then id asc", () => {
    const options = filterModelOptions(entries, { includeNonStrict: false });
    expect(options.map((o) => o.id)).toEqual(["a/big-structured", "b/small-structured"]);
    // All fixtures report no capacity, so the FR-003 default falls to context desc.
    expect(buildModelListResponse(entries, { includeNonStrict: false }).defaultModelId).toBe(
      "a/big-structured",
    );
  });

  it("opt-in adds json-mode only, never none", () => {
    const options = filterModelOptions(entries, { includeNonStrict: true });
    expect(options.map((o) => o.id)).not.toContain("d/none");
    expect(options.map((o) => o.id)).toContain("c/json");
  });

  it("resolves requested eligible model without fallback", () => {
    const resolved = resolveRunModel(entries, "c/json");
    expect(resolved?.model.id).toBe("c/json");
    expect(resolved?.fellBack).toBe(false);
  });

  it("falls back to FR-003 default for missing/ineligible requests", () => {
    const resolved = resolveRunModel(entries, "d/none");
    expect(resolved?.model.id).toBe("a/big-structured");
    expect(resolved?.maxCompletionTokens).toBeNull();
    expect(resolved?.fellBack).toBe(true);
    expect(resolveRunModel([], "x")).toBeNull();
  });

  it("defaults to largest reported capacity, then context, then id; unreported last", () => {
    const ranked = [
      entry({ id: "z/big-ctx", contextLength: 128000, maxCompletionTokens: 8192 }),
      entry({ id: "a/small-ctx", contextLength: 32000, maxCompletionTokens: 999999 }),
      entry({ id: "m/unreported", contextLength: 999000, maxCompletionTokens: null }),
    ];
    expect(buildModelListResponse(ranked, { includeNonStrict: false }).defaultModelId).toBe(
      "a/small-ctx",
    );
    expect(resolveRunModel(ranked, "missing")?.model.id).toBe("a/small-ctx");
    expect(resolveRunModel(ranked, "missing")?.maxCompletionTokens).toBe(999999);

    const tieContext = [
      entry({ id: "b/low-ctx", contextLength: 32000, maxCompletionTokens: 16384 }),
      entry({ id: "a/high-ctx", contextLength: 64000, maxCompletionTokens: 16384 }),
    ];
    expect(buildModelListResponse(tieContext, { includeNonStrict: false }).defaultModelId).toBe(
      "a/high-ctx",
    );

    const tieAll = [
      entry({ id: "b/same", contextLength: 64000, maxCompletionTokens: 16384 }),
      entry({ id: "a/same", contextLength: 64000, maxCompletionTokens: 16384 }),
    ];
    expect(buildModelListResponse(tieAll, { includeNonStrict: false }).defaultModelId).toBe(
      "a/same",
    );
  });

  it("default pool respects FR-002 visibility", () => {
    const pool = [
      entry({ id: "s/structured", contextLength: 32000, maxCompletionTokens: 8192 }),
      entry({
        id: "j/json",
        contextLength: 32000,
        maxCompletionTokens: 999999,
        supportedParameters: ["response_format"],
      }),
    ];
    expect(buildModelListResponse(pool, { includeNonStrict: false }).defaultModelId).toBe(
      "s/structured",
    );
    expect(buildModelListResponse(pool, { includeNonStrict: true }).defaultModelId).toBe("j/json");
  });
});
