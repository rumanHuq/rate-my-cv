import { createFileRoute } from "@tanstack/react-router";
import { handleCallback } from "#/services/pkceService.ts";

/** Thin route: delegates to pkceService (Principle VII). */
export const Route = createFileRoute("/api/auth/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => handleCallback(request),
    },
  },
});
