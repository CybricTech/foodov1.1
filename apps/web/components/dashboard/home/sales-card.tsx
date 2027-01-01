"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Check, ChevronRight, Copy, Share2, TrendingUp, Trophy } from "lucide-react";
import { cn } from "@foodo/ui";
import { formatKobo } from "@foodo/utils";
import { dayToBeat, paceDeltaLine, type TodayPace } from "@/lib/home/today-pace";
import { BRAND_CARD, BRAND_GLOW } from "../brand-card";
import { useShareLink, type ShareLink } from "./use-share-link";

/** Today, as loud as it deserves: the number, the day's shape, and the day to beat. */
export function SalesCard({
  restaurantId,
  pace,
  hourly,
  nowHour,
  taking,
  link,
}: {
  restaurantId: string;
  pace: TodayPace;
  hourly: number[];
  nowHour: number;
  /** False while the merchant has paused orders. */
  taking: boolean;
  link: ShareLink;
}) {
  const beat = dayToBeat(pace);
  const celebrating = useCelebration(restaurantId, beat?.beaten ?? false);

  if (pace.todayCount === 0) return <FirstOrder pace={pace} taking={taking} link={link} />;

  // Whole naira: kobo on an average reads as noise.
  const average = Math.round(pace.todayKobo / pace.todayCount / 100) * 100;
  return (
    <section className={BRAND_CARD} style={BRAND_GLOW}>
      {celebrating && <Confetti />}
      <CardTop title="Today’s sales" />
      <p
        className={cn(
          "mt-2 font-display font-extrabold leading-[1.05] tracking-[-0.03em] tabular-nums",
          formatKobo(pace.todayKobo).length > 10 ? "text-[clamp(32px,10vw,52px)]" : "text-[clamp(40px,13vw,60px)]",
        )}
      >
        <CountUp kobo={pace.todayKobo} />
      </p>
      <p className="mt-1.5 text-[15px] text-white/85">
        {pace.todayCount} {pace.todayCount === 1 ? "order" : "orders"} · {formatKobo(average)} average
      </p>
      {pace.verdict === "busier" && (
        <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-[13px] font-semibold">
          <TrendingUp size={15} className="flex-shrink-0" /> {paceDeltaLine(pace)}
        </p>
      )}

      <HourlyChart hourly={hourly} nowHour={nowHour} />

      {beat && (
        <div className="mt-5 border-t border-white/15 pt-4">
          <p className="flex items-center gap-1.5 text-[15px] font-semibold">
            {beat.beaten && <Trophy size={17} className="flex-shrink-0 text-accent" />}
            {beat.line}
          </p>
          <div className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-white/20" aria-hidden="true">
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-700 ease-out"
              style={{ width: `${beat.percent}%` }}
            />
          </div>
        </div>
      )}
    </section>
  );
}

function CardTop({ title }: { title: string }) {
  return (
    <div className="flex items-center justify-between">
      <h2 className="text-[15px] font-semibold text-white/85">{title}</h2>
      <Link
        href="/dashboard/analytics"
        className="-mr-1 flex min-h-8 items-center gap-0.5 rounded-lg px-1 text-sm font-semibold underline-offset-4 hover:underline"
      >
        Analytics <ChevronRight size={16} />
      </Link>
    </div>
  );
}

/** Before the first sale: the one thing that brings one, instead of a big ₦0. */
function FirstOrder({ pace, taking, link }: { pace: TodayPace; taking: boolean; link: ShareLink }) {
  const { copied, copy, share } = useShareLink(link);
  return (
    <section className={cn(BRAND_CARD, "flex flex-col")} style={BRAND_GLOW}>
      <CardTop title={pace.weekday} />
      <p className="mt-4 max-w-[11ch] font-display text-[clamp(36px,11vw,52px)] font-extrabold leading-[1.02] tracking-[-0.03em]">
        {taking ? "Go get your first order." : "You’ve paused orders."}
      </p>
      <p className="mt-3 max-w-sm text-[15px] leading-6 text-white/85">
        {taking ? "Put your link where hungry people are: WhatsApp, Instagram, your bio." : "Open up when you’re ready. Customers can’t order until then."}
      </p>
      <div className="mt-6 flex gap-2.5">
        <button
          onClick={share}
          className="flex h-[52px] min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-white text-[16px] font-bold text-[#0d5c45] transition-opacity hover:opacity-90"
        >
          <Share2 size={18} /> Share your link
        </button>
        <button
          onClick={copy}
          aria-label={copied ? "Link copied" : "Copy link"}
          className="flex size-[52px] flex-shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/15 transition-colors hover:bg-white/25"
        >
          {copied ? <Check size={20} /> : <Copy size={19} />}
        </button>
      </div>
      <p className="mt-3 truncate text-[13px] text-white/85">
        <a href={link.url} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline">
          {link.host}
        </a>
      </p>
      {pace.usualKobo !== null && (
        <p className="mt-5 border-t border-white/15 pt-4 text-[15px] font-semibold">
          Your usual {pace.weekday} brings in {formatKobo(pace.usualKobo)}.
        </p>
      )}
    </section>
  );
}

