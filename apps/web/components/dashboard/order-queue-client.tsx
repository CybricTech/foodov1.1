"use client";

import Link from "next/link";

import { useEffect, useMemo, useRef, useState } from "react";
import { createBrowserClient } from "@/lib/supabase/client";
import {
  formatKobo,
  formatPhoneDisplay,
  getOrderQueueBucket,
  formatLagosSlotLabel,
  isPlatformRiderEngaged,
  laneForPolicy,
  policyShowsDispatchPicker,
  type DispatchPolicy,
  type OpeningHours,
  type SchedulingSettings,
} from "@foodo/utils";
import { cn, StatusPill, orderPillStatus } from "@foodo/ui";
import { RiderDetailsPanel } from "@/components/dashboard/rider-details-panel";
import {
  Inbox,
  Bike,
  Store,
  StickyNote,
  ChevronDown,
  ChevronUp,
  ReceiptText,
  Phone,
  Clock,
  Radio,
  UserCheck,
  CalendarClock,
  Zap,
  Users,
  Plus,
  Link2,
} from "lucide-react";
import type { Database } from "@foodo/database";
import { ScheduleSlotPicker } from "@/components/storefront/schedule-slot-picker";

type OptionChoice = {
  choiceId: string;
  choiceName: string;
  priceModifierKobo: number;
  quantity?: number;
};

type OptionSnapshot = {
  optionId: string;
  optionName: string;
  choices: OptionChoice[];
};

type OrderRow = Database["public"]["Tables"]["orders"]["Row"] & {
  subtotal_kobo: number;
  delivery_fee_kobo: number;
  vat_kobo: number;
  service_fee_kobo: number;
  discount_kobo: number;
  discount_code: string | null;
  total_kobo: number;
  // Scheduled orders (087) — explicit here until types are regenerated.
  scheduled_for: string | null;
  activated_at: string | null;
  order_items: Array<{
    id: string;
    item_name: string;
    quantity: number;
    line_total_kobo: number;
    selected_options: OptionSnapshot[] | null;
    /** Customer's per-item note ("no coconut") — may carry an allergy. */
    special_request: string | null;
    // Embedded from menu_items so the confirm dialog can default the ETA to the
    // longest item prep time. Null when the menu item was since deleted.
    menu_items?: { prep_time_minutes: number | null } | null;
  }>;
};

/**
 * What the merchant is told about the Foodo rider, keyed on the order's
 * rider-side state (migration 101). Shown alongside their own cooking actions,
 * not instead of them.
 */
const RIDER_PROGRESS_LABELS: Record<string, string> = {
  requested: "Getting you a rider",
  booked: "Finding your rider",
  driver_assigned: "Your rider is on the way",
  picked_up: "Your rider has the order",
  delivered: "Delivered",
  failed: "No rider yet. We're on it.",
};

/** Platform fallback when no item carries a prep time (matches the checkout webhook). */
const DEFAULT_PREP_MINUTES = 20;

/** The order's default estimated-ready time: the longest prep time of its items. */
function defaultPrepMinutes(order: OrderRow): number {
  const times = order.order_items
    .map((i) => i.menu_items?.prep_time_minutes)
    .filter((p): p is number => typeof p === "number" && p > 0);
  return times.length > 0 ? Math.max(...times) : DEFAULT_PREP_MINUTES;
}

type Tab = "scheduled" | "new" | "in_progress" | "completed";

interface OrderQueueClientProps {
  restaurantId: string;
  initialOrders: OrderRow[];
  /** Server-side exact count of delivered orders for this restaurant. Used as
   *  the base for the "Completed" badge so it isn't capped by the row limit. */
  initialCompletedTotal: number;
  /** Normalized restaurant scheduling config — drives the Scheduled tab +
   *  reschedule picker. */
  schedulingSettings: SchedulingSettings;
  openingHours: OpeningHours | null;
  /**
   * How this merchant's deliveries are handled (migration 101). Decides whether
   * the "who delivers this?" picker appears at all:
   *   platform  never — a Foodo rider is requested automatically before the
   *             food is ready, so there is nothing to ask
   *   in_house  never — their own rider always takes it
   *   hybrid    always — they choose per order
   */
  dispatchPolicy: DispatchPolicy;
}

function formatTimeAgo(dateStr: string | null): string {
  if (!dateStr) return "";
  const diff = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return new Date(dateStr).toLocaleDateString("en-NG", { day: "numeric", month: "short" });
}

/** "in 2h 15m" / "in 12m" / "now" — countdown to a scheduled slot. */
function formatUntil(dateStr: string): string {
  const diffMin = Math.round((new Date(dateStr).getTime() - Date.now()) / 60_000);
  if (diffMin <= 0) return "now";
  if (diffMin < 60) return `in ${diffMin}m`;
  const days = Math.floor(diffMin / 1440);
  if (days >= 1) return `in ${days}d ${Math.floor((diffMin % 1440) / 60)}h`;
  return `in ${Math.floor(diffMin / 60)}h ${diffMin % 60}m`;
}

