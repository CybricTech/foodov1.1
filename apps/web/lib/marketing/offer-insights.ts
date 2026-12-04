/**
 * Plain-language facts about a restaurant's offers and stamp card.
 *
 * Everything here is pure so the Marketing page, its sheets and the tests all
 * describe an offer the same way. Dates are read in Lagos time.
 */
import { formatKobo } from "@foodo/utils";

const LAGOS = "Africa/Lagos";
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** The fields of a discount these helpers read. */
export type OfferFacts = {
  name: string;
  trigger: string; // "code" | "automatic"
  code: string | null;
  type: string; // "percentage" | "fixed" | "free_delivery"
  value: number | null;
  max_discount_kobo: number | null;
  min_order_kobo: number;
  fulfillment_type: string | null;
  starts_at: string | null;
  ends_at: string | null;
  usage_limit_total: number | null;
  usage_limit_per_customer: number | null;
  times_redeemed: number;
  is_active: boolean;
  archived_at: string | null;
  delivery_zones: unknown;
  free_delivery_dispatch: string | null;
};

export type OfferStatus = "live" | "scheduled" | "paused" | "expired" | "used_up" | "archived";
export type OfferGroup = "live" | "upcoming" | "ended";

export function offerStatus(d: OfferFacts, now: number): OfferStatus {
  if (d.archived_at) return "archived";
  if (d.ends_at && now > new Date(d.ends_at).getTime()) return "expired";
  if (d.usage_limit_total !== null && d.times_redeemed >= d.usage_limit_total) return "used_up";
  if (!d.is_active) return "paused";
  if (d.starts_at && now < new Date(d.starts_at).getTime()) return "scheduled";
  return "live";
}

/** Live first, then what's coming up or paused, then everything that's over. */
export function offerGroup(status: OfferStatus): OfferGroup {
  if (status === "live") return "live";
  if (status === "scheduled" || status === "paused") return "upcoming";
  return "ended";
}

export const STATUS_LABEL: Record<OfferStatus, string> = {
  live: "Live",
  scheduled: "Coming up",
  paused: "Paused",
  expired: "Ended",
  used_up: "Used up",
  archived: "Ended",
};

/* ------------------------------------------------------------------ */
/*  Dates                                                               */
/* ------------------------------------------------------------------ */

function lagos(ms: number) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: LAGOS,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(ms));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return {
    weekday: get("weekday"),
    day: Number(get("day")),
    month: get("month"),
    year: Number(get("year")),
    hour: Number(get("hour")),
    minute: Number(get("minute")),
  };
}

/** Lagos is UTC+1 all year, so a Lagos calendar day is a fixed UTC window. */
function lagosDayNumber(ms: number): number {
  return Math.floor((ms + HOUR) / DAY);
}

/** "today", "tomorrow", "Sun 7 Dec", or "Sun 7 Dec 2027" in another year. */
export function dayLabel(iso: string, now: number): string {
  const ms = new Date(iso).getTime();
  const diff = lagosDayNumber(ms) - lagosDayNumber(now);
  if (diff === 0) return "today";
  if (diff === 1) return "tomorrow";
  if (diff === -1) return "yesterday";
  const p = lagos(ms);
  const base = `${p.weekday} ${p.day} ${p.month}`;
  return p.year === lagos(now).year ? base : `${base} ${p.year}`;
}

/** "12pm", "6:30pm", "midnight". */
export function timeLabel(iso: string): string {
  const { hour, minute } = lagos(new Date(iso).getTime());
  if (hour === 0 && minute === 0) return "midnight";
  const h = hour % 12 === 0 ? 12 : hour % 12;
  const suffix = hour < 12 ? "am" : "pm";
  return minute === 0 ? `${h}${suffix}` : `${h}:${String(minute).padStart(2, "0")}${suffix}`;
}

/** An end time of 23:59 reads as the whole day, so we don't show the time. */
function isEndOfDay(iso: string): boolean {
  const { hour, minute } = lagos(new Date(iso).getTime());
  return hour === 23 && minute === 59;
}

function whenEnds(iso: string, now: number): string {
  return isEndOfDay(iso) ? dayLabel(iso, now) : `${dayLabel(iso, now)} at ${timeLabel(iso)}`;
}

/** The start of the current Lagos month, as an ISO timestamp. */
export function lagosMonthStart(now: number): string {
  const l = new Date(now + HOUR); // Lagos wall clock, read with UTC getters
  return new Date(Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), 1) - HOUR).toISOString();
}

/* ------------------------------------------------------------------ */
/*  Words                                                               */
/* ------------------------------------------------------------------ */

const naira = (kobo: number) => formatKobo(Math.round(kobo / 100) * 100);

/** "20% off, up to ₦2,000", "₦500 off", "Free delivery". */
export function offerHeadline(d: Pick<OfferFacts, "type" | "value" | "max_discount_kobo">): string {
  if (d.type === "percentage") {
    return `${d.value ?? 0}% off${d.max_discount_kobo ? `, up to ${naira(d.max_discount_kobo)}` : ""}`;
  }
  if (d.type === "fixed") return `${naira(d.value ?? 0)} off`;
  return "Free delivery";
}

