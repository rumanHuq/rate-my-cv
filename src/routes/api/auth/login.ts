import { createFileRoute } from "@tanstack/react-router";
import { startPkceFlow } from "#/services/pkceService.ts";

/** Thin route: delegates to pkceService (Principle VII). */
export const Route = createFileRoute("/api/auth/login")({
  server: {
    handlers: {
      GET: async ({ request }) => startPkceFlow(request),
    },
  },
});
