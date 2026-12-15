import { createFileRoute, redirect } from "@tanstack/react-router";
import { fetchAuthState } from "#client/api/authApi.ts";
import { AppPage } from "#client/containers/auth/AppPage/AppPage.tsx";

/** Thin route: guard + delegation to the AppPage container (FR-006). */
export const Route = createFileRoute("/app")({
  beforeLoad: async () => {
    const state = await fetchAuthState();
    if (!state.isAuthenticated) {
      throw redirect({ to: "/", search: { returnTo: "/app" } });
    }
    return { authState: state };
  },
  loader: ({ context }) => context.authState,
  component: AppRoute,
});

function AppRoute() {
  const state = Route.useLoaderData();
  return <AppPage userId={state.userId} />;
}
