"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bike, Check, ChevronRight, Copy, Settings, Share2, Star, TriangleAlert, Wallet } from "lucide-react";
import { formatKobo, type OpeningHours, type WrappedEdition } from "@foodo/utils";
import { createBrowserClient } from "@/lib/supabase/client";
import { WhatsNew, type ChangelogEntry } from "@/components/dashboard/whats-new";
import { KitchynWrapped } from "@/components/dashboard/wrapped/kitchyn-wrapped";
import type { TodayPace } from "@/lib/home/today-pace";
import { LiveKitchen, type Live } from "./live-kitchen";
import { SalesCard } from "./sales-card";
import { StoreSwitch } from "./store-switch";
import { useShareLink, type ShareLink } from "./use-share-link";

export interface NeedsYou {
  newCount: number;
  /** The new order that has waited longest. */
  oldestNew: { number: string; minutes: number } | null;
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
  /** Today's paid sales per Lagos hour, in kobo. */
  hourly: number[];
  /** The hour it is now in Lagos (0–23). */
  nowHour: number;
  /** Live orders by stage, as on the order board. */
  live: Live;
  rating: { average: number; count: number };
  needs: NeedsYou;
  /** What can be withdrawn now, or everything owed while payouts are made by hand. Null when it couldn't be read. */
  wallet: { kobo: number | null; withdrawable: boolean };
  changelog: { entries: ChangelogEntry[]; lastSeenAt: string | null };
  wrapped: { edition: WrappedEdition | null; lastSeenKey: string | null };
}

/**
 * The merchant's Home (bold redesign agreed 1 Jan 2027): a new order takes over
 * the top; then today's sales and the day to beat, the kitchen in motion, money
 * and rating. Before the first sale, it leads with the link that brings one.
 */
export function HomeClient({
  userId,
  restaurant,
  storefront,
  pace,
  hourly,
  nowHour,
  live,
  rating,
  needs,
  wallet,
  changelog,
  wrapped,
}: HomeProps) {
  useLiveRefresh(restaurant.id);
  const [taking, setTaking] = useState(restaurant.acceptsOrders);
  const date = new Date().toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "short",
    timeZone: "Africa/Lagos",
  });
  const link: ShareLink = { ...storefront, name: restaurant.name };

  return (
    <div className="min-h-screen bg-canvas pb-28 md:pb-12">
      <div className="mx-auto max-w-5xl px-4 md:px-8">
        <header className="pt-5 pb-4 md:pt-8">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-ink-500">{date}</p>
            <div className="flex items-center gap-1.5">
              <KitchynWrapped userId={userId} edition={wrapped.edition} lastSeenKey={wrapped.lastSeenKey} autoOpen={false} />
              <WhatsNew userId={userId} entries={changelog.entries} lastSeenAt={changelog.lastSeenAt} autoOpen={false} />
              <Link
                href="/dashboard/settings"
                aria-label="Settings"
                className="flex size-9 items-center justify-center rounded-full text-ink-600 transition-colors hover:bg-ink-100 md:hidden"
              >
                <Settings size={19} strokeWidth={1.9} />
              </Link>
            </div>
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-3">
            <h1 className="min-w-0 truncate font-display text-[28px] font-extrabold leading-[34px] tracking-[-0.02em] text-ink-900 md:text-[34px] md:leading-10">
              {restaurant.name}
            </h1>
            <StoreSwitch
              restaurantId={restaurant.id}
              initialAcceptsOrders={restaurant.acceptsOrders}
              initialClosureMessage={restaurant.closureMessage}
              initialHistory={restaurant.closureHistory}
              openingHours={restaurant.openingHours}
              onChange={setTaking}
            />
          </div>
        </header>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] md:gap-4">
          <NewOrders count={needs.newCount} oldest={needs.oldestNew} />
          <NeedsYouStrip needs={needs} />

          <SalesCard restaurantId={restaurant.id} pace={pace} hourly={hourly} nowHour={nowHour} taking={taking} link={link} />

          <div className="grid grid-cols-1 content-start gap-3 md:gap-4">
            <LiveKitchen live={live} />
            <div className="grid grid-cols-2 gap-3 md:gap-4">
              <Link
                href="/dashboard/wallet"
                className="flex min-h-[148px] flex-col rounded-3xl bg-leaf-100 p-4 transition-colors hover:bg-leaf-200"
              >
                <span className="flex items-center justify-between text-leaf-800">
                  <Wallet size={22} />
                  <ChevronRight size={18} />
                </span>
                <span className="mt-auto break-words font-display text-[clamp(20px,6vw,26px)] font-extrabold leading-tight tracking-[-0.02em] tabular-nums text-ink-900">
                  {wallet.kobo === null ? "—" : formatKobo(wallet.kobo)}
                </span>
                <span className="mt-0.5 text-[13px] leading-[18px] text-ink-700">
                  {wallet.withdrawable ? "Ready to withdraw" : "Not yet sent to your bank"}
                </span>
              </Link>
              <div className="flex min-h-[148px] flex-col rounded-3xl bg-saffron-100 p-4">
                <Star size={22} className="fill-current text-saffron-600" />
                <span className="mt-auto font-display text-[clamp(20px,6vw,26px)] font-extrabold leading-tight tracking-[-0.02em] tabular-nums text-ink-900">
                  {rating.count > 0 ? rating.average.toFixed(1) : "New"}
                </span>
                <span className="mt-0.5 text-[13px] leading-[18px] text-ink-700">
                  {rating.count > 0 ? `From ${rating.count} ${rating.count === 1 ? "review" : "reviews"}` : "No reviews yet"}
                </span>
              </div>
            </div>
            {/* Before the first sale, the big card is the link. */}
            {pace.todayCount > 0 && <StorefrontLink link={link} />}
          </div>
        </div>
      </div>
    </div>
  );
}

