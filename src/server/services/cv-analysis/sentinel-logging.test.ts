import { describe, expect, it } from "vitest";
import { parseCvFile } from "#server/services/cv-analysis/cv-parse-service.ts";
import { handleCvParse } from "#server/transports/web/cv-parse.ts";

const SENTINEL_CV = "SENTINEL-CV-TEXT-9f3a";
const SENTINEL_KEY = "sk-or-SENTINEL-KEY-9f3a";

interface LogCall {
  level: string;
  meta: Record<string, unknown>;
}

function captureLogger() {
  const calls: LogCall[] = [];
  return {
    calls,
    logger: {
      info: (meta: Record<string, unknown>) => calls.push({ level: "info", meta }),
      warn: (meta: Record<string, unknown>) => calls.push({ level: "warn", meta }),
      error: (meta: Record<string, unknown>) => calls.push({ level: "error", meta }),
    },
  };
}

describe("sentinel logging audit", () => {
  it("parse service logs metadata only, never CV text", async () => {
    const { calls, logger } = captureLogger();
    await parseCvFile(
      { buffer: new TextEncoder().encode(SENTINEL_CV), fileName: "cv.txt", mimeType: "text/plain" },
      { logger },
    );
    const serialized = JSON.stringify(calls);
    expect(serialized).not.toContain(SENTINEL_CV);
    expect(serialized).not.toContain(SENTINEL_KEY);
    for (const call of calls) {
      expect(call.meta).not.toHaveProperty("text");
    }
  });

  it("cv-parse transport logs metadata only even when result contains sentinel text", async () => {
    const { calls, logger } = captureLogger();
    const form = new FormData();
    form.append("file", new File([SENTINEL_CV], "cv.txt", { type: "text/plain" }));
    const res = await handleCvParse(
      new Request("http://localhost/api/cv/parse", { method: "POST", body: form }),
      {
        getAuthContext: () => ({ userId: "u1", apiKey: SENTINEL_KEY }),
        assertSameOrigin: () => {},
        parseCv: async () => ({ text: SENTINEL_CV, charCount: SENTINEL_CV.length, warnings: [] }),
        logger,
      },
    );
    expect(res.status).toBe(200);
    const serialized = JSON.stringify(calls);
    expect(serialized).not.toContain(SENTINEL_CV);
    expect(serialized).not.toContain(SENTINEL_KEY);
  });
});
