import { OpenRouter } from "@openrouter/sdk";
import { getServerConfig } from "#server/config/server-config.ts";

/**
 * Single construction site for the OpenRouter SDK client (Article VI).
 * Feature code imports the ready client from here; it MUST NOT instantiate
 * OpenRouter itself. Instances are cached per origin on globalThis so they
 * survive hot reloads and serverless re-initialization.
 */
const cacheHolder = globalThis as { __openRouterClients?: Map<string, OpenRouter> };

export function getOpenRouterClient(origin: string): OpenRouter {
  cacheHolder.__openRouterClients ??= new Map();
  const cached = cacheHolder.__openRouterClients.get(origin);
  if (cached) return cached;
  const client = new OpenRouter({
    httpReferer: origin,
    appTitle: getServerConfig().openRouterAppTitle,
  });
  cacheHolder.__openRouterClients.set(origin, client);
  return client;
}
