/**
 * Validate a callbackUrl query parameter so post-login redirects can only
 * target safe internal paths on MakeFileEasy (never external open redirects).
 */
export function getSafeCallbackUrl(raw: string | null | undefined, fallback = "/"): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (trimmed.startsWith("/") && !trimmed.startsWith("//") && !trimmed.startsWith("/login") && !trimmed.startsWith("/signup")) {
    return trimmed;
  }
  return fallback;
}
