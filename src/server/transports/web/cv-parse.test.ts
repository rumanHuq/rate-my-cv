import { describe, expect, it } from "vitest";
import { handleCvParse } from "#server/transports/web/cv-parse.ts";
import { CvParseError } from "#server/services/cv-analysis/cv-parse-service.ts";

const auth = () => ({ userId: "u1", apiKey: "sk-test" });
const passCsrf = () => {};
const okParse = async () => ({ text: "Jane Engineer", charCount: 13, warnings: [] });

function multipart(file?: File) {
  const form = new FormData();
  if (file) form.append("file", file);
  return new Request("http://localhost/api/cv/parse", { method: "POST", body: form });
}

describe("handleCvParse", () => {
  it("returns extracted text for a valid upload", async () => {
    const res = await handleCvParse(
      multipart(new File(["Jane Engineer"], "cv.txt", { type: "text/plain" })),
      {
        getAuthContext: auth,
        assertSameOrigin: passCsrf,
        parseCv: okParse,
      },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { text: string; charCount: number };
    expect(body.text).toBe("Jane Engineer");
    expect(body.charCount).toBe(13);
  });

  it("maps service errors to exact contract exemplars", async () => {
    const res = await handleCvParse(
      multipart(new File(["x"], "cv.pdf", { type: "application/pdf" })),
      {
        getAuthContext: auth,
        assertSameOrigin: passCsrf,
        parseCv: async () => {
          throw new CvParseError("empty_text");
        },
      },
    );
    expect(res.status).toBe(422);
    const body = (await res.json()) as { error: string; message: string };
    expect(body).toEqual({
      error: "empty_text",
      message:
        "We couldn't read any text from this file. If this is a scanned PDF, please upload a text-based version of your CV.",
    });
  });

  it("rejects missing file field and propagates auth/CSRF failures", async () => {
    const missing = await handleCvParse(multipart(), {
      getAuthContext: auth,
      assertSameOrigin: passCsrf,
      parseCv: okParse,
    });
    expect(missing.status).toBe(400);

    const denied = await handleCvParse(multipart(new File(["x"], "cv.txt")), {
      getAuthContext: () => {
        throw new Response(
          JSON.stringify({
            error: "csrf_rejected",
            message: "This action was blocked for security reasons. Please try again from the app.",
          }),
          { status: 403 },
        );
      },
      parseCv: okParse,
    });
    expect(denied.status).toBe(403);
  });
});
