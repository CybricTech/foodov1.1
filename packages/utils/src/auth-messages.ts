/**
 * What we say when signing in or changing a password doesn't work. One place, so
 * the web dashboard and the merchant app never disagree. Never surfaces the auth
 * service's own wording, and never says whether an account exists.
 */
export interface AuthProblem {
  message?: string;
  status?: number;
  code?: string;
  name?: string;
}

export const MIN_PASSWORD_LENGTH = 8;

const OFFLINE = "We can’t reach Foodo. Check your connection and try again.";
const TOO_MANY = "Too many tries. Wait a few minutes, then try again.";

/** The request never got an answer, as opposed to being refused. */
export function isOffline(e: AuthProblem): boolean {
  return e.name === "AuthRetryableFetchError" || e.status === 0 || /failed to fetch|network request failed|load failed/i.test(e.message ?? "");
}

export function signInMessage(e: AuthProblem): string {
  if (isOffline(e)) return OFFLINE;
  if (e.status === 429) return TOO_MANY;
  if (e.code === "invalid_credentials" || /invalid login credentials/i.test(e.message ?? "")) {
    return "That email or password isn’t right. Check them and try again.";
  }
  if (e.code === "user_banned") return "This account has been closed. Contact support if that’s a mistake.";
  if (e.code === "email_not_confirmed") return "This email isn’t confirmed yet. Reset your password to confirm it.";
  return "We couldn’t sign you in. Try again in a moment.";
}

/** Null when the email can be treated as sent (including "no such account"). */
export function resetEmailMessage(e: AuthProblem): string | null {
  if (isOffline(e)) return OFFLINE;
  if (e.status === 429) return TOO_MANY;
  if ((e.status ?? 500) >= 500) return "Something went wrong on our side. Try again in a moment.";
  return null;
}

export function newPasswordMessage(e: AuthProblem): string {
  if (isOffline(e)) return OFFLINE;
  if (e.status === 429) return TOO_MANY;
  if (e.code === "same_password") return "That’s your current password. Choose a different one.";
  if (e.code === "weak_password") return "That password is easy to guess. Try a longer one.";
  if (e.code === "session_not_found" || e.name === "AuthSessionMissingError") return "Your reset link has run out. Ask for a new one.";
  return "We couldn’t change your password. Try again in a moment.";
}

/** The six digits, however they were typed or pasted. */
export function cleanCode(input: string): string {
  return input.replace(/\D/g, "").slice(0, 6);
}

export function codeMessage(e: AuthProblem): string {
  if (isOffline(e)) return OFFLINE;
  if (e.status === 429) return TOO_MANY;
  if (e.code === "mfa_verification_failed" || e.code === "mfa_challenge_expired") {
    return "That code isn’t right. Use the newest one in your authenticator app.";
  }
  if (e.code === "mfa_totp_enroll_not_enabled" || e.code === "mfa_totp_verify_not_enabled") {
    return "Authenticator codes are switched off for Foodo. Turn on “TOTP” in Supabase, under Authentication, Multi-Factor, then try again.";
  }
  return "We couldn’t check your code. Try again in a moment.";
}

/** A password change refused because this account also needs its code. */
export function needsCode(e: AuthProblem): boolean {
  return e.code === "insufficient_aal";
}