/** Short timing note for a row: "ends Sun 7 Dec", "starts Fri at 12pm", "ended 3 Dec". */
export function offerTiming(d: OfferFacts, status: OfferStatus, now: number): string | null {
  switch (status) {
    case "live":
      return d.ends_at ? `ends ${whenEnds(d.ends_at, now)}` : null;
    case "scheduled":
      return d.starts_at ? `starts ${dayLabel(d.starts_at, now)} at ${timeLabel(d.starts_at)}` : null;
    case "paused":
      return d.starts_at && new Date(d.starts_at).getTime() > now
        ? `paused · starts ${dayLabel(d.starts_at, now)}`
        : "paused";
    case "expired":
      return d.ends_at ? `ended ${dayLabel(d.ends_at, now)}` : "ended";
    case "used_up":
      return "every use taken";
    case "archived":
      return d.archived_at ? `ended ${dayLabel(d.archived_at, now)}` : "ended";
  }
}

/** The second line of an offer row. */
export function offerRowLine(d: OfferFacts, status: OfferStatus, now: number): string {
  const parts = [offerHeadline(d)];
  if (d.min_order_kobo > 0) parts.push(`orders of ${naira(d.min_order_kobo)}+`);
  const timing = offerTiming(d, status, now);
  if (timing) parts.push(timing);
  return parts.join(" · ");
}

export function zoneNames(d: Pick<OfferFacts, "delivery_zones">): string[] {
  if (!Array.isArray(d.delivery_zones)) return [];
  return d.delivery_zones
    .map((z) => (z && typeof z === "object" && "name" in z ? String((z as { name: unknown }).name) : ""))
    .filter(Boolean);
}

