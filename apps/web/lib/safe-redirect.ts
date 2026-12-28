/**
 * Guards against open-redirect payloads in a `?redirect=` query param before
 * it's ever used in `window.location.href`. Only a same-origin path is allowed:
 * "//evil.com" and "/\evil.com" are protocol-relative URLs, and browsers drop
 * tabs and newlines, so "/<tab>/evil.com" is one too. All fall back.
 */
export function safeRedirect(path: string | null | undefined, fallback: string): string {
  if (!path || !path.startsWith("/")) return fallback;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\\]/.test(path) || path.startsWith("//")) return fallback;
  return path;
}

/**
 * Where to go after signing in. The server never sees the "#bank-account" part
 * of an address, but the browser carries it through the redirect to sign-in.
 */
export function afterSignIn(redirect: string | null, hash: string, fallback = "/dashboard"): string {
  const path = safeRedirect(redirect, fallback);
  if (path.startsWith("/dashboard/login")) return fallback;
  return hash && !path.includes("#") ? safeRedirect(path + hash, path) : path;
}