export function OrderQueueClient({
  restaurantId,
  initialOrders,
  initialCompletedTotal,
  schedulingSettings,
  openingHours,
  dispatchPolicy,
}: OrderQueueClientProps) {
  const [orders, setOrders] = useState<OrderRow[]>(initialOrders);
  // Refresh scheduled-slot countdowns every 30s.
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  // Track which delivered orders were already counted in initialCompletedTotal
  // so live transitions to "delivered" can be added on top without double-counting.
  const initialDeliveredIds = useMemo(
    () => new Set(initialOrders.filter((o) => o.status === "delivered").map((o) => o.id)),
    [initialOrders]
  );
  const [activeTab, setActiveTab] = useState<Tab>("new");
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const audioRef = useRef<AudioContext | null>(null);
  // Live snapshot for the realtime UPDATE handler (bound once) so it can
  // detect bucket transitions — e.g. a scheduled order activating into "new".
  const ordersRef = useRef<OrderRow[]>(initialOrders);
  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);
  const supabase = createBrowserClient();

  // Real-time subscription
  useEffect(() => {
    const channel = supabase
      .channel(`orders-${restaurantId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "orders",
          filter: `restaurant_id=eq.${restaurantId}`,
        },
        async (payload) => {
          if (payload.eventType === "INSERT") {
            const { data } = await supabase
              .from("orders")
              .select(`*, order_items (id, item_name, quantity, line_total_kobo, selected_options, special_request, menu_items (prep_time_minutes))`)
              .eq("id", (payload.new as OrderRow).id)
              .single();
            if (data) {
              const incoming = data as unknown as OrderRow;
              setOrders((prev) =>
                prev.some((o) => o.id === incoming.id) ? prev : [incoming, ...prev]
              );
              playNewOrderSound();
              // A pre-order booking lands in Scheduled, not New — don't hijack
              // the live queue for something due hours from now.
              setActiveTab(
                getOrderQueueBucket(incoming) === "scheduled" ? "scheduled" : "new"
              );
            }
          } else if (payload.eventType === "UPDATE") {
            const updated = payload.new as Partial<OrderRow> & { id: string };
            // Activation moment (cron or pull-forward on another device):
            // scheduled → new must FEEL like a new order — chime + jump —
            // or it silently slides between tabs and gets missed.
            const prevRow = ordersRef.current.find((o) => o.id === updated.id);
            if (
              prevRow &&
              getOrderQueueBucket(prevRow) === "scheduled" &&
              getOrderQueueBucket({ ...prevRow, ...updated }) === "new"
            ) {
              playNewOrderSound();
              setActiveTab("new");
            }
            setOrders((prev) =>
              prev.map((o) => (o.id === updated.id ? { ...o, ...updated } : o))
            );
          }
        }
      )
      .subscribe();

    return () => { channel.unsubscribe(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restaurantId]);

  function playNewOrderSound() {
    try {
      const ctx =
        audioRef.current ??
        new (window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      audioRef.current = ctx;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.setValueAtTime(1100, ctx.currentTime + 0.1);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.2);
      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.5);
    } catch {
      // Audio permission not granted — silently fail
    }
  }

  async function updateStatus(
    orderId: string,
    newStatus: string,
    estimatedReadyMinutes?: number
  ) {
    setActionLoading(orderId);
    setActionError(null);
    const previous = orders.find((x) => x.id === orderId)?.status;
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: newStatus as OrderRow["status"] } : o))
    );
    try {
      const res = await fetch("/api/dashboard/orders/update-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId,
          status: newStatus,
          ...(estimatedReadyMinutes != null ? { estimatedReadyMinutes } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error((data as { error?: string }).error || "Failed to update status");
      }
      // Mark Ready at a platform merchant requests a rider inside that same
      // call, so the response carries the resulting rider track. Applying it
      // here is what turns the button into the "Foodo rider handling" pill
      // immediately, rather than leaving it to a Realtime event that may be
      // seconds away — or, on a flaky kitchen tablet, never arrive.
      const dispatch = (data as { dispatch?: Partial<OrderRow> }).dispatch;
      if (dispatch) {
        setOrders((prev) =>
          prev.map((o) => (o.id === orderId ? { ...o, ...dispatch } : o))
        );
      }
    } catch (err) {
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, status: previous ?? o.status } : o))
      );
      setActionError(
        err instanceof Error ? err.message : "Failed to update order status. Please try again."
      );
    }
    setActionLoading(null);
  }

  async function cancelOrder(orderId: string, reason: string) {
    setActionLoading(orderId);
    setActionError(null);
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: "cancelled" as OrderRow["status"] } : o))
    );
    const { error } = await supabase
      .from("orders")
      .update({ status: "cancelled", cancellation_reason: reason })
      .eq("id", orderId);
    if (error) {
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? { ...o, status: orders.find((x) => x.id === orderId)?.status ?? o.status }
            : o
        )
      );
      setActionError("Failed to cancel order. Please try again.");
    }
    setActionLoading(null);
  }

  async function dispatchOrder(orderId: string, dispatchType: "platform_rider" | "own_rider") {
    setActionLoading(orderId);
    setActionError(null);

    // Snapshot every field this function touches, so a failure restores the row
    // exactly. The previous version rolled back `status` alone — and read it out
    // of the `orders` closure, which is the pre-optimistic-update array only by
    // luck of render timing.
    const before = orders.find((x) => x.id === orderId);
    const rollback = (o: OrderRow): OrderRow =>
      before
        ? {
            ...o,
            status: before.status,
            dispatch_type: before.dispatch_type,
            dispatch_state: before.dispatch_state,
            rider_requested_at: before.rider_requested_at,
          }
        : o;

    // The platform lane no longer moves orders.status — the rider is tracked
    // separately (migration 101), and the food stays "ready" until a rider
    // actually collects it. Only the in-house lane is a real status change.
    //
    // dispatch_type and rider_requested_at are set here too, not just
    // dispatch_state: together they are what makes platformRiderHandling true,
    // which is what swaps the picker for the "Foodo rider handling" pill.
    // Setting dispatch_state alone left the merchant staring at the same two
    // buttons after a successful dispatch.
    const isPlatform = dispatchType === "platform_rider";
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              ...(isPlatform
                ? {
                    dispatch_type: dispatchType,
                    dispatch_state: "requested",
                    rider_requested_at: new Date().toISOString(),
                  }
                : {
                    status: "in_transit" as OrderRow["status"],
                    dispatch_type: dispatchType,
                    dispatch_state: "not_required",
                  }),
            }
          : o
      )
    );

    try {
      const res = await fetch("/api/dashboard/orders/dispatch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_id: orderId, dispatch_type: dispatchType }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setOrders((prev) => prev.map((o) => (o.id === orderId ? rollback(o) : o)));
        setActionError((data as { error?: string }).error ?? "Failed to dispatch order.");
      } else if ((data as { dispatch?: Partial<OrderRow> }).dispatch) {
        // Replace the optimistic guess with what the server actually wrote.
        const dispatch = (data as { dispatch: Partial<OrderRow> }).dispatch;
        setOrders((prev) =>
          prev.map((o) => (o.id === orderId ? { ...o, ...dispatch } : o))
        );
      }
    } catch {
      setOrders((prev) => prev.map((o) => (o.id === orderId ? rollback(o) : o)));
      setActionError("Network error");
    }
    setActionLoading(null);
  }

  // ── Scheduled-order actions ────────────────────────────────────────────────

  async function activateNow(orderId: string) {
    setActionLoading(orderId);
    setActionError(null);
    const previous = orders.find((x) => x.id === orderId)?.activated_at ?? null;
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId ? { ...o, activated_at: new Date().toISOString() } : o
      )
    );
    try {
      const res = await fetch("/api/dashboard/orders/activate-now", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error || "Failed to start the order");
      }
      // The order is live now — take the merchant to it.
      setActiveTab("new");
    } catch (err) {
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, activated_at: previous } : o))
      );
      setActionError(err instanceof Error ? err.message : "Failed to start the order.");
    }
    setActionLoading(null);
  }

  async function rescheduleOrder(orderId: string, newSlotIso: string) {
    setActionLoading(orderId);
    setActionError(null);
    const previous = orders.find((x) => x.id === orderId)?.scheduled_for ?? null;
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, scheduled_for: newSlotIso } : o))
    );
    try {
      const res = await fetch("/api/dashboard/orders/reschedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, scheduledFor: newSlotIso }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error || "Failed to reschedule");
      }
    } catch (err) {
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, scheduled_for: previous } : o))
      );
      setActionError(err instanceof Error ? err.message : "Failed to reschedule.");
    }
    setActionLoading(null);
  }

  async function declineScheduled(orderId: string, reason: string) {
    setActionLoading(orderId);
    setActionError(null);
    const previous = orders.find((x) => x.id === orderId)?.status;
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId ? { ...o, status: "cancelled" as OrderRow["status"] } : o
      )
    );
    try {
      const res = await fetch("/api/dashboard/orders/decline-scheduled", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, reason }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error || "Failed to decline");
      }
    } catch (err) {
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId ? { ...o, status: (previous ?? o.status) as OrderRow["status"] } : o
        )
      );
      setActionError(err instanceof Error ? err.message : "Failed to decline the order.");
    }
    setActionLoading(null);
  }

  const filteredOrders = orders
    .filter((o) => getOrderQueueBucket(o) === activeTab)
    // Scheduled: soonest slot first (the queue is otherwise newest-created first).
    .sort((a, b) =>
      activeTab === "scheduled"
        ? new Date(a.scheduled_for ?? 0).getTime() - new Date(b.scheduled_for ?? 0).getTime()
        : 0
    );

  // Soft per-slot capacity: how many pending pre-orders share each exact slot.
  const slotCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const o of orders) {
      if (o.scheduled_for && getOrderQueueBucket(o) === "scheduled") {
        counts.set(o.scheduled_for, (counts.get(o.scheduled_for) ?? 0) + 1);
      }
    }
    return counts;
  }, [orders]);

  // Group completed orders by calendar date for the date-divider UI
  const completedByDate = useMemo(() => {
    if (activeTab !== "completed") return null;
    const groups: { label: string; orders: typeof filteredOrders }[] = [];
    const seen = new Map<string, number>();
    const nowDate = new Date();
    const todayKey = nowDate.toDateString();
    const yesterdayKey = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() - 1).toDateString();
    for (const o of filteredOrders) {
      const d = new Date(o.created_at);
      const key = d.toDateString();
      let label: string;
      if (key === todayKey) {
        label = "Today";
      } else if (key === yesterdayKey) {
        label = "Yesterday";
      } else {
        label = d.toLocaleDateString("en-NG", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
      }
      if (!seen.has(key)) {
        seen.set(key, groups.length);
        groups.push({ label, orders: [] });
      }
      groups[seen.get(key)!].orders.push(o);
    }
    return groups;
  }, [activeTab, filteredOrders]);

  // Completed badge = server-side total + any orders that became delivered live
  // (i.e. weren't already counted in the initial server total).
  const liveCompletedDelta = orders.filter(
    (o) => o.status === "delivered" && !initialDeliveredIds.has(o.id)
  ).length;

  const counts = {
    scheduled: orders.filter((o) => getOrderQueueBucket(o) === "scheduled").length,
    new: orders.filter((o) => getOrderQueueBucket(o) === "new").length,
    in_progress: orders.filter((o) => getOrderQueueBucket(o) === "in_progress").length,
    completed: initialCompletedTotal + liveCompletedDelta,
  };

  // The Scheduled tab shows when pre-orders are enabled OR when bookings
  // already exist (a merchant who just paused scheduling must still see them).
  const showScheduledTab = schedulingSettings.enabled || counts.scheduled > 0;

  const today = new Date().toLocaleDateString("en-NG", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <div className="min-h-screen bg-canvas">
      {/* ── Page header ─────────────────────────────────────────────────── */}
      {/* No bottom border: the header and the tab strip are one white block,
          and the tabs' own border closes it. */}
      <div className="bg-surface px-4 md:px-6 pt-5 pb-4">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h1 className="font-display text-[28px] font-bold leading-[34px] tracking-[-0.02em] text-ink-900">Orders</h1>
              {counts.new > 0 && (
                <span className="flex items-center gap-1.5 rounded-full bg-saffron-100 px-2.5 py-0.5 text-xs font-semibold text-saffron-700 ring-1 ring-inset ring-saffron-200">
                  <span className="relative flex size-1.5">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-saffron-500 opacity-70" />
                    <span className="relative inline-flex size-1.5 rounded-full bg-saffron-500" />
                  </span>
                  {counts.new} new
                </span>
              )}
            </div>
            {/* Date and counts read as context under the heading rather than
                competing with the actions for the right edge. */}
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-400">
              <span className="inline-flex items-center gap-1">
                <Clock size={12} />
                {today}
              </span>
              {counts.scheduled > 0 && (
                <>
                  <span className="w-px h-3 bg-ink-200" />
                  <span className="inline-flex items-center gap-1">
                    <CalendarClock size={12} />
                    {counts.scheduled} scheduled
                  </span>
                </>
              )}
              <span className="w-px h-3 bg-ink-200" />
              <span>{counts.new + counts.in_progress} active</span>
              <span className="w-px h-3 bg-ink-200" />
              <span>{counts.completed} done today</span>
            </div>
          </div>

          {/* Turning an enquiry into a prepared order is the action; tracking
              what has not been paid yet is the quieter companion to it. */}
          <div className="flex items-center gap-2">
            <Link
              href="/dashboard/payment-links"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-ink-200 bg-surface px-3 text-sm font-semibold text-ink-700 hover:bg-ink-50 transition-colors duration-150"
            >
              <Link2 size={14} />
              Payment links
            </Link>
            <Link
              href="/dashboard/payment-links?new=1"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-sm font-semibold text-white hover:opacity-90 transition-opacity duration-150"
            >
              <Plus size={16} />
              Create order
            </Link>
          </div>
        </div>
      </div>

      {/* ── Tabs ─────────────────────────────────────────────────────────── */}
      <div className="bg-surface border-b border-ink-100 px-4 md:px-6">
        {/* Spacing comes from the gap, not per-tab padding, so the first tab
            starts on the same left edge as the heading and the list below.
            Scrolls within the page padding so a narrow screen never pushes the
            whole page sideways. */}
        <div className="flex gap-6 overflow-x-auto scrollbar-hide">
          {(
            [
              ...(showScheduledTab
                ? [{ key: "scheduled" as Tab, label: "Scheduled" }]
                : []),
              { key: "new", label: "New" },
              { key: "in_progress", label: "In progress" },
              { key: "completed", label: "Done" },
            ] as { key: Tab; label: string }[]
          ).map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setActiveTab(key)}
              className={cn(
                "flex items-center gap-2 py-3.5 text-sm font-semibold border-b-2 transition-colors duration-150 cursor-pointer whitespace-nowrap",
                activeTab === key
                  ? "border-leaf-600 text-leaf-600"
                  : "border-transparent text-ink-400 hover:text-ink-700"
              )}
            >
              {label}
              {counts[key] > 0 && (
                <span
                  className={cn(
                    "text-[11px] font-bold min-w-[20px] h-5 px-1.5 rounded-full flex items-center justify-center",
                    activeTab === key
                      ? key === "new"
                        ? "bg-accent text-on-accent"
                        : "bg-brand text-on-brand"
                      : "bg-ink-100 text-ink-500"
                  )}
                >
                  {counts[key]}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* ── Error banner ─────────────────────────────────────────────────── */}
      {actionError && (
        <div className="px-4 md:px-6 pt-4">
          <div className="rounded-xl border border-pepper-200 bg-pepper-50 px-4 py-3 text-sm text-pepper-600">
            {actionError}
          </div>
        </div>
      )}

      {/* ── Order list ───────────────────────────────────────────────────── */}
      <div className="px-4 md:px-6 py-5 max-w-[1680px]">
        {filteredOrders.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <span className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-leaf-50 text-leaf-600">
              <Inbox size={22} strokeWidth={1.75} />
            </span>
            <p className="text-[15px] font-semibold text-ink-900">
              {activeTab === "scheduled"
                ? "No scheduled orders."
                : activeTab === "new"
                ? "All caught up."
                : activeTab === "in_progress"
                ? "Nothing cooking right now."
                : "No orders done yet today."}
            </p>
            <p className="mt-1 max-w-xs text-sm text-ink-500">
              {activeTab === "new"
                ? "New orders land here the moment they're paid."
                : activeTab === "scheduled"
                ? "Orders booked ahead wait here until it's time."
                : activeTab === "in_progress"
                ? "Orders you start will show up here."
                : "Finished orders collect here through the day."}
            </p>
          </div>
        ) : completedByDate ? (
          <div className="space-y-6">
            {completedByDate.map((group) => (
              <div key={group.label}>
                <p className="mb-3 text-[13px] font-semibold text-ink-500">
                  {group.label}
                </p>
                <div className="grid items-start gap-4 lg:grid-cols-2 2xl:grid-cols-3">
                  {group.orders.map((order) => (
                    <OrderCard
                      key={order.id}
                      order={order}
                      onUpdateStatus={updateStatus}
                      onDispatch={dispatchOrder}
                      onCancel={cancelOrder}
                      onActivateNow={activateNow}
                      onReschedule={rescheduleOrder}
                      onDeclineScheduled={declineScheduled}
                      schedulingSettings={schedulingSettings}
                      openingHours={openingHours}
                      dispatchPolicy={dispatchPolicy}
                      slotCount={order.scheduled_for ? slotCounts.get(order.scheduled_for) ?? 1 : 0}
                      loading={actionLoading === order.id}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid items-start gap-4 lg:grid-cols-2 2xl:grid-cols-3">
            {filteredOrders.map((order) => (
              <OrderCard
                key={order.id}
                order={order}
                onUpdateStatus={updateStatus}
                onDispatch={dispatchOrder}
                onCancel={cancelOrder}
                onActivateNow={activateNow}
                onReschedule={rescheduleOrder}
                onDeclineScheduled={declineScheduled}
                schedulingSettings={schedulingSettings}
                openingHours={openingHours}
                dispatchPolicy={dispatchPolicy}
                slotCount={order.scheduled_for ? slotCounts.get(order.scheduled_for) ?? 1 : 0}
                loading={actionLoading === order.id}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Order Card ──────────────────────────────────────────────────────────────


function OrderCard({
  order,
  onUpdateStatus,
  onDispatch,
  onCancel,
  onActivateNow,
  onReschedule,
  onDeclineScheduled,
  schedulingSettings,
  openingHours,
  dispatchPolicy,
  slotCount,
  loading,
}: {
  order: OrderRow;
  onUpdateStatus: (id: string, status: string, estimatedReadyMinutes?: number) => void;
  onDispatch: (orderId: string, dispatchType: "platform_rider" | "own_rider") => void;
  dispatchPolicy: DispatchPolicy;
  onCancel: (id: string, reason: string) => void;
  onActivateNow: (id: string) => void;
  onReschedule: (id: string, newSlotIso: string) => void;
  onDeclineScheduled: (id: string, reason: string) => void;
  schedulingSettings: SchedulingSettings;
  openingHours: OpeningHours | null;
  /** Pending pre-orders sharing this exact slot (soft capacity indicator). */
  slotCount: number;
  loading: boolean;
}) {
  const [expanded, setExpanded] = useState(true);
  const [showCancel, setShowCancel] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  // Confirm dialog lets the merchant adjust the estimated-ready time (pre-filled
  // with the longest item prep time) before the order moves to confirmed.
  const [showConfirm, setShowConfirm] = useState(false);
  const [confirmMinutes, setConfirmMinutes] = useState<number>(20);
  // Scheduled-order panels (decline reason / reschedule slot).
  const [showDecline, setShowDecline] = useState(false);
  const [declineReason, setDeclineReason] = useState("");
  const [showReschedule, setShowReschedule] = useState(false);

  const isScheduled = getOrderQueueBucket(order) === "scheduled";
  const capacity = schedulingSettings.capacity_per_slot;

  // Once a Foodo rider has the order, completion is handled exclusively from
  // the admin riders page. The merchant sees a status pill, not an action.
  //
  // Keyed off the rider request rather than orders.status, because since
  // migration 101 the request can land while the food is still cooking. Shared
  // with the API so the button the merchant sees and the transition the server
  // accepts can never disagree — see isPlatformRiderEngaged.
  const platformRiderHandling = isPlatformRiderEngaged(order);

  const nextStatus: Record<string, string | null> = {
    pending:           "confirmed",
    confirmed:         "preparing",
    preparing:         "ready_for_pickup",
    // ready_for_pickup is handled by the delivery choice UI for delivery orders
    ready_for_pickup:  "in_transit",
    assigned_to_rider: null,
    in_transit:        "delivered",
    delivered:         null,
    cancelled:         null,
  };

  const actionLabel: Record<string, string> = {
    pending:           "Confirm order",
    confirmed:         "Start preparing",
    preparing:         "Mark as ready",
    ready_for_pickup:  "Mark as collected",   // only shown for pickup orders
    in_transit:        "Mark as delivered",
  };

  // The rider being on their way does NOT mean the merchant is finished. Under
  // time-driven requests a Foodo rider is sought up to a lead time before the
  // food is ready, so the merchant must keep Mark Ready while it cooks; only
  // once the food is out of their hands do they have nothing left to do. Taking
  // the button away at request time is precisely the lock-out migration 101
  // exists to remove.
  const platformRiderLocksActions =
    platformRiderHandling &&
    ["ready_for_pickup", "assigned_to_rider", "in_transit"].includes(order.status);

  let next = platformRiderLocksActions ? null : nextStatus[order.status];

  // The picker only exists for HYBRID merchants (migration 101). A platform
  // merchant's rider is requested automatically before the food is ready, and an
  // in-house merchant always uses their own — asking either of them "who
  // delivers this?" is a question with one answer they never chose.
  //
  // ...and only until they answer it. Without the platformRiderHandling check a
  // hybrid merchant who picked "Platform Rider" was still being asked to choose,
  // on an order whose rider was already booked and paid for.
  const needsDeliveryChoice =
    order.status === "ready_for_pickup" &&
    order.fulfillment_type === "delivery" &&
    policyShowsDispatchPicker(dispatchPolicy) &&
    !platformRiderHandling;

  /* ── The one button on a ready delivery order ───────────────────────────────
   * A cooked delivery order that no Foodo rider is on yet. Which lane that
   * single button commits it to is decided by the merchant's policy, never by
   * the button's own wording:
   *
   *   in_house  their rider is leaving with it now         → own_rider
   *   platform  the automatic request did not happen (or
   *             failed); the useful action is to go and
   *             get one, not to pretend it left            → platform_rider
   *   hybrid    they are shown the picker instead, so this
   *             is null and no primary button renders
   *
   * It routes through onDispatch, NOT onUpdateStatus. "Hand to Rider" used to
   * post status = in_transit to update-status, which moves the status and does
   * nothing else — no delivery_assignments row, no delivery-fee split committed
   * to the wallet ledger, no dispatch_type stamped, and no "on its way" SMS to
   * the customer. The order looked dispatched and settled as though nobody had
   * delivered it.
   */
  const policyLane = laneForPolicy(dispatchPolicy);
  const readyDeliveryLane: "platform_rider" | "own_rider" | null =
    order.status === "ready_for_pickup" &&
    order.fulfillment_type === "delivery" &&
    !needsDeliveryChoice &&
    !platformRiderHandling &&
    (policyLane === "platform_rider" || policyLane === "own_rider")
      ? policyLane
      : null;

  // A DELIVERY order never reaches in_transit through update-status — see above.
  // Nulling `next` here makes that structural rather than a matter of which
  // onClick a future edit happens to wire up.
  if (order.status === "ready_for_pickup" && order.fulfillment_type === "delivery") {
    next = null;
  }
  // Pickup orders are never "in transit" — collecting completes them, so
  // "Customer Collected" goes straight from ready_for_pickup to delivered.
  if (order.status === "ready_for_pickup" && order.fulfillment_type === "pickup") {
    next = "delivered";
  }

  const resolvedActionLabel =
    readyDeliveryLane === "own_rider"
      ? "Hand to your rider"
      : readyDeliveryLane === "platform_rider"
        ? "Get a Foodo rider"
        : actionLabel[order.status];

  const canCancel = ["pending", "confirmed"].includes(order.status);

  return (
    <article
      className={cn(
        "overflow-hidden rounded-2xl border border-ink-200/70 bg-surface shadow-card transition-colors duration-200",
      )}
    >
      {/* ── Card header ── */}
      <button
        onClick={() => setExpanded((e) => !e)}
        aria-expanded={expanded}
        className="w-full px-5 pt-4 pb-3.5 flex items-start justify-between gap-3 text-left cursor-pointer transition-colors duration-150 hover:bg-ink-25"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-semibold tracking-tight text-ink-900 tabular-nums">#{order.order_number}</span>
            {isScheduled ? (
              <span className="inline-flex h-6 items-center gap-1 rounded-full bg-saffron-100 px-2.5 text-xs font-semibold text-saffron-700 ring-1 ring-inset ring-saffron-200">
                <CalendarClock size={12} />
                Scheduled
              </span>
            ) : (
              <StatusBadge status={order.status} fulfillmentType={order.fulfillment_type} />
            )}
          </div>
          <p className="mt-1 truncate text-[13px] text-ink-500">
            <span className="font-medium text-ink-700">{order.customer_name}</span>
            {order.customer_phone && (
              <>
                <span className="mx-1.5 text-ink-300">·</span>
                <span className="tabular-nums">{formatPhoneDisplay(order.customer_phone)}</span>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-shrink-0 items-start gap-2">
          <div className="text-right">
            {isScheduled && order.scheduled_for ? (
              <p className="text-[13px] font-semibold text-saffron-700">
                Starts {formatUntil(order.scheduled_for)}
              </p>
            ) : (
              <p className="inline-flex items-center gap-1 text-[13px] font-medium text-ink-500 tabular-nums">
                <Clock size={12} className="text-ink-400" />
                {formatTimeAgo(order.created_at)}
              </p>
            )}
          </div>
          {expanded
            ? <ChevronUp size={16} className="mt-0.5 text-ink-400" />
            : <ChevronDown size={16} className="mt-0.5 text-ink-400" />
          }
        </div>
      </button>

      {/* ── Expanded body ── */}
      {expanded && (
        <div className="divide-y divide-ink-100 border-t border-ink-100">

          {/* Scheduled slot banner */}
          {isScheduled && order.scheduled_for && (
            <div className="px-5 py-3 bg-saffron-50">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <CalendarClock size={14} className="text-saffron-500 flex-shrink-0" />
                  <p className="text-sm font-bold text-ink-900">
                    {formatLagosSlotLabel(new Date(order.scheduled_for))}
                  </p>
                </div>
                {capacity != null && (
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full",
                      slotCount >= capacity
                        ? "bg-pepper-100 text-pepper-500"
                        : "bg-ink-100 text-ink-500"
                    )}
                    title="Pre-orders booked for this exact slot (informational — booking is never blocked)"
                  >
                    <Users size={11} />
                    {slotCount}/{capacity} this slot
                  </span>
                )}
              </div>
              <p className="text-[11px] text-ink-400 mt-1">
                Paid. Joins your queue on its own at the booked time.
              </p>
            </div>
          )}

          {/* Items */}
          <div className="px-5 py-3.5 space-y-3">
            {order.order_items.map((item) => {
              const opts = Array.isArray(item.selected_options)
                ? (item.selected_options as OptionSnapshot[])
                : [];
              return (
                <div key={item.id}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 flex-1 min-w-0">
                      <span className="min-w-[1.75rem] flex-shrink-0 text-[15px] font-semibold text-leaf-700 tabular-nums">
                        {item.quantity}×
                      </span>
                      <span className="text-[15px] font-medium leading-snug text-ink-900">{item.item_name}</span>
                    </div>
                    <span className="flex-shrink-0 text-sm text-ink-700 tabular-nums">
                      {formatKobo(item.line_total_kobo)}
                    </span>
                  </div>
                  {opts.length > 0 && (
                    <div className="ml-7 mt-1 space-y-0.5 pl-0.5">
                      {opts.map((opt) =>
                        opt.choices.map((c) => {
                          const qty = c.quantity ?? 1;
                          return (
                            <div key={c.choiceId} className="flex items-center justify-between">
                              <span className="text-xs text-ink-400">
                                {qty > 1 ? `${qty}× ` : ""}{c.choiceName}
                              </span>
                              {c.priceModifierKobo > 0 && (
                                <span className="text-xs text-ink-400">
                                  +{formatKobo(c.priceModifierKobo * qty)}
                                </span>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                  {/*
                    Deliberately louder than the option rows above. These notes
                    carry allergies ("without coconut"), so they must not read as
                    just another muted modifier line the kitchen can skim past.
                  */}
                  {item.special_request && (
                    <div className="ml-7 mt-1.5 flex items-start gap-1.5 rounded-lg bg-saffron-50 border border-saffron-200 px-2 py-1.5">
                      <span aria-hidden="true" className="text-saffron-600 text-xs leading-none mt-0.5">⚠</span>
                      <span className="text-xs font-medium text-saffron-900 leading-snug">
                        <span className="sr-only">Special request: </span>
                        {item.special_request}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Price: the total up front, the breakdown one tap away. */}
          <details className="group px-5 py-3">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
              <span className="inline-flex items-center gap-1.5 text-[13px] text-ink-500">
                <ReceiptText size={14} className="text-ink-400" />
                {order.discount_kobo > 0 ? "Total, after discount" : "Total"}
                <ChevronDown size={13} className="text-ink-400 transition-transform duration-200 group-open:rotate-180" />
              </span>
              <span className="text-base font-semibold text-ink-900 tabular-nums">{formatKobo(order.total_kobo)}</span>
            </summary>
          <div className="mt-2.5 space-y-1.5 rounded-xl bg-ink-25 px-3 py-2.5 tabular-nums">
            <div className="flex justify-between text-xs text-ink-500">
              <span>Items</span>
              <span>{formatKobo(order.subtotal_kobo)}</span>
            </div>
            {order.fulfillment_type === "delivery" && (
              <div className="flex justify-between text-xs text-ink-500">
                <span>Delivery fee</span>
                <span>{order.delivery_fee_kobo > 0 ? formatKobo(order.delivery_fee_kobo) : "Free"}</span>
              </div>
            )}
            <div className="flex justify-between text-xs text-ink-500">
              <span>VAT</span>
              <span>{order.vat_kobo > 0 ? formatKobo(order.vat_kobo) : "₦0.00"}</span>
            </div>
            {order.service_fee_kobo > 0 && (
              <div className="flex justify-between text-xs text-ink-500">
                <span>Service fee</span>
                <span>{formatKobo(order.service_fee_kobo)}</span>
              </div>
            )}
            {order.discount_kobo > 0 && (
              <div className="flex justify-between text-xs text-leaf-600 font-medium">
                <span>Discount{order.discount_code ? ` (${order.discount_code})` : ""}</span>
                <span>−{formatKobo(order.discount_kobo)}</span>
              </div>
            )}
          </div>
          </details>

          {/* Fulfillment + special instructions */}
          <div className="px-5 py-3 space-y-2.5">
            <div className="flex items-start gap-2.5">
              <span
                className={cn(
                  "mt-px flex size-7 flex-shrink-0 items-center justify-center rounded-lg",
                  order.fulfillment_type === "delivery" ? "bg-leaf-50 text-leaf-600" : "bg-ink-50 text-ink-600",
                )}
              >
                {order.fulfillment_type === "delivery" ? <Bike size={15} /> : <Store size={15} />}
              </span>
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-ink-900">
                  {order.fulfillment_type === "delivery" ? "Delivery" : "Pickup"}
                </p>
                {order.fulfillment_type === "delivery" && order.delivery_address ? (
                  <p className="text-[13px] leading-snug text-ink-500">{order.delivery_address}</p>
                ) : order.fulfillment_type !== "delivery" ? (
                  <p className="text-[13px] text-ink-500">The customer collects it from you.</p>
                ) : null}
              </div>
            </div>
            {order.special_instructions && (
              <div className="flex items-start gap-2 rounded-xl border border-saffron-200 bg-saffron-50 px-3 py-2.5 text-[13px] font-medium text-saffron-800">
                <StickyNote size={14} className="mt-0.5 flex-shrink-0 text-saffron-600" />
                <span>{order.special_instructions}</span>
              </div>
            )}
          </div>

          {/* ── Scheduled-order actions ── */}
          {isScheduled && !showDecline && !showReschedule && (
            <div className="px-5 py-3.5 space-y-2">
              <button
                onClick={() => onActivateNow(order.id)}
                disabled={loading}
                className="w-full bg-brand hover:bg-brand-hover disabled:opacity-60 text-white text-sm font-semibold py-2.5 rounded-xl transition-colors duration-150 cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Zap size={14} />
                {loading ? "Starting…" : "Start now"}
              </button>
              <div className="flex gap-2">
                <button
                  onClick={() => setShowReschedule(true)}
                  disabled={loading}
                  className="h-11 flex-1 rounded-xl bg-surface px-4 text-sm font-semibold text-leaf-700 ring-1 ring-inset ring-leaf-700/80 transition-colors duration-150 hover:bg-leaf-50 cursor-pointer disabled:opacity-50"
                >
                  Reschedule
                </button>
                <button
                  onClick={() => setShowDecline(true)}
                  disabled={loading}
                  className="h-11 flex-1 rounded-xl px-4 text-sm font-semibold text-pepper-600 transition-colors duration-150 hover:bg-pepper-50 cursor-pointer disabled:opacity-50"
                >
                  Decline
                </button>
              </div>
            </div>
          )}

          {/* Inline reschedule panel — compact day/time picker built from the
              SAME shared slot generator the storefront picker uses. */}
          {isScheduled && showReschedule && (
            <div className="px-5 py-3.5 space-y-3">
              <p className="text-sm font-semibold text-ink-900">
                Reschedule order #{order.order_number}
              </p>
              <ScheduleSlotPicker
                openingHours={openingHours}
                schedulingSettings={schedulingSettings}
                value={null}
                onChange={(iso) => {
                  if (iso) {
                    onReschedule(order.id, iso);
                    setShowReschedule(false);
                  }
                }}
              />
              <button
                onClick={() => setShowReschedule(false)}
                className="w-full text-ink-500 border border-ink-200 text-sm font-medium rounded-xl py-2.5 hover:bg-ink-50 transition-colors duration-150 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}

          {/* Inline decline panel — requires a reason (sent to the customer). */}
          {isScheduled && showDecline && (
            <div className="px-5 py-3.5 space-y-2.5">
              <p className="text-sm font-semibold text-ink-900">
                Decline order #{order.order_number}?
              </p>
              <p className="text-xs text-ink-400">
                We'll text the customer. The refund is processed by hand.
              </p>
              <input
                type="text"
                placeholder="Tell the customer why"
                value={declineReason}
                onChange={(e) => setDeclineReason(e.target.value)}
                className="w-full px-3 py-2.5 text-sm border border-ink-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-pepper-500/20 focus:border-pepper-500 placeholder:text-ink-300"
                autoFocus
              />
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    if (declineReason.trim()) {
                      onDeclineScheduled(order.id, declineReason.trim());
                      setShowDecline(false);
                      setDeclineReason("");
                    }
                  }}
                  disabled={!declineReason.trim() || loading}
                  className="flex-1 bg-danger hover:bg-danger-hover disabled:opacity-50 text-white text-sm font-semibold py-2.5 rounded-xl transition-colors duration-150 cursor-pointer"
                >
                  {loading ? "Declining…" : "Decline order"}
                </button>
                <button
                  onClick={() => { setShowDecline(false); setDeclineReason(""); }}
                  className="h-11 rounded-xl bg-surface px-4 text-sm font-semibold text-leaf-700 ring-1 ring-inset ring-leaf-700/80 transition-colors duration-150 hover:bg-leaf-50 cursor-pointer"
                >
                  Keep order
                </button>
              </div>
            </div>
          )}

          {/* ── Delivery method picker ── */}
          {!isScheduled && needsDeliveryChoice && !showCancel && (
            <div className="px-5 py-4 space-y-3">
              <div>
                <p className="text-[15px] font-semibold text-ink-900">Who's delivering this one?</p>
                <p className="text-[13px] text-ink-500 mt-0.5">Book a Foodo rider, or send it with your own.</p>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {/* Platform rider */}
                <button
                  onClick={() => onDispatch(order.id, "platform_rider")}
                  disabled={loading}
                  className="flex flex-col items-start gap-2.5 p-3.5 rounded-2xl border-2 border-leaf-200 bg-leaf-50 hover:border-leaf-400 hover:bg-leaf-100 disabled:opacity-60 transition-all duration-150 cursor-pointer text-left group"
                >
                  <div className="w-9 h-9 rounded-xl bg-brand flex items-center justify-center flex-shrink-0 group-hover:bg-brand-hover transition-colors duration-150">
                    <Radio size={17} className="text-white" strokeWidth={2} />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-leaf-700 leading-tight">Foodo rider</p>
                    <p className="text-xs text-leaf-600 mt-0.5 leading-snug">Booked in a tap. Tracked live.</p>
                  </div>
                </button>

                {/* In-house rider */}
                <button
                  onClick={() => onDispatch(order.id, "own_rider")}
                  disabled={loading}
                  className="flex flex-col items-start gap-2.5 p-3.5 rounded-2xl border-2 border-ink-200 bg-surface hover:border-ink-400 hover:bg-ink-50 disabled:opacity-60 transition-all duration-150 cursor-pointer text-left group"
                >
                  <div className="w-9 h-9 rounded-xl bg-inverse flex items-center justify-center flex-shrink-0 group-hover:bg-inverse-hover transition-colors duration-150">
                    <UserCheck size={17} className="text-on-inverse" strokeWidth={2} />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-ink-900 leading-tight">Your rider</p>
                    <p className="text-xs text-ink-500 mt-0.5 leading-snug">Someone on your team takes it.</p>
                  </div>
                </button>
              </div>
              {loading && (
                <p className="text-xs text-center text-ink-400 animate-pulse">Updating…</p>
              )}
            </div>
          )}

          {/* ── Platform-rider handover indicator ── */}
          {!isScheduled && platformRiderHandling && !showCancel && (
            <div className="px-5 py-3.5">
              <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-leaf-50 border border-leaf-100 text-leaf-700">
                <Radio size={14} className="flex-shrink-0" />
                <div className="flex-1">
                  <p className="text-xs font-bold leading-tight">
                    {RIDER_PROGRESS_LABELS[order.dispatch_state ?? ""] ??
                      "A Foodo rider has this delivery"}
                  </p>
                  <p className="text-[11px] text-leaf-500 mt-0.5 leading-snug">
                    {platformRiderLocksActions
                      ? "We'll mark it delivered when the customer has it."
                      : "Keep cooking. A rider will be here when it's ready."}
                  </p>
                </div>
              </div>
              {/* Once a rider accepts: who they are, how to reach them, how far out. */}
              <div className="mt-2">
                <RiderDetailsPanel orderId={order.id} dispatchState={order.dispatch_state} />
              </div>
            </div>
          )}

          {/* ── Normal action buttons (non-delivery-choice states) ── */}
          {!isScheduled && !platformRiderLocksActions && !needsDeliveryChoice && (next || readyDeliveryLane || canCancel) && !showCancel && (
            <div className="px-5 py-3.5 flex gap-2">
              {(next || readyDeliveryLane) && (
                <button
                  onClick={() => {
                    // First acceptance of a new paid order (pending→confirmed or
                    // confirmed→preparing) opens the ETA dialog; later transitions
                    // (preparing→ready, etc.) go straight through.
                    if (order.status === "pending" || order.status === "confirmed") {
                      setConfirmMinutes(defaultPrepMinutes(order));
                      setShowConfirm(true);
                    } else if (readyDeliveryLane) {
                      // Committing a lane is never a bare status write — the
                      // dispatch route owns the assignment row, the delivery-fee
                      // split and the customer's SMS.
                      onDispatch(order.id, readyDeliveryLane);
                    } else if (next) {
                      onUpdateStatus(order.id, next);
                    }
                  }}
                  disabled={loading}
                  className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand text-sm font-semibold text-on-brand transition-colors duration-150 hover:bg-brand-hover active:bg-brand-active disabled:bg-ink-100 disabled:text-ink-400 cursor-pointer"
                >
                  {loading ? "Updating…" : resolvedActionLabel}
                </button>
              )}
              {canCancel && (
                <button
                  onClick={() => setShowCancel(true)}
                  disabled={loading}
                  className="h-11 rounded-xl px-4 text-sm font-semibold text-pepper-600 transition-colors duration-150 hover:bg-pepper-50 cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
              )}
            </div>
          )}

          {/* Inline confirm-with-ETA panel — pre-filled with the longest item
              prep time; merchant accepts or adjusts before confirming. */}
          {showConfirm && (
            <div className="px-5 py-3.5 space-y-3">
              <div>
                <p className="text-[15px] font-semibold text-ink-900">Ready in</p>
                <p className="text-[13px] text-ink-500 mt-0.5">
                  Your customer sees this time. Adjust it if you need to.
                </p>
              </div>
              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setConfirmMinutes((m) => Math.max(1, m - 5))}
                  disabled={loading}
                  className="w-10 h-10 rounded-xl border border-ink-200 text-ink-600 text-lg font-semibold hover:bg-ink-50 transition-colors cursor-pointer disabled:opacity-50"
                  aria-label="Decrease 5 minutes"
                >
                  −
                </button>
                <div className="flex items-baseline gap-1.5 min-w-[7rem] justify-center">
                  <input
                    type="number"
                    min={1}
                    max={240}
                    value={confirmMinutes}
                    onChange={(e) => {
                      const v = parseInt(e.target.value, 10);
                      setConfirmMinutes(Number.isFinite(v) ? Math.min(240, Math.max(1, v)) : 1);
                    }}
                    className="w-16 text-center text-2xl font-extrabold text-ink-900 border-b-2 border-ink-200 focus:outline-none focus:border-leaf-500 tabular-nums"
                  />
                  <span className="text-sm text-ink-500">min</span>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmMinutes((m) => Math.min(240, m + 5))}
                  disabled={loading}
                  className="w-10 h-10 rounded-xl border border-ink-200 text-ink-600 text-lg font-semibold hover:bg-ink-50 transition-colors cursor-pointer disabled:opacity-50"
                  aria-label="Increase 5 minutes"
                >
                  +
                </button>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    if (next) onUpdateStatus(order.id, next, confirmMinutes);
                    setShowConfirm(false);
                  }}
                  disabled={loading}
                  className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand text-sm font-semibold text-on-brand transition-colors duration-150 hover:bg-brand-hover active:bg-brand-active disabled:bg-ink-100 disabled:text-ink-400 cursor-pointer"
                >
                  {loading ? "Confirming…" : resolvedActionLabel ?? "Confirm order"}
                </button>
                <button
                  onClick={() => setShowConfirm(false)}
                  className="h-11 rounded-xl bg-surface px-4 text-sm font-semibold text-leaf-700 ring-1 ring-inset ring-leaf-700/80 transition-colors duration-150 hover:bg-leaf-50 cursor-pointer"
                >
                  Back
                </button>
              </div>
            </div>
          )}

          {/* Inline cancel confirmation */}
          {showCancel && (
            <div className="px-5 py-3.5 space-y-2.5">
              <p className="text-sm font-semibold text-ink-900">Cancel order #{order.order_number}?</p>
              <input
                type="text"
                placeholder="Tell the customer why"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="w-full px-3 py-2.5 text-sm border border-ink-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-pepper-500/20 focus:border-pepper-500 placeholder:text-ink-300"
                autoFocus
              />
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    if (cancelReason.trim()) {
                      onCancel(order.id, cancelReason.trim());
                      setShowCancel(false);
                      setCancelReason("");
                    }
                  }}
                  disabled={!cancelReason.trim() || loading}
                  className="flex-1 bg-danger hover:bg-danger-hover disabled:opacity-50 text-white text-sm font-semibold py-2.5 rounded-xl transition-colors duration-150 cursor-pointer"
                >
                  {loading ? "Cancelling…" : "Cancel order"}
                </button>
                <button
                  onClick={() => { setShowCancel(false); setCancelReason(""); }}
                  className="h-11 rounded-xl bg-surface px-4 text-sm font-semibold text-leaf-700 ring-1 ring-inset ring-leaf-700/80 transition-colors duration-150 hover:bg-leaf-50 cursor-pointer"
                >
                  Keep order
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

// ── Status Badge ─────────────────────────────────────────────────────────────

function StatusBadge({ status, fulfillmentType }: { status: string; fulfillmentType?: string }) {
  // The five brand states, with the kitchen's finer wording where it helps.
  const label: Record<string, string> = {
    pending: "New",
    confirmed: "New",
    preparing: "Preparing",
    ready_for_pickup: "Ready",
    assigned_to_rider: "Rider assigned",
    in_transit: "Out for delivery",
    delivered: fulfillmentType === "pickup" ? "Collected" : "Delivered",
    cancelled: "Cancelled",
  };
  return <StatusPill status={orderPillStatus(status)} label={label[status]} />;
}
