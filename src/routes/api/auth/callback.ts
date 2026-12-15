import { createFileRoute } from "@tanstack/react-router";
import { handleAuthCallback } from "#server/transports/web/auth-callback.ts";

/** Thin route: delegates to the web transport (Principle VII). */
export const Route = createFileRoute("/api/auth/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => handleAuthCallback(request),
    },
  },
});
