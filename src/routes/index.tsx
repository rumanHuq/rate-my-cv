import { createFileRoute, redirect } from "@tanstack/react-router";
import { fetchAuthState } from "#client/api/authApi.ts";
import { Landing } from "#client/containers/auth/Landing/Landing.tsx";
import { landingSearchSchema } from "#shared/contracts/auth/index.ts";

/** Thin route: auth check + delegation to the Landing container. */
export const Route = createFileRoute("/")({
  validateSearch: (search) => {
    const parsed = landingSearchSchema.safeParse(search);
    return parsed.success ? parsed.data : {};
  },
  beforeLoad: async () => {
    const state = await fetchAuthState();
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
