/**
 * "How's today going?" for the merchant's Home: today so far against the same
 * point in the day on the last four same weekdays (agreed 4 Dec 2026).
 *
 * Like for like, so a quiet 11am isn't compared with a whole Thursday: each
 * past day only counts orders placed before today's time of day. Weekdays the
 * restaurant didn't trade at all are left out of the average, and the verdict
 * stays silent until there's enough to say something true.
 */

import { formatKobo } from "@foodo/utils";

export type PaceVerdict = "busier" | "quieter" | "usual";

export interface TodayPace {
  todayKobo: number;
  todayCount: number;
  /** e.g. "Thursday", in Lagos. */
  weekday: string;
  /** Average orders by this time on the usual same weekday, or null when unknown. */
  usualCount: number | null;
  /** Average sales over the whole of the usual same weekday, in whole naira, or null when unknown. */
  usualKobo: number | null;
  verdict: PaceVerdict | null;
}

type PaceOrder = { created_at: string; total_kobo: number };

const DAY = 24 * 60 * 60 * 1000;
const LAGOS_OFFSET = 60 * 60 * 1000; // UTC+1, no daylight saving
const WEEKS = 4;
/** At least this many past weekdays with orders before comparing. */
const MIN_WEEKS = 2;
/** Too few orders to call a trend either way. */
const MIN_USUAL_COUNT = 3;
const BUSIER = 1.15;
const QUIETER = 0.85;

/** Lagos midnight at the start of the day containing `ms`, as a UTC epoch. */
function lagosDayStart(ms: number): number {
  const local = ms + LAGOS_OFFSET;
  return local - (local % DAY) - LAGOS_OFFSET;
}

export function todayPace(orders: PaceOrder[], now: number = Date.now()): TodayPace {
  const todayStart = lagosDayStart(now);
  const elapsed = now - todayStart;
  const weekday = new Date(now).toLocaleDateString("en-GB", { weekday: "long", timeZone: "Africa/Lagos" });

  let todayKobo = 0;
  let todayCount = 0;
  const soFar = new Array<number>(WEEKS).fill(0);
  const wholeDay = new Array<number>(WEEKS).fill(0);
  const traded = new Array<boolean>(WEEKS).fill(false);

  for (const o of orders) {
    const t = new Date(o.created_at).getTime();
    if (t >= todayStart && t <= now) {
      todayKobo += o.total_kobo ?? 0;
      todayCount += 1;
      continue;
    }
    for (let w = 0; w < WEEKS; w++) {
      const start = todayStart - (w + 1) * 7 * DAY;
      if (t >= start && t < start + DAY) {
        traded[w] = true;
        wholeDay[w] += o.total_kobo ?? 0;
        if (t < start + elapsed) soFar[w] += 1;
        break;
      }
    }
  }

  const weeks = soFar.filter((_, w) => traded[w]);
  if (weeks.length < MIN_WEEKS) {
    return { todayKobo, todayCount, weekday, usualCount: null, usualKobo: null, verdict: null };
  }
  const usualCount = weeks.reduce((a, b) => a + b, 0) / weeks.length;
  const usualKobo = Math.round(wholeDay.reduce((a, b) => a + b, 0) / weeks.length / 100) * 100;
  let verdict: PaceVerdict | null = null;
  if (usualCount >= MIN_USUAL_COUNT) {
    const ratio = todayCount / usualCount;
    verdict = ratio >= BUSIER ? "busier" : ratio <= QUIETER ? "quieter" : "usual";
  }
  return { todayKobo, todayCount, weekday, usualCount, usualKobo: usualKobo > 0 ? usualKobo : null, verdict };
}

/**
 * Today against the whole of a usual same weekday: what's left to beat it, or by
 * how much it's beaten. Null until there's a usual day to measure against.
 */
export function dayToBeat(p: TodayPace): { percent: number; beaten: boolean; line: string } | null {
  if (!p.usualKobo) return null;
  const ahead = p.todayKobo - p.usualKobo;
  return {
    percent: Math.min(100, Math.round((p.todayKobo / p.usualKobo) * 100)),
    beaten: ahead > 0,
    line:
      ahead > 0
        ? `You beat your usual ${p.weekday} by ${formatKobo(ahead)}`
        : ahead === 0
          ? `Level with your usual ${p.weekday}. One more order beats it`
          : `${formatKobo(-ahead)} to beat your usual ${p.weekday}`,
  };
}

/**
 * How today compares, as a whole percentage of orders against the usual
 * weekday by this time. Null when there's nothing true to say.
 */
export function paceDelta(p: TodayPace): number | null {
  if (!p.verdict || !p.usualCount) return null;
  return Math.round((p.todayCount / p.usualCount - 1) * 100);
}

/** The comparison under today's sales, e.g. "18% more orders than your usual Friday". */
export function paceDeltaLine(p: TodayPace): string | null {
  const delta = paceDelta(p);
  if (delta === null) return null;
  if (p.verdict === "usual" || delta === 0) return `About your usual ${p.weekday}`;
  return delta > 0
    ? `${delta}% more orders than your usual ${p.weekday}`
    : `${-delta}% fewer orders than your usual ${p.weekday} so far`;
}

/** The hour of the day in Lagos (0–23). */
export function lagosHour(ms: number): number {
  return Math.floor(((ms - lagosDayStart(ms)) % DAY) / (60 * 60 * 1000));
}

/** Today's paid sales in each Lagos hour, in kobo (index 0 is midnight). */
export function todayHourly(orders: PaceOrder[], now: number = Date.now()): number[] {
  const start = lagosDayStart(now);
  const hours = new Array<number>(24).fill(0);
  for (const o of orders) {
    const t = new Date(o.created_at).getTime();
    if (t < start || t > now) continue;
    hours[Math.min(23, Math.floor((t - start) / (60 * 60 * 1000)))] += o.total_kobo ?? 0;
  }
  return hours;
}
