import { describe, expect, it } from "vitest";
import {
  formatMinutes,
  groupBoard,
  laneFor,
  ticketTimer,
  waitTone,
  type LaneOrder,
} from "@/lib/orders/board-logic";

const NOW = new Date("2026-12-04T12:00:00+01:00").getTime();
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString();
const ahead = (min: number) => new Date(NOW + min * 60_000).toISOString();
const order = (o: Partial<LaneOrder> & { status: string }): LaneOrder => ({ created_at: ago(1), ...o });

describe("laneFor", () => {
  it("puts each status in its lane", () => {
    expect(laneFor(order({ status: "confirmed" }), NOW)).toBe("new");
    expect(laneFor(order({ status: "pending" }), NOW)).toBe("new");
    expect(laneFor(order({ status: "preparing" }), NOW)).toBe("preparing");
    expect(laneFor(order({ status: "ready_for_pickup" }), NOW)).toBe("ready");
    expect(laneFor(order({ status: "assigned_to_rider" }), NOW)).toBe("out");
    expect(laneFor(order({ status: "in_transit" }), NOW)).toBe("out");
    expect(laneFor(order({ status: "delivered" }), NOW)).toBe("done");
    expect(laneFor(order({ status: "cancelled" }), NOW)).toBe("cancelled");
  });

  it("moves a never-accepted order to Missed after 2 hours", () => {
    expect(laneFor(order({ status: "confirmed", created_at: ago(119) }), NOW)).toBe("new");
    expect(laneFor(order({ status: "confirmed", created_at: ago(121) }), NOW)).toBe("missed");
  });

  it("counts a scheduled order's wait from activation, not booking", () => {
    const o = order({ status: "confirmed", created_at: ago(3000), scheduled_for: ago(10), activated_at: ago(10) });
    expect(laneFor(o, NOW)).toBe("new");
  });

  it("keeps a not-yet-due pre-order on the Scheduled shelf", () => {
    expect(laneFor(order({ status: "confirmed", scheduled_for: ahead(60), activated_at: null }), NOW)).toBe("scheduled");
  });
});

describe("groupBoard", () => {
  it("orders New oldest first and Preparing by promised time", () => {
    const g = groupBoard(
      [
        { ...order({ status: "confirmed", created_at: ago(2) }), id: "newer" },
        { ...order({ status: "confirmed", created_at: ago(8) }), id: "older" },
        { ...order({ status: "preparing", estimated_delivery_at: ahead(15) }), id: "later" },
        { ...order({ status: "preparing", estimated_delivery_at: ahead(3) }), id: "sooner" },
      ],
      NOW,
    );
    expect(g.new.map((o) => o.id)).toEqual(["older", "newer"]);
    expect(g.preparing.map((o) => o.id)).toEqual(["sooner", "later"]);
  });

  it("keeps only today's done and cancelled orders", () => {
    const g = groupBoard(
      [
        order({ status: "delivered", created_at: ago(30) }),
        order({ status: "delivered", created_at: ago(60 * 30) }),
        order({ status: "cancelled", created_at: ago(5) }),
      ],
      NOW,
    );
    expect(g.doneToday).toHaveLength(1);
    expect(g.cancelledToday).toHaveLength(1);
  });
});

describe("timers", () => {
  it("formats minutes the house way", () => {
    expect(formatMinutes(0.4)).toBe("Just now");
    expect(formatMinutes(4)).toBe("4 min");
    expect(formatMinutes(65)).toBe("1 hr 5 min");
    expect(formatMinutes(120)).toBe("2 hr");
  });

  it("warms the New clock at 5 min and reddens it at 10", () => {
    expect(waitTone(4)).toBe("calm");
    expect(waitTone(5)).toBe("warn");
    expect(waitTone(10)).toBe("late");
  });

  it("counts Preparing down to the promised time, then up as late", () => {
    expect(ticketTimer(order({ status: "preparing", estimated_delivery_at: ahead(12) }), "preparing", NOW)).toEqual({
      label: "Ready in 12 min",
      tone: "calm",
    });
    expect(ticketTimer(order({ status: "preparing", estimated_delivery_at: ago(7) }), "preparing", NOW)).toEqual({
      label: "7 min late",
      tone: "late",
    });
  });

  it("shows how long a New order has waited", () => {
    expect(ticketTimer(order({ status: "confirmed", created_at: ago(6) }), "new", NOW)).toEqual({
      label: "6 min",
      tone: "warn",
    });
  });
});
