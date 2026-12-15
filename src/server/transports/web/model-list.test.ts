import { describe, expect, it } from "vitest";
import { handleModelList } from "#server/transports/web/model-list.ts";

const auth = () => ({ userId: "u1", apiKey: "sk-test" });
const catalog = async (includeNonStrict: boolean) => ({
  models: [
    {
      id: "a/structured",
      label: "Structured",
      contextLength: 128000,
      capabilityTier: "structured" as const,
    },
    ...(includeNonStrict
      ? [
          {
            id: "b/json",
            label: "Json",
            contextLength: 64000,
            capabilityTier: "json-mode" as const,
          },
        ]
      : []),
  ],
  defaultModelId: "a/structured" as string | null,
});

const req = (url: string) => new Request(url);
const valid = async () => "valid" as const;

describe("handleModelList", () => {
  it("returns structured-only by default", async () => {
    const res = await handleModelList(req("http://localhost/api/models"), {
      getAuthContext: auth,
      listModels: catalog,
      validateCredential: valid,
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { models: { id: string }[] };
    expect(body.models.map((m) => m.id)).toEqual(["a/structured"]);
  });

  it("opt-in adds json-mode only", async () => {
    const res = await handleModelList(req("http://localhost/api/models?includeNonStrict=true"), {
      getAuthContext: auth,
      listModels: catalog,
      validateCredential: valid,
    });
    const body = (await res.json()) as { models: { id: string }[] };
    expect(body.models.map((m) => m.id)).toContain("b/json");
  });

  it("propagates 401 and maps catalogue failure to exact 502 exemplar", async () => {
    const unauth = await handleModelList(req("http://localhost/api/models"), {
      getAuthContext: () => {
        throw new Response(
          JSON.stringify({ error: "unauthenticated", message: "Please sign in to continue." }),
          { status: 401 },
        );
      },
      listModels: catalog,
    });
    expect(unauth.status).toBe(401);

    const failed = await handleModelList(req("http://localhost/api/models"), {
      getAuthContext: auth,
      listModels: async () => {
        throw new Error("upstream down");
      },
      validateCredential: valid,
    });
    expect(failed.status).toBe(502);
    const body = (await failed.json()) as { error: string; message: string };
    expect(body).toEqual({
      error: "catalog_unavailable",
      message: "We couldn't load the model list right now. Please try again in a moment.",
    });
  });

  it("auth_error verdict forces logout: 401 session_expired + cookie cleared, catalogue not served (003 FR-010)", async () => {
    let listed = false;
    const res = await handleModelList(req("http://localhost/api/models"), {
      getAuthContext: auth,
      listModels: async () => {
        listed = true;
        return catalog(false);
      },
      validateCredential: async () => "auth_error" as const,
    });
    expect(res.status).toBe(401);
    expect(((await res.json()) as { error: string }).error).toBe("session_expired");
    const setCookie = res.headers.getSetCookie().join("\n");
    expect(setCookie).toContain("rmc_session=");
    expect(setCookie).toContain("Max-Age=0");
    expect(setCookie).not.toContain("sk-test");
    expect(listed).toBe(false);
  });

  it("unavailable verdict never logs out: catalogue still served (003 FR-010)", async () => {
    const res = await handleModelList(req("http://localhost/api/models"), {
      getAuthContext: auth,
      listModels: catalog,
      validateCredential: async () => "unavailable" as const,
    });
    expect(res.status).toBe(200);
  });
});
