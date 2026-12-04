"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import Image from "next/image";
import posthog from "posthog-js";
import { createBrowserClient } from "@/lib/supabase/client";
import { safeRedirect } from "@/lib/safe-redirect";

export default function MerchantLoginPage() {
  return (
    <Suspense>
      <MerchantLoginForm />
    </Suspense>
  );
}

function MerchantLoginForm() {
  const searchParams = useSearchParams();
  const redirect = safeRedirect(searchParams.get("redirect"), "/dashboard");
  const supabase = createBrowserClient();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (signInError) {
      setError(signInError.message);
      setLoading(false);
      return;
    }

    posthog.identify(email.trim());
    posthog.capture("merchant_login", { email: email.trim() });

    window.location.href = redirect;
  }

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <Image src="/logo.png" alt="Foodo" width={120} height={40} className="h-10 w-auto mx-auto mb-6" />
          <h1 className="text-2xl font-bold text-ink-900">Merchant Login</h1>
          <p className="text-sm text-ink-400 mt-1">
            Sign in to manage your restaurant
          </p>
        </div>

        <form onSubmit={handleLogin} className="bg-surface rounded-2xl border border-ink-100 p-6 space-y-4">
          <div>
            <label className="block text-sm font-medium text-ink-500 mb-1">
              Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoFocus
              className="w-full px-4 py-3 rounded-xl border border-ink-200 text-sm text-ink-900 focus:outline-none focus:ring-2 focus:ring-leaf-500/20 focus:border-leaf-500"
              placeholder="you@restaurant.com"
            />
          </div>

          <div>
            <div className="flex items-baseline justify-between mb-1">
              <label className="block text-sm font-medium text-ink-500">
                Password
              </label>
              <a href="/forgot-password" className="text-xs font-semibold text-leaf-500 hover:underline">
                Forgot password?
              </a>
            </div>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full px-4 py-3 rounded-xl border border-ink-200 text-sm text-ink-900 focus:outline-none focus:ring-2 focus:ring-leaf-500/20 focus:border-leaf-500"
              placeholder="••••••••"
            />
          </div>

          {error && (
            <p className="text-sm text-pepper-500 bg-pepper-100 px-4 py-2 rounded-xl">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-brand hover:bg-brand-hover disabled:opacity-60 text-white font-semibold py-3 rounded-xl transition-colors"
          >
            {loading ? "Signing in…" : "Sign in"}
          </button>
        </form>
      </div>
    </div>
  );
}
