"use client";

import { useState } from "react";
import {
  Bike,
  ChevronDown,
  Clock,
  Minus,
  Phone,
  Plus,
  Printer,
  StickyNote,
  Store,
  TriangleAlert,
} from "lucide-react";
import { cn } from "@foodo/ui";
import {
  formatKobo,
  formatPhoneDisplay,
  isPlatformRiderEngaged,
  laneForPolicy,
  policyShowsDispatchPicker,
  type DispatchPolicy,
} from "@foodo/utils";
import { RiderDetailsPanel } from "@/components/dashboard/rider-details-panel";
import {
  defaultPrepMinutes,
  ticketTimer,
  type BoardOrder,
  type Lane,
  type OptionSnapshot,
  type TimerTone,
} from "@/lib/orders/board-logic";
import type { OrderBoardActions } from "./use-order-board";

/** What the merchant is told about a Foodo rider, by the order's rider track. */
const RIDER_LINE: Record<string, string> = {
  requested: "Getting you a rider",
  booked: "Finding your rider",
  driver_assigned: "Your rider is on the way",
  picked_up: "Your rider has the order",
  delivered: "Delivered",
  failed: "No rider yet. We're on it.",
};

const CANCEL_REASONS = ["Sold out", "Kitchen's closed", "Too busy right now", "Customer asked"] as const;

const TONE: Record<TimerTone, string> = {
  calm: "text-ink-500",
  warn: "bg-saffron-100 text-ink-900",
  late: "bg-pepper-100 text-pepper-600",
};

const PRIMARY =
  "flex h-[52px] flex-1 items-center justify-center gap-2 rounded-xl bg-brand px-4 text-base font-semibold text-on-brand transition-[background-color,transform] duration-150 ease-out hover:bg-brand-hover active:scale-[0.99] active:bg-brand-active disabled:bg-ink-100 disabled:text-ink-400 cursor-pointer";
const SECONDARY =
  "flex h-[52px] flex-1 items-center justify-center gap-2 rounded-xl bg-surface px-4 text-base font-semibold text-leaf-700 ring-1 ring-inset ring-leaf-700/80 transition-colors duration-150 hover:bg-leaf-50 disabled:opacity-50 cursor-pointer";

export interface OrderTicketProps {
  order: BoardOrder;
  lane: Lane;
  now: number;
  highlighted: boolean;
  loading: boolean;
  dispatchPolicy: DispatchPolicy;
  actions: OrderBoardActions;
  /** Owners can cancel; the kitchen display can't (as before). */
  canCancel: boolean;
  /** Kitchen display: a reprint button in Details. */
  onReprint?: (order: BoardOrder) => void;
}

/**
 * One order, built for a glance at arm's length during service:
 * what to cook (largest), how long it's waited, and the one next step.
 * Everything else — phone, full address, money breakdown — is one tap away.
 */
