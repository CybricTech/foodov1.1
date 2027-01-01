import { createServiceClient } from "@/lib/supabase/server";
import { SettlementsClient } from "@/components/admin/settlements-client";
import { getNgnBalanceKobo } from "@/lib/paystack";
import { resolveDeliveryCommissionPct } from "@foodo/utils";
import { requireAdminPage } from "@/lib/admin-access";
import { fossapayConfigured, getMasterBalanceKobo } from "@/lib/fossapay";
import type { AdminWithdrawals } from "@/components/admin/withdrawals-panel";

export const dynamic = "force-dynamic";

export default async function AdminSettlementsPage() {
  await requireAdminPage();
  const supabase = createServiceClient();

  // Re-derive every wallet's counters from the source of truth (orders +
  // settlements) before reading them, so the Merchant Directory's Total Earned /
  // Total Paid / Outstanding can never drift. Cheap (few merchants) + idempotent.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (supabase.rpc as any)("recompute_all_restaurant_wallets");

  const [
    { data: orders },
    { data: settlements, count },
    { data: allWallets },
    { data: settlementsByRestaurant },
    { data: platformSettings },
  ] = await Promise.all([
    // Fetch completed orders with revenue-relevant fields
    supabase
      .from("orders")
      .select(
        `
        id,
        order_number,
        restaurant_id,
        subtotal_kobo,
        delivery_fee_kobo,
        service_fee_kobo,
        vat_kobo,
        total_kobo,
        delivery_cost_kobo,
        settlement_id,
        fulfillment_type,
        status,
        dispatch_type,
        created_at,
        restaurants (name, paystack_recipient_code, monnify_bank_verified_at, delivery_commission_pct),
        delivery_assignments (dispatch_type)
      `
      )
      .neq("status", "cancelled")
      .neq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(500),

    // Settlement history with extended fields
    supabase
      .from("settlements")
      .select(
        `
        id,
        restaurant_id,
        amount_kobo,
        status,
        settlement_type,
        bank_reference,
        period_date,
        order_count,
        gross_total_kobo,
        service_fee_total_kobo,
        delivery_commission_kobo,
        paystack_transfer_code,
        paystack_transfer_ref,
        monnify_disbursement_reference,
        monnify_transaction_reference,
        failure_reason,
        initiated_at,
        paid_at,
        created_at,
        restaurants (name, slug)
      ` as never,
        { count: "exact" }
      )
      .order("created_at", { ascending: false })
      .limit(100) as unknown as Promise<{
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        data: any[] | null;
        count: number | null;
      }>,

    // ALL wallets for merchant settlement summary
    supabase
      .from("restaurant_wallets")
      .select(
        `
        restaurant_id,
        pending_balance_kobo,
        available_balance_kobo,
        total_earned_kobo,
        total_withdrawn_kobo,
        restaurants (name, slug, paystack_recipient_code, monnify_bank_verified_at, auto_payout_enabled, delivery_commission_pct)
      `
      )
      .order("total_earned_kobo", { ascending: false }),

    // All settlements grouped view (we aggregate client-side)
    supabase
      .from("settlements")
      .select(
        `
        id,
        restaurant_id,
        amount_kobo,
        status,
        paid_at,
        created_at
      `
      )
      .order("created_at", { ascending: false }),

    // Platform settings for fee calculations + payout controls.
    // auto_payout_* were added after type generation, so cast the result.
    supabase
      .from("platform_settings")
      .select("merchant_charge_pct, delivery_commission_pct, auto_payout_enabled, auto_payout_shadow" as never)
      .single() as unknown as Promise<{
        data: {
          merchant_charge_pct: number | null;
          delivery_commission_pct: number | null;
          auto_payout_enabled: boolean | null;
          auto_payout_shadow: boolean | null;
        } | null;
      }>,
  ]);

  // Resolve dispatch_type. Order of preference:
  //   1. orders.dispatch_type (set by the dispatch route — source of truth)
  //   2. delivery_assignments.dispatch_type (legacy / fallback)
  //   3. null → un-dispatched delivery order (UI shows "Pending")
  const platformCommissionPct = platformSettings?.delivery_commission_pct ?? 0.10;

  const normalizedOrders = (orders ?? []).map((o: Record<string, unknown>) => {
    const assignments = o.delivery_assignments as Array<{ dispatch_type: string }> | null;
    const restaurant = o.restaurants as
      | {
          name: string;
          paystack_recipient_code: string | null;
          monnify_bank_verified_at: string | null;
          delivery_commission_pct: number | null;
        }
      | null;

    const dispatch_type =
      (o.dispatch_type as string | null) ??
      (assignments && assignments.length > 0 ? assignments[0].dispatch_type : null);

    return {
      id: o.id as string,
      order_number: o.order_number as string,
      restaurant_id: o.restaurant_id as string,
      subtotal_kobo: (o.subtotal_kobo as number) ?? 0,
      delivery_fee_kobo: (o.delivery_fee_kobo as number) ?? 0,
      service_fee_kobo: (o.service_fee_kobo as number) ?? 0,
      vat_kobo: (o.vat_kobo as number) ?? 0,
      total_kobo: (o.total_kobo as number) ?? 0,
      delivery_cost_kobo: (o.delivery_cost_kobo as number | null) ?? null,
      settlement_id: (o.settlement_id as string) ?? null,
      dispatch_type,
      fulfillment_type: o.fulfillment_type as string,
      status: o.status as string,
      created_at: o.created_at as string,
      restaurants: restaurant ? { name: restaurant.name } : null,
      // Effective in-house commission for THIS order's merchant (override or
      // platform default) — every per-order net on this page must use it.
      delivery_commission_pct: resolveDeliveryCommissionPct(
        restaurant?.delivery_commission_pct,
        platformCommissionPct
      ),
      // True when the merchant is integrated with a payment gateway (legacy
      // Paystack OR Monnify) — used by the Daily P&L to exclude test merchants
      // whose orders never settle to us. Field name preserved to avoid touching
      // downstream consumers.
      restaurant_has_paystack:
        !!restaurant?.paystack_recipient_code || !!restaurant?.monnify_bank_verified_at,
    };
  });

  // Live Paystack balance — the float that automated transfers draw from. Since
  // the account auto-settles to the bank daily, this is what the operator must
  // keep funded for live payouts to succeed. Best-effort: a Paystack outage must
  // never break the settlements page, so fall back to null (UI shows "—").
  let paystackBalanceKobo: number | null = null;
  try {
    paystackBalanceKobo = await getNgnBalanceKobo();
  } catch {
    paystackBalanceKobo = null;
  }

  // Build per-restaurant settlement summaries
  const restaurantSettlementMap: Record<string, { totalPaid: number; totalPending: number; settlementCount: number }> = {};
  for (const s of settlementsByRestaurant ?? []) {
    if (!restaurantSettlementMap[s.restaurant_id]) {
      restaurantSettlementMap[s.restaurant_id] = { totalPaid: 0, totalPending: 0, settlementCount: 0 };
    }
    restaurantSettlementMap[s.restaurant_id].settlementCount++;
    if (s.status === "paid") {
      restaurantSettlementMap[s.restaurant_id].totalPaid += s.amount_kobo;
    } else if (s.status === "pending" || s.status === "processing") {
      restaurantSettlementMap[s.restaurant_id].totalPending += s.amount_kobo;
    }
  }

  const merchantSummaries = (allWallets ?? []).map((w: Record<string, unknown>) => {
    const restaurant = w.restaurants as { name: string; slug: string; paystack_recipient_code: string | null; monnify_bank_verified_at: string | null; auto_payout_enabled: boolean | null; delivery_commission_pct: number | null } | null;
    const rid = w.restaurant_id as string;
    const settlementData = restaurantSettlementMap[rid] ?? { totalPaid: 0, totalPending: 0, settlementCount: 0 };

    return {
      restaurant_id: rid,
      restaurant_name: restaurant?.name ?? "Unknown",
      restaurant_slug: restaurant?.slug ?? "",
      has_bank_account:
        !!restaurant?.paystack_recipient_code || !!restaurant?.monnify_bank_verified_at,
      auto_payout_enabled: !!restaurant?.auto_payout_enabled,
      // Raw override (null = inherits the platform default) — the directory's
      // rate editor needs to distinguish "default" from "custom".
      delivery_commission_pct_override: restaurant?.delivery_commission_pct ?? null,
      pending_balance_kobo: (w.pending_balance_kobo as number) ?? 0,
      available_balance_kobo: (w.available_balance_kobo as number) ?? 0,
      total_earned_kobo: (w.total_earned_kobo as number) ?? 0,
      total_withdrawn_kobo: (w.total_withdrawn_kobo as number) ?? 0,
      total_paid_kobo: settlementData.totalPaid,
      total_pending_settlement_kobo: settlementData.totalPending,
      settlement_count: settlementData.settlementCount,
    };
  });

  const withdrawals = await loadWithdrawals(supabase);

  return (
    <div className="p-6 pb-24">
      <div className="mb-6">
        <h1 className="text-2xl font-extrabold text-ink-900">Settlements</h1>
        <p className="text-ink-500 text-sm mt-1">
          Revenue breakdown &amp; restaurant payouts · {count ?? 0} settlement records
        </p>
      </div>

      <SettlementsClient
        orders={normalizedOrders}
        settlements={settlements ?? []}
        merchantSummaries={merchantSummaries}
        platformSettings={{
          merchantChargePct: platformSettings?.merchant_charge_pct ?? 0.01,
          deliveryCommissionPct: platformSettings?.delivery_commission_pct ?? 0.10,
        }}
        autoPayout={{
          enabled: (platformSettings as { auto_payout_enabled?: boolean } | null)?.auto_payout_enabled ?? false,
          shadow: (platformSettings as { auto_payout_shadow?: boolean } | null)?.auto_payout_shadow ?? true,
        }}
        paystackBalanceKobo={paystackBalanceKobo}
        withdrawals={withdrawals}
      />
    </div>
  );
}

