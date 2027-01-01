import type { SupabaseClient } from "@supabase/supabase-js";
import { fossapayBank, sameAccountHolder, type PayoutBank } from "./payout-bank";
import { payoutErrorIsDefinite } from "./withdraw-rules";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = SupabaseClient<any, any, any>;

type Remote = { payoutId: string; status: string; feeKobo: number };

/** What FossaPay has to be able to do. Passed in, so this can be tested without it. */
export interface PayoutPort {
  listBanks(): Promise<PayoutBank[]>;
  nameEnquiry(args: { bankCode: string; accountNumber: string }): Promise<string>;
  getMasterBalanceKobo(): Promise<number>;
  createPayout(args: {
    amountKobo: number;
    reference: string;
    bankCode: string;
    bankName: string;
    accountName: string;
    accountNumber: string;
    remarks: string;
  }): Promise<Remote>;
  getPayoutByReference(reference: string): Promise<Remote | null>;
}

export interface WithdrawDeps {
  service: AnyClient;
  fossa: PayoutPort;
  /** The list the merchant's saved bank code came from. */
  paystackBanks(): Promise<PayoutBank[]>;
  /** Tell the team something needs a person. Must not throw. */
  alert(title: string, message: string): Promise<void> | void;
}

export interface WithdrawalRow {
  id: string;
  restaurant_id: string;
  amount_kobo: number;
  fee_kobo: number;
  status: "processing" | "paid" | "failed";
  reference: string;
  bank_code: string;
  bank_name: string;
  account_number: string;
  account_name: string;
  provider_payout_id: string | null;
  failure_reason: string | null;
  created_at: string;
  paid_at: string | null;
  failed_at: string | null;
}

export const WITHDRAWAL_COLUMNS =
  "id, restaurant_id, amount_kobo, fee_kobo, status, reference, bank_code, bank_name, account_number, account_name, provider_payout_id, failure_reason, created_at, paid_at, failed_at";

/** The most FossaPay charges to send one payout, kept aside when checking the float. */
const PAYOUT_FEE_RESERVE_KOBO = 15_000;
/** FossaPay having no record only means "never sent" after this long: it may still be arriving. */
const NEVER_CREATED_AFTER_MS = 10 * 60_000;

const BACK = "It didn’t go through. The money is back in your wallet.";
const UNREACHABLE = "We can’t reach the bank right now. Your money is safe. Try again in a few minutes.";

/** Close a withdrawal, only from the states it can be closed from, so two answers at once can't undo each other. */
async function close(
  deps: WithdrawDeps,
  row: WithdrawalRow,
  status: "paid" | "failed",
  patch: Record<string, unknown> = {},
): Promise<WithdrawalRow> {
  const now = new Date().toISOString();
  const { data, error } = await deps.service
    .from("merchant_withdrawals")
    .update({ status, ...(status === "paid" ? { paid_at: now } : { failed_at: now }), ...patch })
    .eq("id", row.id)
    .eq("status", row.status)
    .select(WITHDRAWAL_COLUMNS)
    .maybeSingle();
  if (error) console.error(`[withdraw] couldn't mark ${row.reference} ${status}:`, error);
  if (data) return data as WithdrawalRow;
  const { data: current } = await deps.service.from("merchant_withdrawals").select(WITHDRAWAL_COLUMNS).eq("id", row.id).maybeSingle();
  return (current as WithdrawalRow | null) ?? row;
}

export type WithdrawResult =
  | { ok: true; withdrawal: WithdrawalRow }
  | { ok: false; status: number; code: string; message: string };

const refuse = (status: number, code: string, message: string): WithdrawResult => ({ ok: false, status, code, message });

const REFUSALS: Record<string, string> = {
  disabled: "Withdrawals are paused right now. Your money is safe in your wallet.",
  not_whole_naira: "Enter a whole naira amount.",
  below_minimum: "That’s below the smallest withdrawal.",
  bank_changed: "You changed your bank account recently. To keep your money safe, withdrawals open again 24 hours after the change.",
  insufficient: "That’s more than you have available after the fee.",
};

