import { NextResponse, type NextRequest } from "next/server";
import { requireMerchantOwner } from "@/lib/api/require-merchant-owner";
import { syncWithdrawal, WITHDRAWAL_COLUMNS, type WithdrawalRow } from "@/lib/wallet/withdraw-core";
import { withdrawDeps } from "@/lib/wallet/withdraw-deps";

export const dynamic = "force-dynamic";

/** GET: where a withdrawal stands. While it's on its way, this asks FossaPay. */
export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireMerchantOwner(request);
  if (auth.error) return auth.error;
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const deps = withdrawDeps();
  const { data } = await deps.service
    .from("merchant_withdrawals")
    .select(WITHDRAWAL_COLUMNS)
    .eq("id", params.id)
    .eq("restaurant_id", auth.restaurantId)
    .maybeSingle();
  if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const row = data as WithdrawalRow;
  const { id, status, amount_kobo, failure_reason } = row.status === "processing" ? await syncWithdrawal(deps, row) : row;
  return NextResponse.json({ withdrawal: { id, status, amount_kobo, failure_reason } });
}
