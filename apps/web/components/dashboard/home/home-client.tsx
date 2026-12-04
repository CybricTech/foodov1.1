"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bike,
  Check,
  ChevronRight,
  Copy,
  Store,
  Settings,
  Share2,
  Star,
  TrendingDown,
  TrendingUp,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import { cn } from "@foodo/ui";
import { formatKobo, type OpeningHours, type WrappedEdition } from "@foodo/utils";
import { createBrowserClient } from "@/lib/supabase/client";
import { WhatsNew, type ChangelogEntry } from "@/components/dashboard/whats-new";
import { KitchynWrapped } from "@/components/dashboard/wrapped/kitchyn-wrapped";
import { paceDelta, paceDeltaLine, paceLine, type TodayPace } from "@/lib/home/today-pace";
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
  /** Today's paid sales per Lagos hour, in kobo. */
  hourly: number[];
  /** The hour it is now in Lagos (0–23). */
  nowHour: number;
  /** Live orders by stage, as on the order board. */
  live: { new: number; preparing: number; ready: number; out: number };
  rating: { average: number; count: number };
  needs: NeedsYou;
  expectedPayoutKobo: number;
  changelog: { entries: ChangelogEntry[]; lastSeenAt: string | null };
  wrapped: { edition: WrappedEdition | null; lastSeenKey: string | null };
}

