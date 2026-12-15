import { createFileRoute } from "@tanstack/react-router";
import { handleCvParse } from "#server/transports/web/cv-parse.ts";

/** Thin route: delegates to the web transport (Principle VII). */
export const Route = createFileRoute("/api/cv/parse")({
  server: {
    handlers: {
      POST: async ({ request }) => handleCvParse(request),
    },
  },
});
