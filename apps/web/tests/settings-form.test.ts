import { describe, expect, it } from "vitest";
import type { OpeningHours } from "@foodo/utils";
import {
  changedFields, copyHoursToAll, daysOffLabel, daysOffRange, DEFAULT_HOURS, deliveryFeeAt, feeDefaults,
  fieldProblem, formFromRow, openLine, sectionSummaries, socialUrl, whatsappToE164, writesFor, type SettingsRow,
} from "../lib/settings-form";

const row: SettingsRow = {
  id: "r1", name: "Mama Put", slug: "mama-put", description: null, phone: null, primary_color: "#0D5C45",
  logo_url: null, banner_url: null, accepts_orders: true, opening_hours: DEFAULT_HOURS,
  max_delivery_radius_km: 15, restaurant_base_fee_kobo: 150050, whatsapp_number: "+2348031234567",
};
const saved = formFromRow(row, null);
const save = (edits: Parameters<typeof changedFields>[1]) => writesFor(changedFields(saved, edits), { ...saved, ...edits });

describe("saving", () => {
  it("writes only what changed, and never the open/closed state", () => {
    expect(save({ phone: "0803 000 0000" })).toEqual([{ to: "store", fields: ["phone"], body: { phone: "0803 000 0000" } }]);
    expect(JSON.stringify(save({ name: "New", city: "Abuja", hours: null, closureMessage: "x" }))).not.toContain("accepts_orders");
  });
  it("sees no change when a field is put back", () => {
    expect(save({ name: "Mama Put ", baseFee: "1500.5" })).toEqual([]);
    expect(save({ hours: JSON.parse(JSON.stringify(DEFAULT_HOURS)) })).toEqual([]);
    expect(save({ rider: { choice: "whatsapp", custom: "0803" } })).toEqual([]);
  });
  it("sends VAT, who delivers, prices and the address to their own routes", () => {
    const writes = save({
      vat: "7.5", policy: "in_house", perKm: "1,200", maxFee: "",
      address: { address: "1 Aminu Kano", lat: 9, lng: 7, placeId: "p" },
    });
    expect(writes.map((w) => [w.to, w.body])).toEqual([
      ["/api/merchant/store-rules", { vat_percentage: 7.5, dispatch_policy: "in_house" }],
      ["/api/merchant/delivery-pricing", { restaurant_per_km_rate_kobo: 120000 }],
      ["/api/merchant/location", { address: "1 Aminu Kano", latitude: 9, longitude: 7, place_id: "p" }],
    ]);
  });
  it("turns a blank amount back into the standard price", () => {
    expect(save({ baseFee: "" })[0].body).toEqual({ restaurant_base_fee_kobo: null });
  });
});

describe("checks", () => {
  const problem = (edits: Parameters<typeof changedFields>[1], field: Parameters<typeof fieldProblem>[0]) => fieldProblem(field, { ...saved, ...edits });
  it("catches what can't be saved", () => {
    expect(problem({ name: " " }, "name")).toBeTruthy();
    expect(problem({ baseFee: "abc" }, "baseFee")).toBeTruthy();
    expect(problem({ vat: "101" }, "vat")).toBeTruthy();
    expect(problem({ radius: "0" }, "radius")).toBeTruthy();
    expect(problem({ hours: { ...DEFAULT_HOURS, tue: { enabled: true, open: "", close: "22:00" } } }, "hours")).toContain("Tuesday");
    expect(problem({ rider: { choice: "custom", custom: "" } }, "rider")).toBeTruthy();
    expect(problem({ schedule: { ...saved.schedule, horizonHours: "0" } }, "schedule")).toBeTruthy();
  });
  it("accepts normal answers", () => {
    expect(problem({ baseFee: "₦1,500" }, "baseFee")).toBeNull();
    expect(problem({ vat: "7.5" }, "vat")).toBeNull();
    expect(problem({ schedule: { ...saved.schedule, noticeMinutes: "0" } }, "schedule")).toBeNull();
  });
  it("reads numbers and links the way people type them", () => {
    expect(whatsappToE164("0803 123 4567")).toBe("+2348031234567");
    expect(whatsappToE164("+44 7911 123456")).toBe("+447911123456");
    expect(whatsappToE164("12345")).toBeNull();
    expect(socialUrl("instagram", "@mamaput")).toBe("https://instagram.com/mamaput");
    expect(socialUrl("youtube", "mamaput")).toBe("https://youtube.com/@mamaput");
    expect(socialUrl("facebook", "facebook.com/mamaput")).toBe("https://facebook.com/mamaput");
    expect(socialUrl("twitter", "javascript:alert(1)")).toBeNull();
  });
});

