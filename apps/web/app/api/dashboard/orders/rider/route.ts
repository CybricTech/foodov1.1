import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { getRequestUser } from "@/lib/supabase/get-request-user";
import { isRiderActiveState, riderLegForState, type RiderDetails } from "@/lib/delivery/rider-details";
import { loadLatestRide, refreshRideSnapshot } from "@/lib/delivery/ride-snapshot";

export const dynamic = "force-dynamic";

/**
 * The Kitchyn rider on one of the caller's orders: who they are, how to reach
 * them, where the delivery is going, and how many minutes out they are.
 *
 * GET ?orderId=<uuid>
 *
 * Open to merchant_owner AND merchant_staff — the people at the pass are the
 * ones who need to call a rider who can't find the store. Scoped to the
 * caller's own restaurant. Accepts the web cookie session or a mobile Bearer
 * token (getRequestUser), like the other /api/dashboard/orders routes.
 *
 * bolt_rides is admin-only under RLS, so this reads it with the service role
 * and returns only the fields a merchant should see — never fare, Bolt ids,
 * errors or the raw row.
 *
 * ETA freshness: see refreshRideSnapshot (lib/delivery/ride-snapshot.ts),
 * shared with the customer tracking page. Bolt warns against frequent polling, so the
 * refresh is throttled per ride through eta_updated_at — however many staff
 * screens have the board open, Bolt is asked at most once a minute per ride.
 * A state change seen here is NOT applied: that stays with the webhook and the
 * reconcile cron, which own the state machine and the re-book path.
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const orderId = req.nextUrl.searchParams.get("orderId") ?? "";
  if (!UUID_RE.test(orderId)) {
    return NextResponse.json({ error: "orderId is required" }, { status: 400 });
  }

  const supabase = createServiceClient();

  const { data: profile } = await supabase
    .from("user_profiles")
    .select("role, restaurant_id, is_active")
    .eq("id", user.id)
    .single();

  if (
    !profile?.restaurant_id ||
    profile.is_active === false ||
    !["merchant_owner", "merchant_staff"].includes(profile.role)
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { data: order } = await supabase
    .from("orders")
    .select("id, restaurant_id, delivery_address")
    .eq("id", orderId)
    .eq("restaurant_id", profile.restaurant_id)
    .maybeSingle();

  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });

  const ride = await loadLatestRide(supabase, orderId);
  const deliveryAddress = (order as { delivery_address: string | null }).delivery_address;

  if (!ride || !isRiderActiveState(ride.state)) {
    const empty: RiderDetails = {
      orderId,
      hasRider: false,
      rideState: ride?.state ?? null,
      leg: riderLegForState(ride?.state),
      riderName: null,
      riderPhone: null,
      vehicleCategory: null,
      etaSeconds: null,
      etaAsOf: null,
      pickupAddress: ride?.pickup_address_sent ?? null,
      dropoffAddress: ride?.dropoff_address_sent ?? deliveryAddress ?? null,
      driverAssignedAt: ride?.driver_assigned_at ?? null,
      pickedUpAt: ride?.picked_up_at ?? null,
      trackingUrl: null,
      attempt: ride?.attempt ?? null,
    };
    return NextResponse.json(empty);
  }

  const snap = await refreshRideSnapshot(supabase, ride, "dashboard/rider");

  const body: RiderDetails = {
    orderId,
    hasRider: true,
    rideState: ride.state,
    leg: riderLegForState(ride.state),
    riderName: snap.driverName,
    riderPhone: snap.driverPhone,
    vehicleCategory: ride.vehicle_category,
    etaSeconds: snap.etaSeconds,
    etaAsOf: new Date().toISOString(),
    pickupAddress: ride.pickup_address_sent ?? null,
    dropoffAddress: ride.dropoff_address_sent ?? deliveryAddress ?? null,
    driverAssignedAt: ride.driver_assigned_at,
    pickedUpAt: ride.picked_up_at,
    trackingUrl: snap.trackingUrl,
    attempt: ride.attempt,
  };

  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
