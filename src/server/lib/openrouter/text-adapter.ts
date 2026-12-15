import { createOpenRouterText } from "@tanstack/ai-openrouter";

type OpenRouterTextModelId = Parameters<typeof createOpenRouterText>[0];
import { getServerConfig } from "#server/config/server-config.ts";

/**
 * Construction site for the TanStack AI OpenRouter text adapter (Article VI).
 * Feature code imports the ready adapter from here; it must not instantiate
 * OpenRouter itself. The user's API key is passed per call from the
 * server-side session and never stored here.
 */
export function getOpenRouterTextAdapter(input: {
  origin: string;
  modelId: string;
  apiKey: string;
}) {
  // Justified cast (Constitution I): model ids are chosen at runtime from the
  // live catalogue and may not exist in the adapter's static catalog union
  // (new models, :free variants). Callers (analysis service) validate the id
  // against the eligible catalogue server-side before invoking this factory,
  // and this module is the single place the cast exists.
  const model = input.modelId as OpenRouterTextModelId;
  const config = getServerConfig();
  return createOpenRouterText(model, input.apiKey, {
    httpReferer: input.origin,
    appTitle: config.openRouterAppTitle,
    retryCodes: ["429", "5XX"],
  });
}
