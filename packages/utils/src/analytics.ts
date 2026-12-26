/**
 * Sales, periods and comparisons — THE single definition, shared by the web
 * dashboard and the merchant app so the two can never disagree.
 *
 *   • A sale is a paid order that wasn't cancelled.
 *   • Its value is what the customer paid minus Foodo's service fee, which
 *     never reaches the restaurant. Same as Wrapped and settlement gross.
 *   • Days are Lagos days (UTC+1 all year), whatever the device's clock says.
 *   • A period still in progress is compared with the same stretch of the
 *     period before it, up to the same time of day.
 */

export const DAY_MS = 24 * 60 * 60 * 1000;
export const HOUR_MS = 60 * 60 * 1000;
const LAGOS_OFFSET = HOUR_MS;

export type SaleFields = {
  status: string;
  payment_status: string;
  total_kobo: number | null;
  service_fee_kobo?: number | null;
};

export function isSale(o: Pick<SaleFields, "status" | "payment_status">): boolean {
  return o.payment_status === "paid" && o.status !== "cancelled";
}

/** What one order is worth to the restaurant, in kobo. */
export function saleKobo(o: Pick<SaleFields, "total_kobo" | "service_fee_kobo">): number {
  return (o.total_kobo ?? 0) - (o.service_fee_kobo ?? 0);
}

/* ---- Lagos calendar ---- */

/** Midnight in Lagos at the start of the day containing `ms`. */
export function lagosDayStart(ms: number): number {
  return Math.floor((ms + LAGOS_OFFSET) / DAY_MS) * DAY_MS - LAGOS_OFFSET;
}

/** Midnight in Lagos on the 1st, `offset` months from the month containing `ms`. */
export function lagosMonthStartMs(ms: number, offset = 0): number {
  const l = new Date(ms + LAGOS_OFFSET);
  return Date.UTC(l.getUTCFullYear(), l.getUTCMonth() + offset, 1) - LAGOS_OFFSET;
}

export function lagosHourOf(ms: number): number {
  return new Date(ms + LAGOS_OFFSET).getUTCHours();
}

/** 0 = Monday … 6 = Sunday. */
export function lagosWeekday(ms: number): number {
  return (new Date(ms + LAGOS_OFFSET).getUTCDay() + 6) % 7;
}

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function weekdayName(index: number): string {
  return WEEKDAYS[index] ?? "";
}

/** "4 Dec". */
export function lagosShortDate(ms: number): string {
  const l = new Date(ms + LAGOS_OFFSET);
  return `${l.getUTCDate()} ${MONTHS[l.getUTCMonth()]}`;
}

/** "8am", "12pm", "midnight". */
export function hourLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  if (h === 0) return "midnight";
  return h < 12 ? `${h}am` : h === 12 ? "12pm" : `${h - 12}pm`;
}

/* ---- Periods ---- */

export type PeriodKey =
  | "today"
  | "yesterday"
  | "7d"
  | "30d"
  | "90d"
  | "this_month"
  | "last_month"
  | "custom";

export type Period = {
  key: PeriodKey;
  /** "Last 30 days". */
  label: string;
  from: number;
  /** Exclusive. Now, for a period still in progress. */
  to: number;
  compare: { from: number; to: number };
  /** Finishes "compared with …": "the 30 days before". */
  compareLabel: string;
  /** Lagos calendar days the period touches. */
  days: number;
  bucket: "hour" | "day" | "week";
};

export const PERIOD_LABELS: Record<PeriodKey, string> = {
  today: "Today",
  yesterday: "Yesterday",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  this_month: "This month",
  last_month: "Last month",
  custom: "Your dates",
};

const MAX_CUSTOM_DAYS = 366;

function parseDay(day: string | null | undefined): number | null {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const utc = Date.parse(`${day}T00:00:00Z`);
  // Reject days that don't exist, such as 31 February.
  if (Number.isNaN(utc) || new Date(utc).toISOString().slice(0, 10) !== day) return null;
  return utc - LAGOS_OFFSET;
}

/**
 * Turn a choice into exact start and end times. Anything unknown or
 * impossible falls back to the last 30 days.
 */
