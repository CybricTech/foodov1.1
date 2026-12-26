import { describe, expect, it } from "vitest";
import {
  canCompare, fetchAllRows, percentChange, resolvePeriod, salesSeries, salesTotals, whyItMoved,
} from "./analytics";
import { lagosDateKey } from "./schedule-slots";

const now = Date.parse("2026-12-05T11:00:00Z"); // Sat 5 Dec, noon in Lagos
const iso = (ms: number) => new Date(ms).toISOString();
const sale = (created_at: string, total = 100_000, extra = {}) => ({
  created_at, total_kobo: total, service_fee_kobo: 0, status: "delivered", payment_status: "paid", ...extra,
});

describe("sales", () => {
  it("leaves out cancelled and unpaid orders, and Foodo's fee", () => {
    expect(salesTotals([
      sale("x", 110_000, { service_fee_kobo: 10_000 }),
      sale("x", 200_000),
      sale("x", 900_000, { status: "cancelled" }),
      sale("x", 900_000, { payment_status: "refunded" }),
    ])).toEqual({ sales: 300_000, orders: 2, average: 150_000 });
  });
});

describe("periods", () => {
  it("counts exactly 7 days, against 7 days up to the same time", () => {
    const p = resolvePeriod("7d", now);
    expect(iso(p.from)).toBe("2026-11-28T23:00:00.000Z");
    expect(p.to).toBe(now);
    expect(iso(p.compare.from)).toBe("2026-11-21T23:00:00.000Z");
    expect(iso(p.compare.to)).toBe("2026-11-28T11:00:00.000Z");
  });
  it("compares five days of this month with the same days last month", () => {
    const p = resolvePeriod("this_month", now);
    expect(iso(p.compare.from)).toBe("2026-10-31T23:00:00.000Z");
    expect(iso(p.compare.to)).toBe("2026-11-05T11:00:00.000Z");
    expect(p.days).toBe(5);
  });
  it("never runs the comparison into the current month", () => {
    const p = resolvePeriod("this_month", Date.parse("2027-03-31T11:00:00Z"));
    expect(p.compare.to).toBe(p.from);
  });
  it("compares today with the same weekday, by the same time", () => {
    const p = resolvePeriod("today", now);
    expect(p.compareLabel).toBe("last Saturday by this time");
    expect(now - p.compare.to).toBe(7 * 86_400_000);
  });
  it("handles custom dates in either order, and bad ones", () => {
    const p = resolvePeriod("custom", now, { from: "2026-11-10", to: "2026-11-01" });
    expect(p.days).toBe(10);
    expect(p.label).toBe("1 Nov to 10 Nov");
    expect(resolvePeriod("custom", now, { from: "2026-02-31", to: "2026-03-01" }).key).toBe("30d");
    expect(resolvePeriod("custom", now, { from: "2027-01-01", to: "2027-01-02" }).key).toBe("30d");
    expect(resolvePeriod("nonsense", now).key).toBe("30d");
  });
});

describe("chart", () => {
  it("puts a 12:30am order on its Lagos day", () => {
    const points = salesSeries(resolvePeriod("7d", now), [sale("2026-12-03T23:30:00Z")]);
    expect(points).toHaveLength(7);
    expect(lagosDateKey(points.find((p) => p.totals.orders)!.start)).toBe("2026-12-04");
  });
  it("adds up to the headline total for every period", () => {
    const orders = Array.from({ length: 400 }, (_, i) => sale(iso(now - i * 7 * 3_600_000 - 1), 1000 + i));
    for (const key of ["today", "yesterday", "7d", "30d", "90d", "this_month", "last_month"]) {
      const p = resolvePeriod(key, now);
      const t = (w: { from: number; to: number }) =>
        salesTotals(orders.filter((o) => Date.parse(o.created_at) >= w.from && Date.parse(o.created_at) < w.to)).sales;
      const s = salesSeries(p, orders);
      expect(s.reduce((n, x) => n + x.totals.sales, 0)).toBe(t(p));
      if (key !== "last_month" && key !== "this_month")
        expect(s.reduce((n, x) => n + x.previous.sales, 0)).toBe(t(p.compare));
    }
  });
});

describe("comparisons", () => {
  const t = (orders: number, average: number) => ({ orders, average, sales: orders * average });
  it("stays quiet without a fair period to compare with", () => {
    const p = resolvePeriod("30d", now);
    expect(canCompare(p, t(20, 1), p.compare.from - 1)).toBe(true);
    expect(canCompare(p, t(20, 1), p.compare.from + 1)).toBe(false);
    expect(canCompare(p, t(4, 1), 0)).toBe(false);
    expect(percentChange(5, 0)).toBeNull();
  });
  it("says what drove the change", () => {
    expect(whyItMoved(t(20, 100), t(10, 100))).toMatch(/more orders\. Each one was about the same size/);
    expect(whyItMoved(t(10, 80), t(10, 100))).toMatch(/spent less/);
    expect(whyItMoved(t(0, 0), t(10, 100))).toBeNull();
  });
});

describe("fetchAllRows", () => {
  const all = Array.from({ length: 2450 }, (_, i) => i);
  const server = (cap: number) => async (from: number, to: number) => ({
    data: all.slice(from, Math.min(to + 1, from + cap)), error: null, count: all.length,
  });
  it("reads past the row limit, even a smaller one than expected", async () => {
    expect(await fetchAllRows(server(1000))).toEqual(all);
    expect(await fetchAllRows(server(300))).toEqual(all);
  });
  it("fails loudly instead of returning a short total", async () => {
    await expect(fetchAllRows(async () => ({ data: null, error: { message: "nope" }, count: null }))).rejects.toThrow("nope");
  });
});

describe("long periods", () => {
  it("draws 90 days week by week, and the weeks still add up", () => {
    const now = Date.parse("2026-12-18T14:00:00Z");
    const p = resolvePeriod("90d", now);
    const orders = [0, 1, 40, 89].map((d) => ({
      created_at: new Date(now - 60_000 - d * 86_400_000).toISOString(),
      status: "delivered", payment_status: "paid", total_kobo: 1_000, service_fee_kobo: 0,
    }));
    const s = salesSeries(p, orders);
    expect(s).toHaveLength(13);
    expect(s.reduce((n, x) => n + x.totals.orders, 0)).toBe(4);
  });
});
