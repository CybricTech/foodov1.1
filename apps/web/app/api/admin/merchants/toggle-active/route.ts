import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/api/require-admin";
import { getPostHogClient } from "@/lib/posthog";

export async function POST(request: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const { user, serviceClient } = auth;

  const { restaurantId, isActive } = await request.json();

  await serviceClient
    .from("restaurants")
    .update({ is_active: isActive, accepts_orders: isActive })
    .eq("id", restaurantId);

  // Audit log
  await serviceClient.from("audit_logs").insert({
    actor_id: user.id,
    action: isActive ? "activate_merchant" : "pause_merchant",
    target_type: "restaurant",
    target_id: restaurantId,
    metadata: {},
  });

  const posthog = getPostHogClient();
  posthog.capture({
    distinctId: user.id,
    event: isActive ? "merchant activated" : "merchant paused",
    properties: { restaurant_id: restaurantId },
  });
  await posthog.shutdown();

  return NextResponse.json({ success: true });
}