function listWords(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  if (items.length > 3) return `${items.slice(0, 2).join(", ")} and ${items.length - 2} more places`;
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/**
 * The whole offer in a few short sentences, the way you'd explain it to a
 * new member of staff.
 */
export function offerSentences(d: OfferFacts, now: number): string[] {
  const out: string[] = [];

  out.push(
    d.trigger === "code" && d.code
      ? `Customers enter ${d.code} at checkout.`
      : "It comes off at checkout by itself. No code needed.",
  );

  const min = d.min_order_kobo > 0 ? `orders of ${naira(d.min_order_kobo)} or more` : "every order";
  if (d.type === "percentage") {
    out.push(
      `${d.value ?? 0}% off ${min}${d.max_discount_kobo ? `, up to ${naira(d.max_discount_kobo)}` : ""}.`,
    );
  } else if (d.type === "fixed") {
    out.push(`${naira(d.value ?? 0)} off ${min}.`);
  } else {
    out.push(`Free delivery on ${min}.`);
  }

  if (d.fulfillment_type === "delivery") out.push("Delivery orders only.");
  if (d.fulfillment_type === "pickup") out.push("Pickup orders only.");

  if (d.type === "free_delivery") {
    const zones = zoneNames(d);
    if (zones.length > 0) out.push(`Only for deliveries to ${listWords(zones)}.`);
    out.push(
      d.free_delivery_dispatch === "platform_rider"
        ? "A Foodo rider delivers, and you cover the delivery fee."
        : "Your own rider delivers.",
    );
  }

  if (d.starts_at && d.ends_at) {
    out.push(
      `Runs from ${dayLabel(d.starts_at, now)} at ${timeLabel(d.starts_at)} to ${whenEnds(d.ends_at, now)}.`,
    );
  } else if (d.starts_at && new Date(d.starts_at).getTime() > now) {
    out.push(`Starts ${dayLabel(d.starts_at, now)} at ${timeLabel(d.starts_at)}.`);
  } else if (d.ends_at) {
    const ended = new Date(d.ends_at).getTime() < now;
    out.push(`${ended ? "Ended" : "Ends"} ${whenEnds(d.ends_at, now)}.`);
  }

  const per = d.usage_limit_per_customer;
  if (per === 1) out.push("Once per customer.");
  else if (per) out.push(`Up to ${per} times per customer.`);
  if (d.usage_limit_total !== null) {
    out.push(`${d.times_redeemed.toLocaleString()} of ${d.usage_limit_total.toLocaleString()} uses taken.`);
  }

  return out;
}

/** What a customer reads when the restaurant shares the offer on WhatsApp. */
export function offerShareText(d: OfferFacts, restaurantName: string, url: string, now: number): string {
  const what = offerHeadline({ ...d, max_discount_kobo: null });
  const min = d.min_order_kobo > 0 ? ` orders of ${naira(d.min_order_kobo)} or more` : "";
  const lead =
    d.trigger === "code" && d.code
      ? `Use ${d.code} for ${what.charAt(0).toLowerCase()}${what.slice(1)}${min ? ` on${min}` : ""} at ${restaurantName}.`
      : `${what}${min ? ` on${min}` : ""} at ${restaurantName}. No code needed.`;
  const ends = d.ends_at && new Date(d.ends_at).getTime() > now ? ` Ends ${whenEnds(d.ends_at, now)}.` : "";
  return `${lead}${ends} Order here: ${url}`;
}

/* ------------------------------------------------------------------ */
/*  Results                                                             */
/* ------------------------------------------------------------------ */

export type OfferResult = { orders: number; salesKobo: number; offKobo: number };

/** Orders, sales and money off per offer, from paid orders that used one. */
export function offerResults(
  orders: Array<{ discount_id: string | null; total_kobo: number; discount_kobo: number }>,
): Record<string, OfferResult> {
  const out: Record<string, OfferResult> = {};
  for (const o of orders) {
    if (!o.discount_id) continue;
    const r = (out[o.discount_id] ??= { orders: 0, salesKobo: 0, offKobo: 0 });
    r.orders += 1;
    r.salesKobo += o.total_kobo;
    r.offKobo += o.discount_kobo;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/*  Ready-made offers                                                   */
/* ------------------------------------------------------------------ */

export type OfferTemplate = {
  key: string;
  title: string;
  hint: string;
  draft: Partial<OfferFacts>;
};

/** Saturday 00:00 to Sunday 23:59 (Lagos) of this weekend, or the next one. */
export function weekendWindow(now: number): { starts_at: string; ends_at: string } {
  const today = lagosDayNumber(now);
  // Day 0 (1 Jan 1970) was a Thursday: 0=Thu … 2=Sat, 3=Sun.
  const weekday = ((today % 7) + 7) % 7;
  const toSaturday = weekday === 2 ? 0 : weekday === 3 ? -1 : (2 - weekday + 7) % 7;
  const saturday = today + toSaturday;
  const start = saturday * DAY - HOUR;
  const end = (saturday + 2) * DAY - HOUR - 60_000;
  return { starts_at: new Date(start).toISOString(), ends_at: new Date(end).toISOString() };
}

export function offerTemplates(now: number): OfferTemplate[] {
  return [
    {
      key: "free-delivery",
      title: "Free delivery over ₦10,000",
      hint: "Bigger orders, happier customers",
      draft: {
        name: "Free delivery over ₦10,000",
        trigger: "automatic",
        type: "free_delivery",
        min_order_kobo: 1_000_000,
        free_delivery_dispatch: "own_rider",
      },
    },
    {
      key: "weekend",
      title: "₦500 off this weekend",
      hint: "Saturday and Sunday, no code",
      draft: {
        name: "₦500 off this weekend",
        trigger: "automatic",
        type: "fixed",
        value: 50_000,
        ...weekendWindow(now),
      },
    },
    {
      key: "code",
      title: "10% off with a code",
      hint: "Share it on WhatsApp or Instagram",
      draft: {
        name: "10% off with a code",
        trigger: "code",
        type: "percentage",
        value: 10,
      },
    },
  ];
}

/* ------------------------------------------------------------------ */
/*  Stamp card                                                          */
/* ------------------------------------------------------------------ */

export type StampRow = { customer_phone: string; delta: number; reason: string };

export type StampStanding = {
  collecting: number;
  ready: number;
  claimed: number;
  /** Ready to claim or one or two stamps away, closest first. */
  close: Array<{ phone: string; balance: number; toGo: number }>;
};

export function stampStanding(rows: StampRow[], required: number): StampStanding {
  const balances = new Map<string, number>();
  let claimed = 0;
  for (const r of rows) {
    balances.set(r.customer_phone, (balances.get(r.customer_phone) ?? 0) + r.delta);
    if (r.reason === "redeem") claimed += 1;
  }
  let collecting = 0;
  let ready = 0;
  const close: StampStanding["close"] = [];
  for (const [phone, raw] of balances) {
    const balance = Math.max(0, raw);
    if (balance > 0) collecting += 1;
    if (balance >= required) ready += 1;
    const toGo = Math.max(0, required - balance);
    if (balance > 0 && toGo <= 2) close.push({ phone, balance, toGo });
  }
  close.sort((a, b) => a.toGo - b.toGo || b.balance - a.balance || a.phone.localeCompare(b.phone));
  return { collecting, ready, claimed, close };
}

/** The WhatsApp nudge for someone close to their reward. */
export function stampNudgeText(opts: {
  firstName: string | null;
  toGo: number;
  reward: string;
  restaurantName: string;
  url: string;
}): string {
  const hi = opts.firstName ? `Hi ${opts.firstName}` : "Hi";
  const reward = opts.reward.charAt(0).toLowerCase() + opts.reward.slice(1);
  if (opts.toGo <= 0) {
    return `${hi}, your reward at ${opts.restaurantName} is ready: ${reward}. It comes off your next order by itself. Order here: ${opts.url}`;
  }
  const stamps = opts.toGo === 1 ? "1 stamp" : `${opts.toGo} stamps`;
  return `${hi}, you're ${stamps} away from ${reward} at ${opts.restaurantName}. Order here: ${opts.url}`;
}
