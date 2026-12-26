import { describe, expect, it } from "vitest";
import { DAY_MS, HOUR_MS, resolvePeriod } from "@foodo/utils";
import {
  analyticsCsv,
  areaOf,
  boughtTogether,
  buildAnalytics,
  goalProgress,
  lostSales,
  unfinishedCheckouts,
  type AnalyticsInput,
  type CheckoutRow,
  type CustomerRow,
  type DishRow,
  type ItemRow,
  type OrderRow,
} from "@foodo/utils/src/insights";

// Friday 18 Dec 2026, 3pm in Lagos.
const NOW = Date.parse("2026-12-18T14:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();
const place = { city: "Abuja", state: "FCT" };

let n = 0;
const order = (daysAgo: number, over: Partial<OrderRow> = {}): OrderRow => ({
  id: `o${++n}`,
  created_at: iso(NOW - daysAgo * DAY_MS - HOUR_MS),
  status: "delivered",
  payment_status: "paid",
  total_kobo: 510_000,
  service_fee_kobo: 10_000,
  fulfillment_type: "delivery",
  customer_id: null,
  customer_phone: "08030000001",
  cancellation_reason: null,
  cancelled_reason: null,
  delivery_address: null,
  delivery_base_address: null,
  ...over,
});
const item = (o: OrderRow, id: string, quantity = 1): ItemRow => ({
  order_id: o.id,
  menu_item_id: id,
  item_name: id,
  quantity,
  line_total_kobo: 100_000 * quantity,
});
const dish = (id: string, over: Partial<DishRow> = {}): DishRow => ({
  id,
  name: id,
  is_available: true,
  is_addon_only: false,
  created_at: "2025-01-01T00:00:00Z",
  ...over,
});
const customer = (id: string, phone: string, first: string, orders: number): CustomerRow => ({
  id,
  phone,
  total_orders: orders,
  first_order_at: first,
  last_order_at: iso(NOW - DAY_MS),
});
const input = (over: Partial<AnalyticsInput> = {}): AnalyticsInput => ({
  period: resolvePeriod("7d", NOW, {}),
  now: NOW,
  joinedAt: Date.parse("2025-01-01T00:00:00Z"),
  openingHours: null,
  place,
  orders: [],
  items: [],
  customers: [],
  dishes: [],
  ...over,
});

describe("buildAnalytics", () => {
  it("counts paid, uncancelled orders without the service fee", () => {
    const d = buildAnalytics(
      input({
        orders: [
          order(1),
          order(2, { fulfillment_type: "pickup" }),
          order(1, { status: "cancelled", payment_status: "refunded" }),
          order(1, { payment_status: "pending" }),
        ],
      }),
    );
    expect(d.totals).toEqual({ sales: 1_000_000, orders: 2, average: 500_000 });
    expect(d.split).toEqual({ delivery: 1, pickup: 1 });
    expect(d.lost).toMatchObject({ orders: 1, kobo: 500_000 });
  });

  it("says why there is no comparison instead of inventing one", () => {
    const d = buildAnalytics(input({ joinedAt: NOW - 3 * DAY_MS, orders: [order(1)] }));
    expect(d.previous).toBeNull();
    expect(d.compareNote).toMatch(/long enough/);
  });

  it("compares with the period before once there is enough history", () => {
    const d = buildAnalytics(
      input({ orders: [...Array(6)].flatMap(() => [order(1), order(1), order(8)]) }),
    );
    expect(d.previous?.orders).toBe(6);
    expect(d.totals.orders).toBe(12);
    expect(d.why).toBeTruthy();
  });

  it("the chart adds up to the headline", () => {
    const d = buildAnalytics(input({ orders: [order(0), order(1), order(3), order(6)] }));
    expect(d.series.reduce((s, p) => s + p.totals.sales, 0)).toBe(d.totals.sales);
  });

  it("splits new and returning customers by their first ever order", () => {
    const d = buildAnalytics(
      input({
        customers: [
          customer("a", "+2348030000001", iso(NOW - 90 * DAY_MS), 4),
          customer("b", "08030000002", iso(NOW - 2 * DAY_MS), 1),
        ],
        // The same person twice, written two ways, is one customer.
        orders: [order(1), order(2, { customer_phone: "+234 803 000 0001" }), order(2, { customer_id: "b" })],
      }),
    );
    expect(d.customers).toMatchObject({ new: 1, returning: 1, total: 2, repeatPct: null });
  });

  it("ranks dishes without cancelled orders, and lists what never sold", () => {
    const orders = [...Array(30)].map((_, i) => order(i % 25));
    const cancelled = order(1, { status: "cancelled" });
    const d = buildAnalytics(
      input({
        period: resolvePeriod("30d", NOW, {}),
        orders: [...orders, cancelled],
        items: [...orders.map((o) => item(o, "Jollof")), item(cancelled, "Suya", 99)],
        dishes: [dish("Jollof"), dish("Suya"), dish("New", { created_at: iso(NOW - DAY_MS) }), dish("Extra", { is_addon_only: true })],
      }),
    );
    expect(d.menu.top.map((x) => [x.name, x.quantity])).toEqual([["Jollof", 30]]);
    expect(d.menu.notSelling).toEqual(["Suya"]);
    expect(d.busy).not.toBeNull();
  });

  it("offers at most three things to do", () => {
    expect(buildAnalytics(input()).suggestions).toEqual([]);
  });
});

describe("lostSales", () => {
  it("groups reasons and ignores never-paid orders", () => {
    const c = { status: "cancelled", payment_status: "refunded" };
    const r = lostSales([
      order(1, { ...c, cancellation_reason: "Sold out" }),
      order(1, { ...c, cancelled_reason: "sold out" }),
      order(1, c),
      order(1, { status: "cancelled", payment_status: "pending" }),
    ]);
    expect(r.orders).toBe(3);
    expect(r.reasons[0]).toEqual({ label: "Sold out", count: 2 });
  });
});

describe("boughtTogether", () => {
  it("needs three orders before calling it a pair", () => {
    const os = [order(1), order(1), order(1)];
    const items = os.flatMap((o) => [item(o, "Rice"), item(o, "Chicken")]);
    expect(boughtTogether(items, os, [])).toEqual([{ a: "Chicken", b: "Rice", count: 3 }]);
    expect(boughtTogether(items, os.slice(0, 2), [])).toEqual([]);
  });
});

describe("areaOf", () => {
  it("finds the neighbourhood", () => {
    expect(areaOf("11 Moundou Street, Wuse, Abuja, Nigeria", place)).toBe("Wuse");
    expect(areaOf("Aminu Kano Crescent, Abuja 900288, Federal Capital Territory, Nigeria", place)).toBeNull();
    expect(areaOf(null, place)).toBeNull();
  });
});

describe("unfinishedCheckouts", () => {
  const row = (id: string, hoursAgo: number, phone: string, over: Partial<CheckoutRow> = {}): CheckoutRow => ({
    id,
    created_at: iso(NOW - hoursAgo * HOUR_MS),
    amount_kobo: 700_000,
    order_id: null,
    paid_at: null,
    monnify_status: "pending",
    paystack_status: null,
    metadata: { customer_name: "Ada Obi", customer_phone: phone, items: [{ name: "Jollof", quantity: 2 }] },
    ...over,
  });

  it("keeps one row per person who still hasn't ordered", () => {
    const list = unfinishedCheckouts(
      [
        row("old", 10, "08030000001"),
        row("latest", 5, "+2348030000001"),
        row("paying-now", 0.2, "08030000002"),
        row("ordered-after", 5, "08030000003"),
        row("paid", 5, "08030000004", { monnify_status: "success" }),
        row("too-old", 24 * 8, "08030000005"),
      ],
      [{ customer_phone: "08030000003", created_at: iso(NOW - HOUR_MS) }],
      NOW,
    );
    expect(list.map((c) => c.id)).toEqual(["latest"]);
    expect(list[0]).toMatchObject({ basket: "2 × Jollof", whatsapp: "2348030000001" });
  });
});

describe("goalProgress", () => {
  it("says what is left, per day", () => {
    // 14 days left, today included.
    const g = goalProgress(100_000_000, 30_000_000, NOW);
    expect(g.pct).toBe(30);
    expect(g.line).toMatch(/₦700,000.*₦50,000 a day/);
  });
  it("celebrates once, and never past 100%", () => {
    expect(goalProgress(100, 250, NOW)).toMatchObject({ pct: 100 });
  });
});

describe("analyticsCsv", () => {
  it("quotes commas and defuses formulas", () => {
    const o = order(1);
    const d = buildAnalytics(input({ orders: [o], items: [item(o, "=1+1"), item(o, "Rice, large")] }));
    const csv = analyticsCsv(d);
    expect(csv).toContain("'=1+1");
    expect(csv).toContain('"Rice, large"');
    expect(csv).toContain("Total,5000.00,1,5000.00");
  });
});
