import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServiceClient } from "@/lib/supabase/server";
import { requireMerchantOwner } from "@/lib/api/require-merchant-owner";

const amount = z.number().int().min(0).max(100_000_000).nullable();

/** null = use Foodo's standard price. A field left out is left alone. */
const schema = z
  .object({
    restaurant_base_fee_kobo: amount,
    restaurant_per_km_rate_kobo: amount,
    restaurant_max_fee_kobo: amount,
    max_delivery_radius_km: z.number().int().min(1).max(100).nullable(),
  })
  .partial();

export async function PATCH(request: NextRequest) {
  const auth = await requireMerchantOwner(request);
  if (auth.error) return auth.error;

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Check your delivery prices and distance, then try again." }, { status: 400 });
  }
  if (Object.keys(parsed.data).length === 0) return NextResponse.json({ success: true });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (createServiceClient().from("restaurants") as any)
    .update(parsed.data)
    .eq("id", auth.restaurantId);

  if (error) {
    console.error(`[delivery-pricing] save failed restaurant=${auth.restaurantId}: ${error.message}`);
    return NextResponse.json({ error: "We couldn’t save your delivery prices. Try again." }, { status: 500 });
  }
  return NextResponse.json({ success: true });
}
