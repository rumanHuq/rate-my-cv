import { createFileRoute } from "@tanstack/react-router";
import { handleAnalyze } from "#server/transports/web/analyze.ts";

/** Thin route: delegates to the web transport (Principle VII). */
export const Route = createFileRoute("/api/analyze")({
  server: {
    handlers: {
      POST: async ({ request }) => handleAnalyze(request),
    },
  },
});
