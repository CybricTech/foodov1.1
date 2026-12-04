"use client";

import Link from "next/link";
import { useState } from "react";
import { BellOff, BellRing, CheckCheck, ChevronDown, Link2, Plus, Printer, RefreshCw, X } from "lucide-react";
import { cn } from "@foodo/ui";
import { formatKobo, type DispatchPolicy, type OpeningHours, type SchedulingSettings } from "@foodo/utils";
import { printEngine } from "@/lib/printing/use-printer";
import { toReceiptOrder } from "@/lib/printing/map-order";
import { LANE_LABELS, LIVE_LANES, type BoardOrder, type LiveLane } from "@/lib/orders/board-logic";
import { useOrderBoard } from "./use-order-board";
import { OrderTicket } from "./order-ticket";
import { ScheduledOrderSheet, ScheduledShelf } from "./scheduled";

export interface OrderBoardProps {
  restaurantId: string;
  initialOrders: BoardOrder[];
  schedulingSettings: SchedulingSettings;
  openingHours: OpeningHours | null;
  dispatchPolicy: DispatchPolicy;
  /** owner: /dashboard/orders. kitchen: the staff display (printing, no cancel). */
  mode: "owner" | "kitchen";
}

const EMPTY: Record<LiveLane, { title: string; body: string }> = {
  new: { title: "All caught up.", body: "New orders land here the moment they're paid." },
  preparing: { title: "Nothing cooking.", body: "Orders you accept move here." },
  ready: { title: "Nothing waiting.", body: "Ready orders wait here for pickup or a rider." },
  out: { title: "No one on the road.", body: "Deliveries on their way show here." },
};

/** On a phone, the lane that needs a tap comes first. */
const PHONE_ORDER: LiveLane[] = ["new", "ready", "preparing", "out"];

const lagosTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit", timeZone: "Africa/Lagos" }).replace(" ", "").toLowerCase();

/**
 * The order board. One screen for the whole service: New, Preparing, Ready,
 * Out for delivery, side by side on a wide screen and stacked by urgency on a
 * phone. Shared by the owner's Orders page and the kitchen display.
 */
