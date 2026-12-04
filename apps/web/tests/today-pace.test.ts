import { describe, expect, it } from "vitest";
import { paceLine, todayPace } from "@/lib/home/today-pace";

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
    expect(paceLine(p)).toBe("Busier than your usual Friday.");
  });

  it("leaves out weekdays with no trade and stays silent without history", () => {
    const p = todayPace([...many(3, 0, "10:00"), ...many(4, 7, "10:00")], NOW);
    expect(p.verdict).toBeNull();
    expect(paceLine(p)).toBeNull();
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
