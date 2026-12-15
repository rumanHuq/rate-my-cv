import { createFileRoute } from "@tanstack/react-router";
import { handleModelList } from "#server/transports/web/model-list.ts";

/** Thin route: delegates to the web transport (Principle VII). */
export const Route = createFileRoute("/api/models")({
  server: {
    handlers: {
      GET: async ({ request }) => handleModelList(request),
    },
  },
});
