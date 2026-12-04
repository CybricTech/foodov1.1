import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { formatLoyaltyReward, loyaltyProgress } from "@foodo/utils";
import { createServiceClient } from "@/lib/supabase/server";
import { getRequestUser } from "@/lib/supabase/get-request-user";

/**
 * One customer's profile extras for the merchant: their reviews, their stamp
 * card (when the restaurant runs one) and the merchant's private note.
 * PATCH saves the note. Both are scoped to the caller's own restaurant.
 */

async function resolveCustomer(request: NextRequest, id: string) {
  // Accepts a mobile Bearer token OR the web cookie session, like the orders route.
  const user = await getRequestUser(request);
  if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };

  const supabase = createServiceClient();
  const { data: profile } = await supabase
    .from("user_profiles")
    .select("restaurant_id, role")
    .eq("id", user.id)
    .single();

  if (
    !profile ||
    !["merchant_owner", "merchant_staff"].includes(profile.role) ||
    !profile.restaurant_id
  ) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }

  const { data: customer } = await supabase
    .from("customers")
    .select("id, phone, notes, restaurant_id")
    .eq("id", id)
    .eq("restaurant_id", profile.restaurant_id)
    .single();

  if (!customer) {
    return { error: NextResponse.json({ error: "Customer not found" }, { status: 404 }) };
  }
  return { supabase, customer, restaurantId: profile.restaurant_id as string };
}

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  const resolved = await resolveCustomer(request, params.id);
  if ("error" in resolved) return resolved.error;
  const { supabase, customer, restaurantId } = resolved;

  const [{ data: reviews }, { data: program }] = await Promise.all([
    supabase
      .from("reviews")
      .select("id, rating, comment, created_at")
      .eq("restaurant_id", restaurantId)
      .or(`customer_id.eq.${customer.id},reviewer_phone.eq."${customer.phone}"`)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("loyalty_programs")
      .select(
        "id, stamps_required, reward_type, reward_value, reward_max_discount_kobo, reward_label, reward_item_ids"
      )
      .eq("restaurant_id", restaurantId)
      .eq("is_active", true)
      .maybeSingle(),
  ]);

  let loyalty: { stamps: number; required: number; redeemable: boolean; reward: string } | null = null;
  if (program) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: balanceRaw } = await (supabase.rpc as any)("loyalty_balance", {
      p_program_id: program.id,
      p_phone: customer.phone,
    });
    const progress = loyaltyProgress(typeof balanceRaw === "number" ? balanceRaw : 0, program.stamps_required);
    loyalty = {
      stamps: progress.balance,
      required: progress.required,
      redeemable: progress.redeemable,
      reward: formatLoyaltyReward(program),
    };
  }

  return NextResponse.json({
    notes: customer.notes ?? "",
    reviews: reviews ?? [],
    loyalty,
  });
}

const NoteBody = z.object({ notes: z.string().max(1000) });

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  const resolved = await resolveCustomer(request, params.id);
  if ("error" in resolved) return resolved.error;
  const { supabase, customer } = resolved;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = NoteBody.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Notes must be 1,000 characters or fewer." }, { status: 400 });
  }

  const notes = parsed.data.notes.trim();
  const { error } = await supabase
    .from("customers")
    .update({ notes: notes || null })
    .eq("id", customer.id)
    .eq("restaurant_id", customer.restaurant_id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ notes });
}
