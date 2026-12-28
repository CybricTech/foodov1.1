import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@foodo/ui";

/**
 * The one shell for signing in, asking for a reset link and choosing a new
 * password. Follows the light / dark theme; whoever renders it outside
 * /dashboard mounts <ThemeRoot /> (the dashboard layout already does).
 */
export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-[100dvh] flex-col bg-canvas px-4 pb-8 pt-10 sm:justify-center sm:py-12">
      <main className="mx-auto w-full max-w-[400px]">
        <Logo className="mx-auto !h-8" />
        <div className="mt-8 rounded-3xl border border-ink-200/70 bg-surface p-5 sm:p-7">
          <h1 className="font-display text-[26px] font-extrabold leading-8 text-ink-900">{title}</h1>
          {subtitle && <p className="mt-1.5 text-[15px] leading-6 text-ink-500">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
        <p className="mt-6 text-center text-[14px] text-ink-500">
          Need help?{" "}
          <Link href="/support" className={linkCls}>
            Contact support
          </Link>
        </p>
      </main>
    </div>
  );
}

export const linkCls = "font-semibold text-leaf-700 underline-offset-2 hover:underline";
