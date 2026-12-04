"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Bike, Check, Copy, Share2, TriangleAlert, Wallet } from "lucide-react";
import { formatKobo, type OpeningHours, type WrappedEdition } from "@foodo/utils";
import { createBrowserClient } from "@/lib/supabase/client";
import { WhatsNew, type ChangelogEntry } from "@/components/dashboard/whats-new";
import { KitchynWrapped } from "@/components/dashboard/wrapped/kitchyn-wrapped";
import { paceLine, type TodayPace } from "@/lib/home/today-pace";
import { StoreSwitch } from "./store-switch";

export interface NeedsYou {
  newCount: number;
  missedCount: number;
  /** Order numbers whose Bolt rider is waiting at the counter. */
  riderAtCounter: string[];
  /** Order numbers no rider could be found for. */
  noRider: string[];
}

export interface HomeProps {
  userId: string;
  restaurant: {
    id: string;
    name: string;
    acceptsOrders: boolean;
    closureMessage: string | null;
    closureHistory: string[];
    openingHours: OpeningHours | null;
  };
  storefront: { host: string; url: string };
  pace: TodayPace;
  needs: NeedsYou;
  expectedPayoutKobo: number;
  changelog: { entries: ChangelogEntry[]; lastSeenAt: string | null };
  wrapped: { edition: WrappedEdition | null; lastSeenKey: string | null };
}

/**
 * The merchant's Home: what needs you, whether you're open, how today is
 * going, money on its way, and your link. Analytics and the order board do
 * the deep work; this is the glance.
 */
export function HomeClient({
  userId,
  restaurant,
  storefront,
  pace,
  needs,
  expectedPayoutKobo,
  changelog,
  wrapped,
}: HomeProps) {
  useLiveRefresh(restaurant.id);
  const now = new Date();
  const date = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short", timeZone: "Africa/Lagos" });
  const line = paceLine(pace);

  return (
    <div className="min-h-screen bg-canvas pb-28 md:pb-12">
      <div className="max-w-5xl px-4 md:px-8">
      <header className="flex items-end justify-between gap-4 pt-7 pb-5">
        <div className="min-w-0">
          <p className="text-sm text-ink-500">{date}</p>
          <h1 className="mt-1 truncate font-display text-[32px] font-extrabold leading-[38px] tracking-[-0.02em] text-ink-900">
            {restaurant.name}
          </h1>
        </div>
        <div className="flex flex-shrink-0 items-center gap-2">
          <KitchynWrapped userId={userId} edition={wrapped.edition} lastSeenKey={wrapped.lastSeenKey} autoOpen={false} />
          <WhatsNew userId={userId} entries={changelog.entries} lastSeenAt={changelog.lastSeenAt} autoOpen={false} />
        </div>
      </header>

      <div className="grid gap-4 md:grid-cols-2">
        <NeedsYouStrip needs={needs} />

        <div className="md:col-span-2">
        <StoreSwitch
          restaurantId={restaurant.id}
          initialAcceptsOrders={restaurant.acceptsOrders}
          initialClosureMessage={restaurant.closureMessage}
          initialHistory={restaurant.closureHistory}
          openingHours={restaurant.openingHours}
        />
        </div>

        {/* Today */}
        <section className="rounded-2xl border border-ink-200/70 bg-surface p-5">
          <p className="text-sm font-medium text-ink-500">Today so far</p>
          <p className="mt-2 font-display text-[40px] font-extrabold leading-[44px] tracking-[-0.02em] text-ink-900 tabular-nums">
            {formatKobo(pace.todayKobo)}
          </p>
          <p className="mt-1.5 text-[15px] text-ink-600">
            {pace.todayCount === 0
              ? "No orders yet today."
              : `From ${pace.todayCount} ${pace.todayCount === 1 ? "order" : "orders"}.`}
            {line && (
              <span className={pace.verdict === "busier" ? " font-medium text-leaf-700" : " text-ink-500"}> {line}</span>
            )}
          </p>
          <Link
            href="/dashboard/analytics"
            className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-leaf-700 hover:underline underline-offset-4"
          >
            See analytics <ArrowRight size={14} />
          </Link>
        </section>

        {/* Money on its way */}
        <section className="rounded-2xl border border-ink-200/70 bg-surface p-5">
          <p className="flex items-center gap-1.5 text-sm font-medium text-ink-500">
            <Wallet size={15} /> Expected payout
          </p>
          <p className="mt-2 font-display text-[40px] font-extrabold leading-[44px] tracking-[-0.02em] text-ink-900 tabular-nums">
            {formatKobo(expectedPayoutKobo)}
          </p>
          <p className="mt-1.5 text-[15px] text-ink-600">Earned and on its way to your bank account.</p>
          <Link
            href="/dashboard/wallet"
            className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-leaf-700 hover:underline underline-offset-4"
          >
            Open wallet <ArrowRight size={14} />
          </Link>
        </section>

        <StorefrontLink host={storefront.host} url={storefront.url} name={restaurant.name} />
      </div>
      </div>
    </div>
  );
}

