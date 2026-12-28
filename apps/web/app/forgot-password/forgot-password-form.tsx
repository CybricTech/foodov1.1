"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { resetEmailMessage } from "@foodo/utils";
import { AuthCard, linkCls } from "../_components/auth-card";
import { EmailField, Problem, authBtn, authQuietBtn } from "../_components/auth-fields";
import { createBrowserClient } from "@/lib/supabase/client";

/**
 * Where the reset email sends people. /auth/confirm verifies the token_hash
 * server-side, so the link works on any device, not just the browser that asked
 * for it. Built from the serving origin: this app runs on dashboard.foodo.ng,
 * while the apex is the separate marketing site and would 404.
 */
const RESET_CONFIRM_PATH = "/auth/confirm?next=/reset-password";
/** The auth service refuses a second email to the same address within a minute. */
const WAIT_SECONDS = 60;

export function ForgotPasswordForm() {
  const linkExpired = useSearchParams().get("error") === "link_expired";
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(0);
  const [wait, setWait] = useState(0);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    if (busy || wait > 0) return;
    setBusy(true);
    setProblem("");
    // Never reveal whether an account exists: only trouble that isn't about the
    // address itself is shown.
    let trouble: string | null;
    try {
      const { error } = await createBrowserClient().auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}${RESET_CONFIRM_PATH}`,
      });
      trouble = error && resetEmailMessage(error);
    } catch (error) {
      trouble = resetEmailMessage(error as Error);
    }
    setBusy(false);
    if (trouble) return setProblem(trouble);
    setSent((n) => n + 1);
    setWait(WAIT_SECONDS);
  }

  if (sent > 0) {
    return (
      <AuthCard
        title="Check your email"
        subtitle={
          <>
            If <strong className="font-semibold text-ink-900 [overflow-wrap:anywhere]">{email.trim()}</strong> has a Foodo
            account, a link to choose a new password is on its way. It works once, on any device.
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-[14px] leading-5 text-ink-500">Nothing yet? Look in your spam folder too.</p>
          {problem && <Problem>{problem}</Problem>}
          <button type="button" onClick={() => send()} disabled={busy || wait > 0} className={authQuietBtn}>
            <span className="tabular">{busy ? "Sending…" : wait > 0 ? `Send again in ${wait}s` : "Send again"}</span>
          </button>
          <p role="status" className="sr-only">{sent > 1 ? "Sent again." : "Sent."}</p>
          <p className="text-center text-[14px] text-ink-500">
            <button
              type="button"
              onClick={() => {
                setSent(0);
                setWait(0);
                setProblem("");
              }}
              className={`${linkCls} cursor-pointer`}
            >
              Use a different email
            </button>
            <span aria-hidden className="mx-2">·</span>
            <Link href="/dashboard/login" className={linkCls}>Sign in</Link>
          </p>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title={linkExpired ? "That link has run out" : "Forgot your password?"}
      subtitle={
        linkExpired
          ? "Reset links work once, and only for a short time. Enter your email and we’ll send a new one."
          : "Enter the email you sign in with and we’ll send you a link to choose a new one."
      }
    >
      <form onSubmit={send} className="space-y-4">
        <EmailField value={email} onChange={setEmail} autoFocus />
        {problem && <Problem>{problem}</Problem>}
        <button type="submit" disabled={busy} className={authBtn}>{busy ? "Sending…" : "Send the link"}</button>
        <p className="text-center text-[14px] text-ink-500">
          Remembered it? <Link href="/dashboard/login" className={linkCls}>Sign in</Link>
        </p>
      </form>
    </AuthCard>
  );
}
