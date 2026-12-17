import { createFileRoute, redirect } from "@tanstack/react-router";
import { fetchAuthState } from "#client/api/authApi.ts";
import { CvEditor } from "#client/containers/cv-editor/CvEditor/CvEditor.tsx";
import { cvEditorEnabled } from "#client/lib/featureFlags.ts";

/**
 * Thin route (Feature 004, contracts/route-auth-flag.md): flag check
 * first (XIII — disabled redirects to the existing protected page),
 * then the existing auth guard behaviour with returnTo=/cv-editor.
 * No resume content is loaded here (FR-002).
 */
export const Route = createFileRoute("/cv-editor")({
  beforeLoad: async () => {
    if (!cvEditorEnabled) {
      throw redirect({ to: "/app" });
    }
    const state = await fetchAuthState();
    if (!state.isAuthenticated) {
      throw redirect({
        to: "/",
        search: state.sessionExpired
          ? { returnTo: "/cv-editor", auth_error: "session_expired" }
          : { returnTo: "/cv-editor" },
      });
    }
    return { authState: state };
  },
  loader: ({ context }) => context.authState,
  component: CvEditorRoute,
});

function CvEditorRoute() {
  const state = Route.useLoaderData();
  return <CvEditor partitionId={state.partitionId} />;
}
