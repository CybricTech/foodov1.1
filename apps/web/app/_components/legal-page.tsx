import Link from "next/link";
import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { Logo } from "@foodo/ui";
import { SUPPORT_EMAIL, apexOrigin } from "@/lib/site";
import { ContentsBar, ContentsList, type TocItem } from "./legal-contents";

/**
 * Shared shell for the public legal / help pages (/privacy, /terms, /support,
 * /delete-account). These are opened from the Foodo Merchant app and from the
 * App Store / Google Play listings, so they must read well at phone widths.
 *
 * Server component, no data fetching — every page using it renders statically.
 */

export const LEGAL_EFFECTIVE_DATE = "14 September 2026";

export const COMPANY = {
  legalName: "OSpace Technologies Ltd",
  address: "16 Ahmed Joda Crescent, Kado, Abuja, Nigeria",
} as const;

// No @tailwindcss/typography in this app, so body copy is styled with
// descendant arbitrary variants scoped to the article body.
const PROSE =
  "text-[16px] leading-7 text-ink-700 break-words " +
  "[&_p]:mb-4 [&_ul]:mb-4 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:mb-4 [&_ol]:list-decimal [&_ol]:pl-5 " +
  "[&_li]:mb-2 [&_li]:pl-1 marker:[&_li]:text-ink-400 [&_h3]:mt-6 [&_h3]:mb-2 [&_h3]:text-[17px] [&_h3]:font-semibold [&_h3]:text-ink-900 " +
  "[&_a]:text-leaf-700 [&_a]:underline [&_a]:underline-offset-2 hover:[&_a]:text-leaf-800 " +
  "[&_strong]:font-semibold [&_strong]:text-ink-900";

export type { TocItem };

export function LegalPage({
  title,
  lastUpdated,
  intro,
  summary,
  toc,
  children,
}: {
  title: string;
  lastUpdated?: string;
  intro?: ReactNode;
  /** The gist in plain words. A reading aid: the full text is what applies. */
  summary?: ReactNode[];
  toc?: TocItem[];
  children: ReactNode;
}) {
  const hasToc = !!toc?.length;
  return (
    <div className="min-h-screen bg-canvas">
      <HelpHeader />

      {hasToc && <ContentsBar items={toc} />}

      <div className={hasToc ? "mx-auto max-w-5xl gap-12 px-4 sm:px-6 lg:grid lg:grid-cols-[240px_minmax(0,1fr)]" : "mx-auto max-w-3xl px-4 sm:px-6"}>
        {hasToc && <ContentsList items={toc} />}

        <main className="min-w-0 max-w-3xl py-8 sm:py-12">
          <header className="mb-10">
            <h1 className="font-display text-[32px] font-extrabold leading-9 text-ink-900 sm:text-[40px] sm:leading-[46px]">{title}</h1>
            {lastUpdated && <p className="mt-2 text-[15px] text-ink-500">Last updated: {lastUpdated}</p>}
            {summary && (
              <section aria-labelledby="in-short" className="mt-6 rounded-3xl border border-ink-200/70 bg-surface p-5 sm:p-6">
                <h2 id="in-short" className="font-display text-[20px] font-bold text-ink-900">In short</h2>
                <ul className="mt-3 space-y-2.5">
                  {summary.map((line, i) => (
                    <li key={i} className="flex gap-3 text-[16px] leading-6 text-ink-700">
                      <Check size={18} aria-hidden className="mt-[3px] shrink-0 text-leaf-600" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-4 text-[14px] leading-5 text-ink-500">
                  This is only a guide. The full text below is what applies.
                </p>
              </section>
            )}
            {intro && <div className={`mt-6 ${PROSE} [&_p:last-child]:mb-0`}>{intro}</div>}
          </header>

          <div className={PROSE}>{children}</div>
        </main>
      </div>

      <HelpFooter />
    </div>
  );
}

export function LegalSection({ id, number, title, children }: {
  id: string;
  number?: number;
  title: string;
  children: ReactNode;
}) {
  return (
    // The phone's contents bar covers the top 52px, so sections stop below it.
    <section id={id} className="mb-10 scroll-mt-20 lg:scroll-mt-8">
      <h2 className="mb-3 font-display text-[22px] font-bold leading-7 text-ink-900 sm:text-[24px]">
        {number !== undefined && <span className="mr-2 text-ink-400">{number}.</span>}
        {title}
      </h2>
      {children}
    </section>
  );
}

export function SupportEmailLink({ subject }: { subject?: string }) {
  return <a href={supportMailto(subject)}>{SUPPORT_EMAIL}</a>;
}

export function supportMailto(subject?: string): string {
  return subject ? `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}` : `mailto:${SUPPORT_EMAIL}`;
}

export function HelpHeader() {
  return (
    <header className="border-b border-ink-200/70 bg-surface">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
        <a href={apexOrigin()} aria-label="Foodo home" className="flex h-11 items-center">
          <Logo className="!h-6" />
        </a>
        <Link
          href="/dashboard/login"
          className="inline-flex h-11 items-center rounded-full px-4 text-[15px] font-semibold text-ink-900 ring-1 ring-inset ring-ink-200 hover:bg-ink-50"
        >
          Sign in
        </Link>
      </div>
    </header>
  );
}

const FOOTER_LINKS = [
  { label: "Support", href: "/support" },
  { label: "Privacy Policy", href: "/privacy" },
  { label: "Terms of Service", href: "/terms" },
  { label: "Delete your account", href: "/delete-account" },
];

export function HelpFooter() {
  return (
    <footer className="border-t border-ink-200/70 px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-5xl">
        <ul className="flex flex-wrap gap-x-6">
          {FOOTER_LINKS.map((link) => (
            <li key={link.href}>
              <Link href={link.href} className="inline-flex h-11 items-center text-[15px] font-medium text-ink-700 underline-offset-2 hover:underline">
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[13px] leading-5 text-ink-500">
          &copy; {new Date().getFullYear()} {COMPANY.legalName}. {COMPANY.address}.
        </p>
      </div>
    </footer>
  );
}
