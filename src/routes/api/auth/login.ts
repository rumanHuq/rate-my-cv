import { createFileRoute } from "@tanstack/react-router";
import { handleAuthLogin } from "#server/transports/web/auth-login.ts";

/** Thin route: delegates to the web transport (Principle VII). */
export const Route = createFileRoute("/api/auth/login")({
  server: {
    handlers: {
      GET: async ({ request }) => handleAuthLogin(request),
    },
  },
});
