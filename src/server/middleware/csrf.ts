import { errorBody } from "#shared/contracts/cv-analysis/analysis.schema.ts";

/**
 * Same-origin CSRF check for cookie-authenticated POST actions (FR-032).
 * Accepts `Sec-Fetch-Site: same-origin`, falling back to an `Origin` header
 * whose host equals the request host. Anything else (including no signal)
 * is rejected before parsing or upstream calls.
 */
export function assertSameOrigin(request: Request): void {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === "same-origin") return;

  const origin = request.headers.get("origin");
  if (origin) {
    try {
      if (new URL(origin).host === new URL(request.url).host) return;
    } catch {
      // Malformed Origin falls through to rejection.
    }
  }

  throw new Response(JSON.stringify(errorBody("csrf_rejected")), {
    status: 403,
    headers: { "content-type": "application/json" },
  });
}
