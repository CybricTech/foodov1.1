"use client";

import { useState } from "react";
import { CalendarClock, ChevronRight, Phone, StickyNote, TriangleAlert, X } from "lucide-react";
import { cn } from "@foodo/ui";
import {
  formatKobo,
  formatLagosSlotLabel,
  formatPhoneDisplay,
  type OpeningHours,
  type SchedulingSettings,
} from "@foodo/utils";
import { ScheduleSlotPicker } from "@/components/storefront/schedule-slot-picker";
import type { BoardOrder, OptionSnapshot } from "@/lib/orders/board-logic";
import { CancelPanel } from "./order-ticket";

/** "in 2 hr 15 min", "in 12 min", "now". */
function until(iso: string, now: number): string {
  const min = Math.round((new Date(iso).getTime() - now) / 60_000);
  if (min <= 0) return "now";
  if (min < 60) return `in ${min} min`;
  const days = Math.floor(min / 1440);
  if (days >= 1) return `in ${days} d ${Math.floor((min % 1440) / 60)} hr`;
  const rest = min % 60;
  return rest ? `in ${Math.floor(min / 60)} hr ${rest} min` : `in ${Math.floor(min / 60)} hr`;
}

/**
 * Pre-orders booked for later, as a quiet strip above the board. They join
 * New on their own at the booked time; tap one to start it now, move it, or
 * decline it.
 */
