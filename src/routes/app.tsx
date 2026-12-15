import { createFileRoute, redirect } from "@tanstack/react-router";
import { AppPage } from "#/containers/AppPage/AppPage.tsx";
import { getAuthStateFn } from "#/serverFunctions/authFunctions.ts";

/** Thin route: guard + delegation to the AppPage container (FR-006). */
export const Route = createFileRoute("/app")({
  beforeLoad: async () => {
    const state = await getAuthStateFn();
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
