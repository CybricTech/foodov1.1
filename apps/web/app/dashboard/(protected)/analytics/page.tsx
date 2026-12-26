import { redirect } from "next/navigation";
import { getDashboardUser } from "@/lib/supabase/cached-queries";
import { createServerClient } from "@/lib/supabase/server";
import { AnalyticsClient } from "@/components/dashboard/analytics-client";
import {
  DAY_MS,
  fetchAllRows,
  lagosMonthStartMs,
  resolvePeriod,
  salesTotals,
  type OpeningHours,
  type SaleFields,
} from "@foodo/utils";
import {
  UNFINISHED_DAYS,
  buildAnalytics,
  unfinishedCheckouts,
  type CheckoutRow,
  type CustomerRow,
  type DishRow,
  type ItemRow,
  type OrderRow,
} from "@foodo/utils/src/insights";
import { storefrontUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

/**
 * Analytics. Every total is worked out here from every matching row, so the
 * phone downloads answers rather than orders. If a read fails the page says
 * so: a wrong number is worse than none.
 */
export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: { period?: string; from?: string; to?: string };
}) {
  const session = await getDashboardUser();
  if (!session) redirect("/dashboard/login");
  // Staff never see sales.
  if (session.role === "merchant_staff") redirect("/dashboard/frontline/orders");

  const supabase = await createServerClient();
  const { restaurantId } = session;
  const now = Date.now();
  const iso = (ms: number) => new Date(ms).toISOString();
  const period = resolvePeriod(searchParams.period, now, searchParams);

  // One window covers the period and the one before it.
  const start = iso(period.compare.from);
  const end = iso(period.to);
  const weekAgo = iso(now - UNFINISHED_DAYS * DAY_MS);

  const [restaurantRes, orders, items, customers, dishes, monthOrders, checkouts, recentOrders, goalRes] =
    await Promise.all([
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
            { count: "exact" },
          )
          .eq("restaurant_id", restaurantId)
          .gte("created_at", start)
          .lt("created_at", end)
          .order("id")
          .range(a, b),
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
          .range(a, b),
      ),
      fetchAllRows<CustomerRow>((a, b) =>
        supabase
          .from("customers")
          .select("id, phone, total_orders, first_order_at, last_order_at", { count: "exact" })
          .eq("restaurant_id", restaurantId)
          .order("id")
          .range(a, b),
      ),
      fetchAllRows<DishRow>((a, b) =>
        supabase
          .from("menu_items")
          .select("id, name, is_available, is_addon_only, created_at", { count: "exact" })
          .eq("restaurant_id", restaurantId)
          .order("id")
          .range(a, b),
      ),
      fetchAllRows<SaleFields>((a, b) =>
        supabase
          .from("orders")
          .select("status, payment_status, total_kobo, service_fee_kobo", { count: "exact" })
          .eq("restaurant_id", restaurantId)
          .gte("created_at", iso(lagosMonthStartMs(now)))
          .order("id")
          .range(a, b),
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
          .range(a, b),
      ),
      fetchAllRows<{ customer_phone: string | null; created_at: string }>((a, b) =>
        supabase
          .from("orders")
          .select("customer_phone, created_at", { count: "exact" })
          .eq("restaurant_id", restaurantId)
          .gte("created_at", weekAgo)
          .order("id")
          .range(a, b),
      ),
      supabase.from("restaurant_sales_goals").select("monthly_kobo").eq("restaurant_id", restaurantId).maybeSingle(),
    ]);

  const restaurant = restaurantRes.data;
  if (!restaurant) redirect("/dashboard/login");

  const data = buildAnalytics({
    period,
    now,
    joinedAt: Date.parse(restaurant.created_at),
    openingHours: (restaurant.opening_hours as unknown as OpeningHours | null) ?? null,
    place: { city: restaurant.city, state: restaurant.state },
    orders,
    items,
    customers,
    dishes,
  });

  return (
    <AnalyticsClient
      restaurantId={restaurantId}
      restaurantName={restaurant.name}
      storeUrl={storefrontUrl(restaurant.slug)}
      data={data}
      unfinished={unfinishedCheckouts(checkouts, recentOrders, now)}
      // The goal card stays away until its table exists (migration 20261226120000).
      goal={
        goalRes.error
          ? null
          : { monthlyKobo: goalRes.data?.monthly_kobo ?? null, soldKobo: salesTotals(monthOrders).sales }
      }
      now={now}
    />
  );
}
