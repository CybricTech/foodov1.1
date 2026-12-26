/**
 * Plain-language facts about a restaurant's customers.
 *
 * The groups match the SMS audiences in Marketing
 * (api/dashboard/marketing/sms-campaign): a "regular" is the VIP audience
 * (3+ orders) and "not back in 30 days" is the inactive_30 audience, so a
 * customer means the same thing everywhere in the dashboard.
 */

import { DAY_MS as DAY, lagosDayStart } from "./analytics";

export const REGULAR_MIN_ORDERS = 3;
export const RECENT_DAYS = 30;

export type CustomerFacts = {
  total_orders: number;
  first_order_at: string | null;
  last_order_at: string | null;
};

export type CustomerGroup = "all" | "regulars" | "new" | "lapsed";

export function isRegular(c: CustomerFacts): boolean {
  return c.total_orders >= REGULAR_MIN_ORDERS;
}

/** First order within the last 30 days. */
export function isNew(c: CustomerFacts, now: number): boolean {
  return c.first_order_at !== null && new Date(c.first_order_at).getTime() >= now - RECENT_DAYS * DAY;
}

/** No order in the last 30 days (same rule as the inactive_30 SMS audience). */
export function isLapsed(c: CustomerFacts, now: number): boolean {
  return c.last_order_at === null || new Date(c.last_order_at).getTime() < now - RECENT_DAYS * DAY;
}

export function inGroup(c: CustomerFacts, group: CustomerGroup, now: number): boolean {
  if (group === "regulars") return isRegular(c);
  if (group === "new") return isNew(c, now);
  if (group === "lapsed") return isLapsed(c, now);
  return true;
}

/** The one tag a row shows: Regular wins over New. */
export function customerTag(c: CustomerFacts, now: number): "Regular" | "New" | null {
  if (isRegular(c)) return "Regular";
  if (isNew(c, now)) return "New";
  return null;
}

/** "today", "yesterday", "3 days ago", "2 weeks ago", "4 months ago", "over a year ago". */
export function sinceLabel(iso: string, now: number): string {
  const days = Math.round((lagosDayStart(now) - lagosDayStart(new Date(iso).getTime())) / DAY);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
  if (days < 365) return `${Math.floor(days / 30)} months ago`;
  return "over a year ago";
}

/**
 * A Nigerian number in the international form WhatsApp links need:
 * "0803 123 4567" and "+234 803 123 4567" both become "2348031234567".
 * Returns null when it doesn't look like a phone number.
 */
export function whatsappNumber(phone: string): string | null {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("0") && digits.length === 11) digits = `234${digits.slice(1)}`;
  if (digits.length === 10 && /^[789]/.test(digits)) digits = `234${digits}`;
  return digits.length >= 11 && digits.length <= 15 ? digits : null;
}

/** Top dishes across a customer's paid orders, most ordered first. */
export function favouriteDishes(
  orders: Array<{ status: string; order_items: Array<{ item_name: string; quantity: number }> }>,
  limit = 3,
): Array<{ name: string; count: number }> {
  const counts = new Map<string, number>();
  for (const o of orders) {
    if (o.status === "pending" || o.status === "cancelled") continue;
    for (const item of o.order_items) {
      counts.set(item.item_name, (counts.get(item.item_name) ?? 0) + item.quantity);
    }
  }
  return Array.from(counts, ([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, limit);
}

/** Initials for an avatar: "Adaeze Okafor" → "AO", a phone number → "#". */
export function initials(name: string | null): string {
  const words = (name ?? "").trim().split(/\s+/).filter((w) => /\p{L}/u.test(w));
  if (words.length === 0) return "#";
  return (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase();
}

/**
 * "Large, Extra beef × 2" from the options saved on an order line. New orders
 * store a list of option groups; a few old ones store plain name: value pairs.
 */
export function optionsLabel(options: unknown): string {
  if (!options || typeof options !== "object") return "";
  if (Array.isArray(options)) {
    return options
      .flatMap((o) => {
        const choices = (o as { choices?: unknown } | null)?.choices;
        return Array.isArray(choices) ? choices : [];
      })
      .map((c: { choiceName?: unknown; quantity?: unknown }) => {
        const name = typeof c?.choiceName === "string" ? c.choiceName : "";
        const n = Number(c?.quantity) || 1;
        return name && n > 1 ? `${name} × ${n}` : name;
      })
      .filter(Boolean)
      .join(", ");
  }
  return Object.entries(options)
    .filter(([, v]) => typeof v === "string" || typeof v === "number")
    .map(([k, v]) => `${k}: ${v}`)
    .join(", ");
}
