export const DEFAULT_RETURN_TO = "/app";

/** Only internal absolute paths are valid post-sign-in targets. */
export function sanitizeReturnTo(value: string | null | undefined): string {
  if (!value) return DEFAULT_RETURN_TO;
  if (value.length > 512) return DEFAULT_RETURN_TO;
  if (!value.startsWith("/") || value.startsWith("//")) {
    return DEFAULT_RETURN_TO;
  }
  if (value.includes("\\")) return DEFAULT_RETURN_TO;
  return value;
}
