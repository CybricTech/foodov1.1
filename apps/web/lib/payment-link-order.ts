import {
  pricePaymentLinkItems,
  type MerchantPaymentLinkSummary,
  type PaymentLinkInputLine,
  type PaymentLinkLine,
  type PaymentLinkMenuItem,
  type PaymentLinkStatus,
} from "@foodo/utils";

export type LinkGroup = "waiting" | "paid" | "ended";

const GROUP: Record<PaymentLinkStatus, LinkGroup> = {
  awaiting_payment: "waiting",
  payment_started: "waiting",
  payment_failed: "waiting",
  paid: "paid",
  cancelled: "ended",
  expired: "ended",
};

export function groupLinks(links: MerchantPaymentLinkSummary[]): Record<LinkGroup, MerchantPaymentLinkSummary[]> {
  const out: Record<LinkGroup, MerchantPaymentLinkSummary[]> = { waiting: [], paid: [], ended: [] };
  for (const link of links) out[GROUP[link.status]].push(link);
  return out;
}

/** "3 hours left", from the moment it runs out. */
export function timeLeft(expiresAt: string, now: number): string {
  const minutes = Math.ceil((Date.parse(expiresAt) - now) / 60_000);
  if (minutes <= 0) return "Ending now";
  if (minutes < 60) return `${minutes} min left`;
  const hours = Math.round(minutes / 60);
  return `${hours} hour${hours === 1 ? "" : "s"} left`;
}

export function shareText(restaurant: string, customer: string, url: string): string {
  const first = customer.trim().split(/\s+/)[0];
  return `${first ? `Hi ${first}, here’s` : "Here’s"} your order from ${restaurant}. Check it and pay here: ${url}`;
}

/** A priced line as the choices behind it, so it can be priced again. */
export function toInput(line: PaymentLinkLine): PaymentLinkInputLine {
  return {
    menuItemId: line.menuItemId,
    quantity: line.quantity,
    selectedOptions: line.selectedOptions.map((o) => ({
      optionId: o.optionId,
      choices: o.choices.map((c) => ({ choiceId: c.choiceId, quantity: c.quantity })),
    })),
    ...(line.specialRequest ? { specialRequest: line.specialRequest } : {}),
  };
}

const sameDish = (a: PaymentLinkLine, b: PaymentLinkLine) =>
  JSON.stringify({ ...toInput(a), quantity: 0 }) === JSON.stringify({ ...toInput(b), quantity: 0 });

/**
 * The order with one line added or replaced, priced from the menu. The same
 * dish with the same choices joins the line that's there. Throws, in words for
 * the owner, when the menu won't allow it (sold out, too many).
 */
export function withLine(lines: PaymentLinkLine[], line: PaymentLinkLine, menu: PaymentLinkMenuItem[], replace?: number): PaymentLinkLine[] {
  const rest = lines.filter((_, i) => i !== replace);
  const twin = rest.findIndex((l) => sameDish(l, line));
  let next: PaymentLinkLine[];
  if (twin >= 0) next = rest.map((l, i) => (i === twin ? { ...l, quantity: l.quantity + line.quantity } : l));
  else if (replace !== undefined) next = lines.map((l, i) => (i === replace ? line : l));
  else next = [...lines, line];
  return pricePaymentLinkItems(next.map(toInput), menu);
}

/** An old order against today's menu: what can still be sold, and what can't. */
export function reviveOrder(items: PaymentLinkLine[], menu: PaymentLinkMenuItem[]): { lines: PaymentLinkLine[]; missing: string[] } {
  let lines: PaymentLinkLine[] = [];
  const missing: string[] = [];
  for (const item of items) {
    try {
      lines = pricePaymentLinkItems([...lines, item].map(toInput), menu);
    } catch {
      missing.push(item.name);
    }
  }
  return { lines, missing };
}

export const orderTotal = (lines: PaymentLinkLine[]) => lines.reduce((sum, l) => sum + l.priceKobo * l.quantity, 0);

export const canSell = (item: PaymentLinkMenuItem) =>
  item.is_available && (!item.track_inventory || (item.stock_quantity ?? 0) > 0);
