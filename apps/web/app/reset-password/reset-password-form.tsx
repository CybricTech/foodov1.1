"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { MIN_PASSWORD_LENGTH, codeMessage, isOffline, needsCode, newPasswordMessage } from "@foodo/utils";
import { AuthCard } from "../_components/auth-card";
import { CodeField, PasswordInput, Problem, authBtn } from "../_components/auth-fields";
import { accountKind } from "@/lib/account-kind";
import { createBrowserClient } from "@/lib/supabase/client";

type State = "checking" | "ready" | "missing" | "offline" | "done" | "done-sign-in";

/** Long enough to read "Password changed" before the dashboard opens. */
const READ_MS = 1800;

/**
 * Relies on the recovery session that /auth/confirm established (via
 * verifyOtp) in this browser's cookies. Without it (link opened twice, expired,
 * or someone navigating here directly) updateUser would fail, so we check up
 * front and point them back to /forgot-password.
 */
export function ResetPasswordForm() {
  const [state, setState] = useState<State>("checking");
  const [password, setPassword] = useState("");
  /** Only for the Foodo team: an account with an authenticator needs its code too. */
  const [askCode, setAskCode] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const check = useCallback(async () => {
    setState("checking");
    try {
      const { data, error } = await createBrowserClient().auth.getUser();
      setState(data.user ? "ready" : error && isOffline(error) ? "offline" : "missing");
    } catch {
      setState("offline");
    }
  }, []);

  useEffect(() => {
    void check();
  }, [check]);

  useEffect(() => {
    if (state !== "done") return;
    const t = setTimeout(() => window.location.replace("/dashboard"), READ_MS);
    return () => clearTimeout(t);
  }, [state]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (password.length < MIN_PASSWORD_LENGTH) return setProblem(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
    setBusy(true);
    setProblem("");
    const supabase = createBrowserClient();
    try {
      if (askCode) {
        const { data: factors } = await supabase.auth.mfa.listFactors();
        const { error: codeError } = await supabase.auth.mfa.challengeAndVerify({ factorId: factors?.totp[0]?.id ?? "", code });
        if (codeError) {
          setProblem(codeMessage(codeError));
          setBusy(false);
          return;
        }
      }
      const { data, error } = await supabase.auth.updateUser({ password });
      if (error) {
        if (needsCode(error)) setAskCode(true);
        setProblem(needsCode(error) ? "Enter the code from your authenticator app too." : newPasswordMessage(error));
        setBusy(false);
        return;
      }
      // Restaurants go straight in. Anyone else (the Foodo team, who also need
      // their authenticator code) signs in again from the start.
      const kind = await accountKind(supabase, data.user.id).catch(() => "unknown" as const);
      if (kind === "merchant") return setState("done");
      // This browser only: a global sign-out would stop orders on their tablet.
      await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
      setState("done-sign-in");
    } catch (error) {
      setProblem(newPasswordMessage(error as Error));
      setBusy(false);
    }
  }

  if (state === "checking") {
    return (
      <AuthCard title="Choose a new password">
        <p role="status" className="text-[15px] text-ink-500">Checking your link…</p>
      </AuthCard>
    );
  }
  if (state === "offline") {
    return (
      <AuthCard title="We can’t reach Foodo" subtitle="Check your connection, then try again.">
        <button type="button" onClick={check} className={authBtn}>Try again</button>
      </AuthCard>
    );
  }
  if (state === "missing") {
    return (
      <AuthCard title="That link has run out" subtitle="Reset links work once, and only for a short time.">
        <Link href="/forgot-password" className={authBtn}>Get a new link</Link>
      </AuthCard>
    );
  }
  if (state === "done") {
    return (
      <AuthCard title="Password changed" subtitle="Opening your dashboard… Use the new password in the Foodo Merchant app too.">
        <a href="/dashboard" className={authBtn}>Open your dashboard</a>
      </AuthCard>
    );
  }
  if (state === "done-sign-in") {
    return (
      <AuthCard title="Password changed" subtitle="Sign in with your new password.">
        <a href="/dashboard/login" className={authBtn}>Sign in</a>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Choose a new password" subtitle="You’ll use it here and in the Foodo Merchant app.">
      <form onSubmit={save} className="space-y-4">
        <PasswordInput
          label="New password"
          hint={`At least ${MIN_PASSWORD_LENGTH} characters.`}
          value={password}
          onChange={(v) => {
            setPassword(v);
            setProblem("");
          }}
          invalid={!!problem}
          autoFocus
          isNew
        />
        {askCode && <CodeField value={code} onChange={setCode} />}
        {problem && <Problem>{problem}</Problem>}
        <button type="submit" disabled={busy} className={authBtn}>{busy ? "Saving…" : "Save password"}</button>
      </form>
    </AuthCard>
  );
}