export function OrderTicket({
  order,
  lane,
  now,
  highlighted,
  loading,
  dispatchPolicy,
  actions,
  canCancel,
  onReprint,
}: OrderTicketProps) {
  const [prepMinutes, setPrepMinutes] = useState<number | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const timer = ticketTimer(order, lane, now);
  const isDelivery = order.fulfillment_type === "delivery";
  const riderEngaged = isPlatformRiderEngaged(order);
  const minutes = prepMinutes ?? defaultPrepMinutes(order);

  return (
    <article
      className={cn(
        "animate-ticket-in overflow-hidden rounded-2xl border bg-surface transition-[border-color,box-shadow] duration-300",
        highlighted ? "border-saffron-400 ring-4 ring-saffron-200/70" : "border-ink-200/70",
      )}
    >
      {/* ── Who and how long ─────────────────────────────────────────── */}
      <header className="flex items-start justify-between gap-3 px-4 pt-4">
        <div className="min-w-0">
          <h3 className="text-[17px] font-semibold leading-6 text-ink-900 tabular-nums">#{order.order_number}</h3>
          <p className="truncate text-[15px] font-medium leading-5 text-ink-700">{order.customer_name}</p>
          <p className="mt-1 flex min-w-0 items-center gap-1.5 text-sm text-ink-500">
            {isDelivery ? <Bike size={15} className="flex-shrink-0" /> : <Store size={15} className="flex-shrink-0" />}
            <span className="truncate">
              {isDelivery ? order.delivery_address || "Delivery" : "Pickup"}
            </span>
          </p>
        </div>
        <span
          className={cn(
            "inline-flex h-8 flex-shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[15px] font-semibold tabular-nums",
            TONE[timer.tone],
            timer.tone === "calm" && "px-0",
          )}
          title={lane === "preparing" ? "Promised ready time" : "Time since it came in"}
        >
          <Clock size={15} />
          {timer.label}
        </span>
      </header>

      {/* ── What to cook ─────────────────────────────────────────────── */}
      <ul className="space-y-3 px-4 pt-3.5 pb-1">
        {order.order_items.map((item) => {
          const opts = Array.isArray(item.selected_options) ? (item.selected_options as OptionSnapshot[]) : [];
          return (
            <li key={item.id}>
              <p className="flex gap-2.5 text-lg font-semibold leading-6 text-ink-900">
                <span className="min-w-[1.75rem] text-leaf-700 tabular-nums">{item.quantity}×</span>
                <span>{item.item_name}</span>
              </p>
              {opts.length > 0 && (
                <p className="ml-[2.375rem] mt-0.5 text-[15px] leading-5 text-ink-500">
                  {opts
                    .flatMap((o) => o.choices)
                    .map((c) => `${(c.quantity ?? 1) > 1 ? `${c.quantity}× ` : ""}${c.choiceName}`)
                    .join(", ")}
                </p>
              )}
              {/* Louder than options on purpose: these can be allergies. */}
              {item.special_request && (
                <p className="ml-[2.375rem] mt-1.5 flex items-start gap-1.5 rounded-lg bg-saffron-100 px-2.5 py-1.5 text-[15px] font-medium leading-5 text-ink-900">
                  <TriangleAlert size={15} className="mt-0.5 flex-shrink-0 text-saffron-700" aria-hidden />
                  <span>
                    <span className="sr-only">Customer note: </span>
                    {item.special_request}
                  </span>
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {order.special_instructions && (
        <p className="mx-4 mt-2.5 flex items-start gap-2 rounded-xl bg-saffron-100 px-3 py-2 text-[15px] leading-5 text-ink-900">
          <StickyNote size={15} className="mt-0.5 flex-shrink-0 text-saffron-700" aria-hidden />
          {order.special_instructions}
        </p>
      )}

      {/* ── Rider (Foodo) ────────────────────────────────────────────── */}
      {riderEngaged && (
        <div className="mx-4 mt-3.5 space-y-2">
          <p className="text-sm font-semibold text-leaf-700">
            {RIDER_LINE[order.dispatch_state ?? ""] ?? "A Foodo rider has this delivery"}
          </p>
          <RiderDetailsPanel orderId={order.id} dispatchState={order.dispatch_state} />
        </div>
      )}

      {/* ── The next step ────────────────────────────────────────────── */}
      <div className="px-4 pt-4 pb-3">
        {cancelling ? (
          <CancelPanel
            title={`Cancel #${order.order_number}?`}
            loading={loading}
            onKeep={() => setCancelling(false)}
            onCancel={async (reason) => {
              if (await actions.cancel(order.id, reason)) setCancelling(false);
            }}
          />
        ) : (
          <NextStep
            order={order}
            lane={lane}
            minutes={minutes}
            setMinutes={setPrepMinutes}
            loading={loading}
            riderEngaged={riderEngaged}
            dispatchPolicy={dispatchPolicy}
            actions={actions}
            canCancel={canCancel}
            onStartCancel={() => setCancelling(true)}
          />
        )}
      </div>

      {/* ── Details, one tap away ────────────────────────────────────── */}
      <details className="group border-t border-ink-100">
        <summary className="flex h-11 cursor-pointer list-none items-center justify-between px-4 text-sm text-ink-500 [&::-webkit-details-marker]:hidden">
          <span className="inline-flex items-center gap-1.5">
            Details
            <ChevronDown size={14} className="transition-transform duration-200 group-open:rotate-180" />
          </span>
          <span className={cn("tabular-nums", order.payment_status === "paid" ? "text-ink-500" : "font-semibold text-pepper-600")}>
            {order.payment_status === "paid" ? "Paid" : "Not paid yet"} · {formatKobo(order.total_kobo)}
          </span>
        </summary>
        <div className="space-y-3 px-4 pb-4 text-sm">
          {order.customer_phone && (
            <a
              href={`tel:${order.customer_phone}`}
              className="flex h-11 items-center gap-2 rounded-xl bg-ink-25 px-3 font-medium text-leaf-700 ring-1 ring-inset ring-ink-100 hover:bg-leaf-50"
            >
              <Phone size={16} />
              Call {order.customer_name?.split(" ")[0] || "customer"}
              <span className="ml-auto text-ink-500 tabular-nums">{formatPhoneDisplay(order.customer_phone)}</span>
            </a>
          )}
          {isDelivery && order.delivery_address && (
            <p className="leading-5 text-ink-700">{order.delivery_address}</p>
          )}
          <dl className="space-y-1.5 rounded-xl bg-ink-25 px-3 py-2.5 tabular-nums text-ink-600">
            <Row label="Items" value={formatKobo(order.subtotal_kobo)} />
            {isDelivery && (
              <Row label="Delivery" value={order.delivery_fee_kobo > 0 ? formatKobo(order.delivery_fee_kobo) : "Free"} />
            )}
            {order.vat_kobo > 0 && <Row label="VAT" value={formatKobo(order.vat_kobo)} />}
            {order.service_fee_kobo > 0 && <Row label="Service fee" value={formatKobo(order.service_fee_kobo)} />}
            {order.discount_kobo > 0 && (
              <Row
                label={`Discount${order.discount_code ? ` (${order.discount_code})` : ""}`}
                value={`−${formatKobo(order.discount_kobo)}`}
              />
            )}
            <div className="flex justify-between border-t border-ink-100 pt-1.5 font-semibold text-ink-900">
              <dt>Total</dt>
              <dd>{formatKobo(order.total_kobo)}</dd>
            </div>
          </dl>
          {onReprint && (
            <button
              onClick={() => onReprint(order)}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-leaf-700 hover:bg-leaf-50 cursor-pointer"
            >
              <Printer size={16} />
              Print receipt
            </button>
          )}
        </div>
      </details>
    </article>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function NextStep({
  order,
  lane,
  minutes,
  setMinutes,
  loading,
  riderEngaged,
  dispatchPolicy,
  actions,
  canCancel,
  onStartCancel,
}: {
  order: BoardOrder;
  lane: Lane;
  minutes: number;
  setMinutes: (m: number) => void;
  loading: boolean;
  riderEngaged: boolean;
  dispatchPolicy: DispatchPolicy;
  actions: OrderBoardActions;
  canCancel: boolean;
  onStartCancel: () => void;
}) {
  const busy = (label: string) => (loading ? "One moment…" : label);
  const isDelivery = order.fulfillment_type === "delivery";

  // New (and Missed): accept in one tap, with the ready time adjustable inline.
  if (lane === "new" || lane === "missed") {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-[15px] text-ink-600">Ready in</span>
          <div className="flex items-center gap-1.5" role="group" aria-label="Ready time">
            <button
              type="button"
              onClick={() => setMinutes(Math.max(5, minutes - 5))}
              disabled={loading || minutes <= 5}
              aria-label="5 minutes sooner"
              className="flex size-11 items-center justify-center rounded-xl text-ink-700 ring-1 ring-inset ring-ink-200 hover:bg-ink-50 disabled:opacity-40 cursor-pointer"
            >
              <Minus size={18} />
            </button>
            <span className="w-[4.5rem] text-center text-lg font-semibold text-ink-900 tabular-nums" aria-live="polite">
              {minutes} min
            </span>
            <button
              type="button"
              onClick={() => setMinutes(Math.min(240, minutes + 5))}
              disabled={loading || minutes >= 240}
              aria-label="5 minutes later"
              className="flex size-11 items-center justify-center rounded-xl text-ink-700 ring-1 ring-inset ring-ink-200 hover:bg-ink-50 disabled:opacity-40 cursor-pointer"
            >
              <Plus size={18} />
            </button>
          </div>
        </div>
        <div className="flex gap-2">
          <button onClick={() => actions.accept(order.id, minutes)} disabled={loading} className={PRIMARY}>
            {busy("Accept")}
          </button>
          {canCancel && (
            <button
              onClick={onStartCancel}
              disabled={loading}
              className="h-[52px] rounded-xl px-4 text-base font-semibold text-pepper-600 hover:bg-pepper-50 disabled:opacity-50 cursor-pointer"
            >
              Cancel
            </button>
          )}
        </div>
      </div>
    );
  }

  if (lane === "preparing") {
    return (
      <div className="flex">
        <button onClick={() => actions.markReady(order.id)} disabled={loading} className={PRIMARY}>
          {busy("Mark as ready")}
        </button>
      </div>
    );
  }

  if (lane === "ready") {
    if (!isDelivery) {
      return (
        <div className="flex">
          <button onClick={() => actions.markHandedOver(order.id)} disabled={loading} className={PRIMARY}>
            {busy("Mark as collected")}
          </button>
        </div>
      );
    }
    if (riderEngaged) return <p className="text-sm text-ink-500">Hand it over when the rider arrives.</p>;
    if (policyShowsDispatchPicker(dispatchPolicy)) {
      return (
        <div className="space-y-2">
          <p className="text-[15px] text-ink-600">Who’s delivering it?</p>
          <div className="flex gap-2">
            <button onClick={() => actions.dispatch(order.id, "platform_rider")} disabled={loading} className={PRIMARY}>
              {busy("Foodo rider")}
            </button>
            <button onClick={() => actions.dispatch(order.id, "own_rider")} disabled={loading} className={SECONDARY}>
              Your rider
            </button>
          </div>
        </div>
      );
    }
    const lane = laneForPolicy(dispatchPolicy);
    return (
      <div className="flex">
        <button
          onClick={() => actions.dispatch(order.id, lane === "own_rider" ? "own_rider" : "platform_rider")}
          disabled={loading}
          className={PRIMARY}
        >
          {busy(lane === "own_rider" ? "Hand to your rider" : "Get a Foodo rider")}
        </button>
      </div>
    );
  }

  if (lane === "out") {
    if (riderEngaged) return <p className="text-sm text-ink-500">We’ll mark it delivered when the customer has it.</p>;
    return (
      <div className="flex">
        <button onClick={() => actions.markHandedOver(order.id)} disabled={loading} className={PRIMARY}>
          {busy("Mark as delivered")}
        </button>
      </div>
    );
  }

  return null;
}

/** Reason chips, then one confirm. Used to cancel live orders and decline pre-orders. */
export function CancelPanel({
  title,
  subtitle = "Pick a reason. Your customer will see it.",
  confirmLabel = "Cancel order",
  busyLabel = "Cancelling…",
  loading,
  onKeep,
  onCancel,
}: {
  title: string;
  subtitle?: string;
  confirmLabel?: string;
  busyLabel?: string;
  loading: boolean;
  onKeep: () => void;
  onCancel: (reason: string) => void;
}) {
  const [reason, setReason] = useState<string | null>(null);
  const [other, setOther] = useState("");
  const isOther = reason === "Other";
  const finalReason = isOther ? other.trim() : reason;

  return (
    <div className="space-y-3">
      <div>
        <p className="text-[15px] font-semibold text-ink-900">{title}</p>
        <p className="mt-0.5 text-sm text-ink-500">{subtitle}</p>
      </div>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Reason">
        {[...CANCEL_REASONS, "Other"].map((r) => (
          <button
            key={r}
            role="radio"
            aria-checked={reason === r}
            onClick={() => setReason(r)}
            className={cn(
              "h-10 rounded-full px-3.5 text-sm font-medium transition-colors duration-150 cursor-pointer",
              reason === r ? "bg-inverse text-on-inverse" : "bg-ink-50 text-ink-700 ring-1 ring-inset ring-ink-100 hover:bg-ink-100",
            )}
          >
            {r}
          </button>
        ))}
      </div>
      {isOther && (
        <input
          autoFocus
          value={other}
          onChange={(e) => setOther(e.target.value)}
          placeholder="Tell the customer why"
          className="h-11 w-full rounded-xl px-3 text-[15px] text-ink-900 ring-1 ring-inset ring-ink-200 placeholder:text-ink-400 focus:outline-none focus:ring-2 focus:ring-pepper-500"
        />
      )}
      <div className="flex gap-2">
        <button
          onClick={() => finalReason && onCancel(finalReason)}
          disabled={!finalReason || loading}
          className="flex h-[52px] flex-1 items-center justify-center rounded-xl bg-danger text-base font-semibold text-on-danger hover:bg-danger-hover disabled:bg-ink-100 disabled:text-ink-400 cursor-pointer"
        >
          {loading ? busyLabel : confirmLabel}
        </button>
        <button onClick={onKeep} disabled={loading} className={cn(SECONDARY, "flex-none px-5")}>
          Keep
        </button>
      </div>
    </div>
  );
}
