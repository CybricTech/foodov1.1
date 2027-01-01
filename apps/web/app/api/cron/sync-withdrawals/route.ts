import crypto from "crypto";
import { NextResponse, type NextRequest } from "next/server";
import { fossapayConfigured } from "@/lib/fossapay";
import { syncOpenWithdrawals } from "@/lib/wallet/withdraw-core";
import { withdrawDeps } from "@/lib/wallet/withdraw-deps";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

function isAuthorized(request: NextRequest): boolean {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return false;
  const a = Buffer.from(request.headers.get("authorization") ?? "");
  const b = Buffer.from(`Bearer ${key}`);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Every few minutes: ask FossaPay about withdrawals still on their way. While
 * Foodo shares Shago's FossaPay account its webhooks go to Shago, so this and the
 * merchant's own screen are how Foodo finds out.
 */
export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!fossapayConfigured()) return NextResponse.json({ skipped: "FossaPay isn't set up" });
  return NextResponse.json(await syncOpenWithdrawals(withdrawDeps()));
}
