/**
 * The order board's rules, kept pure so they can be tested and shared by the
 * owner's Orders page and the kitchen display (one board, two entry points).
 *
 *   Lanes      where an order sits: New, Preparing, Ready, Out for delivery,
 *              plus Scheduled (not due yet), Missed (never accepted), Done.
 *   Urgency    within a lane, the order that needs you first comes first.
 *   Timers     what the card's clock says, and how loudly.
 */
import { isPendingScheduledOrder } from "@foodo/utils";
import type { Database } from "@foodo/database";

export type OptionChoice = {
  choiceId: string;
  choiceName: string;
  priceModifierKobo: number;
  quantity?: number;
};

export type OptionSnapshot = {
  optionId: string;
  optionName: string;
  choices: OptionChoice[];
};

export type BoardOrder = Database["public"]["Tables"]["orders"]["Row"] & {
  subtotal_kobo: number;
  delivery_fee_kobo: number;
  vat_kobo: number;
  service_fee_kobo: number;
  discount_kobo: number;
  discount_code: string | null;
  total_kobo: number;
  scheduled_for: string | null;
  activated_at: string | null;
  order_items: Array<{
    id: string;
    item_name: string;
    quantity: number;
    line_total_kobo: number;
    selected_options: OptionSnapshot[] | null;
    /** The customer's per-item note ("no coconut"). May carry an allergy. */
    special_request: string | null;
    menu_items?: { prep_time_minutes: number | null } | null;
  }>;
};

/** Minimal shape the pure helpers need, so tests don't build whole rows. */
export type LaneOrder = {
  status: string;
  created_at: string;
  scheduled_for?: string | null;
  activated_at?: string | null;
  estimated_delivery_at?: string | null;
};

// ── Rules (agreed 4 Dec 2026) ───────────────────────────────────────────────

/** A paid order nobody accepts within this long moves to Missed. */
export const MISSED_AFTER_MINUTES = 120;
/** New-order clock turns Saffron at this many minutes waiting… */
export const WAIT_WARN_MINUTES = 5;
/** …and Pepper at this many. */
export const WAIT_LATE_MINUTES = 10;

/** Platform fallback when no item carries a prep time (matches checkout). */
export const DEFAULT_PREP_MINUTES = 20;

/** The pre-filled ready time: the longest prep time of the order's items. */
export function defaultPrepMinutes(order: Pick<BoardOrder, "order_items">): number {
  const times = (order.order_items ?? [])
    .map((i) => i.menu_items?.prep_time_minutes)
    .filter((p): p is number => typeof p === "number" && p > 0);
  return times.length > 0 ? Math.max(...times) : DEFAULT_PREP_MINUTES;
}

// ── Lanes ───────────────────────────────────────────────────────────────────

export type Lane =
  | "scheduled"
  | "missed"
  | "new"
  | "preparing"
  | "ready"
  | "out"
  | "done"
  | "cancelled";

/** The four columns of the live board, in the order work flows through them. */
export const LIVE_LANES = ["new", "preparing", "ready", "out"] as const;
export type LiveLane = (typeof LIVE_LANES)[number];

export const LANE_LABELS: Record<LiveLane, string> = {
  new: "New",
  preparing: "Preparing",
  ready: "Ready",
  out: "Out for delivery",
};

/** When the order reached the live queue (a scheduled order: when it activated). */
export function arrivedAt(order: LaneOrder): number {
  return new Date(order.activated_at ?? order.created_at).getTime();
}

export function laneFor(order: LaneOrder, now: number = Date.now()): Lane {
  if (isPendingScheduledOrder(order)) return "scheduled";
  switch (order.status) {
    case "pending":
    case "confirmed":
      return now - arrivedAt(order) > MISSED_AFTER_MINUTES * 60_000 ? "missed" : "new";
    case "preparing":
      return "preparing";
    case "ready_for_pickup":
      return "ready";
    case "assigned_to_rider":
    case "in_transit":
      return "out";
    case "delivered":
    case "completed":
      return "done";
    default:
      return "cancelled";
  }
}

/** Calendar day in Lagos, for "today". */
function lagosDay(ms: number): string {
  return new Date(ms).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos" });
}