export function resolvePeriod(
  key: string | null | undefined,
  now: number,
  custom?: { from?: string | null; to?: string | null },
): Period {
  const today = lagosDayStart(now);
  // Past two months, daily bars are too thin to read on a phone.
  const bucketFor = (days: number): Period["bucket"] => (days > 62 ? "week" : "day");

  const rolling = (k: "7d" | "30d" | "90d", days: number): Period => {
    const from = today - (days - 1) * DAY_MS;
    return {
      key: k,
      label: PERIOD_LABELS[k],
      from,
      to: now,
      compare: { from: from - days * DAY_MS, to: now - days * DAY_MS },
      compareLabel: `the ${days} days before`,
      days,
      bucket: bucketFor(days),
    };
  };

  switch (key) {
    case "today":
      return {
        key,
        label: PERIOD_LABELS.today,
        from: today,
        to: now,
        compare: { from: today - 7 * DAY_MS, to: now - 7 * DAY_MS },
        compareLabel: `last ${weekdayName(lagosWeekday(now))} by this time`,
        days: 1,
        bucket: "hour",
      };
    case "yesterday": {
      const from = today - DAY_MS;
      return {
        key,
        label: PERIOD_LABELS.yesterday,
        from,
        to: today,
        compare: { from: from - 7 * DAY_MS, to: today - 7 * DAY_MS },
        compareLabel: `the ${weekdayName(lagosWeekday(from))} before`,
        days: 1,
        bucket: "hour",
      };
    }
    case "7d":
      return rolling("7d", 7);
    case "90d":
      return rolling("90d", 90);
    case "this_month": {
      const from = lagosMonthStartMs(now);
      const prev = lagosMonthStartMs(now, -1);
      return {
        key,
        label: PERIOD_LABELS.this_month,
        from,
        to: now,
        compare: { from: prev, to: Math.min(prev + (now - from), from) },
        compareLabel: "the same days last month",
        days: Math.round((today - from) / DAY_MS) + 1,
        bucket: "day",
      };
    }
    case "last_month": {
      const from = lagosMonthStartMs(now, -1);
      const to = lagosMonthStartMs(now);
      return {
        key,
        label: PERIOD_LABELS.last_month,
        from,
        to,
        compare: { from: lagosMonthStartMs(now, -2), to: from },
        compareLabel: "the month before",
        days: Math.round((to - from) / DAY_MS),
        bucket: "day",
      };
    }
    case "custom": {
      let a = parseDay(custom?.from);
      let b = parseDay(custom?.to);
      if (a === null || b === null) break;
      if (a > b) [a, b] = [b, a];
      if (a > today) break;
      const lastDay = Math.min(b, today);
      const from = Math.max(a, lastDay - (MAX_CUSTOM_DAYS - 1) * DAY_MS);
      const to = Math.min(lastDay + DAY_MS, now);
      const days = Math.round((lastDay - from) / DAY_MS) + 1;
      return {
        key,
        label: days === 1 ? lagosShortDate(from) : `${lagosShortDate(from)} to ${lagosShortDate(lastDay)}`,
        from,
        to,
        compare: { from: from - days * DAY_MS, to: to - days * DAY_MS },
        compareLabel: days === 1 ? "the day before" : `the ${days} days before`,
        days,
        bucket: days === 1 ? "hour" : bucketFor(days),
      };
    }
  }
  return rolling("30d", 30);
}

/* ---- Totals ---- */

export type SalesTotals = { sales: number; orders: number; average: number };

export function salesTotals(orders: SaleFields[]): SalesTotals {
  let sales = 0;
  let count = 0;
  for (const o of orders) {
    if (!isSale(o)) continue;
    sales += saleKobo(o);
    count += 1;
  }
  return { sales, orders: count, average: count > 0 ? Math.round(sales / count) : 0 };
}

export function inWindow(createdAt: string, w: { from: number; to: number }): boolean {
  const t = Date.parse(createdAt);
  return t >= w.from && t < w.to;
}

/** Fewer earlier orders than this and a percentage says more than the data does. */
export const MIN_ORDERS_TO_COMPARE = 5;

/**
 * Whether the period before is worth comparing with: the restaurant was on
 * Foodo for all of it, and it had enough orders.
 */
export function canCompare(period: Period, previous: SalesTotals, joinedAt: number): boolean {
  return joinedAt <= period.compare.from && previous.orders >= MIN_ORDERS_TO_COMPARE;
}

/** Whole-number percentage change, or null when there's nothing to divide by. */
export function percentChange(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round((current / previous - 1) * 100);
}

/* ---- Chart ---- */

export type SalesPoint = {
  start: number;
  /** "Fri 4 Dec", "2pm to 3pm", "30 Nov to 6 Dec". */
  label: string;
  /** Under the axis: "4 Dec", "2pm". */
  tick: string;
  totals: SalesTotals;
  previous: SalesTotals;
};

