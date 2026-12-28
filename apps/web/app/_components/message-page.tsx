import type { ReactNode } from "react";
import { Logo } from "@foodo/ui";

export const messageBtn =
  "inline-flex h-12 w-full items-center justify-center rounded-full bg-brand px-6 text-[16px] font-semibold text-on-brand transition-colors hover:bg-brand-hover cursor-pointer";

/**
 * A whole page that says one thing and offers a way on: not found, something
 * went wrong, no connection. `logo` is off on storefronts, which wear the
 * restaurant's brand and not ours.
 */
export function MessagePage({ title, text, children, reference, logo = true }: {
  title: string;
  text: ReactNode;
  children?: ReactNode;
  reference?: string;
  logo?: boolean;
}) {
  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-canvas px-6 py-12 text-center">
      {logo && <Logo className="mb-10 !h-7" />}
      <h1 className="max-w-md text-balance font-display text-[28px] font-extrabold leading-9 text-ink-900">{title}</h1>
      <p className="mt-2 max-w-sm text-pretty text-[16px] leading-6 text-ink-500">{text}</p>
      {children && <div className="mt-7 w-full max-w-[280px]">{children}</div>}
      {reference && <p className="mt-8 text-[13px] text-ink-500">If you contact support, quote {reference}</p>}
    </main>
  );
}
