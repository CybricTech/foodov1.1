/**
 * What a restaurant's orders say about growing it. Pure, so every number on
 * the Analytics page can be tested, and shared so the web dashboard and the
 * merchant app always give the same answers.
 *
 * Every insight has a minimum: with too few orders it stays quiet rather than
 * reading a pattern into noise.
 */
import {
  DAY_MS,
  canCompare,
  hourLabel,
  inWindow,
  isSale,
  lagosDayStart,
  lagosHourOf,
  lagosMonthStartMs,
  lagosWeekday,
  percentChange,
  saleKobo,
  salesSeries,
  salesTotals,
  weekdayName,
  whyItMoved,
  type Period,
  type SaleFields,
  type SalesPoint,
  type SalesTotals,
} from "./analytics";
import { formatKobo } from "./currency";
import { isLapsed, whatsappNumber } from "./customer-insights";
import type { OpeningHours } from "./opening-hours";
import { lagosDateKey } from "./schedule-slots";

export type OrderRow = SaleFields & {
  id: string;
  created_at: string;
  fulfillment_type: string;
  customer_id: string | null;
  customer_phone: string | null;
  cancellation_reason: string | null;
  cancelled_reason: string | null;
  delivery_address: string | null;
  delivery_base_address: string | null;
};
export type ItemRow = {
  order_id: string;
  menu_item_id: string | null;
  item_name: string;
  quantity: number;
  line_total_kobo: number | null;
};
export type CustomerRow = {
  id: string;
  phone: string;
  total_orders: number;
  first_order_at: string | null;
  last_order_at: string | null;
};
export type DishRow = {
  id: string;
  name: string;
  is_available: boolean;
  is_addon_only: boolean;
  created_at: string;
};
export type CheckoutRow = {
  id: string;
  created_at: string;
  amount_kobo: number;
  order_id: string | null;
  paid_at: string | null;
  monnify_status: string | null;
  paystack_status: string | null;
  metadata: unknown;
};

export type AnalyticsInput = {
  period: Period;
  now: number;
  joinedAt: number;
  openingHours: OpeningHours | null;
  place: { city: string | null; state: string | null };
  /** Every order in the period and in the one it's compared with. */
  orders: OrderRow[];
  items: ItemRow[];
  customers: CustomerRow[];
  dishes: DishRow[];
};

export type Dish = {
  key: string;
  name: string;
  quantity: number;
  sales: number;
  trend: "up" | "down" | null;
};
export type Suggestion = { key: string; text: string; detail: string; action: string; href: string };
export type Busy = {
  /** Two-hour blocks, by starting hour. */
  blocks: number[];
  /** [Monday…Sunday][block] orders. */
  grid: number[][];
  max: number;
  peak: string;
};

export type AnalyticsData = {
  period: Period;
  totals: SalesTotals;
  previous: SalesTotals | null;
  /** Why there's no comparison, when there isn't. */
  compareNote: string | null;
  why: string | null;
  series: SalesPoint[];
  suggestions: Suggestion[];
  customers: { new: number; returning: number; total: number; repeatPct: number | null };
  menu: { top: Dish[]; notSelling: string[] };
  busy: Busy | null;
  lost: { orders: number; kobo: number; reasons: Array<{ label: string; count: number }> };
  split: { delivery: number; pickup: number };
  areas: Array<{ name: string; orders: number; sales: number }>;
  pairs: Array<{ a: string; b: string; count: number }>;
};

const MIN_ORDERS_FOR_PATTERN = 30;
const MIN_ORDERS_FOR_BUSY = 20;
const LONG_PERIOD_DAYS = 28;
const TREND_PCT = 20;
const MIN_TREND_QTY = 5;
const MIN_PAIR = 3;

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-NG")} ${n === 1 ? one : many}`;

/** Whole naira: kobo on a total reads as noise. */
export function naira(kobo: number): string {
  return formatKobo(Math.round(kobo / 100) * 100);
}

