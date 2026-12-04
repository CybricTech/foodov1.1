import * as React from "react";
import { cn } from "./cn";

/**
 * The five order states every Foodo surface shows (web, merchant app, rider).
 * The database has finer states; map them with `orderPillStatus()` so a
 * merchant sees the same five words everywhere.
 */
export type PillStatus = "new" | "preparing" | "out_for_delivery" | "delivered" | "cancelled";

const META: Record<PillStatus, { label: string; tone: string; dot: string }> = {
  new: { label: "New", tone: "bg-saffron-100 text-saffron-700 ring-saffron-200", dot: "bg-saffron-500" },
  preparing: { label: "Preparing", tone: "bg-leaf-50 text-leaf-700 ring-leaf-200", dot: "bg-leaf-500" },
  out_for_delivery: {
    label: "Out for delivery",
    tone: "bg-info-50 text-info-700 ring-info-200",
    dot: "bg-info-500",
  },
  delivered: { label: "Delivered", tone: "bg-ink-50 text-ink-600 ring-ink-200", dot: "bg-ink-400" },
  cancelled: { label: "Cancelled", tone: "bg-pepper-50 text-pepper-600 ring-pepper-200", dot: "bg-pepper-500" },
};

/** Every value of ORDER_STATUSES in @foodo/utils. */
const FROM_DB: Record<string, PillStatus> = {
  pending: "new",
  confirmed: "preparing",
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
        "inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold ring-1 ring-inset",
        m.tone,
        className,
      )}
    >
      <span className="relative flex size-1.5">
        {status === "new" && (
          <span className={cn("absolute inline-flex size-full animate-ping rounded-full opacity-70", m.dot)} />
        )}
        <span className={cn("relative inline-flex size-1.5 rounded-full", m.dot)} />
      </span>
      {label ?? m.label}
    </span>
  );
}