/** Totals per hour, day or week, each lined up with the same slot before. */
export function salesSeries(
  period: Period,
  orders: Array<SaleFields & { created_at: string }>,
): SalesPoint[] {
  const size = period.bucket === "hour" ? HOUR_MS : period.bucket === "day" ? DAY_MS : 7 * DAY_MS;
  const span = period.bucket === "hour" ? DAY_MS : period.days * DAY_MS;
  const count = Math.ceil(span / size);
  const current: SaleFields[][] = Array.from({ length: count }, () => []);
  const before: SaleFields[][] = Array.from({ length: count }, () => []);

  for (const o of orders) {
    const t = Date.parse(o.created_at);
    const inNow = t >= period.from && t < period.to;
    const inBefore = t >= period.compare.from && t < period.compare.to;
    if (!inNow && !inBefore) continue;
    const i = Math.floor((t - (inNow ? period.from : period.compare.from)) / size);
    (inNow ? current : before)[i]?.push(o);
  }

  return current.map((slot, i) => {
    const start = period.from + i * size;
    let label: string;
    let tick: string;
    if (period.bucket === "hour") {
      tick = hourLabel(i);
      label = `${hourLabel(i)} to ${hourLabel(i + 1)}`;
    } else if (period.bucket === "day") {
      tick = period.days <= 7 ? weekdayName(lagosWeekday(start)).slice(0, 3) : lagosShortDate(start);
      label = `${weekdayName(lagosWeekday(start)).slice(0, 3)} ${lagosShortDate(start)}`;
    } else {
      tick = lagosShortDate(start);
      const last = Math.min(start + size, period.from + span) - DAY_MS;
      label = `${lagosShortDate(start)} to ${lagosShortDate(last)}`;
    }
    return { start, label, tick, totals: salesTotals(slot), previous: salesTotals(before[i] ?? []) };
  });
}

/* ---- Why it moved ---- */

const STEADY_PCT = 5;

/**
 * Sales are orders × average order, so any change comes from one, the other
 * or both. Says which, in one breath.
 */
export function whyItMoved(current: SalesTotals, previous: SalesTotals): string | null {
  if (current.orders === 0 || previous.orders === 0) return null;
  const move = (now: number, then: number) => {
    const pct = percentChange(now, then) ?? 0;
    return pct >= STEADY_PCT ? "up" : pct <= -STEADY_PCT ? "down" : "same";
  };
  const orders = move(current.orders, previous.orders);
  const average = move(current.average, previous.average);

  if (orders === "up") {
    if (average === "up") return "You got more orders, and people spent more on each one.";
    if (average === "down") return "You got more orders, but people spent less on each one.";
    return "You got more orders. Each one was about the same size.";
  }
  if (orders === "down") {
    if (average === "up") return "You got fewer orders, but people spent more on each one.";
    if (average === "down") return "You got fewer orders, and people spent less on each one.";
    return "You got fewer orders. Each one was about the same size.";
  }
  if (average === "up") return "People spent more on each order. You got about as many orders.";
  if (average === "down") return "People spent less on each order. You got about as many orders.";
  return "Orders and the amount people spend are both holding steady.";
}

/* ---- Reading every row ---- */

/**
 * Read a whole result set. The database hands back at most 1,000 rows per
 * request, so anything that adds rows up must ask for the rest. The query must
 * have a stable order and `count: "exact"`. Throws rather than return a total
 * that's quietly short.
 */
export async function fetchAllRows<T>(
  page: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null; count: number | null }>,
  pageSize = 1000,
): Promise<T[]> {
  const first = await page(0, pageSize - 1);
  if (first.error) throw new Error(first.error.message);
  const rows = [...((first.data as T[] | null) ?? [])];
  const total = first.count ?? rows.length;
  // The server may cap pages below what we asked for.
  const step = rows.length;
  if (step === 0 || step >= total) return rows;
  const starts: number[] = [];
  for (let from = step; from < total; from += step) starts.push(from);
  for (let i = 0; i < starts.length; i += 6) {
    const batch = await Promise.all(starts.slice(i, i + 6).map((from) => page(from, from + step - 1)));
    for (const r of batch) {
      if (r.error) throw new Error(r.error.message);
      rows.push(...((r.data as T[] | null) ?? []));
    }
  }
  return rows;
}