export function buildAnalytics(input: AnalyticsInput): AnalyticsData {
  const { period, orders } = input;
  const inPeriod = orders.filter((o) => inWindow(o.created_at, period));
  const sales = inPeriod.filter(isSale);
  const beforeSales = orders.filter((o) => inWindow(o.created_at, period.compare) && isSale(o));

  const totals = salesTotals(sales);
  const before = salesTotals(beforeSales);
  const comparable = canCompare(period, before, input.joinedAt);

  const menu = menuPerformance(input, sales, comparable ? beforeSales : null);
  const busy = busyTimes(sales);
  const lost = lostSales(inPeriod);
  const pairs = boughtTogether(input.items, sales, input.dishes);

  return {
    period,
    totals,
    previous: comparable ? before : null,
    compareNote: comparable
      ? null
      : input.joinedAt > period.compare.from
        ? "You haven’t been on Foodo long enough to compare yet."
        : "Too few orders before this to compare fairly.",
    why: comparable ? whyItMoved(totals, before) : null,
    series: salesSeries(period, orders),
    suggestions: suggest(input, { sales, totals, menu, lost, pairs }),
    customers: customerMix(sales, input.customers, period),
    menu: { top: menu.top.slice(0, 8), notSelling: menu.notSelling },
    busy,
    lost,
    split: {
      delivery: sales.filter((o) => o.fulfillment_type === "delivery").length,
      pickup: sales.filter((o) => o.fulfillment_type !== "delivery").length,
    },
    areas: topAreas(sales, input.place),
    pairs: pairs.slice(0, 3),
  };
}

/* ---- Customers ---- */

const phoneKey = (phone: string | null) => (phone ? whatsappNumber(phone) ?? phone.replace(/\D/g, "") : null);

export function customerMix(sales: OrderRow[], customers: CustomerRow[], period: Period): AnalyticsData["customers"] {
  const byId = new Map(customers.map((c) => [c.id, c]));
  const byPhone = new Map(customers.map((c) => [phoneKey(c.phone), c]));
  const seen = new Set<string>();
  let fresh = 0;
  let returning = 0;
  for (const o of sales) {
    const c = (o.customer_id && byId.get(o.customer_id)) || byPhone.get(phoneKey(o.customer_phone));
    const key = c?.id ?? phoneKey(o.customer_phone);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    if (c?.first_order_at && Date.parse(c.first_order_at) < period.from) returning += 1;
    else fresh += 1;
  }
  const ordered = customers.filter((c) => c.total_orders > 0);
  const again = ordered.filter((c) => c.total_orders >= 2).length;
  return {
    new: fresh,
    returning,
    total: seen.size,
    repeatPct: ordered.length >= 10 ? Math.round((again / ordered.length) * 100) : null,
  };
}

/* ---- Menu ---- */

type MenuResult = { top: Dish[]; notSelling: string[] };

function tally(items: ItemRow[], sales: OrderRow[]) {
  const ids = new Set(sales.map((o) => o.id));
  const out = new Map<string, { name: string; quantity: number; sales: number }>();
  for (const i of items) {
    if (!ids.has(i.order_id)) continue;
    // By menu item, so renaming a dish doesn't split it in two.
    const key = i.menu_item_id ?? i.item_name;
    const row = out.get(key) ?? { name: i.item_name, quantity: 0, sales: 0 };
    row.quantity += i.quantity;
    row.sales += i.line_total_kobo ?? 0;
    out.set(key, row);
  }
  return out;
}

