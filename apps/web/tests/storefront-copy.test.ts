import { describe, expect, it } from "vitest";
import { itemCountLabel, noticeText, orderHeadline, stepLabel } from "@/lib/storefront/copy";

describe("noticeText", () => {
  it("reads naturally in hours and whole days", () => {
    expect(noticeText(1)).toBe("1 hour’s notice");
    expect(noticeText(6)).toBe("6 hours’ notice");
    expect(noticeText(24)).toBe("1 day’s notice");
    expect(noticeText(48)).toBe("2 days’ notice");
    expect(noticeText(36)).toBe("36 hours’ notice");
  });
});

describe("orderHeadline", () => {
  it("names the store while it's waiting on them", () => {
    expect(orderHeadline("pending", "delivery", "Oliv")).toEqual({
      title: "Order placed",
      detail: "Waiting for Oliv to confirm it.",
    });
  });

  it("treats a rider assignment as on the way", () => {
    expect(orderHeadline("assigned_to_rider", "delivery", "Oliv").title).toBe("On the way");
  });

  it("never says delivered for a pickup", () => {
    expect(orderHeadline("delivered", "pickup", "Oliv").title).toBe("Picked up");
    expect(stepLabel("delivered", "pickup")).toBe("Picked up");
    expect(stepLabel("ready_for_pickup", "delivery")).toBe("Ready");
  });

  it("has no exclamation marks", () => {
    for (const s of ["pending", "confirmed", "preparing", "ready_for_pickup", "in_transit", "delivered"]) {
      for (const f of ["delivery", "pickup"] as const) {
        const { title, detail } = orderHeadline(s, f, "Oliv");
        expect(`${title}${detail}${stepLabel(s, f)}`).not.toContain("!");
      }
    }
  });
});

describe("itemCountLabel", () => {
  it("pluralises", () => {
    expect(itemCountLabel(1)).toBe("1 item");
    expect(itemCountLabel(3)).toBe("3 items");
  });
});
