import { describe, expect, it } from "vitest";
import {
  nextPayoutRun,
  payoutDayLabel,
  payoutDayShort,
  splitPendingPayout,
} from "../lib/wallet/payout-schedule";

const HOUR = 60 * 60 * 1000;
const iso = (ms: number) => new Date(ms).toISOString();

describe("nextPayoutRun", () => {
  it("is 02:00 UTC the next weekday", () => {
    // Thu 3 Dec 2026, 14:00 UTC → Fri 4 Dec 02:00 UTC
    expect(iso(nextPayoutRun(Date.UTC(2026, 11, 3, 14)))).toBe("2026-12-04T02:00:00.000Z");
  });
  it("is later the same day when it's before 02:00 UTC", () => {
    expect(iso(nextPayoutRun(Date.UTC(2026, 11, 3, 1)))).toBe("2026-12-03T02:00:00.000Z");
  });
  it("skips the weekend", () => {
    // Fri 4 Dec 2026, 09:00 UTC → Mon 7 Dec
    expect(iso(nextPayoutRun(Date.UTC(2026, 11, 4, 9)))).toBe("2026-12-07T02:00:00.000Z");
    // Sat → Mon
    expect(iso(nextPayoutRun(Date.UTC(2026, 11, 5, 12)))).toBe("2026-12-07T02:00:00.000Z");
  });
  it("moves past a run that starts exactly now", () => {
    expect(iso(nextPayoutRun(Date.UTC(2026, 11, 3, 2)))).toBe("2026-12-04T02:00:00.000Z");
  });
});

describe("splitPendingPayout", () => {
  const run = Date.UTC(2026, 11, 4, 2);
  it("keeps orders still in the hold for the run after", () => {
    const orders = [
      { createdAt: run - 30 * HOUR, netKobo: 5_000 }, // old enough
      { createdAt: run - 10 * HOUR, netKobo: 2_000 }, // still held
    ];
    expect(splitPendingPayout(orders, 9_000, run, 24)).toEqual({ nextKobo: 7_000, laterKobo: 2_000 });
  });
  it("never splits more than the balance", () => {
    const orders = [{ createdAt: run - HOUR, netKobo: 12_000 }];
    expect(splitPendingPayout(orders, 10_000, run, 24)).toEqual({ nextKobo: 0, laterKobo: 10_000 });
  });
  it("puts everything in the next run when nothing is held", () => {
    expect(splitPendingPayout([], 4_000, run, 24)).toEqual({ nextKobo: 4_000, laterKobo: 0 });
  });
});

describe("payoutDayLabel", () => {
  it("reads in Lagos days", () => {
    const now = Date.UTC(2026, 11, 3, 14); // Thu afternoon in Lagos
    expect(payoutDayLabel(Date.UTC(2026, 11, 4, 2), now)).toBe("tomorrow morning");
    expect(payoutDayLabel(Date.UTC(2026, 11, 7, 2), now)).toBe("Monday morning");
    expect(payoutDayShort(Date.UTC(2026, 11, 4, 2), now)).toBe("Tomorrow");
    expect(payoutDayShort(Date.UTC(2026, 11, 7, 2), now)).toBe("Monday");
  });
  it("says this morning after midnight in Lagos, before the run", () => {
    const now = Date.UTC(2026, 11, 3, 23, 30); // 00:30 Fri in Lagos
    expect(payoutDayLabel(Date.UTC(2026, 11, 4, 2), now)).toBe("this morning");
  });
});