export function menuPerformance(
  { items, dishes, period }: Pick<AnalyticsInput, "items" | "dishes" | "period">,
  sales: OrderRow[],
  beforeSales: OrderRow[] | null,
): MenuResult {
  const known = new Map(dishes.map((d) => [d.id, d]));
  const now = tally(items, sales);
  const then = beforeSales ? tally(items, beforeSales) : null;

  const top: Dish[] = [];
  for (const [key, row] of now) {
    if (known.get(key)?.is_addon_only) continue;
    const prev = then?.get(key)?.quantity ?? 0;
    let trend: Dish["trend"] = null;
    if (then && prev >= MIN_TREND_QTY) {
      const pct = percentChange(row.quantity, prev) ?? 0;
      trend = pct >= TREND_PCT ? "up" : pct <= -TREND_PCT ? "down" : null;
    }
    top.push({ key, name: known.get(key)?.name ?? row.name, quantity: row.quantity, sales: row.sales, trend });
  }
  top.sort((a, b) => b.quantity - a.quantity || b.sales - a.sales || a.name.localeCompare(b.name));

  // Only a fair question over a month or more, with real trade, and only for
  // dishes that were on the menu and on sale throughout.
  const notSelling =
    period.days >= LONG_PERIOD_DAYS && sales.length >= MIN_ORDERS_FOR_PATTERN
      ? dishes
          .filter((d) => d.is_available && !d.is_addon_only && Date.parse(d.created_at) <= period.from && !now.has(d.id))
          .map((d) => d.name)
          .sort((a, b) => a.localeCompare(b))
      : [];
  return { top, notSelling };
}

/* ---- Bought together ---- */

export function boughtTogether(items: ItemRow[], sales: OrderRow[], dishes: DishRow[]): AnalyticsData["pairs"] {
  const known = new Map(dishes.map((d) => [d.id, d]));
  const ids = new Set(sales.map((o) => o.id));
  const baskets = new Map<string, Map<string, string>>();
  for (const i of items) {
    if (!ids.has(i.order_id)) continue;
    const key = i.menu_item_id ?? i.item_name;
    if (known.get(key)?.is_addon_only) continue;
    const basket = baskets.get(i.order_id) ?? new Map<string, string>();
    basket.set(key, known.get(key)?.name ?? i.item_name);
    baskets.set(i.order_id, basket);
  }
  const counts = new Map<string, { a: string; b: string; count: number }>();
  for (const basket of baskets.values()) {
    const list = [...basket].sort(([x], [y]) => (x < y ? -1 : 1));
    // A catering-size basket pairs everything with everything.
    if (list.length < 2 || list.length > 12) continue;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const key = `${list[i][0]}|${list[j][0]}`;
        const row = counts.get(key) ?? { a: list[i][1], b: list[j][1], count: 0 };
        row.count += 1;
        counts.set(key, row);
      }
    }
  }
  return [...counts.values()]
    .filter((p) => p.count >= MIN_PAIR)
    .sort((x, y) => y.count - x.count || x.a.localeCompare(y.a));
}

/* ---- Busy times ---- */

export function busyTimes(sales: OrderRow[]): Busy | null {
  if (sales.length < MIN_ORDERS_FOR_BUSY) return null;
  const full = Array.from({ length: 7 }, () => new Array<number>(12).fill(0));
  for (const o of sales) {
    const t = Date.parse(o.created_at);
    full[lagosWeekday(t)][Math.floor(lagosHourOf(t) / 2)] += 1;
  }
  const used = full[0].map((_, b) => full.some((day) => day[b] > 0));
  const first = used.indexOf(true);
  const last = used.lastIndexOf(true);
  const blocks = Array.from({ length: last - first + 1 }, (_, i) => (first + i) * 2);
  const grid = full.map((day) => day.slice(first, last + 1));

  let max = 0;
  let peak = "";
  grid.forEach((day, d) =>
    day.forEach((n, b) => {
      if (n > max) {
        max = n;
        peak = `${weekdayName(d)}, ${hourLabel(blocks[b])} to ${hourLabel(blocks[b] + 2)}`;
      }
    }),
  );
  return { blocks, grid, max, peak };
}

