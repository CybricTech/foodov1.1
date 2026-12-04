import * as React from "react";
import { cn } from "./cn";

/**
 * The five order states every Foodo surface shows (web, merchant app, rider).
 * The database has finer states; map them with `orderPillStatus()` so a
 * merchant sees the same five words everywhere.
 */
export type PillStatus = "new" | "preparing" | "out_for_delivery" | "delivered" | "cancelled";

// Brand book p.11: New is Saffron 100 with Ink, Preparing is Info, Out for
// delivery is Leaf 100, Delivered is solid Leaf, Cancelled is Pepper. Flat
// fills, no outlines.
const META: Record<PillStatus, { label: string; tone: string; dot: string }> = {
  new: { label: "New", tone: "bg-saffron-100 text-ink-900", dot: "bg-ink-900" },
  preparing: { label: "Preparing", tone: "bg-info-100 text-info-600", dot: "bg-info-600" },
  out_for_delivery: { label: "Out for delivery", tone: "bg-leaf-100 text-ink-900", dot: "bg-ink-900" },
  delivered: { label: "Delivered", tone: "bg-brand text-on-brand", dot: "bg-on-brand" },
  cancelled: { label: "Cancelled", tone: "bg-pepper-100 text-pepper-600", dot: "bg-pepper-600" },
};

/** Every value of ORDER_STATUSES in @foodo/utils. */
const FROM_DB: Record<string, PillStatus> = {
  pending: "new",
  // Paid and waiting for the kitchen to start: still New to the merchant.
  confirmed: "new",
  preparing: "preparing",
  ready_for_pickup: "preparing",
  assigned_to_rider: "out_for_delivery",
  in_transit: "out_for_delivery",
  delivered: "delivered",
  cancelled: "cancelled",
};

/** Database order status → one of the five pills. Unknown values read as New. */
export function orderPillStatus(dbStatus: string): PillStatus {
  return FROM_DB[dbStatus] ?? "new";
}

export function StatusPill({
  status,
  label,
  className,
}: {
  status: PillStatus;
  /** Override the label (e.g. "Ready" for pickup orders). Keep it short. */
  label?: string;
  className?: string;
}) {
  const m = META[status];
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold",
        m.tone,
        className,
      )}
    >
      <span className="relative flex size-1.5">
        {status === "new" && (
          // The ping: a new order is the one thing on screen that's waiting.
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-saffron-500 opacity-80" />
        )}
        <span className={cn("relative inline-flex size-1.5 rounded-full", m.dot)} />
      </span>
      {label ?? m.label}
    </span>
  );
}