/** Rolls up to the new total when a sale lands. Still on first sight, so the number is never wrong. */
function CountUp({ kobo }: { kobo: number }) {
  const [shown, setShown] = useState(kobo);
  const from = useRef(kobo);
  useEffect(() => {
    const start = from.current;
    from.current = kobo;
    if (start === kobo) return;
    if (kobo < start || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(kobo);
      return;
    }
    const began = performance.now();
    let frame = requestAnimationFrame(function tick(t) {
      const p = Math.min(1, Math.max(0, (t - began) / 900));
      // Whole naira on the way up; the exact amount at the end.
      setShown(p === 1 ? kobo : Math.round((start + (kobo - start) * (1 - (1 - p) ** 3)) / 100) * 100);
      if (p < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [kobo]);
  return (
    <>
      <span aria-hidden="true">{formatKobo(shown)}</span>
      <span className="sr-only">{formatKobo(kobo)}</span>
    </>
  );
}

/** Sales by the hour, from 7am (or the first sale) to 11pm. The current hour is solid. */
function HourlyChart({ hourly, nowHour }: { hourly: number[]; nowHour: number }) {
  const firstSale = hourly.findIndex((k) => k > 0);
  const from = Math.min(7, firstSale === -1 ? 7 : firstSale);
  const hours = Array.from({ length: 24 - from }, (_, i) => from + i);
  const max = Math.max(...hourly, 1);
  const label = (h: number) => (h === 0 ? "12am" : h === 12 ? "12pm" : h > 12 ? `${h - 12}pm` : `${h}am`);
  const ticks = new Set([from, 12, 18]);
  const best = hourly.indexOf(Math.max(...hourly));

  return (
    <figure className="mt-5" aria-label={`Busiest hour so far: ${label(best)}`}>
      <div className="flex h-24 items-end gap-[3px] md:h-32">
        {hours.map((h) => {
          const v = hourly[h] ?? 0;
          return (
            <div
              key={h}
              title={v > 0 ? `${label(h)}: ${formatKobo(v)}` : undefined}
              className={cn(
                "flex-1 rounded-t-[5px] transition-[height] duration-700",
                v === 0 || h > nowHour ? "bg-white/20" : h === nowHour ? "bg-accent" : "bg-white/70",
              )}
              style={{ height: v === 0 ? 3 : `${Math.max(6, (v / max) * 100)}%` }}
            />
          );
        })}
      </div>
      <div className="mt-1.5 flex gap-[3px] text-[12px] text-white/80">
        {hours.map((h) => (
          <span key={h} className="w-0 flex-1 whitespace-nowrap">
            {ticks.has(h) ? label(h) : ""}
          </span>
        ))}
      </div>
    </figure>
  );
}

/** True for a few seconds, once a day, when today passes the usual. */
function useCelebration(restaurantId: string, beaten: boolean): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!beaten) return;
    const key = `foodo-beat-${restaurantId}`;
    const day = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
    try {
      if (localStorage.getItem(key) === day) return;
      localStorage.setItem(key, day);
    } catch {
      return; // Can't remember it was shown: better never than every minute.
    }
    setOn(true);
    const timer = setTimeout(() => setOn(false), 3500);
    return () => clearTimeout(timer);
  }, [beaten, restaurantId]);
  return on;
}

const CONFETTI = ["bg-accent", "bg-white", "bg-leaf-300", "bg-pepper-400"];

function Confetti() {
  return (
    <div aria-hidden="true" data-confetti className="pointer-events-none absolute inset-0 motion-reduce:hidden">
      {Array.from({ length: 36 }, (_, i) => (
        <span
          key={i}
          className={cn("absolute -top-4 h-3 w-1.5 rounded-sm opacity-0 animate-confetti", CONFETTI[i % CONFETTI.length])}
          style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 9) * 110}ms`, animationDuration: `${1700 + ((i * 53) % 700)}ms` }}
        />
      ))}
    </div>
  );
}
