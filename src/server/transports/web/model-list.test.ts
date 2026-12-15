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

describe("handleModelList", () => {
  it("returns structured-only by default", async () => {
    const res = await handleModelList(req("http://localhost/api/models"), {
      getAuthContext: auth,
      listModels: catalog,
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { models: { id: string }[] };
    expect(body.models.map((m) => m.id)).toEqual(["a/structured"]);
  });

  it("opt-in adds json-mode only", async () => {
    const res = await handleModelList(req("http://localhost/api/models?includeNonStrict=true"), {
      getAuthContext: auth,
      listModels: catalog,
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
    });
    expect(failed.status).toBe(502);
    const body = (await failed.json()) as { error: string; message: string };
    expect(body).toEqual({
      error: "catalog_unavailable",
      message: "We couldn't load the model list right now. Please try again in a moment.",
    });
  });
});
