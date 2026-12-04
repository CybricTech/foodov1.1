"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Image from "next/image";
import {
  Check, Bike, Package,
  AlertCircle, ArrowLeft,
  Store, CalendarClock, Loader2, ExternalLink,
} from "lucide-react";
import {
  CUSTOMER_RIDER_LABELS,
  formatEtaMinutes,
  type CustomerRider,
} from "@/lib/delivery/rider-details";
import { transformImage } from "@/lib/images";
import { useRestaurant } from "@/components/storefront/restaurant-context";
import { OrderEtaCountdown } from "@/components/storefront/order-eta-countdown";
import { OrderStatusAnimation } from "@/components/storefront/order-status-animation";
import { formatKobo } from "@foodo/utils";
import { ORDER_PROGRESS_STEPS_DELIVERY, ORDER_PROGRESS_STEPS_PICKUP } from "@foodo/utils";
import {
  normalizeSchedulingSettings,
  canSelfCancelScheduledOrder,
  formatLagosSlotLabel,
  formatLagosSlotRangeLabel,
} from "@foodo/utils";
import { cn } from "@foodo/ui";
import { orderHeadline, stepLabel } from "@/lib/storefront/copy";
import type { Order } from "@foodo/database";

interface OrderWithItems extends Order {
  /** Set once a Bolt rider has accepted the delivery. */
  rider?: CustomerRider | null;
  order_items: Array<{
    id: string;
    item_name: string;
    item_price_kobo: number;
    quantity: number;
    line_total_kobo: number;
  }>;
}