export interface BoardGroups<T extends LaneOrder> {
  scheduled: T[];
  missed: T[];
  new: T[];
  preparing: T[];
  ready: T[];
  out: T[];
  doneToday: T[];
  cancelledToday: T[];
}

const byArrival = (a: LaneOrder, b: LaneOrder) => arrivedAt(a) - arrivedAt(b);
const due = (o: LaneOrder) =>
  o.estimated_delivery_at ? new Date(o.estimated_delivery_at).getTime() : Number.POSITIVE_INFINITY;

/**
 * Orders sorted into lanes, each in the order the kitchen should deal with
 * them: oldest New first (first come, first served), Preparing by promised
 * ready time, Scheduled by slot, Done newest first.
 */
export function groupBoard<T extends LaneOrder>(orders: T[], now: number = Date.now()): BoardGroups<T> {
  const g: BoardGroups<T> = {
    scheduled: [],
    missed: [],
    new: [],
    preparing: [],
    ready: [],
    out: [],
    doneToday: [],
    cancelledToday: [],
  };
  const today = lagosDay(now);
  for (const o of orders) {
    const lane = laneFor(o, now);
    if (lane === "done" || lane === "cancelled") {
      if (lagosDay(new Date(o.created_at).getTime()) !== today) continue;
      (lane === "done" ? g.doneToday : g.cancelledToday).push(o);
      continue;
    }
    g[lane].push(o);
  }
  g.new.sort(byArrival);
  g.missed.sort(byArrival);
  g.ready.sort(byArrival);
  g.out.sort(byArrival);
  g.preparing.sort((a, b) => due(a) - due(b) || byArrival(a, b));
  g.scheduled.sort(
    (a, b) => new Date(a.scheduled_for ?? 0).getTime() - new Date(b.scheduled_for ?? 0).getTime(),
  );
  g.doneToday.sort((a, b) => byArrival(b, a));
  g.cancelledToday.sort((a, b) => byArrival(b, a));
  return g;
}

// ── Timers ──────────────────────────────────────────────────────────────────

export type TimerTone = "calm" | "warn" | "late";

/** "Just now", "4 min", "1 hr 5 min", or a date once it's a day old. */
export function formatMinutes(minutes: number, sinceMs?: number): string {
  const m = Math.max(0, Math.floor(minutes));
  if (m < 1) return "Just now";
  if (m < 60) return `${m} min`;
  if (m < 24 * 60) {
    const h = Math.floor(m / 60);
    const rest = m % 60;
    return rest ? `${h} hr ${rest} min` : `${h} hr`;
  }
  return sinceMs
    ? new Date(sinceMs).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Lagos" })
    : `${Math.floor(m / 1440)} d`;
}

export function waitTone(minutes: number): TimerTone {
  if (minutes >= WAIT_LATE_MINUTES) return "late";
  if (minutes >= WAIT_WARN_MINUTES) return "warn";
  return "calm";
}

/**
 * What the card's clock says:
 *   New       how long it has waited, Saffron at 5 min, Pepper at 10
 *   Missed    how long ago it came in, always Pepper
 *   Preparing time left to the promised ready time, Pepper once late
 *   others    time since it came in, calm
 */
export function ticketTimer(
  order: LaneOrder,
  lane: Lane,
  now: number = Date.now(),
): { label: string; tone: TimerTone } {
  const since = arrivedAt(order);
  const waited = (now - since) / 60_000;

  if (lane === "new") return { label: formatMinutes(waited, since), tone: waitTone(waited) };
  if (lane === "missed") return { label: formatMinutes(waited, since), tone: "late" };

  if (lane === "preparing" && order.estimated_delivery_at) {
    const left = (new Date(order.estimated_delivery_at).getTime() - now) / 60_000;
    if (left >= 1) return { label: `Ready in ${formatMinutes(left)}`, tone: "calm" };
    if (left > -1) return { label: "Due now", tone: "warn" };
    if (-left >= 24 * 60) return { label: "Overdue", tone: "late" };
    return { label: `${formatMinutes(-left)} late`, tone: "late" };
  }

  return { label: formatMinutes(waited, since), tone: "calm" };
}
