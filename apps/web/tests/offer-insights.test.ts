import { describe, expect, it } from "vitest";
import {
  dayLabel,
  lagosMonthStart,
  offerGroup,
  offerHeadline,
  offerResults,
  offerRowLine,
  offerSentences,
  offerShareText,
  offerStatus,
  stampNudgeText,
  stampStanding,
  timeLabel,
  weekendWindow,
  type OfferFacts,
} from "../lib/marketing/offer-insights";

const now = Date.UTC(2026, 11, 4, 12); // Fri 4 Dec 2026, 1pm in Lagos

const base: OfferFacts = {
  name: "Weekend 20% off",
  trigger: "code",
  code: "WEEKEND20",
  type: "percentage",
  value: 20,
  max_discount_kobo: 200_000,
  min_order_kobo: 500_000,
  fulfillment_type: null,
  starts_at: null,
  ends_at: "2026-12-06T22:59:00Z", // Sun 6 Dec, 11:59pm Lagos
  usage_limit_total: 100,
  usage_limit_per_customer: 1,
  times_redeemed: 42,
  is_active: true,
  archived_at: null,
  delivery_zones: null,
  free_delivery_dispatch: null,
};

describe("offerStatus", () => {
  it("knows what's live, coming up and over", () => {
    expect(offerStatus(base, now)).toBe("live");
    expect(offerStatus({ ...base, is_active: false }, now)).toBe("paused");
    expect(offerStatus({ ...base, starts_at: "2026-12-05T11:00:00Z" }, now)).toBe("scheduled");
    expect(offerStatus({ ...base, ends_at: "2026-12-01T00:00:00Z" }, now)).toBe("expired");
    expect(offerStatus({ ...base, times_redeemed: 100 }, now)).toBe("used_up");
    expect(offerStatus({ ...base, archived_at: "2026-12-02T10:00:00Z" }, now)).toBe("archived");
  });
  it("treats a paused offer that has run out as over", () => {
    const s = offerStatus({ ...base, is_active: false, ends_at: "2026-12-01T00:00:00Z" }, now);
    expect(offerGroup(s)).toBe("ended");
  });
});

describe("dates", () => {
  it("reads Lagos days and times", () => {
    expect(dayLabel("2026-12-04T20:00:00Z", now)).toBe("today");
    expect(dayLabel("2026-12-04T23:30:00Z", now)).toBe("tomorrow"); // 12:30am Sat in Lagos
    expect(dayLabel("2026-12-06T12:00:00Z", now)).toBe("Sun 6 Dec");
    expect(dayLabel("2027-01-08T12:00:00Z", now)).toBe("Fri 8 Jan 2027");
    expect(timeLabel("2026-12-05T11:00:00Z")).toBe("12pm");
    expect(timeLabel("2026-12-05T17:30:00Z")).toBe("6:30pm");
  });
  it("starts the month at Lagos midnight", () => {
    expect(lagosMonthStart(now)).toBe("2026-11-30T23:00:00.000Z");
  });
  it("finds this weekend", () => {
    expect(weekendWindow(now)).toEqual({
      starts_at: "2026-12-04T23:00:00.000Z",
      ends_at: "2026-12-06T22:59:00.000Z",
    });
    // On a Sunday it's still this weekend
    expect(weekendWindow(Date.UTC(2026, 11, 6, 10)).starts_at).toBe("2026-12-04T23:00:00.000Z");
  });
});

describe("words", () => {
  it("headlines each kind of offer", () => {
    expect(offerHeadline(base)).toBe("20% off, up to ₦2,000");
    expect(offerHeadline({ type: "fixed", value: 50_000, max_discount_kobo: null })).toBe("₦500 off");
    expect(offerHeadline({ type: "free_delivery", value: null, max_discount_kobo: null })).toBe("Free delivery");
  });

  it("writes a row line", () => {
    expect(offerRowLine(base, "live", now)).toBe("20% off, up to ₦2,000 · orders of ₦5,000+ · ends Sun 6 Dec");
  });

  it("explains the whole offer in plain sentences", () => {
    expect(offerSentences(base, now)).toEqual([
      "Customers enter WEEKEND20 at checkout.",
      "20% off orders of ₦5,000 or more, up to ₦2,000.",
      "Ends Sun 6 Dec.",
      "Once per customer.",
      "42 of 100 uses taken.",
    ]);
  });

  it("says who pays for free delivery", () => {
    const fd: OfferFacts = {
      ...base,
      trigger: "automatic",
      code: null,
      type: "free_delivery",
      value: null,
      max_discount_kobo: null,
      min_order_kobo: 800_000,
      ends_at: null,
      usage_limit_total: null,
      usage_limit_per_customer: null,
      delivery_zones: [{ name: "Baze University", lat: 9, lng: 7, radius_m: 1000 }],
      free_delivery_dispatch: "platform_rider",
    };
    expect(offerSentences(fd, now)).toEqual([
      "It comes off at checkout by itself. No code needed.",
      "Free delivery on orders of ₦8,000 or more.",
      "Only for deliveries to Baze University.",
      "A Foodo rider delivers, and you cover the delivery fee.",
    ]);
  });

  it("writes a message customers can act on", () => {
    expect(offerShareText(base, "Nkechi's Kitchen", "https://nkechis.foodo.ng", now)).toBe(
      "Use WEEKEND20 for 20% off on orders of ₦5,000 or more at Nkechi's Kitchen. Ends Sun 6 Dec. Order here: https://nkechis.foodo.ng",
    );
  });
});

describe("offerResults", () => {
  it("adds up orders per offer", () => {
    expect(
      offerResults([
        { discount_id: "a", total_kobo: 1_000_000, discount_kobo: 100_000 },
        { discount_id: "a", total_kobo: 500_000, discount_kobo: 50_000 },
        { discount_id: null, total_kobo: 900_000, discount_kobo: 0 },
      ]),
    ).toEqual({ a: { orders: 2, salesKobo: 1_500_000, offKobo: 150_000 } });
  });
});

describe("stamp card", () => {
  const rows = [
    ...Array(9).fill({ customer_phone: "0801", delta: 1, reason: "earn" }),
    ...Array(10).fill({ customer_phone: "0802", delta: 1, reason: "earn" }),
    ...Array(10).fill({ customer_phone: "0803", delta: 1, reason: "earn" }),
    { customer_phone: "0803", delta: -10, reason: "redeem" },
    ...Array(3).fill({ customer_phone: "0804", delta: 1, reason: "earn" }),
  ];
  it("counts who is collecting, who is ready and what was claimed", () => {
    const s = stampStanding(rows, 10);
    expect(s.collecting).toBe(3);
    expect(s.ready).toBe(1);
    expect(s.claimed).toBe(1);
    expect(s.close).toEqual([
      { phone: "0802", balance: 10, toGo: 0 },
      { phone: "0801", balance: 9, toGo: 1 },
    ]);
  });
  it("nudges in plain words", () => {
    const opts = { firstName: "Adaeze", reward: "Free delivery", restaurantName: "Nkechi's Kitchen", url: "https://nkechis.foodo.ng" };
    expect(stampNudgeText({ ...opts, toGo: 1 })).toBe(
      "Hi Adaeze, you're 1 stamp away from free delivery at Nkechi's Kitchen. Order here: https://nkechis.foodo.ng",
    );
    expect(stampNudgeText({ ...opts, toGo: 0 })).toContain("your reward at Nkechi's Kitchen is ready: free delivery.");
  });
});
