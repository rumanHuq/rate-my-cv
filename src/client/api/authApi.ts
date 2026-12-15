import { getAuthStateFn, signOutFn } from "#server/transports/web/auth-functions.ts";

/**
 * The only client module allowed to talk to the server (Article V).
 * Importing web server functions here yields RPC stubs on the client; their
 * handlers never run in the browser (see server/transports/web).
 */
export function fetchAuthState() {
  return getAuthStateFn();
}

export function signOutRequest() {
  return signOutFn();
}
