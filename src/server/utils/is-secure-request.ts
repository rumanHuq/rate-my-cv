/** True when cookies must carry the Secure flag for this request. */
export function isSecureRequest(request: Request, isProduction: boolean): boolean {
  return request.url.startsWith("https://") || isProduction;
}
