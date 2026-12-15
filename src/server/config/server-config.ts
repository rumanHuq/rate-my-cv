import { z } from "zod";

/**
 * The only server module allowed to read process.env (Article VII).
 * Validated once, cached, fail-fast on invalid values.
 */
const serverConfigSchema = z.object({
  isProduction: z.boolean().default(false),
  openRouterAppTitle: z.string().min(1).default("Rate My CV"),
});

export type ServerConfig = z.infer<typeof serverConfigSchema>;

let cached: ServerConfig | undefined;

export function getServerConfig(): ServerConfig {
  cached ??= serverConfigSchema.parse({
    isProduction: process.env.NODE_ENV === "production",
    openRouterAppTitle: process.env.OPENROUTER_APP_TITLE,
  });
  return cached;
}
