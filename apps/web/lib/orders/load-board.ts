import "server-only";
import { createServiceClient } from "@/lib/supabase/server";
import { DASHBOARD_ORDER_SELECT } from "@/lib/orders/dashboard-order-select";
import {
  normalizeSchedulingSettings,
  resolveDispatchPolicy,
  type DispatchPolicy,
  type OpeningHours,
  type SchedulingSettings,
} from "@foodo/utils";
import type { BoardOrder } from "@/lib/orders/board-logic";

export interface BoardData {
  initialOrders: BoardOrder[];
  schedulingSettings: SchedulingSettings;
  openingHours: OpeningHours | null;
  dispatchPolicy: DispatchPolicy;
}

/**
 * Everything the order board needs, for the owner's Orders page and the
 * kitchen display alike (they render the same board).
 *
 * Three windows, merged and de-duplicated:
 *   - the newest 200 orders (live work + today's done list)
 *   - every scheduled pre-order not yet due: booked days ahead, it would age
 *     out of the newest-200 window long before its slot arrives
 *   - every paid order nobody has accepted yet: same reason, so the Missed
 *     list is complete and a forgotten order can't silently disappear
 */
export async function loadOrderBoard(restaurantId: string, logTag: string): Promise<BoardData> {
  const supabase = createServiceClient();

  const [recent, scheduled, unaccepted, restaurant] = await Promise.all([
    supabase
      .from("orders")
      .select(DASHBOARD_ORDER_SELECT)
      .eq("restaurant_id", restaurantId)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("orders")
      .select(DASHBOARD_ORDER_SELECT)
      .eq("restaurant_id", restaurantId)
      .not("scheduled_for", "is", null)
      .is("activated_at", null)
      .in("status", ["pending", "confirmed"])
      .order("scheduled_for", { ascending: true }),
    supabase
      .from("orders")
      .select(DASHBOARD_ORDER_SELECT)
      .eq("restaurant_id", restaurantId)
      .in("status", ["pending", "confirmed"])
      .order("created_at", { ascending: true })
      .limit(200),
    supabase
      .from("restaurants")
      .select("opening_hours, scheduling_settings, dispatch_policy")
      .eq("id", restaurantId)
      .single() as unknown as Promise<{ data: Record<string, unknown> | null }>,
  ]);

  for (const [name, res] of [
    ["recent", recent],
    ["scheduled", scheduled],
    ["unaccepted", unaccepted],
  ] as const) {
    if (res.error) console.error(`[${logTag}] ${name} orders fetch error:`, res.error.message);
  }

  const seen = new Set<string>();
  const merged = [...(recent.data ?? []), ...(scheduled.data ?? []), ...(unaccepted.data ?? [])].filter((o) => {
    const id = (o as { id: string }).id;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });

  const row = restaurant.data;
  return {
    initialOrders: merged as unknown as BoardOrder[],
    schedulingSettings: normalizeSchedulingSettings(row?.["scheduling_settings"]),
    openingHours: (row?.["opening_hours"] ?? null) as OpeningHours | null,
    dispatchPolicy: resolveDispatchPolicy(row?.["dispatch_policy"]),
  };
}