/** The open weekday that sells clearly less than the rest, if there is one. */
export function quietDay(
  sales: OrderRow[],
  period: Period,
  hours: OpeningHours | null,
): { day: string; pctBelow: number } | null {
  if (period.days < LONG_PERIOD_DAYS || sales.length < MIN_ORDERS_FOR_PATTERN) return null;
  const orders = new Array<number>(7).fill(0);
  const days = new Array<number>(7).fill(0);
  // Whole days only: today so far would make today look quiet.
  const end = lagosDayStart(period.to);
  for (let d = period.from; d < end; d += DAY_MS) days[lagosWeekday(d)] += 1;
  for (const o of sales) {
    const t = Date.parse(o.created_at);
    if (t < end) orders[lagosWeekday(t)] += 1;
  }
  const keys = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  const open = keys
    .map((k, i) => ({ i, open: hours?.[k]?.enabled ?? true }))
    // No orders at all on a day most likely means closed, whatever the hours say.
    .filter((x) => x.open && days[x.i] > 0 && orders[x.i] > 0)
    .map((x) => ({ i: x.i, average: orders[x.i] / days[x.i] }));
  if (open.length < 3) return null;
  const quietest = open.reduce((a, b) => (b.average < a.average ? b : a));
  const others = open.filter((x) => x.i !== quietest.i);
  const usual = others.reduce((n, x) => n + x.average, 0) / others.length;
  const pctBelow = Math.round((1 - quietest.average / usual) * 100);
  return pctBelow >= 35 ? { day: weekdayName(quietest.i), pctBelow } : null;
}

/* ---- Lost sales ---- */

export function lostSales(inPeriod: OrderRow[]): AnalyticsData["lost"] {
  const lost = inPeriod.filter(
    (o) => o.status === "cancelled" && (o.payment_status === "paid" || o.payment_status === "refunded"),
  );
  const reasons = new Map<string, { label: string; count: number }>();
  for (const o of lost) {
    const label = (o.cancellation_reason ?? o.cancelled_reason ?? "").trim() || "No reason given";
    const row = reasons.get(label.toLowerCase()) ?? { label, count: 0 };
    row.count += 1;
    reasons.set(label.toLowerCase(), row);
  }
  return {
    orders: lost.length,
    kobo: lost.reduce((n, o) => n + saleKobo(o), 0),
    reasons: [...reasons.values()].sort((a, b) => b.count - a.count),
  };
}

/* ---- Areas ---- */

const STREET = /\b(street|str|st|road|rd|close|cl|crescent|cres|avenue|ave|way|drive|dr|lane|boulevard|blvd|expressway|highway|express|link|off|opposite|plot|block|flat|house|no)\b\.?/i;

/** The neighbourhood in an address: "11 Moundou Street, Wuse, Abuja, Nigeria" → "Wuse". */
export function areaOf(address: string | null, place: { city: string | null; state: string | null }): string | null {
  if (!address) return null;
  // Anything after "Nigeria" is a flat number glued on the end.
  const main = address.split(/,?\s*\bNigeria\b/i)[0];
  const skip = new Set(
    ["abuja", "lagos", "fct", "federal capital territory", place.city, place.state]
      .filter((x): x is string => !!x)
      .map((x) => x.trim().toLowerCase()),
  );
  const parts = main
    .split(",")
    .map((p) => p.replace(/\b\d{5,6}\b/g, "").replace(/\s+/g, " ").trim())
    .filter((p) => p && !skip.has(p.toLowerCase()) && !/\bstate$/i.test(p));
  const last = parts[parts.length - 1];
  if (!last || STREET.test(last) || /^\d/.test(last) || last.length > 40) return null;
  return last;
}

function topAreas(sales: OrderRow[], place: AnalyticsInput["place"]): AnalyticsData["areas"] {
  const out = new Map<string, { name: string; orders: number; sales: number }>();
  for (const o of sales) {
    if (o.fulfillment_type !== "delivery") continue;
    const name = areaOf(o.delivery_base_address ?? o.delivery_address, place);
    if (!name) continue;
    const row = out.get(name.toLowerCase()) ?? { name, orders: 0, sales: 0 };
    row.orders += 1;
    row.sales += saleKobo(o);
    out.set(name.toLowerCase(), row);
  }
  return [...out.values()].filter((a) => a.orders >= 2).sort((a, b) => b.orders - a.orders || b.sales - a.sales).slice(0, 5);
}

/* ---- Worth doing ---- */