async function loadWithdrawals(supabase: ReturnType<typeof createServiceClient>): Promise<AdminWithdrawals> {
  const configured = fossapayConfigured();
  const [{ data: settings }, { data: wallets }, { data: recent }, floatKobo] = await Promise.all([
    supabase.from("platform_settings").select("withdrawals_enabled" as never).maybeSingle() as unknown as Promise<{
      data: { withdrawals_enabled: boolean } | null;
    }>,
    supabase
      .from("restaurant_wallets")
      .select("restaurant_id, pending_balance_kobo, withdrawals_enabled, restaurants (name, is_test, bank_account_number)" as never) as unknown as Promise<{
      data:
        | {
            restaurant_id: string;
            pending_balance_kobo: number;
            withdrawals_enabled: boolean;
            restaurants: { name: string; is_test: boolean | null; bank_account_number: string | null } | null;
          }[]
        | null;
    }>,
    supabase
      .from("merchant_withdrawals" as never)
      .select("id, amount_kobo, status, reference, created_at, restaurants (name)")
      .order("created_at", { ascending: false })
      .limit(50) as unknown as Promise<{
      data:
        | { id: string; amount_kobo: number; status: "processing" | "paid" | "failed"; reference: string; created_at: string; restaurants: { name: string } | null }[]
        | null;
    }>,
    // A FossaPay outage must never break this page.
    configured ? getMasterBalanceKobo().catch(() => null) : null,
  ]);
  return {
    configured,
    enabled: settings?.withdrawals_enabled ?? false,
    floatKobo,
    restaurants: (wallets ?? [])
      .filter((w) => w.restaurants && !w.restaurants.is_test)
      .map((w) => ({
        id: w.restaurant_id,
        name: w.restaurants!.name,
        enabled: w.withdrawals_enabled,
        owedKobo: w.pending_balance_kobo ?? 0,
        hasBank: Boolean(w.restaurants!.bank_account_number),
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    recent: (recent ?? []).map((w) => ({
      id: w.id,
      restaurant: w.restaurants?.name ?? "Unknown",
      amountKobo: w.amount_kobo,
      status: w.status,
      reference: w.reference,
      createdAt: w.created_at,
    })),
  };
}