function NeedsYouStrip({ needs }: { needs: NeedsYou }) {
  const items: { key: string; text: string; tone: "new" | "alert" | "rider" }[] = [];
  if (needs.newCount > 0)
    items.push({ key: "new", text: `${needs.newCount} new ${needs.newCount === 1 ? "order" : "orders"}`, tone: "new" });
  for (const n of needs.riderAtCounter)
    items.push({ key: `at-${n}`, text: `Your rider is at the counter for #${n}`, tone: "rider" });
  for (const n of needs.noRider) items.push({ key: `none-${n}`, text: `No rider yet for #${n}`, tone: "alert" });
  if (needs.missedCount > 0)
    items.push({
      key: "missed",
      text: `${needs.missedCount} ${needs.missedCount === 1 ? "order" : "orders"} never accepted`,
      tone: "alert",
    });
  if (items.length === 0) return null;

  return (
    <Link
      href="/dashboard/orders"
      className="group flex items-center gap-4 rounded-2xl bg-saffron-100 px-5 py-4 transition-colors hover:bg-saffron-200 md:col-span-2"
    >
      <span className="relative flex size-3 flex-shrink-0" aria-hidden>
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-saffron-500 opacity-75" />
        <span className="relative inline-flex size-3 rounded-full bg-saffron-500" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-ink-600">Needs you</p>
        <ul className="mt-0.5 flex flex-wrap gap-x-4 gap-y-1">
          {items.map((i) => (
            <li key={i.key} className="flex items-center gap-1.5 text-[17px] font-semibold text-ink-900">
              {i.tone === "rider" && <Bike size={16} className="text-leaf-700" />}
              {i.tone === "alert" && <TriangleAlert size={16} className="text-pepper-600" />}
              {i.text}
            </li>
          ))}
        </ul>
      </div>
      <span className="flex flex-shrink-0 items-center gap-1 text-sm font-semibold text-ink-900">
        Open orders <ArrowRight size={16} className="transition-transform duration-150 group-hover:translate-x-0.5" />
      </span>
    </Link>
  );
}

function StorefrontLink({ host, url, name }: { host: string; url: string; name: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked: the link is on screen to copy by hand.
    }
  }

  async function share() {
    const text = `Order from ${name} here: ${url}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: name, text, url });
        return;
      } catch {
        // Dismissed or unsupported: fall through to WhatsApp.
      }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  }

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-ink-200/70 bg-surface p-5 sm:flex-row sm:items-center md:col-span-2">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-ink-500">Your storefront</p>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 block truncate text-[20px] font-semibold text-leaf-700 hover:underline underline-offset-4"
        >
          {host}
        </a>
        <p className="mt-0.5 text-[15px] text-ink-500">Share it on WhatsApp and Instagram. Every order is yours.</p>
      </div>
      <div className="flex gap-2">
        <button
          onClick={copy}
          className="flex h-11 items-center gap-2 rounded-xl px-4 text-[15px] font-semibold text-leaf-700 ring-1 ring-inset ring-leaf-700/80 hover:bg-leaf-50 cursor-pointer"
        >
          {copied ? <Check size={16} /> : <Copy size={16} />}
          {copied ? "Copied" : "Copy"}
        </button>
        <button
          onClick={share}
          className="flex h-11 items-center gap-2 rounded-xl bg-brand px-4 text-[15px] font-semibold text-on-brand hover:bg-brand-hover cursor-pointer"
        >
          <Share2 size={16} />
          Share
        </button>
      </div>
    </section>
  );
}

/** Re-render from the server when an order changes, so Needs you stays true. */
function useLiveRefresh(restaurantId: string) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const supabase = createBrowserClient();
    const refresh = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => router.refresh(), 1200);
    };
    const channel = supabase
      .channel(`home-${restaurantId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "orders", filter: `restaurant_id=eq.${restaurantId}` },
        refresh,
      )
      .subscribe();
    // Rider states arrive from Bolt, not as order rows: re-check each minute.
    const poll = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 60_000);
    return () => {
      channel.unsubscribe();
      clearInterval(poll);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [restaurantId, router]);
}
