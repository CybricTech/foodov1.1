import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getRideDetails, type BoltEnvironment } from "@/lib/bolt";
import { latestTimestamp, remainingEtaSeconds } from "@/lib/delivery/rider-details";

/**
 * The latest Bolt ride on an order, with a fresh-enough ETA and tracking link.
 *
 * Shared by the merchant rider panel (/api/dashboard/orders/rider) and the
 * customer tracking page (/api/orders/[order_id]/track), so both read the same
 * snapshot and Bolt is asked at most once a minute per ride however many
 * merchant screens and customer tabs are open: the throttle is the ride's
 * eta_updated_at, stored on the row.
 *
 * A state change seen here is NOT applied: the webhook and the reconcile cron
 * own the state machine and the re-book path.
 */
export const RIDE_REFRESH_SECONDS = 60;

export interface RideRow {
  id: string;
  attempt: number;
  bolt_ride_id: number | null;
  state: string;
  environment: string;
  driver_name: string | null;
  driver_phone: string | null;
  vehicle_category: string | null;
  eta_seconds: number | null;
  /** Absent until migration 20261031120000 is applied. */
  eta_updated_at?: string | null;
  updated_at: string;
  driver_assigned_at: string | null;
  picked_up_at: string | null;
  tracking_url: string | null;
  pickup_address_sent?: string | null;
  dropoff_address_sent?: string | null;
}

export interface RideSnapshot {
  driverName: string | null;
  driverPhone: string | null;
  trackingUrl: string | null;
  /** Seconds remaining on the current leg, as of now. */
  etaSeconds: number | null;
}

/** Latest ride attempt for an order, or null. */
export async function loadLatestRide(supabase: SupabaseClient, orderId: string): Promise<RideRow | null> {
  // select("*") so this keeps working before eta_updated_at exists: a named
  // missing column would fail the whole query.
  const { data } = await supabase
    .from("bolt_rides")
    .select("*")
    .eq("order_id", orderId)
    .order("attempt", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as RideRow | null) ?? null;
}

/**
 * The ride's driver, tracking link and remaining ETA, asking Bolt once when the
 * stored reading is older than RIDE_REFRESH_SECONDS. Bolt being slow or down
 * never fails the caller: it falls back to the stored snapshot, counted down
 * from when it was taken.
 */
export async function refreshRideSnapshot(
  supabase: SupabaseClient,
  ride: RideRow,
  logTag: string,
): Promise<RideSnapshot> {
  let driverName = ride.driver_name;
  let driverPhone = ride.driver_phone;
  let trackingUrl = ride.tracking_url;
  let etaSeconds = ride.eta_seconds;
  let etaAsOf = latestTimestamp(ride.eta_updated_at, ride.updated_at);

  const ageSeconds = etaAsOf ? (Date.now() - new Date(etaAsOf).getTime()) / 1000 : Infinity;

  if (ride.bolt_ride_id && ageSeconds >= RIDE_REFRESH_SECONDS) {
    const env: BoltEnvironment = ride.environment === "production" ? "production" : "sandbox";
    try {
      const details = await getRideDetails(env, ride.bolt_ride_id);
      // Before pickup the ETA that matters is to the store, after it to the customer.
      const freshEta =
        details.state === "DRIVING_WITH_CLIENT" ? details.eta_to_destination : details.eta_to_client;

      // Only trust the reading if Bolt still agrees on the leg. If the state
      // moved, the webhook / cron will apply it; an ETA for a leg we haven't
      // recorded yet would be labelled wrongly.
      if (details.state === ride.state && typeof freshEta === "number") {
        const now = new Date().toISOString();
        etaSeconds = freshEta;
        etaAsOf = now;
        if (details.vehicle?.driver_name) driverName = details.vehicle.driver_name;
        if (details.vehicle?.driver_phone) driverPhone = details.vehicle.driver_phone;
        if (details.tracking_url) trackingUrl = details.tracking_url;

        const { error } = await supabase
          .from("bolt_rides")
          .update({
            eta_seconds: freshEta,
            eta_updated_at: now,
            driver_name: driverName,
            driver_phone: driverPhone,
            tracking_url: trackingUrl,
          })
          .eq("id", ride.id)
          // Never overwrite a ride the webhook moved on while we were asking.
          .eq("state", ride.state);

        if (error) {
          // Most likely the eta_updated_at migration isn't applied yet. The
          // fresh reading is still returned; it just isn't cached.
          console.warn(`[${logTag}] ride cache write failed ride=${ride.id}: ${error.message}`);
        }
      }
    } catch (err) {
      console.warn(
        `[${logTag}] ride refresh failed ride=${ride.bolt_ride_id}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  return {
    driverName,
    driverPhone,
    trackingUrl,
    etaSeconds: remainingEtaSeconds(etaSeconds, etaAsOf),
  };
}
