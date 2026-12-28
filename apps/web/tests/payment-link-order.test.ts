import { describe, expect, it } from "vitest";
import type { MerchantPaymentLinkSummary, PaymentLinkLine, PaymentLinkMenuItem, PaymentLinkStatus } from "@foodo/utils";
import { canSell, groupLinks, orderTotal, reviveOrder, shareText, timeLeft, withLine } from "../lib/payment-link-order";

const menu: PaymentLinkMenuItem[] = [
  { id: "rice", name: "Jollof rice", price_kobo: 300000, is_available: true, track_inventory: true, stock_quantity: 3 },
  { id: "suya", name: "Suya", price_kobo: 200000, is_available: false },
];
const line = (menuItemId: string, name: string, quantity = 1, priceKobo = 250000): PaymentLinkLine => ({ menuItemId, name, quantity, priceKobo, selectedOptions: [] });

describe("payment links", () => {
  it("groups by what the owner can do about them", () => {
    const all: PaymentLinkStatus[] = ["awaiting_payment", "payment_started", "payment_failed", "paid", "cancelled", "expired"];
    const g = groupLinks(all.map((status) => ({ status }) as MerchantPaymentLinkSummary));
    expect([g.waiting.length, g.paid.length, g.ended.length]).toEqual([3, 1, 2]);
  });
  it("says how long is left", () => {
    const now = Date.parse("2026-12-26T12:00:00Z");
    expect(timeLeft("2026-12-27T12:00:00Z", now)).toBe("24 hours left");
    expect(timeLeft("2026-12-26T13:05:00Z", now)).toBe("1 hour left");
    expect(timeLeft("2026-12-26T12:20:00Z", now)).toBe("20 min left");
    expect(timeLeft("2026-12-26T11:59:00Z", now)).toBe("Ending now");
  });
  it("greets by first name only when there is one", () => {
    expect(shareText("Mama Put", "Ada Obi", "https://x")).toBe("Hi Ada, here’s your order from Mama Put. Check it and pay here: https://x");
    expect(shareText("Mama Put", " ", "https://x")).toMatch(/^Here’s your order/);
  });
});

describe("the order", () => {
  it("joins the same dish into one line and uses the menu's price", () => {
    const once = withLine([], line("rice", "Jollof rice"), menu);
    const twice = withLine(once, line("rice", "Jollof rice"), menu);
    expect(twice).toHaveLength(1);
    expect(twice[0].quantity).toBe(2);
    expect(orderTotal(twice)).toBe(600000);
  });
  it("keeps a different request on its own line, and replaces the line being edited", () => {
    const two = withLine(withLine([], line("rice", "Jollof rice"), menu), { ...line("rice", "Jollof rice"), specialRequest: "No pepper" }, menu);
    expect(two).toHaveLength(2);
    const edited = withLine(two, { ...two[1], quantity: 2 }, menu, 1);
    expect(edited.map((l) => l.quantity)).toEqual([1, 2]);
    // Edited back to match the first: they join.
    expect(withLine(two, line("rice", "Jollof rice"), menu, 1).map((l) => l.quantity)).toEqual([2]);
  });
  it("stops at what's in stock", () => {
    expect(() => withLine([], line("rice", "Jollof rice", 4), menu)).toThrow("Only 3");
    expect(canSell(menu[1])).toBe(false);
  });
  it("sends an old order again at today's prices, naming what's gone", () => {
    const { lines, missing } = reviveOrder([line("rice", "Jollof rice", 2), line("suya", "Suya"), line("gone", "Moi moi")], menu);
    expect(orderTotal(lines)).toBe(600000);
    expect(missing).toEqual(["Suya", "Moi moi"]);
  });
});
