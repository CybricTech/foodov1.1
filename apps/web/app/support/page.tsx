import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { SUPPORT_EMAIL } from "@/lib/site";
import { HelpFooter, HelpHeader, COMPANY, supportMailto } from "../_components/legal-page";

const TITLE = "Support";
const DESCRIPTION =
  "Get help with Foodo: the Foodo Merchant app, the merchant dashboard, or an order you placed from a restaurant on Foodo.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/support" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/support", type: "website" },
};

const btn =
  "inline-flex h-11 items-center justify-center rounded-full bg-brand px-5 text-[15px] font-semibold text-on-brand hover:bg-brand-hover";

/** <details> rather than state: it opens before, and without, any script. */
function Topic({ title, children, action }: { title: string; children: ReactNode; action: ReactNode }) {
  return (
    <details className="group border-t border-ink-200/70 first:border-t-0">
      <summary className="flex min-h-[60px] cursor-pointer list-none items-center justify-between gap-4 px-5 py-3 text-[17px] font-semibold leading-6 text-ink-900 hover:bg-ink-25 [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown size={20} aria-hidden className="shrink-0 text-ink-500 transition-transform group-open:rotate-180" />
      </summary>
      <div className="px-5 pb-5 text-[16px] leading-6 text-ink-600 [&_strong]:font-semibold [&_strong]:text-ink-900">
        <div className="space-y-3">{children}</div>
        <div className="mt-4">{action}</div>
      </div>
    </details>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="mb-3 px-1 text-[15px] font-semibold text-ink-500">{title}</h2>
      <div className="overflow-hidden rounded-3xl border border-ink-200/70 bg-surface">{children}</div>
    </section>
  );
}

const Email = ({ subject, children = "Email us" }: { subject: string; children?: ReactNode }) => (
  <a href={supportMailto(subject)} className={btn}>{children}</a>
);

export default function SupportPage() {
  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <HelpHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <h1 className="font-display text-[32px] font-extrabold leading-9 text-ink-900 sm:text-[40px] sm:leading-[46px]">How can we help?</h1>

        <Group title="You ordered food">
          <Topic title="Something is wrong with my order" action={<Email subject="Order support" />}>
            <p>
              <strong>Contact the restaurant first.</strong> They made your food and can fix most things fastest. Their
              contact details are on their page.
            </p>
            <p>
              Still not sorted? Email us the restaurant’s name, your order number and the phone number you used at
              checkout.
            </p>
          </Topic>
          <Topic title="I have a question about a payment or refund" action={<Email subject="Payment support" />}>
            <p>Email us the restaurant’s name, your order number or payment reference, and the phone number you used at checkout.</p>
            <p><strong>Never send your full card number, PIN or one-time code.</strong> We’ll never ask for them.</p>
          </Topic>
        </Group>

        <Group title="You work at a restaurant on Foodo">
          <Topic title="I can’t sign in" action={<Link href="/forgot-password" className={btn}>Reset your password</Link>}>
            <p>We’ll email you a link that works on any device. Your new password works in the app and on the web.</p>
            <p>If you’re staff, the restaurant’s owner can also change your password in Settings, under Staff.</p>
          </Topic>
          <Topic title="I have a question about my payouts" action={<Email subject="Payouts" />}>
            <p>Your Wallet shows what you’re owed and what’s been paid. Your bank account is in Settings, under Payouts.</p>
            <p>If a payout looks wrong, email us your restaurant’s name, the date and the amount.</p>
          </Topic>
          <Topic title="Something in the app or dashboard isn’t working" action={<Email subject="Merchant support" />}>
            <p>
              Email us your restaurant’s name, what you were trying to do and what happened. A screenshot and your phone
              model or browser help us fix it sooner.
            </p>
          </Topic>
        </Group>

        <Group title="Your account and data">
          <Topic title="I want to delete my account or my data" action={<Link href="/delete-account" className={btn}>See how to delete it</Link>}>
            <p>You can ask at any time, in the app or by email. We’ll show you how, and what we have to keep.</p>
          </Topic>
        </Group>

        <p className="mt-8 px-1 text-[16px] leading-6 text-ink-600">
          Something else? Email{" "}
          <a href={supportMailto("Foodo support request")} className="font-semibold text-leaf-700 underline underline-offset-2">
            {SUPPORT_EMAIL}
          </a>
          .
        </p>
        <p className="mt-4 px-1 text-[13px] leading-5 text-ink-500">
          Foodo is operated by {COMPANY.legalName}, a private limited liability company incorporated in Nigeria,
          with its registered address at {COMPANY.address}.
        </p>
      </main>
      <HelpFooter />
    </div>
  );
}
