import { describe, expect, it } from "vitest";
import { handleAnalyze } from "#server/transports/web/analyze.ts";
import {
  AnalysisServiceError,
  type StreamAnalysisInput,
} from "#server/services/cv-analysis/analysis-service.ts";

const auth = () => ({ userId: "u1", apiKey: "sk-test" });
const passCsrf = () => {};
const validVerdict = async () => "valid" as const;

async function* oneChunk() {
  yield { type: "CUSTOM", name: "structured-output.complete", value: { object: { ok: true } } };
}

function request(
  forwardedProps: Record<string, unknown> | undefined,
  headers: Record<string, string> = {},
) {
  const body: Record<string, unknown> = {
    messages: [{ id: "m1", role: "user", content: "Analyze" }],
    threadId: "t1",
    runId: "r1",
    tools: [],
    context: [],
  };
  if (forwardedProps !== undefined) body.forwardedProps = forwardedProps;
  return new Request("http://localhost/api/analyze", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

const validProps = { modelId: "provider/model", cvText: "Jane CV", jobDescription: "Needs React" };

describe("handleAnalyze", () => {
  it("streams chunks on success and forwards validated params + signal", async () => {
    let seen: StreamAnalysisInput | undefined;
    const res = await handleAnalyze(request(validProps), {
      getAuthContext: auth,
      assertSameOrigin: passCsrf,
      validateCredential: validVerdict,
      streamAnalysis: async (input: StreamAnalysisInput) => {
        seen = input;
        return oneChunk();
      },
    });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain("structured-output.complete");
    expect(seen?.modelId).toBe("provider/model");
    expect(seen?.cvText).toBe("Jane CV");
    expect(seen?.jobDescription).toBe("Needs React");
    expect(seen?.authContext.apiKey).toBe("sk-test");
    expect(seen?.signal).toBeInstanceOf(AbortSignal);
  });

  it("rejects missing and oversized forwardedProps with 400 exemplar", async () => {
    const deps = {
      getAuthContext: auth,
      assertSameOrigin: passCsrf,
      streamAnalysis: async () => oneChunk(),
    };
    const missing = await handleAnalyze(request(undefined), deps);
    expect(missing.status).toBe(400);
    const oversized = await handleAnalyze(
      request({ ...validProps, cvText: "x".repeat(1_000_001) }),
      deps,
    );
    expect(oversized.status).toBe(400);
    const body = (await oversized.json()) as { error: string; message: string };
    expect(body.error).toBe("invalid_request");
    expect(body.message).toContain("missing or too large");
  });

  it("maps context_too_large to 422 and no_eligible_model to 409 with exemplars", async () => {
    const ctxRes = await handleAnalyze(request(validProps), {
      getAuthContext: auth,
      assertSameOrigin: passCsrf,
      validateCredential: validVerdict,
      streamAnalysis: async () => {
        throw new AnalysisServiceError("context_too_large");
      },
    });
    expect(ctxRes.status).toBe(422);
    expect(((await ctxRes.json()) as { error: string }).error).toBe("context_too_large");

    const noneRes = await handleAnalyze(request(validProps), {
      getAuthContext: auth,
      assertSameOrigin: passCsrf,
      validateCredential: validVerdict,
      streamAnalysis: async () => {
        throw new AnalysisServiceError("no_eligible_model");
      },
    });
    expect(noneRes.status).toBe(409);
    expect(((await noneRes.json()) as { message: string }).message).toContain("No free model");
  });

  it("propagates auth/CSRF failures without calling the service", async () => {
    let called = false;
    const res = await handleAnalyze(request(validProps), {
      getAuthContext: () => {
        throw new Response(
          JSON.stringify({ error: "unauthenticated", message: "Please sign in to continue." }),
          { status: 401 },
        );
      },
      assertSameOrigin: passCsrf,
      streamAnalysis: async () => {
        called = true;
        return oneChunk();
      },
    });
    expect(res.status).toBe(401);
    expect(called).toBe(false);
  });

  it("pre-call auth_error verdict forces logout before streaming (003 FR-010)", async () => {
    let called = false;
    const res = await handleAnalyze(request(validProps), {
      getAuthContext: auth,
      assertSameOrigin: passCsrf,
      validateCredential: async () => "auth_error" as const,
      streamAnalysis: async () => {
        called = true;
        return oneChunk();
      },
    });
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: string; message: string };
    expect(body.error).toBe("session_expired");
    expect(body.message).toBe("Your session has ended. Please sign in with OpenRouter again.");
    const setCookie = res.headers.getSetCookie().join("\n");
    expect(setCookie).toContain("rmc_session=");
    expect(setCookie).toContain("Max-Age=0");
    expect(setCookie).not.toContain("sk-test");
    expect(called).toBe(false);
  });

  it("pre-call unavailable verdict proceeds to streaming (003 FR-010)", async () => {
    const res = await handleAnalyze(request(validProps), {
      getAuthContext: auth,
      assertSameOrigin: passCsrf,
      validateCredential: async () => "unavailable" as const,
      streamAnalysis: async () => oneChunk(),
    });
    expect(res.status).toBe(200);
  });
});
