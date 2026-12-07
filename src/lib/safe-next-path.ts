/**
 * Returns `next` only if it is a same-site path, so links like
 * /auth/login?next=https://evil.example cannot redirect off the site.
 */
export function safeNextPath(next: string | null | undefined, fallback = "/slp/children"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) {
    return fallback;
  }
  try {
    const url = new URL(next, "http://local.invalid");
    if (url.origin !== "http://local.invalid") return fallback;
    return url.pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
}
