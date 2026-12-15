import { createFileRoute, redirect } from "@tanstack/react-router";
import { Landing } from "#/containers/Landing/Landing.tsx";
import { landingSearchSchema } from "#/schemas/authSchemas.ts";
import { getAuthStateFn } from "#/serverFunctions/authFunctions.ts";

/** Thin route: auth check + delegation to the Landing container. */
export const Route = createFileRoute("/")({
  validateSearch: (search) => {
    const parsed = landingSearchSchema.safeParse(search);
    return parsed.success ? parsed.data : {};
  },
  beforeLoad: async () => {
    const state = await getAuthStateFn();
    if (state.isAuthenticated) {
      throw redirect({ to: "/app" });
    }
  },
  component: LandingRoute,
});

function LandingRoute() {
  const search = Route.useSearch();
  return <Landing returnTo={search.returnTo} authError={search.auth_error} />;
}