/**
 * Take money out of a merchant's wallet and send it to the bank account saved in
 * Settings. The database sets it aside first (one at a time per restaurant,
 * against a freshly worked-out balance), and only then does money move.
 */
export async function requestWithdrawal(
  deps: WithdrawDeps,
  args: { restaurantId: string; userId: string; amountKobo: number; key: string },
): Promise<WithdrawResult> {
  const { data } = await deps.service
    .from("restaurants")
    .select("bank_code, bank_account_number, bank_account_name")
    .eq("id", args.restaurantId)
    .maybeSingle();
  const saved = data as { bank_code: string | null; bank_account_number: string | null; bank_account_name: string | null } | null;
  if (!saved?.bank_code || !saved.bank_account_number || !saved.bank_account_name) {
    return refuse(422, "no_account", "Add your bank account in Settings first.");
  }

  let bank: PayoutBank | null;
  let holder: string;
  try {
    const [paystack, fossapay] = await Promise.all([deps.paystackBanks(), deps.fossa.listBanks()]);
    if (fossapay.length === 0) return refuse(503, "unavailable", UNREACHABLE);
    bank = fossapayBank(saved.bank_code, paystack, fossapay);
    if (!bank) {
      await deps.alert("A merchant’s bank can’t receive withdrawals", `Restaurant ${args.restaurantId}, bank code ${saved.bank_code}.`);
      return refuse(422, "bank_not_supported", "We can’t send to this bank yet. Our team has been told. You can also save a different account in Settings.");
    }
    holder = await deps.fossa.nameEnquiry({ bankCode: bank.code, accountNumber: saved.bank_account_number });
  } catch (err) {
    console.error("[withdraw] bank check failed:", err);
    if (payoutErrorIsDefinite(err) && ![401, 403].includes((err as { status: number }).status)) {
      return refuse(422, "account_not_found", "Your bank couldn’t find this account. Check it in Settings.");
    }
    return refuse(503, "unavailable", UNREACHABLE);
  }
  if (!sameAccountHolder(saved.bank_account_name, holder)) {
    await deps.alert("A withdrawal was stopped: the account name doesn’t match", `Restaurant ${args.restaurantId}. Check its bank account in the admin.`);
    return refuse(422, "account_mismatch", "The name on this account doesn’t match the one we saved. Save your bank account again in Settings.");
  }

  const { data: reserved, error } = await deps.service.rpc("foodo_withdrawal_request", {
    p_restaurant: args.restaurantId,
    p_user: args.userId,
    p_amount: args.amountKobo,
    p_key: args.key,
    p_bank_code: bank.code,
    p_bank_name: bank.name,
    p_account_number: saved.bank_account_number,
    p_account_name: holder,
  });
  if (error || !reserved) {
    console.error("[withdraw] reserve failed:", error);
    return refuse(500, "reserve_failed", "We couldn’t start this withdrawal. Your money is still in your wallet.");
  }
  const r = reserved as { ok: boolean; error?: string; duplicate?: boolean; withdrawal?: WithdrawalRow };
  if (!r.ok || !r.withdrawal) {
    return refuse(422, r.error ?? "refused", REFUSALS[r.error ?? ""] ?? "We couldn’t start this withdrawal.");
  }
  const row = r.withdrawal;
  if (r.duplicate) return { ok: true, withdrawal: row }; // a double tap: the first one is dealing with it

  try {
    const float = await deps.fossa.getMasterBalanceKobo();
    if (row.amount_kobo + PAYOUT_FEE_RESERVE_KOBO > float) {
      await deps.alert(
        "A merchant couldn’t withdraw: FossaPay needs topping up",
        `Restaurant ${args.restaurantId} asked for ₦${row.amount_kobo / 100}. FossaPay holds ₦${float / 100}.`,
      );
      return { ok: true, withdrawal: await close(deps, row, "failed", { failure_reason: BACK }) };
    }
  } catch (err) {
    console.error("[withdraw] couldn't read the float:", err); // nothing was sent, so this is safe to call off
    return { ok: true, withdrawal: await close(deps, row, "failed", { failure_reason: BACK }) };
  }

  try {
    const payout = await deps.fossa.createPayout({
      amountKobo: row.amount_kobo,
      reference: row.reference,
      bankCode: row.bank_code,
      bankName: row.bank_name,
      accountName: row.account_name,
      accountNumber: row.account_number,
      remarks: `Foodo withdrawal ${row.reference}`,
    });
    return { ok: true, withdrawal: await apply(deps, row, payout) };
  } catch (err) {
    console.error(`[withdraw] payout request for ${row.reference} failed:`, err);
    if (payoutErrorIsDefinite(err)) return { ok: true, withdrawal: await close(deps, row, "failed", { failure_reason: BACK }) };
    return { ok: true, withdrawal: row }; // we don't know: it stays open and is asked about again
  }
}

