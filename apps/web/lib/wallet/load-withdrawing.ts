import type { SupabaseClient } from "@supabase/supabase-js";
import { fossapayConfigured } from "@/lib/fossapay";
import type { WithdrawTerms } from "./withdraw-rules";

export interface WithdrawalView {
  id: string;
  reference: string;
  amount_kobo: number;
  fee_kobo: number;
  status: "processing" | "paid" | "failed";
  last4: string;
  created_at: string;
  paid_at: string | null;
}

export interface Withdrawing {
  availableKobo: number;
  /** Delivered less than 24 hours ago, so not withdrawable yet. */
  holdingKobo: number;
  /** Paid orders not delivered or picked up yet. */
  waitingKobo: number;
  onTheWayKobo: number;
  /** Withdrawn so far, fees included. */
  spentKobo: number;
  terms: WithdrawTerms;
  /** Set for 24 hours after the bank account changes: when withdrawals open again. */
  pausedUntil: string | null;
  withdrawals: WithdrawalView[];
}

const DAY_MS = 86_400_000;

/**
 * What the wallet needs to offer withdrawals, or null when this merchant is still
 * paid by hand: switched off, not set up, or any part of it couldn't be read.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadWithdrawing(client: any, restaurantId: string, historyLimit = 1000): Promise<Withdrawing | null> {
  if (!fossapayConfigured()) return null;
  const service = client as SupabaseClient;
  const [settings, wallet, balances, history] = await Promise.all([
    service.from("platform_settings").select("withdrawals_enabled, withdrawal_fee_kobo, withdrawal_min_kobo").maybeSingle(),
    service.from("restaurant_wallets").select("withdrawals_enabled, bank_changed_at").eq("restaurant_id", restaurantId).maybeSingle(),
    service.rpc("foodo_wallet_balances", { p_restaurant: restaurantId }).maybeSingle(),
    service
      .from("merchant_withdrawals")
      .select("id, reference, amount_kobo, fee_kobo, status, account_number, created_at, paid_at")
      .eq("restaurant_id", restaurantId)
      .order("created_at", { ascending: false })
      .limit(historyLimit),
  ]);
  const s = settings.data;
  const b = balances.data as Record<string, number> | null;
  if (!s?.withdrawals_enabled || !wallet.data?.withdrawals_enabled || !b || history.error) return null;
  const opens = wallet.data.bank_changed_at ? Date.parse(wallet.data.bank_changed_at) + DAY_MS : 0;
  return {
    pausedUntil: opens > Date.now() ? new Date(opens).toISOString() : null,
    availableKobo: Number(b.available_kobo),
    holdingKobo: Number(b.holding_kobo),
    waitingKobo: Number(b.waiting_kobo),
    onTheWayKobo: Number(b.on_the_way_kobo),
    spentKobo: Number(b.spent_kobo),
    terms: { feeKobo: Number(s.withdrawal_fee_kobo), minKobo: Number(s.withdrawal_min_kobo) },
    withdrawals: (history.data ?? []).map(({ account_number, ...w }) => ({ ...w, last4: String(account_number).slice(-4) })) as WithdrawalView[],
  };
}