/** Up to three things to do next, most valuable first. */
function suggest(
  input: AnalyticsInput,
  r: {
    sales: OrderRow[];
    totals: SalesTotals;
    menu: MenuResult;
    lost: AnalyticsData["lost"];
    pairs: AnalyticsData["pairs"];
  },
): Suggestion[] {
  const out: Suggestion[] = [];
  const known = new Map(input.dishes.map((d) => [d.id, d]));

  if (r.sales.length >= MIN_ORDERS_FOR_BUSY) {
    const missing = r.menu.top.slice(0, 5).find((d) => known.get(d.key)?.is_available === false);
    if (missing) {
      out.push({
        key: "sold-out",
        text: `${missing.name} is one of your best sellers, and it’s marked sold out`,
        detail: `You sold ${missing.quantity.toLocaleString("en-NG")} in this period.`,
        action: "Open menu",
        href: "/dashboard/menu",
      });
    }
  }

  const lapsed = input.customers.filter((c) => c.total_orders > 0 && isLapsed(c, input.now)).length;
  if (lapsed >= 5) {
    out.push({
      key: "lapsed",
      text: `${plural(lapsed, "customer")} haven’t ordered in 30 days`,
      detail: "They already know your food. A message could bring them back.",
      action: "See them",
      href: "/dashboard/customers?group=lapsed",
    });
  }

  if (r.lost.orders >= 3 && r.lost.orders / (r.lost.orders + r.totals.orders) >= 0.05) {
    const reason = r.lost.reasons.find((x) => x.label !== "No reason given");
    const soldOut = reason?.label.toLowerCase() === "sold out";
    out.push({
      key: "lost",
      text: `Cancelled orders cost you ${naira(r.lost.kobo)}`,
      detail: soldOut
        ? "The main reason was “Sold out”. Marking dishes sold out early stops this."
        : reason
          ? `The main reason was “${reason.label}”.`
          : "Add a reason when you cancel, and we’ll show you the pattern.",
      action: soldOut ? "Open menu" : "Open orders",
      href: soldOut ? "/dashboard/menu" : "/dashboard/orders",
    });
  }

  const quiet = quietDay(r.sales, input.period, input.openingHours);
  if (quiet) {
    out.push({
      key: "quiet-day",
      text: `${quiet.day} is your quietest day`,
      detail: `About ${quiet.pctBelow}% fewer orders than your other days.`,
      action: "Run an offer",
      href: "/dashboard/marketing?new=1",
    });
  }

  const pair = r.pairs[0];
  if (pair && pair.count >= 8) {
    out.push({
      key: "pair",
      text: `Sell ${pair.a} and ${pair.b} together`,
      detail: `${plural(pair.count, "order")} had both. A combo makes it one tap.`,
      action: "Open menu",
      href: "/dashboard/menu",
    });
  }

  if (r.menu.notSelling.length > 0) {
    const n = r.menu.notSelling.length;
    out.push({
      key: "not-selling",
      text: n === 1 ? `Nobody ordered ${r.menu.notSelling[0]}` : `${n} dishes had no orders`,
      detail: "A better photo or description could help, or take it off the menu.",
      action: "Open menu",
      href: "/dashboard/menu",
    });
  }

  return out.slice(0, 3);
}

/* ---- Unfinished checkouts ---- */

export type UnfinishedCheckout = {
  id: string;
  name: string | null;
  phone: string;
  whatsapp: string | null;
  at: string;
  kobo: number;
  basket: string;
};

export const UNFINISHED_DAYS = 7;
/** Give people time to finish paying before calling a checkout unfinished. */
const STILL_PAYING_MS = 30 * 60 * 1000;

/**
 * People who reached payment and didn't pay. One row per person, newest
 * first, leaving out anyone who has ordered since.
 */
