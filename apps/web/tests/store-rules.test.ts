import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({ owner: vi.fn(), db: vi.fn() }));
vi.mock("@/lib/api/require-merchant-owner", () => ({ requireMerchantOwner: mocks.owner }));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: mocks.db }));

import { PATCH as rules } from "@/app/api/merchant/store-rules/route";
import { PATCH as pricing } from "@/app/api/merchant/delivery-pricing/route";

const request = (body: unknown) => new NextRequest("http://localhost/x", { method: "PATCH", body: JSON.stringify(body) });
let update: ReturnType<typeof vi.fn>;
let filters: unknown[][];

beforeEach(() => {
  filters = [];
  mocks.owner.mockResolvedValue({ restaurantId: "mine" });
  mocks.db.mockReset();
});
function database(result: { data?: unknown; error?: unknown }) {
  const chain: Record<string, unknown> = {
    eq: (...a: unknown[]) => (filters.push(["eq", ...a]), chain),
    is: (...a: unknown[]) => (filters.push(["is", ...a]), chain),
    select: async () => ({ data: null, error: null, ...result }),
    then: (ok: (v: unknown) => unknown) => ok({ error: null, ...result }),
  };
  update = vi.fn(() => chain);
  mocks.db.mockReturnValue({ from: () => ({ update }) });
}

describe("VAT and who delivers", () => {
  it("writes only what was sent, only to the owner's own store", async () => {
    database({ data: [{ id: "mine" }] });
    expect((await rules(request({ vat_percentage: 7.5, is_active: true, delivery_commission_pct: 0 }))).status).toBe(200);
    expect(update).toHaveBeenCalledWith({ vat_percentage: 7.5 });
    expect(filters).toEqual([["eq", "id", "mine"]]);
  });
  it("respects an admin's lock on who delivers", async () => {
    database({ data: [] });
    expect((await rules(request({ dispatch_policy: "in_house" }))).status).toBe(409);
    expect(filters).toContainEqual(["is", "dispatch_policy_locked_at", null]);
  });
  it("turns away bad values and anyone who isn't the owner", async () => {
    database({ data: [] });
    expect((await rules(request({ vat_percentage: 150 }))).status).toBe(400);
    expect((await rules(request({ dispatch_policy: "free" }))).status).toBe(400);
    mocks.owner.mockResolvedValue({ error: NextResponse.json({}, { status: 403 }) });
    expect((await rules(request({ vat_percentage: 1 }))).status).toBe(403);
    expect(update).not.toHaveBeenCalled();
  });
});

describe("delivery prices", () => {
  it("leaves out what wasn't sent, so one change can't wipe the rest", async () => {
    database({});
    expect((await pricing(request({ max_delivery_radius_km: 12 }))).status).toBe(200);
    expect(update).toHaveBeenCalledWith({ max_delivery_radius_km: 12 });
    expect((await pricing(request({ restaurant_base_fee_kobo: -5 }))).status).toBe(400);
  });
});
