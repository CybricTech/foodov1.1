/**
 * "aal1" after a password, "aal2" once an authenticator code was entered too.
 * Only trust the answer for a token the auth server has validated.
 */
export function assuranceLevel(accessToken: string): string | null {
  try {
    const payload = accessToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const { aal } = JSON.parse(atob(payload)) as { aal?: unknown };
    return typeof aal === "string" ? aal : null;
  } catch {
    return null;
  }
}
