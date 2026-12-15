import { z } from "zod";

/**
 * The only server module allowed to read process.env (Article VII).
 * Validated once, cached, fail-fast on invalid values.
 */
const serverConfigSchema = z.object({
  isProduction: z.boolean().default(false),
  openRouterAppTitle: z.string().min(1).default("Rate My CV"),
  // Key for sealing session cookies. Stable across restarts (lives in env,
  // not process memory), so sessions survive dev-server reloads/restarts.
  // Rotating it invalidates every outstanding session cookie.
  sessionSecret: z
    .string()
    .min(
      32,
      "SESSION_SECRET must be at least 32 characters; generate one with: openssl rand -base64 32",
    ),
});

export type ServerConfig = z.infer<typeof serverConfigSchema>;

let cached: ServerConfig | undefined;

export function getServerConfig(): ServerConfig {
  cached ??= serverConfigSchema.parse({
    isProduction: process.env.NODE_ENV === "production",
    openRouterAppTitle: process.env.OPENROUTER_APP_TITLE,
    sessionSecret: process.env.SESSION_SECRET,
  });
  return cached;
}