export function ScheduledShelf({
  orders,
  now,
  onSelect,
}: {
  orders: BoardOrder[];
  now: number;
  onSelect: (order: BoardOrder) => void;
}) {
  return (
    <div className="flex items-center gap-3 overflow-hidden">
      <span className="flex flex-shrink-0 items-center gap-1.5 text-sm font-semibold text-ink-700">
        <CalendarClock size={16} className="text-leaf-600" />
        Scheduled
        <span className="text-ink-400 tabular-nums">{orders.length}</span>
      </span>
      <div className="min-w-0 flex-1 overflow-x-auto scrollbar-hide">
        <div className="flex w-max items-center gap-2">
          {orders.map((o) => {
            const soon = o.scheduled_for && new Date(o.scheduled_for).getTime() - now <= 30 * 60_000;
            return (
              <button
                key={o.id}
                onClick={() => onSelect(o)}
                className={cn(
                  "flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full pl-3.5 pr-2.5 text-sm font-medium transition-colors cursor-pointer",
                  soon
                    ? "bg-saffron-100 text-ink-900 hover:bg-saffron-200"
                    : "bg-surface text-ink-700 ring-1 ring-inset ring-ink-200 hover:bg-ink-50",
                )}
              >
                <span className="tabular-nums">#{o.order_number}</span>
                <span className="text-ink-400">·</span>
                <span className="font-semibold tabular-nums">{o.scheduled_for ? until(o.scheduled_for, now) : ""}</span>
                <ChevronRight size={14} className="text-ink-400" />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function ScheduledOrderSheet({
  order,
  loading,
  openingHours,
  schedulingSettings,
  onClose,
  onActivateNow,
  onReschedule,
  onDecline,
}: {
  order: BoardOrder;
  loading: boolean;
  openingHours: OpeningHours | null;
  schedulingSettings: SchedulingSettings;
  onClose: () => void;
  onActivateNow: (id: string) => Promise<boolean>;
  onReschedule: (id: string, slotIso: string) => Promise<boolean>;
  onDecline: (id: string, reason: string) => Promise<boolean>;
}) {
  const [mode, setMode] = useState<"detail" | "reschedule" | "decline">("detail");

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-scrim/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Scheduled order #${order.order_number}`}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[88vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-elevated shadow-overlay sm:rounded-3xl"
      >
        <header className="sticky top-0 flex items-start justify-between gap-3 bg-elevated px-5 pt-5 pb-3">
          <div>
            <p className="text-[17px] font-semibold text-ink-900">
              <span className="tabular-nums">#{order.order_number}</span>
              <span className="text-ink-400"> · </span>
              {order.customer_name}
            </p>
            {order.scheduled_for && (
              <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-leaf-700">
                <CalendarClock size={15} />
                {formatLagosSlotLabel(new Date(order.scheduled_for))}
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex size-9 items-center justify-center rounded-full bg-ink-50 text-ink-500 hover:bg-ink-100 cursor-pointer"
          >
            <X size={18} />
          </button>
        </header>

        {mode === "detail" && (
          <div className="px-5 pb-5">
            <ul className="space-y-3 border-t border-ink-100 pt-4">
              {order.order_items.map((item) => {
                const opts = Array.isArray(item.selected_options) ? (item.selected_options as OptionSnapshot[]) : [];
                return (
                  <li key={item.id}>
                    <p className="flex gap-2.5 text-lg font-semibold leading-6 text-ink-900">
                      <span className="min-w-[1.75rem] text-leaf-700 tabular-nums">{item.quantity}×</span>
                      {item.item_name}
                    </p>
                    {opts.length > 0 && (
                      <p className="ml-[2.375rem] text-[15px] text-ink-500">
                        {opts.flatMap((o) => o.choices).map((c) => c.choiceName).join(", ")}
                      </p>
                    )}
                    {item.special_request && (
                      <p className="ml-[2.375rem] mt-1.5 flex items-start gap-1.5 rounded-lg bg-saffron-100 px-2.5 py-1.5 text-[15px] text-ink-900">
                        <TriangleAlert size={15} className="mt-0.5 flex-shrink-0 text-saffron-700" />
                        {item.special_request}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
            {order.special_instructions && (
              <p className="mt-3 flex items-start gap-2 rounded-xl bg-saffron-100 px-3 py-2 text-[15px] text-ink-900">
                <StickyNote size={15} className="mt-0.5 flex-shrink-0 text-saffron-700" />
                {order.special_instructions}
              </p>
            )}
            <div className="mt-4 space-y-1 text-sm text-ink-500">
              <p>
                {order.fulfillment_type === "delivery" ? order.delivery_address || "Delivery" : "Pickup"}
              </p>
              <p className="tabular-nums">Paid · {formatKobo(order.total_kobo)}</p>
              {order.customer_phone && (
                <a
                  href={`tel:${order.customer_phone}`}
                  className="inline-flex items-center gap-1.5 font-medium text-leaf-700"
                >
                  <Phone size={14} />
                  {formatPhoneDisplay(order.customer_phone)}
                </a>
              )}
            </div>

            <div className="mt-5 space-y-2">
              <button
                onClick={async () => {
                  if (await onActivateNow(order.id)) onClose();
                }}
                disabled={loading}
                className="flex h-[52px] w-full items-center justify-center rounded-xl bg-brand text-base font-semibold text-on-brand hover:bg-brand-hover disabled:bg-ink-100 disabled:text-ink-400 cursor-pointer"
              >
                {loading ? "Starting…" : "Start now"}
              </button>
              <div className="flex gap-2">
                <button
                  onClick={() => setMode("reschedule")}
                  disabled={loading}
                  className="h-11 flex-1 rounded-xl text-[15px] font-semibold text-leaf-700 ring-1 ring-inset ring-leaf-700/80 hover:bg-leaf-50 cursor-pointer"
                >
                  Move time
                </button>
                <button
                  onClick={() => setMode("decline")}
                  disabled={loading}
                  className="h-11 flex-1 rounded-xl text-[15px] font-semibold text-pepper-600 hover:bg-pepper-50 cursor-pointer"
                >
                  Decline
                </button>
              </div>
            </div>
          </div>
        )}

        {mode === "reschedule" && (
          <div className="space-y-3 border-t border-ink-100 px-5 pt-4 pb-5">
            <p className="text-[15px] font-semibold text-ink-900">Pick a new time</p>
            <ScheduleSlotPicker
              openingHours={openingHours}
              schedulingSettings={schedulingSettings}
              value={null}
              onChange={async (iso) => {
                if (iso && (await onReschedule(order.id, iso))) onClose();
              }}
            />
            <button
              onClick={() => setMode("detail")}
              className="h-11 w-full rounded-xl text-[15px] font-semibold text-leaf-700 hover:bg-leaf-50 cursor-pointer"
            >
              Back
            </button>
          </div>
        )}

        {mode === "decline" && (
          <div className="border-t border-ink-100 px-5 pt-4 pb-5">
            <CancelPanel
              title={`Decline #${order.order_number}?`}
              subtitle="We'll text the customer. The refund is processed by hand."
              confirmLabel="Decline order"
              busyLabel="Declining…"
              loading={loading}
              onKeep={() => setMode("detail")}
              onCancel={async (reason) => {
                if (await onDecline(order.id, reason)) onClose();
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
