import { describe, expect, it } from "vitest";
import { dayToBeat, lagosHour, paceDeltaLine, todayHourly, todayPace } from "@/lib/home/today-pace";

// Thursday 4 Dec 2026, 1pm in Lagos (12:00 UTC).
const NOW = new Date("2026-12-04T13:00:00+01:00").getTime();
const at = (daysAgo: number, lagosTime: string, kobo = 500_000) => ({
  created_at: new Date(new Date(`2026-12-04T${lagosTime}:00+01:00`).getTime() - daysAgo * 86_400_000).toISOString(),
  total_kobo: kobo,
});
const many = (n: number, daysAgo: number, time: string) => Array.from({ length: n }, () => at(daysAgo, time));

describe("todayPace", () => {
  it("adds up today so far", () => {
    const p = todayPace([at(0, "09:00", 300_000), at(0, "12:30", 200_000), at(1, "12:00")], NOW);
    expect(p.todayCount).toBe(2);
    expect(p.todayKobo).toBe(500_000);
    expect(p.weekday).toBe("Friday");
  });

  it("compares with the same time of day on past same weekdays", () => {
    const orders = [
      ...many(8, 0, "11:00"),
      // usual: 4 by 1pm on each of the last 3 same weekdays; evening orders don't count
      ...many(4, 7, "11:00"), ...many(10, 7, "19:00"),
      ...many(4, 14, "11:00"),
      ...many(4, 21, "11:00"),
    ];
    const p = todayPace(orders, NOW);
    expect(p.usualCount).toBe(4);
    expect(p.verdict).toBe("busier");
    // 14, 4 and 4 whole-day orders of ₦5,000: the evening counts here
    expect(p.usualKobo).toBe(3_666_700);
  });

  it("leaves out weekdays with no trade and stays silent without history", () => {
    const p = todayPace([...many(3, 0, "10:00"), ...many(4, 7, "10:00")], NOW);
    expect(p.verdict).toBeNull();
    expect(p.usualKobo).toBeNull();
    expect(dayToBeat(p)).toBeNull();
  });

  it("calls a quiet day quiet, and an ordinary one usual", () => {
    const base = [...many(5, 7, "10:00"), ...many(5, 14, "10:00")];
    expect(todayPace([...many(2, 0, "10:00"), ...base], NOW).verdict).toBe("quieter");
    expect(todayPace([...many(5, 0, "10:00"), ...base], NOW).verdict).toBe("usual");
  });

  it("won't call a trend on tiny numbers", () => {
    const p = todayPace([...many(2, 0, "10:00"), ...many(1, 7, "10:00"), ...many(1, 14, "10:00")], NOW);
    expect(p.usualCount).toBe(1);
    expect(p.verdict).toBeNull();
  });
});

describe("paceDeltaLine", () => {
  const base = { todayKobo: 0, usualKobo: null, weekday: "Friday" };
  it("says how much busier, in plain words", () => {
    expect(paceDeltaLine({ ...base, todayCount: 47, usualCount: 39.8, verdict: "busier" })).toBe(
      "18% more orders than your usual Friday",
    );
  });
  it("says how much quieter, so far", () => {
    expect(paceDeltaLine({ ...base, todayCount: 6, usualCount: 10, verdict: "quieter" })).toBe(
      "40% fewer orders than your usual Friday so far",
    );
  });
  it("stays silent without enough history", () => {
    expect(paceDeltaLine({ ...base, todayCount: 6, usualCount: null, verdict: null })).toBeNull();
  });
});

describe("dayToBeat", () => {
  const day = (todayKobo: number) =>
    dayToBeat({ todayKobo, todayCount: 1, weekday: "Friday", usualCount: 4, usualKobo: 5_000_000, verdict: null });
  it("says what's left", () => {
    expect(day(3_800_000)).toEqual({ percent: 76, beaten: false, line: "₦12,000 to beat your usual Friday" });
  });
  it("needs more than a tie", () => {
    expect(day(5_000_000)).toMatchObject({ percent: 100, beaten: false });
  });
  it("says by how much, and the bar stops at full", () => {
    expect(day(5_300_000)).toEqual({ percent: 100, beaten: true, line: "You beat your usual Friday by ₦3,000" });
  });
});

describe("todayHourly", () => {
  it("buckets today's sales by Lagos hour and ignores other days", () => {
    const hours = todayHourly(
      [at(0, "09:15", 300_000), at(0, "09:50", 200_000), at(0, "12:05", 100_000), at(1, "09:30")],
      NOW,
    );
    expect(hours).toHaveLength(24);
    expect(hours[9]).toBe(500_000);
    expect(hours[12]).toBe(100_000);
    expect(hours.reduce((a, b) => a + b, 0)).toBe(600_000);
  });
  it("knows the hour in Lagos", () => {
    expect(lagosHour(NOW)).toBe(13);
  });
});
