"use client";

import { useEffect, useState } from "react";
import {
  isWithinOpeningHours,
  nextOpenLabel,
  normalizeSchedulingSettings,
  type OpeningHours,
} from "@foodo/utils";
import { useRestaurant } from "./restaurant-context";

export interface StoreStatus {
  /** The merchant switched "Accept orders" off. Nothing can be ordered. */
  hardClosed: boolean;
  /** Outside opening hours right now. */
  scheduleClosed: boolean;
  /** Outside hours, but pre-orders are on, so checkout books a time instead. */
  canOrderAhead: boolean;
  /** e.g. "Opens tomorrow at 9:00 AM" — null when unknown. */
  nextOpen: string | null;
  /** The merchant's own note for a manual closure, if they wrote one. */
  closureMessage: string | null;
}

/**
 * Whether the store is taking orders right now, re-checked every minute.
 * Replaces the old blocking "We're closed" pop-up (4 Dec 2026): customers can
 * always browse; the store page says it once, quietly, and the cart and
 * checkout buttons say what's possible.
 */
export function useStoreStatus(): StoreStatus {
  const { restaurant } = useRestaurant();
  const extended = restaurant as unknown as {
    opening_hours?: OpeningHours | null;
    closure_message?: string | null;
    scheduling_settings?: unknown;
  };
  const hours = extended.opening_hours;
  const hardClosed = !restaurant.accepts_orders;
  // Pre-ordering only covers schedule-based closures; a manual "Accept
  // orders" OFF can't promise a slot (checkout enforces the same rule).
  const preOrders =
    normalizeSchedulingSettings(extended.scheduling_settings).enabled && !hardClosed;

  const [scheduleClosed, setScheduleClosed] = useState(false);
  const [nextOpen, setNextOpen] = useState<string | null>(null);

  useEffect(() => {
    function check() {
      const hasHours = !!hours && Object.keys(hours).length > 0;
      const closedNow = hasHours && !isWithinOpeningHours(hours);
      setScheduleClosed(!hardClosed && closedNow);
      setNextOpen(hardClosed || closedNow ? nextOpenLabel(hours) : null);
    }
    check();
    const id = setInterval(check, 60_000);
    return () => clearInterval(id);
  }, [hardClosed, hours]);

  return {
    hardClosed,
    scheduleClosed,
    canOrderAhead: scheduleClosed && preOrders,
    nextOpen,
    closureMessage: extended.closure_message?.trim() || null,
  };
}

/** One line under the store name. Renders nothing while the store is open. */
export function StoreStatusLine() {
  const { hardClosed, scheduleClosed, canOrderAhead, nextOpen, closureMessage } = useStoreStatus();
  if (!hardClosed && !scheduleClosed) return null;

  const detail = hardClosed
    ? closureMessage ?? nextOpen ?? "Not taking orders right now"
    : canOrderAhead
      ? `${nextOpen ? `${nextOpen}. ` : ""}You can order ahead.`
      : nextOpen ?? "Not taking orders right now";

  return (
    <p role="status" className="mt-3 flex items-start gap-2 text-[13px] leading-snug text-ink-600">
      <span className="mt-[5px] size-2 flex-shrink-0 rounded-full bg-pepper-500" aria-hidden />
      <span>
        <span className="font-semibold text-ink-900">Closed</span>
        <span className="text-ink-500"> · {detail}</span>
      </span>
    </p>
  );
}
