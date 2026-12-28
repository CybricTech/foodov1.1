"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { AuthError } from "@supabase/supabase-js";
import { codeMessage, signInMessage } from "@foodo/utils";
import { AuthCard } from "@/app/_components/auth-card";
import { CodeField, EmailField, PasswordInput, Problem, authBtn } from "@/app/_components/auth-fields";
import { accountKind } from "@/lib/account-kind";
import { assuranceLevel } from "@/lib/assurance-level";
import { createBrowserClient } from "@/lib/supabase/client";
import { afterSignIn } from "@/lib/safe-redirect";

type Step =
  | { name: "password" }
  | { name: "code"; factorId: string }
  /** First time: no authenticator on this account yet, so it's set up now. */
  | { name: "setup"; factorId: string; qr: string; secret: string };

/** The library hands over raw SVG after "data:…,"; a "#" in it would end the address. */
function svgImage(dataUrl: string): string {
  return `data:image/svg+xml,${encodeURIComponent(dataUrl.slice(dataUrl.indexOf(",") + 1))}`;
}

/**
 * The admin always takes a password AND an authenticator code. The server checks
 * both on every admin page and request (lib/admin-access.ts); this only collects
 * them.
 */
export function AdminLoginForm() {
  const redirect = useSearchParams().get("redirect");
  const [supabase] = useState(() => createBrowserClient());
  const [step, setStep] = useState<Step>({ name: "password" });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const open = useCallback(() => {
    // A full page load, so the server sees the new session.
    window.location.href = afterSignIn(redirect, window.location.hash, "/admin");
  }, [redirect]);

  /** What a signed-in admin still has to do. */
  const next = useCallback(async () => {
    const { data: factors, error } = await supabase.auth.mfa.listFactors();
    if (error) throw error;
    const verified = factors.totp[0];
    if (verified) return setStep({ name: "code", factorId: verified.id });
    // A setup that was started and abandoned: its secret can't be shown again.
    for (const old of factors.all.filter((f) => f.factor_type === "totp" && f.status !== "verified")) {
      await supabase.auth.mfa.unenroll({ factorId: old.id });
    }
    const { data, error: enrolError } = await supabase.auth.mfa.enroll({ factorType: "totp", issuer: "Foodo Admin" });
    if (enrolError) throw enrolError;
    setStep({ name: "setup", factorId: data.id, qr: svgImage(data.totp.qr_code), secret: data.totp.secret });
  }, [supabase]);

  // Already signed in with a password (the server sent them back for the code).
  useEffect(() => {
    let gone = false;
    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session || assuranceLevel(data.session.access_token) === "aal2") return;
      if ((await accountKind(supabase, data.session.user.id)) === "admin" && !gone) await next();
    })().catch((e) => {
      if (!gone) setProblem(codeMessage(e as AuthError));
    });
    return () => {
      gone = true;
    };
  }, [supabase, next]);

  async function submitPassword(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setProblem("");
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) return setProblem(signInMessage(error));
      const kind = await accountKind(supabase, data.user.id);
      if (kind !== "admin") {
        // This browser only: a restaurant's other devices stay signed in.
        await supabase.auth.signOut({ scope: "local" });
        return setProblem(kind === "unknown" ? signInMessage({}) : "This account can’t open the admin.");
      }
      try {
        await next();
      } catch (error) {
        setProblem(codeMessage(error as AuthError));
      }
    } catch (error) {
      setProblem(signInMessage(error as Error));
    } finally {
      setBusy(false);
    }
  }

  async function submitCode(e: React.FormEvent) {
    e.preventDefault();
    if (busy || step.name === "password") return;
    if (code.length < 6) return setProblem("Enter all 6 digits.");
    setBusy(true);
    setProblem("");
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: step.factorId, code });
      if (!error) return open();
      setProblem(codeMessage(error));
    } catch (error) {
      setProblem(codeMessage(error as Error));
    }
    setCode("");
    setBusy(false);
  }

  if (step.name === "password") {
    return (
      <AuthCard title="Foodo admin" subtitle="For the Foodo team. You’ll need your authenticator app.">
        <form onSubmit={submitPassword} className="space-y-4">
          <EmailField value={email} onChange={setEmail} autoFocus />
          <PasswordInput label="Password" value={password} onChange={setPassword} />
          {problem && <Problem>{problem}</Problem>}
          <button type="submit" disabled={busy} className={authBtn}>{busy ? "Checking…" : "Continue"}</button>
        </form>
      </AuthCard>
    );
  }

  const setup = step.name === "setup";
  return (
    <AuthCard
      title={setup ? "Set up your authenticator" : "Enter your code"}
      subtitle={
        setup
          ? "The admin now needs a code as well as your password. You only set this up once."
          : "Open your authenticator app and type the code for Foodo Admin."
      }
    >
      <form onSubmit={submitCode} className="space-y-4">
        {setup && (
          <ol className="list-decimal space-y-4 pl-5 text-[15px] leading-6 text-ink-700 marker:text-ink-400">
            <li>Get an authenticator app, such as Google Authenticator, if you don’t have one.</li>
            <li>
              Scan this with it.
              {/* eslint-disable-next-line @next/next/no-img-element -- a data: image from the auth service */}
              <img src={step.qr} alt="QR code for your authenticator app" width={176} height={176} className="mt-3 rounded-2xl bg-white p-3 !filter-none" />
              <details className="mt-3 text-[14px]">
                <summary className="cursor-pointer font-semibold text-leaf-700">Can’t scan it?</summary>
                <p className="mt-1.5 text-ink-500">Type this key into the app instead:</p>
                <p className="mt-1 select-all break-all font-mono text-[14px] text-ink-900">{step.secret}</p>
              </details>
            </li>
            <li>Type the code it shows.</li>
          </ol>
        )}
        <CodeField value={code} onChange={setCode} invalid={!!problem} autoFocus={!setup} />
        {problem && <Problem>{problem}</Problem>}
        <button type="submit" disabled={busy} className={authBtn}>{busy ? "Checking…" : setup ? "Finish and open the admin" : "Open the admin"}</button>
        {!setup && (
          <p className="text-[13px] leading-5 text-ink-500">
            Lost your phone? Whoever manages Foodo’s Supabase can remove your authenticator, and you’ll set up a new one here.
          </p>
        )}
      </form>
    </AuthCard>
  );
}