/**
 * The merchant's Home (redesign agreed 4 Dec 2026): open or closed at the
 * top, what needs you, today's sales by the hour, live orders by stage, then
 * money, rating and your link. The order board and analytics do the deep work;
 * this is the glance.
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
  expectedPayoutKobo,
  changelog,
  wrapped,
}: HomeProps) {
  useLiveRefresh(restaurant.id);
  const date = new Date().toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "short",
    timeZone: "Africa/Lagos",
  });
  const delta = paceDelta(pace);
  const deltaLine = paceDeltaLine(pace) ?? paceLine(pace);
  // Whole naira: kobo on an average reads as noise.
  const average = pace.todayCount > 0 ? Math.round(pace.todayKobo / pace.todayCount / 100) * 100 : 0;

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
            />
          </div>
        </header>

        <div className="grid gap-3 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] md:gap-4">
          <NeedsYouStrip needs={needs} />

          {/* Today */}
          <section className="rounded-3xl border border-ink-200/70 bg-surface p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-ink-900">Today’s sales</h2>
              <Link
                href="/dashboard/analytics"
                className="-mr-1 flex items-center gap-0.5 rounded-lg px-1 text-sm font-semibold text-leaf-700 hover:underline underline-offset-4"
              >
                Analytics <ChevronRight size={16} />
              </Link>
            </div>
            <p className="mt-2 font-display text-[40px] font-extrabold leading-[44px] tracking-[-0.025em] text-ink-900 tabular-nums">
              {formatKobo(pace.todayKobo)}
            </p>
            {deltaLine ? (
              <p
                className={cn(
                  "mt-1.5 flex items-center gap-1 text-[14px] font-medium",
                  delta !== null && delta > 0 && pace.verdict === "busier"
                    ? "text-leaf-700"
                    : "text-ink-500",
                )}
              >
                {delta !== null && delta > 0 && pace.verdict === "busier" && <TrendingUp size={16} />}
                {delta !== null && delta < 0 && pace.verdict === "quieter" && <TrendingDown size={16} />}
                {deltaLine}
              </p>
            ) : (
              pace.todayCount === 0 && <p className="mt-1.5 text-[14px] text-ink-500">No orders yet today.</p>
            )}

            <HourlyChart hourly={hourly} nowHour={nowHour} />

            <dl className="mt-4 grid grid-cols-2 border-t border-ink-100 pt-4">
              <div>
                <dt className="text-[13px] text-ink-500">Orders</dt>
                <dd className="mt-0.5 font-display text-[22px] font-bold tabular-nums text-ink-900">{pace.todayCount}</dd>
              </div>
              <div className="border-l border-ink-100 pl-4">
                <dt className="text-[13px] text-ink-500">Average order</dt>
                <dd className="mt-0.5 font-display text-[22px] font-bold tabular-nums text-ink-900">
                  {average > 0 ? formatKobo(average) : "—"}
                </dd>
              </div>
            </dl>
          </section>

          <div className="grid content-start gap-3 md:gap-4">
            <LiveNow live={live} />

            {/* Money, rating, link */}
            <section className="overflow-hidden rounded-3xl border border-ink-200/70 bg-surface">
              <Link
                href="/dashboard/wallet"
                className="flex min-h-[64px] items-center gap-3 px-5 py-3 transition-colors hover:bg-ink-25"
              >
                <span className="flex size-9 flex-shrink-0 items-center justify-center rounded-xl bg-leaf-50 text-leaf-700">
                  <Wallet size={18} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-ink-900">Expected payout</span>
                  <span className="block text-[13px] text-ink-500">On its way to your bank</span>
                </span>
                <span className="font-display text-[17px] font-bold tabular-nums text-ink-900">
                  {formatKobo(expectedPayoutKobo)}
                </span>
                <ChevronRight size={18} className="flex-shrink-0 text-ink-300" />
              </Link>
              <div className="mx-5 border-t border-ink-100" />
              <div className="flex min-h-[64px] items-center gap-3 px-5 py-3">
                <span className="flex size-9 flex-shrink-0 items-center justify-center rounded-xl bg-saffron-50 text-saffron-600">
                  <Star size={18} className="fill-current" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-ink-900">Rating</span>
                  <span className="block text-[13px] text-ink-500">
                    {rating.count > 0
                      ? `From ${rating.count} ${rating.count === 1 ? "review" : "reviews"}`
                      : "No reviews yet"}
                  </span>
                </span>
                {rating.count > 0 && (
                  <span className="font-display text-[17px] font-bold tabular-nums text-ink-900">
                    {rating.average.toFixed(1)}
                  </span>
                )}
              </div>
              <div className="mx-5 border-t border-ink-100" />
              <StorefrontLink host={storefront.host} url={storefront.url} name={restaurant.name} />
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Sales by the hour, from 7am (or the first sale) to 11pm. The current hour is solid. */
function HourlyChart({ hourly, nowHour }: { hourly: number[]; nowHour: number }) {
  const firstSale = hourly.findIndex((k) => k > 0);
  const from = Math.min(7, firstSale === -1 ? 7 : firstSale);
  const hours = Array.from({ length: 24 - from }, (_, i) => from + i);
  const max = Math.max(...hourly, 1);
  const label = (h: number) => (h === 12 ? "12pm" : h > 12 ? `${h - 12}pm` : `${h}am`);
  const ticks = new Set([from, 12, 18, 23]);
  const best = hourly.indexOf(Math.max(...hourly));

  return (
    <figure className="mt-5" aria-label={firstSale === -1 ? "No sales yet today" : `Busiest hour so far: ${label(best)}`}>
      <div className="flex h-20 items-end gap-[3px]">
        {hours.map((h) => {
          const v = hourly[h] ?? 0;
          const future = h > nowHour;
          return (
            <div key={h} className="flex h-full flex-1 items-end">
              <div
                className={cn(
                  "w-full rounded-t-[4px] transition-[height] duration-500",
                  future ? "bg-ink-100" : h === nowHour ? "bg-leaf-600" : v > 0 ? "bg-leaf-300" : "bg-ink-100",
                )}
                style={{ height: future || v === 0 ? 3 : `${Math.max(6, (v / max) * 100)}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex gap-[3px] text-[11px] text-ink-400">
        {hours.map((h) => (
          <span key={h} className="flex-1 whitespace-nowrap">
            {ticks.has(h) ? label(h) : ""}
          </span>
        ))}
      </div>
    </figure>
  );
}

const STAGES = [
  { key: "new", label: "New" },
  { key: "preparing", label: "Preparing" },
  { key: "ready", label: "Ready" },
  { key: "out", label: "On the way" },
] as const;

function LiveNow({ live }: { live: HomeProps["live"] }) {
  const total = live.new + live.preparing + live.ready + live.out;
  return (
    <section>
      <div className="flex items-center justify-between px-1">
        <h2 className="text-[15px] font-semibold text-ink-900">
          Live now{total > 0 && <span className="ml-1.5 font-normal text-ink-500">{total}</span>}
        </h2>
        <Link
          href="/dashboard/orders"
          className="flex items-center gap-0.5 text-sm font-semibold text-leaf-700 hover:underline underline-offset-4"
        >
          Order board <ChevronRight size={16} />
        </Link>
      </div>
      <div className="mt-2 grid grid-cols-4 gap-2">
        {STAGES.map(({ key, label }) => {
          const n = live[key];
          const hot = key === "new" && n > 0;
          return (
            <Link
              key={key}
              href="/dashboard/orders"
              className={cn(
                "flex min-h-[78px] flex-col justify-between rounded-2xl border p-3 transition-colors",
                hot
                  ? "border-saffron-300 bg-saffron-100 hover:bg-saffron-200"
                  : "border-ink-200/70 bg-surface hover:bg-ink-25",
              )}
            >
              <span
                className={cn(
                  "font-display text-[26px] font-extrabold leading-none tabular-nums",
                  n === 0 ? "text-ink-300" : "text-ink-900",
                )}
              >
                {n}
              </span>
              <span className={cn("text-[12px] font-medium leading-tight", hot ? "text-ink-900" : "text-ink-500")}>
                {label}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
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
            <span className="truncate">{i.text}</span>
          </li>
        ))}
      </ul>
      <ChevronRight size={20} className="flex-shrink-0 text-ink-700 transition-transform duration-150 group-hover:translate-x-0.5" />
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
    <div className="flex min-h-[64px] items-center gap-3 px-5 py-3">
      <span className="flex size-9 flex-shrink-0 items-center justify-center rounded-xl bg-ink-50 text-ink-700">
        <Store size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-ink-900">Your storefront</span>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="block truncate text-[13px] font-medium text-leaf-700 hover:underline underline-offset-2"
        >
          {host}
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