/** A new order outranks everything else on the page. */
function NewOrders({ count, oldest }: { count: number; oldest: NeedsYou["oldestNew"] }) {
  if (count === 0 || !oldest) return null;
  const waited = oldest.minutes < 1 ? "just came in" : `has waited ${oldest.minutes} min`;
  return (
    <section
      key={count}
      role="status"
      className="flex animate-pop-in flex-col gap-4 rounded-3xl bg-accent p-5 text-on-accent motion-reduce:animate-none sm:flex-row sm:items-center sm:justify-between md:col-span-2 md:px-6"
    >
      <div className="min-w-0">
        <h2 className="font-display text-[30px] font-extrabold leading-[34px] tracking-[-0.02em]">
          {count === 1 ? "New order!" : `${count} new orders!`}
        </h2>
        <p className="mt-0.5 text-[15px] font-medium">
          #{oldest.number} {waited}
        </p>
      </div>
      <Link
        href="/dashboard/orders"
        className="flex h-[52px] flex-shrink-0 items-center justify-center gap-1 rounded-full bg-on-accent px-8 text-[16px] font-bold text-white transition-opacity hover:opacity-90"
      >
        {count === 1 ? "See order" : "See orders"} <ChevronRight size={19} />
      </Link>
    </section>
  );
}

/** Everything else that needs a person: riders and missed orders. */
function NeedsYouStrip({ needs }: { needs: NeedsYou }) {
  const items: { key: string; text: string; tone: "alert" | "rider" }[] = [];
  for (const n of needs.riderAtCounter)
    items.push({ key: `at-${n}`, text: `Rider waiting for #${n}`, tone: "rider" });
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
      className="group flex items-center gap-3.5 rounded-2xl bg-saffron-100 px-4 py-3.5 transition-colors hover:bg-saffron-200 md:col-span-2"
    >
      <span className="relative flex size-2.5 flex-shrink-0" aria-hidden>
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-saffron-500 opacity-75" />
        <span className="relative inline-flex size-2.5 rounded-full bg-saffron-500" />
      </span>
      <ul className="min-w-0 flex-1 space-y-0.5">
        {items.map((i) => (
          <li key={i.key} className="flex items-center gap-1.5 text-[15px] font-semibold leading-5 text-ink-900">
            {i.tone === "rider" && <Bike size={15} className="flex-shrink-0 text-leaf-700" />}
            {i.tone === "alert" && <TriangleAlert size={15} className="flex-shrink-0 text-pepper-600" />}
            <span className="min-w-0">{i.text}</span>
          </li>
        ))}
      </ul>
      <ChevronRight size={20} className="flex-shrink-0 text-ink-700 transition-transform duration-150 group-hover:translate-x-0.5" />
    </Link>
  );
}

function StorefrontLink({ link }: { link: ShareLink }) {
  const { copied, copy, share } = useShareLink(link);
  return (
    <div className="flex items-center gap-3 rounded-3xl border border-ink-200/70 bg-surface py-4 pl-5 pr-4">
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-ink-900">Your storefront</span>
        <a
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          className="block truncate text-[13px] font-medium text-leaf-700 hover:underline underline-offset-2"
        >
          {link.host}
        </a>
      </span>
      <button
        onClick={copy}
        aria-label={copied ? "Link copied" : "Copy link"}
        className="flex size-10 flex-shrink-0 items-center justify-center rounded-full text-ink-600 ring-1 ring-inset ring-ink-200 transition-colors hover:bg-ink-50 cursor-pointer"
      >
        {copied ? <Check size={17} className="text-leaf-700" /> : <Copy size={16} />}
      </button>
      <button
        onClick={share}
        className="flex h-10 flex-shrink-0 items-center gap-1.5 rounded-full bg-brand px-4 text-[14px] font-semibold text-on-brand transition-colors hover:bg-brand-hover cursor-pointer"
      >
        <Share2 size={15} />
        Share
      </button>
    </div>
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
