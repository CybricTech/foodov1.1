"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import posthog from "posthog-js";
import { signInMessage } from "@foodo/utils";
import { AuthCard, linkCls } from "@/app/_components/auth-card";
import { EmailField, PasswordInput, Problem, authBtn, authQuietBtn } from "@/app/_components/auth-fields";
import { accountKind } from "@/lib/account-kind";
import { createBrowserClient } from "@/lib/supabase/client";
import { afterSignIn } from "@/lib/safe-redirect";

/** Signed in, but to an account that can't open the dashboard. */
type Blocked = { email: string; admin: boolean };

export function LoginForm() {
  const redirect = useSearchParams().get("redirect");
  const [supabase] = useState(() => createBrowserClient());
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [blocked, setBlocked] = useState<Blocked | null>(null);

  // The dashboard sends an account it can't open back here. Say so, rather than
  // showing an empty form as if nothing had happened.
  useEffect(() => {
    let gone = false;
    void (async () => {
      const { data } = await supabase.auth.getSession();
      const user = data.session?.user;
      if (!user) return;
      const kind = await accountKind(supabase, user.id);
      if (!gone && (kind === "none" || kind === "admin")) setBlocked({ email: user.email ?? "", admin: kind === "admin" });
    })().catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [supabase]);

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setProblem("");
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        setProblem(signInMessage(error));
        setBusy(false);
        return;
      }
      const kind = await accountKind(supabase, data.user.id);
      if (kind === "none" || kind === "admin") {
        setBlocked({ email: data.user.email ?? email.trim(), admin: kind === "admin" });
        setBusy(false);
        return;
      }
      posthog.identify(email.trim());
      posthog.capture("merchant_login", { email: email.trim() });
      // A full page load, so the server sees the new session.
      window.location.href = afterSignIn(redirect, window.location.hash);
    } catch (error) {
      setProblem(signInMessage(error as Error));
      setBusy(false);
    }
  }

  async function switchAccount() {
    setBusy(true);
    // This browser only: signing out everywhere would stop orders on their tablet.
    await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
    setBlocked(null);
    setPassword("");
    setBusy(false);
  }

  if (blocked) {
    return (
      <AuthCard
        title={blocked.admin ? "This is a Foodo team account" : "This account isn’t linked to a restaurant"}
        subtitle={
          <>
            You’re signed in as <strong className="font-semibold text-ink-900 [overflow-wrap:anywhere]">{blocked.email}</strong>.{" "}
            {blocked.admin
              ? "It opens the admin, not a restaurant’s dashboard."
              : "If you work at a restaurant on Foodo, ask the owner to add you as staff. If it’s your restaurant, contact support."}
          </>
        }
      >
        <div className="space-y-2.5">
          {/* Its own sign-in, not /admin: that's where the authenticator code is asked for. */}
          {blocked.admin && <a href="/admin/login" className={authBtn}>Go to the admin sign-in</a>}
          <button type="button" onClick={switchAccount} disabled={busy} className={blocked.admin ? authQuietBtn : authBtn}>
            Use another account
          </button>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Sign in" subtitle="Your orders, menu and money, in one place.">
      <form onSubmit={signIn} className="space-y-4">
        <EmailField value={email} onChange={setEmail} autoFocus />
        <PasswordInput
          label="Password"
          value={password}
          onChange={setPassword}
          aside={<Link href="/forgot-password" className={`text-[14px] ${linkCls}`}>Forgot password?</Link>}
        />
        {problem && <Problem>{problem}</Problem>}
        <button type="submit" disabled={busy} className={authBtn}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </AuthCard>
  );
}
