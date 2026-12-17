import { z } from "zod";

/** Query params OpenRouter returns on the OAuth callback redirect. */
export const callbackQuerySchema = z.object({
  code: z.string().min(1).optional(),
  state: z.string().min(1).optional(),
  error: z.string().min(1).optional(),
});
export type CallbackQuery = z.infer<typeof callbackQuerySchema>;

/** Shape returned by OpenRouter when exchanging an authorization code. */
export const exchangeResponseSchema = z.object({
  key: z.string().min(1),
  userId: z.string().nullable(),
});
export type ExchangeResponse = z.infer<typeof exchangeResponseSchema>;

/**
 * Normalized view of OpenRouter's current-key metadata (003): only the
 * credential expiry instant is retained — null when the key has no expiration.
 * All other key-info fields are discarded at the server lib boundary.
 */
export const currentKeyInfoSchema = z.object({
  expiresAt: z.string().nullable(),
});
export type CurrentKeyInfo = z.infer<typeof currentKeyInfoSchema>;

/** Client-safe authentication state. Never carries credentials. */
export const authStateSchema = z.object({
  isAuthenticated: z.boolean(),
  userId: z.string().nullable(),
  sessionExpired: z.boolean(),
  /**
   * Stable per-account namespace for client-only storage (004):
   * `user:<userId>`, or `key:<apiKeyHash prefix>` when the provider
   * returned no userId. Null when unauthenticated. Never a credential.
   */
  partitionId: z.string().nullable(),
});
export type AuthState = z.infer<typeof authStateSchema>;

/** Landing page search params: where to return after sign-in, and auth errors. */
export const authErrorSchema = z.enum([
  "denied",
  "invalid",
  "missing_verifier",
  "state_mismatch",
  "exchange_failed",
  "session_expired",
]);
export type AuthError = z.infer<typeof authErrorSchema>;

export const landingSearchSchema = z.object({
  returnTo: z.string().optional(),
  auth_error: authErrorSchema.optional(),
});
export type LandingSearch = z.infer<typeof landingSearchSchema>;

/** Public (client-safe) view of a session record. Raw API key is never included. */
export const userSessionSchema = z.object({
  sessionId: z.string().min(1),
  userId: z.string().nullable(),
  apiKeyHash: z.string().min(1),
  authenticatedAt: z.string().min(1),
  /** Provider-reported credential expiry instant; null = no expiration (003). */
  expiresAt: z.string().nullable(),
});
export type UserSession = z.infer<typeof userSessionSchema>;