export function OrderBoard({
  restaurantId,
  initialOrders,
  schedulingSettings,
  openingHours,
  dispatchPolicy,
  mode,
}: OrderBoardProps) {
  const board = useOrderBoard(restaurantId, initialOrders);
  const { groups, now, actions, actionLoading, highlighted } = board;
  const [missedOpen, setMissedOpen] = useState(false);
  const [doneOpen, setDoneOpen] = useState(false);
  const [scheduledOrder, setScheduledOrder] = useState<BoardOrder | null>(null);

  const kitchen = mode === "kitchen";
  const paymentLinks = kitchen ? "/dashboard/frontline/payment-links" : "/dashboard/payment-links";
  const active = groups.new.length + groups.preparing.length + groups.ready.length + groups.out.length;
  const today = new Date(now).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "short",
    timeZone: "Africa/Lagos",
  });

  const ticket = (order: BoardOrder, lane: LiveLane | "missed") => (
    <OrderTicket
      key={`${order.id}-${lane}`}
      order={order}
      lane={lane}
      now={now}
      highlighted={highlighted.has(order.id)}
      loading={actionLoading === order.id}
      dispatchPolicy={dispatchPolicy}
      actions={actions}
      canCancel={!kitchen}
      onReprint={kitchen ? (o) => void printEngine.printNow(toReceiptOrder(o as never)) : undefined}
    />
  );

  return (
    <div className="min-h-screen bg-canvas pb-28 md:pb-10">
      {/* ── Header ───────────────────────────────────────────────────────── */}
      <header className="border-b border-ink-100 bg-surface px-4 pt-5 pb-4 md:px-6">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <h1 className="font-display text-[28px] font-bold leading-[34px] tracking-[-0.02em] text-ink-900">
                Orders
              </h1>
              {groups.new.length > 0 && (
                <span className="flex h-7 items-center gap-1.5 rounded-full bg-saffron-100 px-2.5 text-sm font-semibold text-ink-900">
                  <span className="relative flex size-2">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-saffron-500 opacity-75" />
                    <span className="relative inline-flex size-2 rounded-full bg-saffron-500" />
                  </span>
                  {groups.new.length} new
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-ink-500">
              {today}
              <span className="mx-1.5 text-ink-300">·</span>
              {active} active
              <span className="mx-1.5 text-ink-300">·</span>
              {groups.doneToday.length} done today
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <IconButton
              label={board.soundOn ? "Turn alerts off" : "Turn alerts on"}
              onClick={board.toggleSound}
              active={board.soundOn}
            >
              {board.soundOn ? <BellRing size={18} /> : <BellOff size={18} />}
            </IconButton>
            {kitchen && (
              <IconButton label="Reload" onClick={() => window.location.reload()}>
                <RefreshCw size={18} />
              </IconButton>
            )}
            <button
              onClick={() => setDoneOpen(true)}
              aria-label="Done today"
              className="flex h-11 items-center gap-2 rounded-xl px-3.5 text-[15px] font-semibold text-ink-700 ring-1 ring-inset ring-ink-200 hover:bg-ink-50 cursor-pointer"
            >
              <CheckCheck size={17} className="text-leaf-600" />
              <span className="hidden sm:inline">Done today</span>
              <span className="text-ink-400 tabular-nums">{groups.doneToday.length}</span>
            </button>
            <Link
              href={paymentLinks}
              className="flex h-11 items-center gap-2 rounded-xl px-3.5 text-[15px] font-semibold text-ink-700 ring-1 ring-inset ring-ink-200 hover:bg-ink-50"
            >
              <Link2 size={17} />
              <span className="hidden sm:inline">Payment links</span>
            </Link>
            <Link
              href={`${paymentLinks}?new=1`}
              className="flex h-11 items-center gap-2 rounded-xl bg-brand px-4 text-[15px] font-semibold text-on-brand hover:bg-brand-hover"
            >
              <Plus size={18} />
              Create order
            </Link>
          </div>
        </div>
      </header>

      {/* ── Scheduled + Missed ───────────────────────────────────────────── */}
      {(groups.scheduled.length > 0 || groups.missed.length > 0) && (
        <div className="space-y-3 border-b border-ink-100 bg-surface/60 px-4 py-3 md:px-6">
          {groups.scheduled.length > 0 && (
            <ScheduledShelf orders={groups.scheduled} now={now} onSelect={setScheduledOrder} />
          )}
          {groups.missed.length > 0 && (
            <div>
              <button
                onClick={() => setMissedOpen((o) => !o)}
                aria-expanded={missedOpen}
                className="flex min-h-11 w-full items-center gap-3 rounded-xl bg-pepper-50 px-3.5 py-2 text-left ring-1 ring-inset ring-pepper-100 cursor-pointer"
              >
                <span className="size-2 flex-shrink-0 rounded-full bg-pepper-500" aria-hidden />
                <span className="flex-1 text-[15px] text-ink-900">
                  <span className="font-semibold">
                    {groups.missed.length} {groups.missed.length === 1 ? "order was" : "orders were"} never accepted.
                  </span>{" "}
                  <span className="text-ink-600">Accept or cancel {groups.missed.length === 1 ? "it" : "them"}.</span>
                </span>
                <span className="flex items-center gap-1 text-sm font-semibold text-pepper-600">
                  {missedOpen ? "Hide" : "Review"}
                  <ChevronDown size={15} className={cn("transition-transform duration-200", missedOpen && "rotate-180")} />
                </span>
              </button>
              {missedOpen && (
                <div className="mt-3 grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                  {groups.missed.map((o) => ticket(o, "missed"))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── Error ────────────────────────────────────────────────────────── */}
      {board.actionError && (
        <div className="px-4 pt-4 md:px-6">
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-xl bg-pepper-50 px-4 py-3 text-[15px] text-pepper-700 ring-1 ring-inset ring-pepper-100"
          >
            {board.actionError}
            <button onClick={board.clearError} aria-label="Dismiss" className="text-pepper-600 cursor-pointer">
              <X size={18} />
            </button>
          </div>
        </div>
      )}

      {/* ── Wide screens: the board ──────────────────────────────────────── */}
      <div className="hidden overflow-x-auto px-6 pt-5 lg:block">
        <div className="grid grid-cols-[repeat(4,minmax(236px,1fr))] items-start gap-3 xl:gap-4">
          {LIVE_LANES.map((lane) => (
            <section key={lane} aria-label={LANE_LABELS[lane]} className="min-w-0">
              <LaneHeader lane={lane} count={groups[lane].length} sticky />
              <div className="space-y-3">
                {groups[lane].length === 0 ? (
                  <EmptyLane lane={lane} />
                ) : (
                  groups[lane].map((o) => ticket(o, lane))
                )}
              </div>
            </section>
          ))}
        </div>
      </div>

      {/* ── Phones and tablets: one list, most urgent first ──────────────── */}
      <div className="space-y-6 px-4 pt-5 md:px-6 lg:hidden">
        {active === 0 ? (
          <EmptyLane lane="new" large />
        ) : (
          PHONE_ORDER.filter((lane) => groups[lane].length > 0).map((lane) => (
            <section key={lane} aria-label={LANE_LABELS[lane]}>
              <LaneHeader lane={lane} count={groups[lane].length} />
              <div className="grid items-start gap-3 md:grid-cols-2">{groups[lane].map((o) => ticket(o, lane))}</div>
            </section>
          ))
        )}
      </div>

      {/* ── Done today ───────────────────────────────────────────────────── */}
      {doneOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-end bg-scrim/40 backdrop-blur-sm sm:items-stretch"
          onClick={() => setDoneOpen(false)}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Done today"
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[85vh] w-full flex-col rounded-t-3xl bg-elevated shadow-overlay sm:max-h-none sm:w-[420px] sm:rounded-none"
          >
            <header className="flex items-center justify-between px-5 pt-5 pb-3">
              <div>
                <h2 className="font-display text-xl font-bold text-ink-900">Done today</h2>
                <p className="text-sm text-ink-500 tabular-nums">
                  {groups.doneToday.length} completed · {formatKobo(groups.doneToday.reduce((s, o) => s + o.total_kobo, 0))}
                </p>
              </div>
              <button
                onClick={() => setDoneOpen(false)}
                aria-label="Close"
                className="flex size-9 items-center justify-center rounded-full bg-ink-50 text-ink-500 hover:bg-ink-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </header>
            <div className="flex-1 overflow-y-auto px-5 pb-6">
              {groups.doneToday.length === 0 && groups.cancelledToday.length === 0 ? (
                <p className="py-16 text-center text-[15px] text-ink-500">Nothing finished yet today.</p>
              ) : (
                <ul className="divide-y divide-ink-100">
                  {[...groups.doneToday, ...groups.cancelledToday].map((o) => (
                    <li key={o.id} className="flex items-center gap-3 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[15px] font-semibold text-ink-900">
                          <span className="tabular-nums">#{o.order_number}</span>
                          <span className="text-ink-400"> · </span>
                          {o.customer_name}
                        </p>
                        <p className="text-sm text-ink-500">
                          {o.status === "cancelled"
                            ? "Cancelled"
                            : o.fulfillment_type === "pickup"
                              ? "Collected"
                              : "Delivered"}
                          <span className="mx-1 text-ink-300">·</span>
                          {lagosTime(o.created_at)}
                        </p>
                      </div>
                      <span
                        className={cn(
                          "text-[15px] tabular-nums",
                          o.status === "cancelled" ? "text-ink-400 line-through" : "font-semibold text-ink-900",
                        )}
                      >
                        {formatKobo(o.total_kobo)}
                      </span>
                      {kitchen && o.status !== "cancelled" && (
                        <button
                          onClick={() => void printEngine.printNow(toReceiptOrder(o as never))}
                          aria-label={`Print receipt for #${o.order_number}`}
                          className="flex size-9 items-center justify-center rounded-lg text-ink-500 hover:bg-ink-50 cursor-pointer"
                        >
                          <Printer size={16} />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>
        </div>
      )}

      {scheduledOrder && (
        <ScheduledOrderSheet
          order={scheduledOrder}
          loading={actionLoading === scheduledOrder.id}
          openingHours={openingHours}
          schedulingSettings={schedulingSettings}
          onClose={() => setScheduledOrder(null)}
          onActivateNow={actions.activateNow}
          onReschedule={actions.reschedule}
          onDecline={actions.declineScheduled}
        />
      )}
    </div>
  );
}

function LaneHeader({ lane, count, sticky = false }: { lane: LiveLane; count: number; sticky?: boolean }) {
  return (
    <div
      className={cn(
        "mb-3 flex h-9 items-center gap-2 bg-canvas",
        sticky && "sticky top-0 z-10",
      )}
    >
      {lane === "new" && count > 0 && <span className="size-2 rounded-full bg-saffron-500" aria-hidden />}
      <h2 className="text-[15px] font-semibold text-ink-900">{LANE_LABELS[lane]}</h2>
      <span className="text-[15px] text-ink-400 tabular-nums">{count}</span>
    </div>
  );
}

function EmptyLane({ lane, large = false }: { lane: LiveLane; large?: boolean }) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-dashed border-ink-200 px-5 text-center",
        large ? "py-20" : "py-10",
      )}
    >
      <p className="text-[15px] font-semibold text-ink-700">{EMPTY[lane].title}</p>
      <p className="mx-auto mt-1 max-w-[16rem] text-sm text-ink-500">{EMPTY[lane].body}</p>
    </div>
  );
}

function IconButton({
  label,
  onClick,
  active = false,
  children,
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn(
        "flex size-11 items-center justify-center rounded-xl ring-1 ring-inset transition-colors cursor-pointer",
        active ? "bg-leaf-50 text-leaf-700 ring-leaf-200" : "text-ink-500 ring-ink-200 hover:bg-ink-50",
      )}
    >
      {children}
    </button>
  );
}
