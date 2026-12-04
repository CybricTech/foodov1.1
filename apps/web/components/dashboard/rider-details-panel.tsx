"use client";

import { useEffect, useState } from "react";
import { Bike, Clock, ExternalLink, MapPin, Phone, Store, User } from "lucide-react";
import { cn } from "@foodo/ui";
import {
  RIDER_LEG_LABELS,
  dispatchStateShowsRider,
  formatEtaMinutes,
  remainingEtaSeconds,
  type RiderDetails,
} from "@/lib/delivery/rider-details";

/** How often the panel re-asks the server. The server throttles Bolt itself. */
const REFRESH_MS = 60_000;
/** How often the on-screen countdown re-renders between refreshes. */
const TICK_MS = 15_000;

/**
 * Rider name, phone, logistics and ETA for a Kitchyn (Bolt) rider who has
 * accepted an order. Renders nothing until a driver has accepted —
 * orders.dispatch_state (live over Realtime) decides when to start looking,
 * so the board makes no request for orders without a rider.
 *
 * Used on both the owner order queue and the frontline (staff) board.
 */
export function RiderDetailsPanel({
  orderId,
  dispatchState,
  compact = false,
  preview,
}: {
  orderId: string;
  dispatchState: string | null | undefined;
  compact?: boolean;
  /** Render these details without fetching (the /design reference page). */
  preview?: RiderDetails;
}) {
  const enabled = !preview && dispatchStateShowsRider(dispatchState);
  const [fetched, setDetails] = useState<RiderDetails | null>(null);
  const details = preview ?? fetched;
  const [failed, setFailed] = useState(false);
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setDetails(null);
      return;
    }
    let cancelled = false;

    async function load() {
      try {
        const res = await fetch(`/api/dashboard/orders/rider?orderId=${encodeURIComponent(orderId)}`, {
          cache: "no-store",
        });
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as RiderDetails;
        if (!cancelled) {
          setDetails(body);
          setFailed(false);
        }
      } catch {
        // Keep the last good reading on screen; only flag when there is none.
        if (!cancelled) setFailed(true);
      }
    }

    load();
    const refresh = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, REFRESH_MS);
    const tick = setInterval(() => setTick((t) => t + 1), TICK_MS);
    return () => {
      cancelled = true;
      clearInterval(refresh);
      clearInterval(tick);
    };
    // dispatchState is a dependency so a pickup (driver_assigned → picked_up)
    // re-fetches straight away and the ETA switches to the customer leg.
  }, [enabled, orderId, dispatchState]);

  if (!enabled && !preview) return null;

  if (!details) {
    return (
      <div className={cn("rounded-xl border border-leaf-100 bg-leaf-50/60 px-3 py-2.5", compact && "py-2")}>
        <p className="text-[11px] text-leaf-600">
          {failed ? "Couldn't load rider details. Retrying…" : "Loading rider details…"}
        </p>
      </div>
    );
  }

  if (!details.hasRider) return null;

  const eta = formatEtaMinutes(remainingEtaSeconds(details.etaSeconds, details.etaAsOf));
  const etaTarget =
    details.leg === "to_customer" ? "to the customer" : details.leg === "to_store" ? "to your store" : null;

  return (
    <div className="rounded-xl border border-leaf-100 bg-leaf-50/60 px-3 py-2.5 space-y-2">
      {/* Status + ETA */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {/* Live: the stage and ETA refresh by themselves while this is open. */}
          <span className="relative flex size-2 flex-shrink-0" aria-hidden>
            <span className="absolute inline-flex size-full rounded-full bg-leaf-500 opacity-60 animate-ping" />
            <span className="relative inline-flex size-2 rounded-full bg-leaf-500" />
          </span>
          <Bike size={14} className="text-leaf-600 flex-shrink-0" />
          <p className="text-xs font-bold text-leaf-700 leading-tight">{RIDER_LEG_LABELS[details.leg]}</p>
        </div>
        {details.leg === "at_store" ? (
          <span className="flex-shrink-0 text-[11px] font-semibold text-success-700 bg-success-50 border border-success-100 rounded-full px-2 py-0.5">
            Here now
          </span>
        ) : eta ? (
          <span
            className="flex-shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold text-leaf-700 bg-surface border border-leaf-200 rounded-full px-2 py-0.5 tabular-nums"
            title={etaTarget ? `Estimated time ${etaTarget}` : undefined}
          >
            <Clock size={11} />
            {eta === "under a minute" ? "< 1 min" : eta} away
          </span>
        ) : null}
      </div>

      {/* Rider identity + call */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <User size={12} className="text-ink-400 flex-shrink-0" />
          <span className="text-xs font-semibold text-ink-900 truncate">
            {details.riderName ?? "Rider name not shared yet"}
          </span>
          {details.vehicleCategory && details.vehicleCategory !== "other" && (
            <span className="text-[10px] text-ink-400 capitalize">· {details.vehicleCategory}</span>
          )}
        </div>
        {details.riderPhone && (
          <a
            href={`tel:${details.riderPhone}`}
            className="flex-shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold text-white bg-brand hover:bg-brand-hover rounded-lg px-2.5 py-1 transition-colors"
          >
            <Phone size={11} />
            {details.riderPhone}
          </a>
        )}
      </div>

      {/* Logistics */}
      {!compact && (details.pickupAddress || details.dropoffAddress) && (
        <div className="space-y-1">
          {details.pickupAddress && (
            <div className="flex items-start gap-1.5 text-[11px] text-ink-500">
              <Store size={11} className="flex-shrink-0 mt-0.5" />
              <span className="leading-snug">
                <span className="text-ink-400">Pickup:</span> {details.pickupAddress}
              </span>
            </div>
          )}
          {details.dropoffAddress && (
            <div className="flex items-start gap-1.5 text-[11px] text-ink-500">
              <MapPin size={11} className="flex-shrink-0 mt-0.5" />
              <span className="leading-snug">
                <span className="text-ink-400">Drop-off:</span> {details.dropoffAddress}
              </span>
            </div>
          )}
        </div>
      )}

      {details.trackingUrl && (
        <a
          href={details.trackingUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-surface text-xs font-semibold text-leaf-700 ring-1 ring-inset ring-leaf-200 transition-colors hover:bg-leaf-50"
        >
          <MapPin size={13} />
          Watch live on Bolt
          <ExternalLink size={11} className="opacity-70" />
        </a>
      )}

      {(details.pickedUpAt || details.driverAssignedAt) && (
        <p className="text-[10px] text-ink-400">
          {details.pickedUpAt
            ? `Picked up ${formatClock(details.pickedUpAt)}`
            : `Accepted ${formatClock(details.driverAssignedAt as string)}`}
        </p>
      )}
    </div>
  );
}

function formatClock(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-NG", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Africa/Lagos",
  });
}
