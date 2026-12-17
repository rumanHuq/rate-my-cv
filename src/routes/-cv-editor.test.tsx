import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  enabled: false,
  authState: {
    isAuthenticated: false,
    userId: null as string | null,
    sessionExpired: false,
    partitionId: null as string | null,
  },
}));

vi.mock("#client/lib/featureFlags.ts", () => ({
  get cvEditorEnabled() {
    return hoisted.enabled;
  },
}));

vi.mock("#client/api/authApi.ts", () => ({
  fetchAuthState: vi.fn(async () => hoisted.authState),
}));

import { Route } from "./cv-editor.tsx";

type BeforeLoad = (args: never) => Promise<unknown>;
const beforeLoad = Route.options.beforeLoad as unknown as BeforeLoad;

async function thrownOptions(): Promise<{ to: string; search?: Record<string, string> }> {
  try {
    await beforeLoad({} as never);
  } catch (error) {
    const opts = (error as { options?: { to: string; search?: Record<string, string> } }).options;
    if (!opts) throw error;
    return opts;
  }
  throw new Error("expected a redirect to be thrown");
}

describe("/cv-editor guard + flag (004 contracts/route-auth-flag.md)", () => {
  beforeEach(() => {
    hoisted.enabled = false;
    hoisted.authState = {
      isAuthenticated: false,
      userId: null,
      sessionExpired: false,
      partitionId: null,
    };
  });

  it("flag off redirects to /app before any auth check", async () => {
    expect((await thrownOptions()).to).toBe("/app");
  });

  it("flag on + unauthenticated redirects to sign-in with returnTo=/cv-editor", async () => {
    hoisted.enabled = true;
    const opts = await thrownOptions();
    expect(opts.to).toBe("/");
    expect(opts.search).toEqual({ returnTo: "/cv-editor" });
  });

  it("flag on + expired session preserves auth_error=session_expired", async () => {
    hoisted.enabled = true;
    hoisted.authState = {
      isAuthenticated: false,
      userId: null,
      sessionExpired: true,
      partitionId: null,
    };
    const opts = await thrownOptions();
    expect(opts.search).toEqual({
      returnTo: "/cv-editor",
      auth_error: "session_expired",
    });
  });

  it("flag on + authenticated returns authState (with partitionId) as context", async () => {
    hoisted.enabled = true;
    hoisted.authState = {
      isAuthenticated: true,
      userId: "user-9",
      sessionExpired: false,
      partitionId: "user:user-9",
    };
    const result = (await beforeLoad({} as never)) as { authState: { partitionId: string } };
    expect(result.authState.partitionId).toBe("user:user-9");
  });
});