/** Apply FossaPay's word. Only "completed" pays; only "failed" or "reversed" gives the money back. */
async function apply(deps: WithdrawDeps, row: WithdrawalRow, remote: Remote): Promise<WithdrawalRow> {
  const provider = { provider_payout_id: remote.payoutId || null, provider_fee_kobo: remote.feeKobo };
  if (remote.status === "completed") return row.status === "processing" ? close(deps, row, "paid", provider) : row;
  if (remote.status === "failed" || remote.status === "reversed") {
    if (row.status === "paid") {
      await deps.alert("A bank sent a withdrawal back", `${row.reference} is now ${remote.status}. The money is back in the merchant’s wallet.`);
    }
    return close(deps, row, "failed", { ...provider, paid_at: null, failure_reason: BACK });
  }
  if (!row.provider_payout_id && remote.payoutId) {
    await deps.service.from("merchant_withdrawals").update(provider).eq("id", row.id);
    return { ...row, provider_payout_id: remote.payoutId };
  }
  return row;
}

/** Ask FossaPay where a withdrawal stands, and apply the answer. Safe to repeat. */
export async function syncWithdrawal(deps: WithdrawDeps, row: WithdrawalRow): Promise<WithdrawalRow> {
  if (row.status === "failed") return row;
  let remote: Remote | null;
  try {
    remote = await deps.fossa.getPayoutByReference(row.reference);
  } catch (err) {
    console.error(`[withdraw] couldn't ask about ${row.reference}:`, err);
    return row;
  }
  if (remote) return apply(deps, row, remote);
  if (row.status === "processing" && Date.now() - Date.parse(row.created_at) > NEVER_CREATED_AFTER_MS) {
    return close(deps, row, "failed", { failure_reason: BACK });
  }
  return row;
}

/**
 * The timed sweep: everything still on its way, plus what was paid in the last
 * three days, because a bank can send a transfer back after it was marked paid.
 */
export async function syncOpenWithdrawals(deps: WithdrawDeps): Promise<{ checked: number; paid: number; failed: number }> {
  const since = new Date(Date.now() - 3 * 86_400_000).toISOString();
  const { data, error } = await deps.service
    .from("merchant_withdrawals")
    .select(WITHDRAWAL_COLUMNS)
    .or(`status.eq.processing,and(status.eq.paid,paid_at.gte.${since})`)
    .order("status", { ascending: false }) // processing before paid
    .order("created_at", { ascending: true })
    .limit(100);
  if (error) throw new Error(error.message);
  const out = { checked: 0, paid: 0, failed: 0 };
  for (const row of (data ?? []) as WithdrawalRow[]) {
    const after = await syncWithdrawal(deps, row);
    out.checked++;
    if (after.status !== row.status) out[after.status === "paid" ? "paid" : "failed"]++;
  }
  return out;
}
