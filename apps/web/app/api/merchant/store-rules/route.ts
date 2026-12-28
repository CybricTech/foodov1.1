import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServiceClient } from "@/lib/supabase/server";
import { requireMerchantOwner } from "@/lib/api/require-merchant-owner";

const schema = z
  .object({
    vat_percentage: z.number().min(0).max(100).nullable(),
    dispatch_policy: z.enum(["platform", "in_house", "hybrid"]),
  })
  .partial();

/**
 * VAT and who delivers.
 *
 * The database refuses these two from a merchant's own session
 * (guard_restaurant_privileged_columns), so they go through here, where the
 * owner, the values and an admin's lock on who delivers are all checked. The
 * lock trigger lets server code through, which is why it's checked here too.
 *
 * Shared by web Settings and the merchant app. A field left out is left alone.
 */
export async function PATCH(request: NextRequest) {
  const auth = await requireMerchantOwner(request);
  if (auth.error) return auth.error;

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Check your VAT and delivery choices, then try again." }, { status: 400 });
  }
  if (Object.keys(parsed.data).length === 0) return NextResponse.json({ success: true });

  const db = createServiceClient();
  let update = db.from("restaurants").update(parsed.data as never).eq("id", auth.restaurantId);
  // Part of the write itself, so a lock set a moment ago still counts.
  if (parsed.data.dispatch_policy) update = update.is("dispatch_policy_locked_at" as never, null as never);
  const { data, error } = await update.select("id");

  if (error) {
    console.error(`[store-rules] save failed restaurant=${auth.restaurantId}: ${error.message}`);
    return NextResponse.json({ error: "We couldn’t save that. Try again." }, { status: 500 });
  }
  if (!data?.length) {
    return NextResponse.json(
      { error: "Your Foodo account manager sets who delivers. Get in touch to change it." },
      { status: 409 }
    );
  }
  return NextResponse.json({ success: true });
}
