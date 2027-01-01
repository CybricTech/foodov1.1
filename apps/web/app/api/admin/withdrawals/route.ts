import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/api/require-admin";

/**
 * PATCH { enabled }                 everyone: the emergency stop
 * PATCH { restaurant_id, enabled }  one restaurant
 * Both must be on for a merchant to withdraw. Balances never change.
 */
export async function PATCH(request: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const body = (await request.json().catch(() => null)) as { restaurant_id?: unknown; enabled?: unknown } | null;
  if (typeof body?.enabled !== "boolean" || (body.restaurant_id !== undefined && typeof body.restaurant_id !== "string")) {
    return NextResponse.json({ error: "enabled (true or false) is required" }, { status: 400 });
  }
  const { enabled, restaurant_id: restaurantId } = body as { enabled: boolean; restaurant_id?: string };

  const change = { withdrawals_enabled: enabled } as never;
  const { data, error } = restaurantId
    ? await auth.serviceClient.from("restaurant_wallets").update(change).eq("restaurant_id", restaurantId).select("restaurant_id")
    : await auth.serviceClient.from("platform_settings").update(change).not("id", "is", null).select("id");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data?.length) return NextResponse.json({ error: "Not found" }, { status: 404 });

  await auth.serviceClient.from("audit_logs").insert({
    actor_id: auth.userId,
    action: enabled ? "withdrawals_turned_on" : "withdrawals_turned_off",
    target_type: restaurantId ? "restaurant" : "platform_settings",
    target_id: restaurantId ?? (data[0] as unknown as { id: string }).id,
    metadata: {},
  });
  return NextResponse.json({ enabled });
}
