/**
 * Loads what the Analytics tab shows. The sums come from @foodo/utils, the same
 * code the web dashboard runs, so both always give the same answers.
 *
 * Throws if anything it adds up can't be read in full: a wrong number is worse
 * than none.
 */
import {
  DAY_MS,
  fetchAllRows,
  lagosMonthStartMs,
  resolvePeriod,
  salesTotals,
  type OpeningHours,
  type PeriodKey,
  type SaleFields,
} from "@foodo/utils";
import {
  UNFINISHED_DAYS,
  buildAnalytics,
  unfinishedCheckouts,
  type AnalyticsData,
  type CheckoutRow,
  type CustomerRow,
  type DishRow,
  type ItemRow,
  type OrderRow,
  type UnfinishedCheckout,
} from "@foodo/utils/src/insights";

import type { getSupabase } from "../../lib/supabase";

export type AnalyticsView = {
  now: number;
  restaurant: { name: string; slug: string };
  data: AnalyticsData;
  unfinished: UnfinishedCheckout[];
  /** Null until the goals table exists. */
  goal: { monthlyKobo: number | null; soldKobo: number } | null;
};

export async function loadAnalytics(
  supabase: NonNullable<ReturnType<typeof getSupabase>>,
  restaurantId: string,
  key: PeriodKey
): Promise<AnalyticsView> {
  const now = Date.now();
  const iso = (ms: number) => new Date(ms).toISOString();
  const period = resolvePeriod(key, now);
  // One window covers the period and the one before it.
  const start = iso(period.compare.from);
  const end = iso(period.to);
  const weekAgo = iso(now - UNFINISHED_DAYS * DAY_MS);

  const [restaurant, orders, items, customers, dishes, month, checkouts, recent, goal] = await Promise.all([
    supabase
      .from("restaurants")
      .select("name, slug, created_at, opening_hours, city, state")
      .eq("id", restaurantId)
      .single(),
    fetchAllRows<OrderRow>((a, b) =>
      supabase
        .from("orders")
        .select(
          "id, created_at, status, payment_status, total_kobo, service_fee_kobo, fulfillment_type, customer_id, customer_phone, cancellation_reason, cancelled_reason, delivery_address, delivery_base_address",
          { count: "exact" }
        )
        .eq("restaurant_id", restaurantId)
        .gte("created_at", start)
        .lt("created_at", end)
        .order("id")
        .range(a, b)
    ),
    fetchAllRows<ItemRow>((a, b) =>
      supabase
        .from("order_items")
        .select("order_id, menu_item_id, item_name, quantity, line_total_kobo, orders!inner(created_at)", {
          count: "exact",
        })
        .eq("restaurant_id", restaurantId)
        .gte("orders.created_at", start)
        .lt("orders.created_at", end)
        .order("id")
        .range(a, b)
    ),
    fetchAllRows<CustomerRow>((a, b) =>
      supabase
        .from("customers")
        .select("id, phone, total_orders, first_order_at, last_order_at", { count: "exact" })
        .eq("restaurant_id", restaurantId)
        .order("id")
        .range(a, b)
    ),
    fetchAllRows<DishRow>((a, b) =>
      supabase
        .from("menu_items")
        .select("id, name, is_available, is_addon_only, created_at", { count: "exact" })
        .eq("restaurant_id", restaurantId)
        .order("id")
        .range(a, b)
    ),
    fetchAllRows<SaleFields>((a, b) =>
      supabase
        .from("orders")
        .select("status, payment_status, total_kobo, service_fee_kobo", { count: "exact" })
        .eq("restaurant_id", restaurantId)
        .gte("created_at", iso(lagosMonthStartMs(now)))
        .order("id")
        .range(a, b)
    ),
    fetchAllRows<CheckoutRow>((a, b) =>
      supabase
        .from("payments")
        .select("id, created_at, amount_kobo, order_id, paid_at, monnify_status, paystack_status, metadata", {
          count: "exact",
        })
        .eq("restaurant_id", restaurantId)
        .is("order_id", null)
        .gte("created_at", weekAgo)
        .order("id")
        .range(a, b)
    ),
    fetchAllRows<{ customer_phone: string | null; created_at: string }>((a, b) =>
      supabase
        .from("orders")
        .select("customer_phone, created_at", { count: "exact" })
        .eq("restaurant_id", restaurantId)
        .gte("created_at", weekAgo)
        .order("id")
        .range(a, b)
    ),
    supabase
      .from("restaurant_sales_goals")
      .select("monthly_kobo")
      .eq("restaurant_id", restaurantId)
      .maybeSingle(),
  ]);

  const r = restaurant.data;
  if (!r) throw new Error(restaurant.error?.message ?? "Restaurant not found");

  return {
    now,
    restaurant: { name: r.name, slug: r.slug },
    data: buildAnalytics({
      period,
      now,
      joinedAt: Date.parse(r.created_at),
      openingHours: (r.opening_hours as unknown as OpeningHours | null) ?? null,
      place: { city: r.city, state: r.state },
      orders,
      items,
      customers,
      dishes,
    }),
    unfinished: unfinishedCheckouts(checkouts, recent, now),
    goal: goal.error
      ? null
      : { monthlyKobo: goal.data?.monthly_kobo ?? null, soldKobo: salesTotals(month).sales },
  };
}
