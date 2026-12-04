import { describe, expect, it } from "vitest";
import {
  customerTag,
  favouriteDishes,
  inGroup,
  initials,
  sinceLabel,
  whatsappNumber,
} from "../lib/customers/customer-insights";

const now = Date.UTC(2026, 11, 4, 12); // Fri 4 Dec 2026, 1pm in Lagos
const daysAgo = (d: number) => new Date(now - d * 86_400_000).toISOString();

describe("groups", () => {
  const regular = { total_orders: 5, first_order_at: daysAgo(200), last_order_at: daysAgo(2) };
  const fresh = { total_orders: 1, first_order_at: daysAgo(3), last_order_at: daysAgo(3) };
  const gone = { total_orders: 2, first_order_at: daysAgo(120), last_order_at: daysAgo(45) };

  it("matches the Marketing audiences", () => {
    expect(inGroup(regular, "regulars", now)).toBe(true);
    expect(inGroup(gone, "regulars", now)).toBe(false);
    expect(inGroup(fresh, "new", now)).toBe(true);
    expect(inGroup(gone, "lapsed", now)).toBe(true);
    expect(inGroup(regular, "lapsed", now)).toBe(false);
    expect(inGroup(gone, "all", now)).toBe(true);
  });

  it("tags Regular over New", () => {
    const newRegular = { total_orders: 4, first_order_at: daysAgo(10), last_order_at: daysAgo(1) };
    expect(customerTag(newRegular, now)).toBe("Regular");
    expect(customerTag(fresh, now)).toBe("New");
    expect(customerTag(gone, now)).toBeNull();
  });
});

describe("sinceLabel", () => {
  it("reads like a person would say it", () => {
    expect(sinceLabel(daysAgo(0), now)).toBe("today");
    expect(sinceLabel(daysAgo(1), now)).toBe("yesterday");
    expect(sinceLabel(daysAgo(5), now)).toBe("5 days ago");
    expect(sinceLabel(daysAgo(21), now)).toBe("3 weeks ago");
    expect(sinceLabel(daysAgo(100), now)).toBe("3 months ago");
    expect(sinceLabel(daysAgo(500), now)).toBe("over a year ago");
  });
  it("counts Lagos days, not 24-hour blocks", () => {
    // 11:30pm Lagos on Thu, seen at 1pm Fri → yesterday
    expect(sinceLabel("2026-12-03T22:30:00Z", now)).toBe("yesterday");
  });
});

describe("whatsappNumber", () => {
  it("turns Nigerian numbers into the international form", () => {
    expect(whatsappNumber("0803 123 4567")).toBe("2348031234567");
    expect(whatsappNumber("+234 803 123 4567")).toBe("2348031234567");
    expect(whatsappNumber("8031234567")).toBe("2348031234567");
  });
  it("rejects things that aren't phone numbers", () => {
    expect(whatsappNumber("12345")).toBeNull();
  });
});

describe("favouriteDishes", () => {
  it("counts quantities across paid orders only", () => {
    const orders = [
      { status: "delivered", order_items: [{ item_name: "Jollof & chicken", quantity: 2 }, { item_name: "Zobo", quantity: 1 }] },
      { status: "completed", order_items: [{ item_name: "Jollof & chicken", quantity: 1 }, { item_name: "Plantain", quantity: 2 }] },
      { status: "pending", order_items: [{ item_name: "Zobo", quantity: 9 }] },
    ];
    expect(favouriteDishes(orders)).toEqual([
      { name: "Jollof & chicken", count: 3 },
      { name: "Plantain", count: 2 },
      { name: "Zobo", count: 1 },
    ]);
  });
});

describe("initials", () => {
  it("uses first and last names", () => {
    expect(initials("Adaeze Okafor")).toBe("AO");
    expect(initials("tunde")).toBe("T");
    expect(initials(null)).toBe("#");
    expect(initials("+234 803")).toBe("#");
  });
});
