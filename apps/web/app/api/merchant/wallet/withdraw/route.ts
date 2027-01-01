import { NextResponse, type NextRequest } from "next/server";
import { requireMerchantOwner } from "@/lib/api/require-merchant-owner";
import { fossapayConfigured } from "@/lib/fossapay";
import { requestWithdrawal } from "@/lib/wallet/withdraw-core";
import { withdrawDeps } from "@/lib/wallet/withdraw-deps";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST { amount_kobo, key }: take money out of the wallet.
 *
 * The restaurant comes from who is signed in and the account from its settings,
 * so nothing sent here can point the money anywhere else. `key` is made once per
 * attempt by the screen: a double tap or a retry is the same withdrawal.
 */
export async function POST(request: NextRequest) {
  const auth = await requireMerchantOwner(request);
  if (auth.error) return auth.error;

  const body = (await request.json().catch(() => null)) as { amount_kobo?: unknown; key?: unknown } | null;
  const amountKobo = body?.amount_kobo;
  const key = typeof body?.key === "string" ? body.key : "";
  if (typeof amountKobo !== "number" || !Number.isSafeInteger(amountKobo) || !/^[\w-]{8,80}$/.test(key)) {
    return NextResponse.json({ error: "Enter an amount." }, { status: 400 });
  }
  if (!fossapayConfigured()) {
    return NextResponse.json({ error: "Withdrawals are paused right now. Your money is safe in your wallet." }, { status: 503 });
  }

  const result = await requestWithdrawal(withdrawDeps(), { restaurantId: auth.restaurantId, userId: auth.userId, amountKobo, key });
  if (!result.ok) return NextResponse.json({ error: result.message, code: result.code }, { status: result.status });
  const { id, status, amount_kobo, failure_reason } = result.withdrawal;
  return NextResponse.json({ withdrawal: { id, status, amount_kobo, failure_reason } });
}
