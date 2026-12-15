import { createServerFn } from "@tanstack/react-start";
import { authStateSchema } from "#shared/contracts/auth/index.ts";

/**
 * Server functions for reading/clearing auth state from client code.
 * Server-only imports are loaded inside handlers so this module is safe
 * to import from client components and route loaders.
 */

export const getAuthStateFn = createServerFn({ method: "GET" }).handler(async () => {
  const { getCookie } = await import("@tanstack/react-start/server");
  const { SESSION_COOKIE, getAuthState } =
    await import("#server/services/auth/auth-session-service.ts");
  return authStateSchema.parse(await getAuthState(getCookie(SESSION_COOKIE)));
});

export const signOutFn = createServerFn({ method: "POST" }).handler(async () => {
  const { deleteCookie } = await import("@tanstack/react-start/server");
  const { SESSION_COOKIE, getAuthState } =
    await import("#server/services/auth/auth-session-service.ts");
  // Sealed sessions are stateless: clearing the cookie is sign-out. A copied
  // token stays valid until expiry or SESSION_SECRET rotation.
  deleteCookie(SESSION_COOKIE, { path: "/" });
  return authStateSchema.parse(await getAuthState(undefined));
});
