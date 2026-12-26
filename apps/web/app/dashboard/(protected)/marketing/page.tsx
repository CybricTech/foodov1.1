import { getDashboardUser } from "@/lib/supabase/cached-queries";
import { createServerClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { MarketingClient } from "@/components/dashboard/marketing-client";
import type { LoyaltyMenuItem } from "@/components/dashboard/loyalty-config";
import type { Discount, LoyaltyProgram } from "@foodo/database";
import { fetchAllRows, saleKobo } from "@foodo/utils";
import { storefrontUrl } from "@/lib/site";
import {
  lagosMonthStart,
  offerResults,
  stampStanding,
  type StampRow,
} from "@/lib/marketing/offer-insights";

export const dynamic = "force-dynamic";

export default async function MarketingPage({ searchParams }: { searchParams: { new?: string } }) {
  const session = await getDashboardUser();
  if (!session) redirect("/dashboard/login");

  const supabase = await createServerClient();
  const { restaurantId } = session;
  const now = Date.now();
  const monthStart = lagosMonthStart(now);

  const [
    { data: discounts },
    { data: restaurant },
    offerOrders,
    { data: loyaltyProgram },
    { data: menuItems },
  ] = await Promise.all([
    supabase
      .from("discounts")
      .select("*")
      .eq("restaurant_id", restaurantId)
      .order("created_at", { ascending: false }),
    supabase.from("restaurants").select("name, slug").eq("id", restaurantId).single(),
    // Every paid order that used an offer: the source of each offer's results.
    fetchAllRows<{
      discount_id: string | null;
      total_kobo: number;
      service_fee_kobo: number;
      discount_kobo: number;
      created_at: string;
    }>((from, to) =>
      supabase
        .from("orders")
        .select("discount_id, total_kobo, service_fee_kobo, discount_kobo, created_at", { count: "exact" })
        .eq("restaurant_id", restaurantId)
        .eq("payment_status", "paid")
        .neq("status", "cancelled")
        .not("discount_id", "is", null)
        .order("id")
        .range(from, to),
    ),
    supabase.from("loyalty_programs").select("*").eq("restaurant_id", restaurantId).maybeSingle(),
    supabase
      .from("menu_items")
      .select("id, name, price_kobo, category_id, is_available")
      .eq("restaurant_id", restaurantId)
      .order("display_order", { ascending: true }),
  ]);

  const program = (loyaltyProgram as LoyaltyProgram | null) ?? null;

  // Stamp card standing, plus the names of the people closest to a reward.
  let standing = null;
  if (program) {
    const stamps = await fetchAllRows<StampRow>((from, to) =>
      supabase
        .from("loyalty_stamps")
        .select("customer_phone, delta, reason", { count: "exact" })
        .eq("program_id", program.id)
        .order("id")
        .range(from, to),
    );
    const s = stampStanding(stamps, program.stamps_required);
    const phones = s.close.slice(0, 20).map((c) => c.phone);
    const { data: people } = phones.length
      ? await supabase
          .from("customers")
          .select("phone, full_name")
          .eq("restaurant_id", restaurantId)
          .in("phone", phones)
      : { data: [] as Array<{ phone: string; full_name: string | null }> };
    const names = new Map((people ?? []).map((p) => [p.phone, p.full_name]));
    standing = {
      collecting: s.collecting,
      ready: s.ready,
      claimed: s.claimed,
      close: s.close.slice(0, 20).map((c) => ({ ...c, name: names.get(c.phone) ?? null })),
      closeTotal: s.close.length,
    };
  }

  // Sales everywhere are what reaches the restaurant: without Foodo's service fee.
  const orders = offerOrders.map((o) => ({ ...o, total_kobo: saleKobo(o) }));
  const monthStartMs = Date.parse(monthStart);
  const thisMonth = orders.filter((o) => Date.parse(o.created_at) >= monthStartMs);

  return (
    <MarketingClient
      restaurantId={restaurantId}
      restaurantName={restaurant?.name ?? "your restaurant"}
      storeUrl={restaurant?.slug ? storefrontUrl(restaurant.slug) : null}
      initialDiscounts={(discounts ?? []) as Discount[]}
      results={offerResults(orders)}
      month={{
        orders: thisMonth.length,
        salesKobo: thisMonth.reduce((sum, o) => sum + o.total_kobo, 0),
      }}
      loyaltyProgram={program}
      standing={standing}
      menuItems={(menuItems ?? []) as LoyaltyMenuItem[]}
      now={now}
      startNew={searchParams.new === "1"}
    />
  );
}