export function unfinishedCheckouts(
  checkouts: CheckoutRow[],
  recentOrders: Array<{ customer_phone: string | null; created_at: string }>,
  now: number,
): UnfinishedCheckout[] {
  const lastOrder = new Map<string, number>();
  for (const o of recentOrders) {
    const key = phoneKey(o.customer_phone);
    if (key) lastOrder.set(key, Math.max(lastOrder.get(key) ?? 0, Date.parse(o.created_at)));
  }
  const paid = (s: string | null) => s === "success" || s === "paid";
  const seen = new Set<string>();
  const out: UnfinishedCheckout[] = [];
  for (const c of [...checkouts].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))) {
    if (c.order_id || c.paid_at || paid(c.monnify_status) || paid(c.paystack_status)) continue;
    const at = Date.parse(c.created_at);
    if (now - at < STILL_PAYING_MS || now - at > UNFINISHED_DAYS * DAY_MS) continue;
    const meta = (c.metadata ?? {}) as Record<string, unknown>;
    const phone = typeof meta.customer_phone === "string" ? meta.customer_phone : "";
    const key = phoneKey(phone);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    if ((lastOrder.get(key) ?? 0) >= at) continue;
    const items = Array.isArray(meta.items) ? (meta.items as Array<Record<string, unknown>>) : [];
    const names = items
      .map((i) => ({ q: Number(i.quantity) || 1, n: String(i.name ?? i.itemName ?? i.item_name ?? "") }))
      .filter((i) => i.n)
      .map((i) => `${i.q} × ${i.n}`);
    out.push({
      id: c.id,
      name: typeof meta.customer_name === "string" ? meta.customer_name.trim() || null : null,
      phone,
      whatsapp: whatsappNumber(phone),
      at: c.created_at,
      kobo: c.amount_kobo,
      basket: names.length > 2 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more` : names.join(", "),
    });
  }
  return out;
}

export function unfinishedMessage(name: string | null, restaurant: string, url: string): string {
  const hi = name ? `Hi ${name.split(/\s+/)[0]}` : "Hi";
  return `${hi}, this is ${restaurant}. It looks like your order didn’t go through. Can we help? You can order here: ${url}`;
}

/* ---- Goal ---- */

export type GoalProgress = { goalKobo: number; soldKobo: number; pct: number; line: string };

export function goalProgress(goalKobo: number, soldKobo: number, now: number): GoalProgress {
  const start = lagosMonthStartMs(now);
  const end = lagosMonthStartMs(now, 1);
  const daysLeft = Math.round((end - lagosDayStart(now)) / DAY_MS); // today included
  const daysIn = (now - start) / DAY_MS;
  const left = goalKobo - soldKobo;
  const pct = Math.min(100, Math.floor((soldKobo / goalKobo) * 100));
  let line: string;
  if (left <= 0) line = `You did it, with ${plural(daysLeft, "day")} left in the month.`;
  else {
    const perDay = naira(Math.ceil(left / daysLeft / 100) * 100);
    // Too early in the month for the pace to mean anything.
    const onTrack = daysIn >= 5 && (soldKobo / daysIn) * ((end - start) / DAY_MS) >= goalKobo;
    line = onTrack
      ? `You’re on track. ${naira(left)} to go.`
      : `${naira(left)} to go. That’s ${perDay} a day until the month ends.`;
  }
  return { goalKobo, soldKobo, pct, line };
}

/* ---- Spreadsheet ---- */

/** Quote a cell, and stop a dish name like "=1+1" running as a formula. */
function cell(v: string | number): string {
  const s = String(v);
  const safe = typeof v === "string" && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function analyticsCsv(d: Pick<AnalyticsData, "period" | "series" | "menu" | "totals">): string {
  const n = (kobo: number) => (kobo / 100).toFixed(2);
  const hourly = d.period.bucket === "hour";
  const rows: Array<Array<string | number>> = [
    [hourly ? "Hour" : d.period.bucket === "week" ? "Week starting" : "Date", "Sales (NGN)", "Orders", "Average order (NGN)"],
    ...d.series
      .filter((p) => p.start < d.period.to)
      .map((p) => [hourly ? p.label : lagosDateKey(p.start), n(p.totals.sales), p.totals.orders, n(p.totals.average)]),
    ["Total", n(d.totals.sales), d.totals.orders, n(d.totals.average)],
    [],
    ["Dish", "Sold", "Sales (NGN)"],
    ...d.menu.top.map((m) => [m.name, m.quantity, n(m.sales)]),
  ];
  return "\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
}