describe("delivery price", () => {
  const d = feeDefaults(null);
  it("uses Foodo's price where a box is blank, rounded to ₦100 like checkout", () => {
    expect(deliveryFeeAt(3, { baseFee: "", perKm: "", maxFee: "", radius: "" }, d)).toBe(280000); // 2,300 + 450 = 2,750
    expect(deliveryFeeAt(7, { baseFee: "1000", perKm: "200", maxFee: "2000", radius: "" }, d)).toBe(200000);
  });
  it("says when it's too far", () => {
    expect(deliveryFeeAt(15, { baseFee: "", perKm: "", maxFee: "", radius: "10" }, d)).toBeNull();
  });
});

describe("hours", () => {
  const sat = (h: number, m = 0) => new Date(2026, 11, 26, h, m);
  it("says what customers see now", () => {
    expect(openLine(true, DEFAULT_HOURS, sat(12))).toBe("Open until 10pm");
    expect(openLine(true, DEFAULT_HOURS, sat(23))).toBe("Opens tomorrow at 9am");
    expect(openLine(true, DEFAULT_HOURS, sat(8))).toBe("Opens today at 9am");
    expect(openLine(false, DEFAULT_HOURS, sat(12))).toBe("Closed until you open");
    expect(openLine(true, null, sat(12))).toBe("Open all the time");
  });
  it("copies times to every day but leaves closed days closed", () => {
    const hours: OpeningHours = { ...DEFAULT_HOURS, mon: { enabled: true, open: "10:00", close: "02:00" }, sun: { enabled: false, open: "09:00", close: "12:00" } };
    const out = copyHoursToAll(hours, "mon");
    expect(out.fri).toEqual({ enabled: true, open: "10:00", close: "02:00" });
    expect(out.sun).toEqual({ enabled: false, open: "10:00", close: "02:00" });
  });
});

describe("days off", () => {
  it("covers both days in full, in Lagos time", () => {
    const r = daysOffRange("2026-12-24", "2026-12-26")!;
    expect(r).toEqual({ from: "2026-12-23T23:00:00.000Z", to: "2026-12-26T23:00:00.000Z" });
    expect(daysOffLabel(r)).toBe("Thu 24 Dec to Sat 26 Dec");
    expect(daysOffLabel(daysOffRange("2026-12-25", "2026-12-25")!)).toBe("Fri 25 Dec");
  });
  it("takes part of a day", () => {
    const r = daysOffRange("2026-12-24", "2026-12-24", { from: "14:00", to: "18:30" })!;
    expect(daysOffLabel(r)).toBe("Thu 24 Dec, 2pm to 6:30pm");
    expect(daysOffRange("2026-12-24", "2026-12-24", { from: "18:00", to: "14:00" })).toBeNull();
    expect(daysOffRange("2026-12-26", "2026-12-24")).toBeNull();
  });
});

describe("summaries", () => {
  const base = { form: saved, acceptsOrders: true, hasLogo: true, hasAddress: true, defaults: feeDefaults(null), bankName: "GTBank", bankLast4: "6789", staffName: null, agreementStatus: "completed" };
  it("shows the state, and what's missing", () => {
    const s = sectionSummaries(base);
    expect(s.payouts.text).toBe("GTBank ••6789");
    expect(s.delivery.text).toBe("Delivery and pickup, 15 km");
    expect(s.alerts.text).toBe("WhatsApp");
    expect(sectionSummaries({ ...base, bankLast4: null }).payouts.todo).toBe(true);
    expect(sectionSummaries({ ...base, agreementStatus: "sent" }).account.todo).toBe(true);
  });
});
