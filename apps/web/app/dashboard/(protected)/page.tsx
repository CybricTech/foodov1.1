import { redirect } from "next/navigation";
import { getDashboardUser } from "@/lib/supabase/cached-queries";
import { createServerClient, createServiceClient } from "@/lib/supabase/server";
import { HomeClient, type NeedsYou } from "@/components/dashboard/home/home-client";
import { lagosHour, todayHourly, todayPace } from "@/lib/home/today-pace";
import { getCachedRatingSummary, withFallback } from "@/lib/supabase/storefront-cache";
import { loadWithdrawing } from "@/lib/wallet/load-withdrawing";
import { laneFor } from "@/lib/orders/board-logic";
import { storefrontHost, storefrontUrl } from "@/lib/site";
import { fetchAllRows, saleKobo, type OpeningHours, type WrappedEdition } from "@foodo/utils";

export const dynamic = "force-dynamic";

const LIVE_STATUSES = ["pending", "confirmed", "preparing", "ready_for_pickup", "assigned_to_rider", "in_transit"];

/**
 * Home. Everything is fetched in one parallel batch next to the database, so
 * the page costs a single trip from the merchant's phone.
 */
export default async function DashboardHomePage() {
  const session = await getDashboardUser();
  if (!session) redirect("/dashboard/login");
  if (session.role !== "merchant_owner") redirect("/dashboard/frontline/orders");

  const supabase = await createServerClient();
  const service = createServiceClient();
  const { restaurantId, userId } = session;
  // Today plus the last four same weekdays, with a day to spare.
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const [restaurantRes, changelogRes, profileRes, wrappedRes, paidRes, liveRes, balancesRes, withdrawing, rating] = await Promise.all([
    supabase
      .from("restaurants")
      .select("id, name, slug, accepts_orders, closure_message, closure_message_history, opening_hours")
      .eq("id", restaurantId)
      .single(),
    supabase
      .from("changelog_entries")
      .select("id, title, body, tag, image_url, version_label, published_at")
      .not("published_at", "is", null)
      .lte("published_at", new Date().toISOString())
      .order("published_at", { ascending: false })
      .limit(20),
    supabase
      .from("user_profiles")
      .select("last_seen_changelog_at, last_seen_wrapped_key")
      .eq("id", userId)
      .maybeSingle(),
    supabase
      .from("merchant_wrapped")
      .select("period_key, scope, stats")
      .eq("restaurant_id", restaurantId)
      .not("published_at", "is", null)
      .order("period_key", { ascending: false })
      .limit(1)
      .maybeSingle(),
    // Every order, not the first 1,000: these get added up.
    fetchAllRows<{ created_at: string; total_kobo: number; service_fee_kobo: number }>((from, to) =>
      supabase
        .from("orders")
        .select("created_at, total_kobo, service_fee_kobo", { count: "exact" })
        .eq("restaurant_id", restaurantId)
        .eq("payment_status", "paid")
        .neq("status", "cancelled")
        .gte("created_at", since)
        .order("id")
        .range(from, to),
    ),
    supabase
      .from("orders")
      .select("id, order_number, status, created_at, activated_at, scheduled_for, dispatch_state")
      .eq("restaurant_id", restaurantId)
      .in("status", LIVE_STATUSES)
      .limit(300),
    // Wallets and Bolt rides are admin-only under RLS: read scoped to this restaurant.
    // Worked out now: the saved wallet counter only catches up when a wallet is opened.
    service.rpc("foodo_wallet_balances" as never, { p_restaurant: restaurantId } as never).maybeSingle(),
    loadWithdrawing(service, restaurantId, 1),
    withFallback(getCachedRatingSummary(restaurantId), { average: 0, count: 0 }, "home:rating"),
  ]);

  const restaurant = restaurantRes.data;
  if (!restaurant) redirect("/dashboard/login");

  const live = (liveRes.data ?? []) as Array<{
    id: string;
    order_number: string;
    status: string;
    created_at: string;
    activated_at: string | null;
    scheduled_for: string | null;
    dispatch_state: string | null;
  }>;

  const now = Date.now();
  // Sales everywhere are what reaches the restaurant: without Foodo's service fee.
  const paid = paidRes.map((o) => ({ created_at: o.created_at, total_kobo: saleKobo(o) }));
  const needs: NeedsYou = { newCount: 0, oldestNew: null, missedCount: 0, riderAtCounter: [], noRider: [] };
  const liveNow = { new: 0, preparing: 0, ready: 0, out: 0 };
  for (const o of live) {
    const lane = laneFor(o, now);
    if (lane === "new" || lane === "preparing" || lane === "ready" || lane === "out") liveNow[lane] += 1;
    if (lane === "new") {
      needs.newCount += 1;
      const minutes = Math.max(0, Math.floor((now - Date.parse(o.activated_at ?? o.created_at)) / 60_000));
      if (!needs.oldestNew || minutes > needs.oldestNew.minutes) needs.oldestNew = { number: o.order_number, minutes };
    } else if (lane === "missed") needs.missedCount += 1;
    if (o.dispatch_state === "failed" && lane !== "missed") needs.noRider.push(o.order_number);
  }

  // A Bolt rider waiting at the counter (ARRIVED_AT_CLIENT is Bolt's "at pickup").
  const deliveryIds = live.filter((o) => o.dispatch_state === "driver_assigned").map((o) => o.id);
  if (deliveryIds.length > 0) {
    const { data: rides } = await service
      .from("bolt_rides")
      .select("order_id, state, attempt")
      .in("order_id", deliveryIds)
      .order("attempt", { ascending: false });
    const latest = new Map<string, string>();
    for (const r of rides ?? []) if (!latest.has(r.order_id)) latest.set(r.order_id, r.state);
    for (const o of live) if (latest.get(o.id) === "ARRIVED_AT_CLIENT") needs.riderAtCounter.push(o.order_number);
  }

  return (
    <HomeClient
      userId={userId}
      restaurant={{
        id: restaurant.id,
        name: restaurant.name,
        acceptsOrders: restaurant.accepts_orders,
        closureMessage: restaurant.closure_message,
        closureHistory: (restaurant.closure_message_history as string[] | null) ?? [],
        openingHours: (restaurant.opening_hours as unknown as OpeningHours | null) ?? null,
      }}
      storefront={{ host: storefrontHost(restaurant.slug), url: storefrontUrl(restaurant.slug) }}
      pace={todayPace(paid, now)}
      hourly={todayHourly(paid, now)}
      nowHour={lagosHour(now)}
      live={liveNow}
      rating={rating}
      needs={needs}
      wallet={
        withdrawing
          ? { kobo: Math.max(withdrawing.availableKobo, 0), withdrawable: true }
          : { kobo: (balancesRes.data as { owed_kobo: number } | null)?.owed_kobo ?? null, withdrawable: false }
      }
      changelog={{ entries: changelogRes.data ?? [], lastSeenAt: profileRes.data?.last_seen_changelog_at ?? null }}
      wrapped={{
        edition: (wrappedRes.data as WrappedEdition | null) ?? null,
        lastSeenKey: profileRes.data?.last_seen_wrapped_key ?? null,
      }}
    />
  );
}