export default function OrderTrackingPage() {
  const params = useParams<{ restaurant_slug: string; order_id: string }>();
  const { restaurant } = useRestaurant();

  const [order, setOrder] = useState<OrderWithItems | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // Arrived straight from paying (?placed=1): show "Payment confirmed".
  const [justPlaced, setJustPlaced] = useState(false);
  useEffect(() => {
    setJustPlaced(new URLSearchParams(window.location.search).get("placed") === "1");
  }, []);

  const brandColor = restaurant.primary_color ?? "#0D5C45";

  // Remember the order for this store so the "Your order is…" strip on the
  // store page can bring the customer back here, whichever way they paid.
  useEffect(() => {
    if (!order || order.status === "delivered" || order.status === "cancelled") return;
    try {
      localStorage.setItem(
        `kitchyn:lastOrder:${restaurant.slug}`,
        JSON.stringify({ orderId: order.id, savedAt: Date.now() })
      );
    } catch {}
  }, [order?.id, order?.status, restaurant.slug]); // eslint-disable-line react-hooks/exhaustive-deps

  // Orders are read through /api/orders/[id]/track on the service client. The
  // browser used to query `orders` directly, which only worked because the
  // table had a `USING (true)` policy that also let anyone enumerate every
  // order on the platform. That policy is gone, which also rules out a realtime
  // subscription here (realtime enforces RLS too), so status changes arrive by
  // polling instead — a tracking page does not need sub-second updates.
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    async function fetchOrder(initial: boolean) {
      try {
        const res = await fetch(`/api/orders/${params.order_id}/track`, {
          cache: "no-store",
        });
        if (cancelled) return;

        if (!res.ok) {
          // Only surface an error on first load; a failed poll keeps the last
          // known state on screen rather than blanking the page.
          if (initial) setError("Order not found");
          return;
        }

        const data = (await res.json()) as OrderWithItems;
        if (!cancelled) setOrder(data);
      } catch {
        if (!cancelled && initial) setError("Order not found");
      } finally {
        if (!cancelled && initial) setLoading(false);
      }
    }

    fetchOrder(true);
    timer = setInterval(() => fetchOrder(false), 12_000);

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
    };
  }, [params.order_id]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center" aria-label="Loading your order">
        <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4 text-center">
        <div className="space-y-3">
          <div className="flex justify-center">
            <AlertCircle size={48} className="text-ink-300" strokeWidth={1.5} />
          </div>
          <p className="text-ink-900 text-[17px] font-semibold">We couldn&rsquo;t find this order</p>
          <p className="text-ink-500 text-[15px]">Check the link, or find it from {restaurant.name}&rsquo;s &ldquo;Track an order&rdquo;.</p>
        </div>
      </div>
    );
  }

  const progressSteps =
    order.fulfillment_type === "delivery"
      ? ORDER_PROGRESS_STEPS_DELIVERY
      : ORDER_PROGRESS_STEPS_PICKUP;

  // assigned_to_rider is an internal dispatch state; from the customer's POV it
  // is the same step as in_transit ("On the way"). Map it before indexing so
  // the stepper lights up and the headline reads naturally.
  const customerFacingStatus =
    order.status === "assigned_to_rider" ? "in_transit" : order.status;

  const currentStepIndex = progressSteps.indexOf(
    customerFacingStatus as (typeof progressSteps)[number]
  );

  const isCancelled = order.status === "cancelled";
  const fulfillment = order.fulfillment_type as "delivery" | "pickup";
  const headline = orderHeadline(customerFacingStatus, fulfillment, restaurant.name);

  // ── Scheduled (pre-order) state ───────────────────────────────────────────
  // While booked-but-not-activated, the live countdown/stepper make no sense —
  // show a "Scheduled for [slot]" card (+ self-cancel until the cutoff)
  // instead. The moment activated_at flips (cron or merchant pull-forward),
  // the realtime UPDATE re-renders this page straight into the normal
  // tracking UI — no extra branching needed downstream.
  const schedRaw = order as unknown as {
    scheduled_for?: string | null;
    activated_at?: string | null;
  };
  const isScheduledPending =
    Boolean(schedRaw.scheduled_for) &&
    !schedRaw.activated_at &&
    (order.status === "pending" || order.status === "confirmed");

  return (
    <div className="min-h-screen bg-canvas pb-12">
      <header className="border-b border-ink-100 bg-surface">
        <div className="mx-auto flex h-14 max-w-[640px] items-center gap-2 px-2">
          <a
            href={`/${params.restaurant_slug}`}
            className="flex size-11 items-center justify-center rounded-full text-ink-700 hover:bg-ink-100"
            aria-label={`Back to ${restaurant.name}`}
          >
            <ArrowLeft size={20} />
          </a>
          {restaurant.logo_url ? (
            <div className="relative size-8 flex-shrink-0 overflow-hidden rounded-lg">
              <Image
                src={transformImage(restaurant.logo_url, { width: 64, height: 64 })}
                alt=""
                fill
                className="object-cover"
                unoptimized
              />
            </div>
          ) : (
            <div className="flex size-8 flex-shrink-0 items-center justify-center rounded-lg bg-ink-100">
              <Store size={16} className="text-ink-500" />
            </div>
          )}
          <div className="min-w-0">
            <p className="truncate text-[13px] text-ink-500">{restaurant.name}</p>
            <h1 className="text-[17px] font-semibold leading-tight text-ink-900">
              Order #{order.order_number}
            </h1>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[640px] space-y-4 px-4 pt-4">
        {/* ── Animated Status Card ─────────────────────────────────── */}
        <section
          aria-live="polite"
          className={cn(
            "flex flex-col items-center gap-4 rounded-2xl px-6 py-7 text-center",
            isCancelled ? "bg-pepper-50" : "bg-surface"
          )}
        >
          {justPlaced && !isCancelled && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-success-50 px-3 py-1 text-[13px] font-semibold text-success-600">
              <Check size={14} strokeWidth={3} />
              Payment confirmed
            </span>
          )}
          <OrderStatusAnimation
            status={order.status}
            size={96}
            brandColor={isCancelled ? "#EF4444" : brandColor}
          />
          <div>
            <p className={cn(
              "text-[26px] font-bold leading-tight tracking-tight",
              isCancelled ? "text-pepper-600" : "text-ink-900"
            )}>
              {isScheduledPending ? "Order scheduled" : headline.title}
            </p>
            {order.status === "cancelled" && order.cancellation_reason ? (
              <p className="mt-1.5 text-[15px] leading-relaxed text-ink-500">
                {order.cancellation_reason}
              </p>
            ) : (
              <p className="mt-1.5 text-[15px] leading-relaxed text-ink-500">
                {isScheduledPending
                  ? `${restaurant.name} will start on it at your booked time.`
                  : headline.detail}
              </p>
            )}
            {!isCancelled && order.status !== "delivered" && (
              <p className="mt-3 text-[12px] text-ink-400">This page updates by itself.</p>
            )}
          </div>
        </section>

        {/* Scheduled card (pre-orders, before activation) OR ETA countdown */}
        {isScheduledPending ? (
          <ScheduledOrderCard
            orderId={order.id}
            scheduledFor={schedRaw.scheduled_for as string}
            brandColor={brandColor}
          />
        ) : (
          <OrderEtaCountdown
            estimatedDeliveryAt={(order as unknown as { estimated_delivery_at?: string | null }).estimated_delivery_at ?? null}
            status={order.status}
          />
        )}

        {/* ── Live rider (Bolt) ───────────────────────────────────── */}
        {!isCancelled && order.rider && (
          <RiderTrackingCard rider={order.rider} brandColor={brandColor} />
        )}

        {/* ── Progress Stepper ─────────────────────────────────────── */}
        {!isCancelled && !isScheduledPending && (
          <div className="rounded-2xl bg-surface px-4 py-5">
            <h2 className="sr-only">Progress</h2>
            <div className="space-y-0">
              {progressSteps.map((stepStatus, idx) => {
                const isCompleted = idx <= currentStepIndex;
                const isActive = idx === currentStepIndex;
                const isLast = idx === progressSteps.length - 1;

                return (
                  <div key={stepStatus} className="flex items-start gap-3">
                    {/* Dot + line */}
                    <div className="flex flex-col items-center flex-shrink-0">
                      <div
                        className={cn(
                          "w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 transition-colors duration-300",
                          isCompleted ? "" : "bg-ink-100"
                        )}
                        style={isCompleted ? { backgroundColor: brandColor } : undefined}
                      >
                        {isCompleted ? (
                          <Check size={13} className="text-white" strokeWidth={2.5} />
                        ) : (
                          <span className="text-xs font-bold text-ink-300">{idx + 1}</span>
                        )}
                      </div>
                      {!isLast && (
                        <div
                          className={cn("w-0.5 h-6 transition-colors duration-300", isCompleted ? "" : "bg-ink-100")}
                          style={isCompleted ? { backgroundColor: `${brandColor}40` } : undefined}
                        />
                      )}
                    </div>

                    {/* Label */}
                    <div className={cn("pt-1", !isLast && "pb-4")}>
                      <p className={cn(
                        "text-[15px] font-semibold transition-colors",
                        isActive ? "text-ink-900" : isCompleted ? "text-ink-700" : "text-ink-300"
                      )}>
                        {stepLabel(stepStatus, fulfillment)}
                      </p>
                      {isActive && (
                        <p className="text-[13px] text-ink-500 mt-0.5">Now</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ── Order Items ──────────────────────────────────────────── */}
        <div className="overflow-hidden rounded-2xl bg-surface">
          <div className="px-4 pb-1 pt-4">
            <h2 className="text-[17px] font-semibold text-ink-900">Your order</h2>
          </div>
          <div className="divide-y divide-ink-50">
            {order.order_items.map((item) => (
              <div
                key={item.id}
                className="px-4 py-3 flex justify-between items-center"
              >
                <span className="text-[15px] text-ink-900">
                  <span className="font-semibold tabular-nums text-ink-500">{item.quantity}×</span>{" "}
                  {item.item_name}
                </span>
                <span className="text-[15px] tabular-nums text-ink-900">
                  {formatKobo(item.line_total_kobo)}
                </span>
              </div>
            ))}
          </div>
          <div className="px-4 py-3 flex justify-between border-t border-ink-100">
            <span className="text-[15px] font-semibold text-ink-900">Total</span>
            <span className="text-[15px] font-semibold tabular-nums text-ink-900">
              {formatKobo(order.total_kobo)}
            </span>
          </div>
        </div>

        {/* Order details */}
        <OrderDetailsCard order={order} brandColor={brandColor} />

        <a
          href={`/${params.restaurant_slug}`}
          className="flex h-12 items-center justify-center rounded-2xl bg-ink-100 text-[15px] font-semibold text-ink-900 hover:bg-ink-200"
        >
          Back to {restaurant.name}
        </a>
      </div>
    </div>
  );
}

/**
 * The "Scheduled for [slot]" card shown while a pre-order awaits activation.
 * Self-cancel stays available until scheduled_for − self_cancel_cutoff (the
 * server enforces the same rule); once the order is cancelled the realtime
 * UPDATE flips the whole page to the existing cancelled UI.
 */
function ScheduledOrderCard({
  orderId,
  scheduledFor,
  brandColor,
}: {
  orderId: string;
  scheduledFor: string;
  brandColor: string;
}) {
  const { restaurant } = useRestaurant();
  const schedulingSettings = normalizeSchedulingSettings(
    (restaurant as unknown as { scheduling_settings?: unknown }).scheduling_settings
  );

  const [confirming, setConfirming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState("");
  // Re-check the cutoff every 30s so the cancel button retires on time.
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  const slot = new Date(scheduledFor);
  const canCancel = canSelfCancelScheduledOrder(slot, schedulingSettings);

  async function handleCancel() {
    setCancelling(true);
    setCancelError("");
    try {
      const res = await fetch(`/api/orders/${orderId}/cancel`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCancelError(
          typeof (data as { error?: unknown }).error === "string"
            ? (data as { error: string }).error
            : "Couldn't cancel the order. Please try again."
        );
      }
      // On success the realtime UPDATE re-renders the page as cancelled.
    } catch {
      setCancelError("Couldn't cancel the order. Please try again.");
    } finally {
      setCancelling(false);
      setConfirming(false);
    }
  }

  return (
    <div className="rounded-2xl bg-surface px-4 py-5 space-y-4">
      <div className="flex items-center gap-3">
        <div
          className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0"
          style={{ backgroundColor: `${brandColor}14` }}
        >
          <CalendarClock size={20} style={{ color: brandColor }} />
        </div>
        <div>
          <p className="text-xs text-ink-400 font-medium">Scheduled for</p>
          <p className="text-base font-black text-ink-900">
            {formatLagosSlotRangeLabel(slot, schedulingSettings.slot_granularity_minutes)}
          </p>
        </div>
      </div>

      {canCancel && !confirming && (
        <button
          onClick={() => setConfirming(true)}
          className="w-full py-2.5 rounded-xl border border-pepper-200 text-pepper-500 text-sm font-medium hover:bg-pepper-50 transition-colors cursor-pointer"
        >
          Cancel order
        </button>
      )}

      {canCancel && confirming && (
        <div className="space-y-2">
          <p className="text-sm font-semibold text-ink-900 text-center">
            Cancel this scheduled order?
          </p>
          <div className="flex gap-2">
            <button
              onClick={handleCancel}
              disabled={cancelling}
              className="flex-1 bg-danger hover:bg-danger-hover disabled:opacity-60 text-white text-sm font-semibold py-2.5 rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-1.5"
            >
              {cancelling ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  Cancelling…
                </>
              ) : (
                "Yes, cancel it"
              )}
            </button>
            <button
              onClick={() => setConfirming(false)}
              disabled={cancelling}
              className="px-4 text-ink-500 border border-ink-200 text-sm font-medium rounded-xl hover:bg-ink-50 transition-colors cursor-pointer"
            >
              Keep it
            </button>
          </div>
        </div>
      )}

      {!canCancel && (
        <p className="text-xs text-ink-400 text-center">
          It&rsquo;s too close to your time to cancel here. Call {restaurant.name} if something changed.
        </p>
      )}

      {cancelError && (
        <p className="text-xs text-pepper-500 text-center">{cancelError}</p>
      )}
    </div>
  );
}

function OrderDetailsCard({ order, brandColor }: { order: OrderWithItems; brandColor: string }) {
  const { restaurant } = useRestaurant();
  const raw = order as unknown as Record<string, unknown>;

  const subtotalKobo     = typeof raw.subtotal_kobo      === "number" ? raw.subtotal_kobo      : 0;
  const deliveryFeeKobo  = typeof raw.delivery_fee_kobo  === "number" ? raw.delivery_fee_kobo  : 0;
  const vatKobo          = typeof raw.vat_kobo           === "number" ? raw.vat_kobo           : 0;
  const serviceFeeKobo   = typeof raw.service_fee_kobo   === "number" ? raw.service_fee_kobo   : 0;
  const discountKobo     = typeof raw.discount_kobo      === "number" ? raw.discount_kobo      : 0;
  const discountCode     = typeof raw.discount_code      === "string" ? raw.discount_code      : null;
  const specialInstructions = typeof raw.special_instructions === "string" ? raw.special_instructions : null;

  const placedAt = new Date(order.created_at);
  const placedAtDate = placedAt.toLocaleDateString("en-NG", {
    timeZone: "Africa/Lagos",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const placedAtTime = placedAt.toLocaleTimeString("en-NG", {
    timeZone: "Africa/Lagos",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

  const isDelivery = order.fulfillment_type === "delivery";

  return (
    <div className="rounded-2xl bg-surface px-4 py-5">
      <h2 className="mb-4 text-[17px] font-semibold text-ink-900">Details</h2>

      <div className="space-y-3">
        {/* Fulfillment row */}
        <div className="flex items-center gap-2.5">
          {isDelivery ? (
            <Bike size={15} className="text-ink-400 flex-shrink-0" strokeWidth={1.75} />
          ) : (
            <Package size={15} className="text-ink-400 flex-shrink-0" strokeWidth={1.75} />
          )}
          <span className="text-sm text-ink-900 font-medium">
            {isDelivery && order.delivery_address
              ? `Delivery to ${order.delivery_address}`
              : `Pickup from ${restaurant.address ?? restaurant.name}`}
          </span>
        </div>

        {/* Placed at */}
        <div className="flex items-center justify-between text-sm">
          <span className="text-ink-500">Placed</span>
          <span className="text-ink-900 font-medium">{placedAtDate} · {placedAtTime}</span>
        </div>

        {/* Booked slot — persists after activation so history still shows it */}
        {typeof raw.scheduled_for === "string" && (
          <div className="flex items-center justify-between text-sm">
            <span className="text-ink-500">Booked for</span>
            <span className="text-ink-900 font-medium">
              {formatLagosSlotLabel(new Date(raw.scheduled_for))}
            </span>
          </div>
        )}

        {/* Price breakdown */}
        {subtotalKobo > 0 && (
          <div className="border-t border-ink-100 pt-3 space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-ink-500">Subtotal</span>
              <span className="text-ink-900 font-medium">{formatKobo(subtotalKobo)}</span>
            </div>

            {isDelivery && deliveryFeeKobo > 0 && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-ink-500">Delivery</span>
                <span className="text-ink-900 font-medium">{formatKobo(deliveryFeeKobo)}</span>
              </div>
            )}

            {vatKobo > 0 && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-ink-500">VAT</span>
                <span className="text-ink-900 font-medium">{formatKobo(vatKobo)}</span>
              </div>
            )}

            {serviceFeeKobo > 0 && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-ink-500">Service fee</span>
                <span className="text-ink-900 font-medium">{formatKobo(serviceFeeKobo)}</span>
              </div>
            )}

            {discountKobo > 0 && (
              <div className="flex items-center justify-between text-sm">
                <span style={{ color: brandColor }}>
                  Discount{discountCode ? ` (${discountCode})` : ""}
                </span>
                <span className="font-medium" style={{ color: brandColor }}>
                  −{formatKobo(discountKobo)}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between text-sm border-t border-ink-100 pt-2">
              <span className="font-semibold text-ink-900">Total paid</span>
              <span className="font-semibold tabular-nums text-ink-900">{formatKobo(order.total_kobo)}</span>
            </div>
          </div>
        )}

        {/* Special instructions */}
        {specialInstructions && (
          <div className="border-t border-ink-100 pt-3">
            <p className="text-xs text-ink-500 font-medium mb-1.5">Your note</p>
            <div className="rounded-xl px-3 py-2.5" style={{ backgroundColor: `${brandColor}08` }}>
              <p className="text-sm text-ink-600 italic leading-relaxed">{specialInstructions}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * The customer's view of their Bolt rider: which leg they're on, how far out,
 * and a button to Bolt's live map. Refreshed by the page's 12-second poll.
 */
function RiderTrackingCard({ rider, brandColor }: { rider: CustomerRider; brandColor: string }) {
  const eta = rider.leg === "at_store" ? null : formatEtaMinutes(rider.etaSeconds);
  const etaLine =
    eta === null
      ? null
      : rider.leg === "to_customer"
        ? eta === "under a minute" ? "Arriving any moment" : `About ${eta} away`
        : `At the restaurant in about ${eta}`;

  return (
    <section
      aria-live="polite"
      className="rounded-2xl bg-surface px-4 py-4 space-y-3.5"
    >
      <div className="flex items-center gap-3">
        <div
          className="relative w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0"
          style={{ backgroundColor: `${brandColor}14` }}
        >
          <Bike size={20} style={{ color: brandColor }} />
          <span className="absolute -top-0.5 -right-0.5 flex h-3 w-3">
            <span
              className="absolute inline-flex h-full w-full rounded-full opacity-60 animate-ping"
              style={{ backgroundColor: brandColor }}
            />
            <span
              className="relative inline-flex h-3 w-3 rounded-full ring-2 ring-surface"
              style={{ backgroundColor: brandColor }}
            />
          </span>
        </div>
        <div className="min-w-0">
          <p className="text-[15px] font-bold text-ink-900 leading-snug">
            {CUSTOMER_RIDER_LABELS[rider.leg]}
          </p>
          {etaLine && <p className="text-sm text-ink-500 mt-0.5 tabular-nums">{etaLine}</p>}
        </div>
      </div>

      {rider.trackingUrl ? (
        <a
          href={rider.trackingUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-white transition-opacity hover:opacity-90 active:opacity-80"
          style={{ backgroundColor: brandColor }}
        >
          See your rider on the map
          <ExternalLink size={15} />
        </a>
      ) : (
        <p className="rounded-xl bg-ink-50 px-3 py-2.5 text-[13px] text-ink-500">
          The live map will appear here in a moment.
        </p>
      )}
    </section>
  );
}
