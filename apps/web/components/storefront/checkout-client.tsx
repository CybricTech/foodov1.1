"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Store, Bike, MapPin, Loader2, Ticket, X, Check, Navigation, Gift, CalendarClock, ChevronRight, Lock } from "lucide-react";
import { z } from "zod";
import posthog from "posthog-js";
import type { PaymentLinkLine } from "@foodo/utils";
import { useCartStore } from "@/lib/stores/cart";
import { useRestaurant } from "@/components/storefront/restaurant-context";
import { LoyaltyProgressCard } from "@/components/storefront/loyalty-progress-card";
import { ScheduleOrderSheet } from "@/components/storefront/schedule-order-sheet";
import { useStoreStatus } from "@/components/storefront/store-status";
import { checkoutGate } from "@/components/storefront/cart-sheet";
import { itemCountLabel, noticeText } from "@/lib/storefront/copy";
import {
  normalizeToE164,
  formatKobo,
  isValidNigerianPhone,
  normalizeSchedulingSettings,
  isWithinOpeningHours,
  formatLagosSlotRangeLabel,
  type OpeningHours,
} from "@foodo/utils";
import { cn } from "@foodo/ui";

const CustomerSchema = z.object({
  phone: z.string().refine(isValidNigerianPhone, "Enter a Nigerian mobile number, like 0812 345 6789."),
  firstName: z.string().trim().min(1, "Add your first name."),
  lastName: z.string().trim().min(1, "Add your last name."),
  email: z.string().email("That email doesn’t look right.").optional().or(z.literal("")),
});

/**
 * Error payloads from our own API routes are always strings, but a request can
 * also fail at the platform/gateway layer (e.g. a Vercel function timeout in a
 * flaky in-app browser), which returns a JSON body like
 * `{ error: { code, id, message } }`. Putting that object into error state and
 * rendering it as a React child throws "Objects are not valid as a React
 * child", so always coerce an API error field to a string here.
 */
function errorText(value: unknown, fallback: string): string {
  if (typeof value === "string" && value.trim()) return value;
  if (
    value &&
    typeof value === "object" &&
    typeof (value as { message?: unknown }).message === "string"
  ) {
    return (value as { message: string }).message;
  }
  return fallback;
}

export interface PreparedPaymentLink { token: string; customerName: string; items: PaymentLinkLine[]; retrying?: boolean }

export default function CheckoutClient({ preparedLink }: { preparedLink?: PreparedPaymentLink }) {
  const router = useRouter();
  const { restaurant } = useRestaurant();
  const cartItems = useCartStore((s) => s.items);
  const items = useMemo(() => preparedLink ? preparedLink.items.map((item, index) => ({
    ...item, price: item.priceKobo, lineTotal: item.priceKobo * item.quantity,
    imageUrl: undefined as string | undefined, optionsKey: `prepared-${index}`,
  })) : cartItems, [preparedLink, cartItems]);
  const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);
  const clearStoreCart = useCartStore((s) => s.clear);
  const clearCart = () => { if (!preparedLink) clearStoreCart(); };
  const removeItem = useCartStore((s) => s.removeItem);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Merchant fulfillment switches (090). ?? true keeps old cached restaurant
  // records (fetched before the columns existed) offering both methods.
  const allowsDelivery = restaurant.accepts_delivery ?? true;
  const allowsPickup = restaurant.accepts_pickup ?? true;

  const [fulfillmentType, setFulfillmentType] = useState<"pickup" | "delivery">(
    allowsDelivery ? "delivery" : "pickup"
  );

  // Clamp if the merchant's switches changed after mount (or state was
  // restored) so a disabled method can never stay selected.
  useEffect(() => {
    if (fulfillmentType === "delivery" && !allowsDelivery) setFulfillmentType("pickup");
    if (fulfillmentType === "pickup" && !allowsPickup) setFulfillmentType("delivery");
  }, [fulfillmentType, allowsDelivery, allowsPickup]);

  const [addressInput, setAddressInput] = useState("");
  const [selectedPlaceAddress, setSelectedPlaceAddress] = useState("");
  const [predictions, setPredictions] = useState<Array<{ description: string; place_id: string }>>([]);
  // The Google place_id of the prediction the customer actually picked.
  // Passed to the fee API + checkout so the server measures distance to the
  // exact place — never re-geocoding a free-text string that can snap to a
  // same-named street elsewhere (GD-1331: "Mallam el rufai street …Lugbe"
  // resolved 9.3km to Wuse instead of 22.2km to River Park → ₦1.9k undercharge).
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  // Exact destination coordinates for the picked suggestion or device GPS.
  // When set, these are the priced destination — Distance Matrix measures to
  // the pin, never re-geocoding a string (GD-1331 fix, generalized to coords).
  const [selectedLat, setSelectedLat] = useState<number | null>(null);
  const [selectedLng, setSelectedLng] = useState<number | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [showPredictions, setShowPredictions] = useState(false);
  const [placesSearching, setPlacesSearching] = useState(false);
  const [deliveryFeeKobo, setDeliveryFeeKobo] = useState<number | null>(null);
  const [deliveryFeeLoading, setDeliveryFeeLoading] = useState(false);
  const [deliveryFeeError, setDeliveryFeeError] = useState("");
  const [distanceKm, setDistanceKm] = useState<number | null>(null);
  const [durationMinutes, setDurationMinutes] = useState<number | null>(null);

  const predictionsDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const predictionsAbortRef = useRef<AbortController | null>(null);
  // Set in onSuccess so the empty-cart redirect below doesn't race the
  // navigation to /orders/pending. Without this guard a slow live Paystack
  // payment trips the 30s timeout (which flips loading → false), and when
  // onSuccess later clears the cart the effect fires router.replace → storefront.
  const paidRef = useRef(false);

  const [aptSuiteFloor, setAptSuiteFloor] = useState("");
  const [restaurantNote, setRestaurantNote] = useState("");

  const [serviceChargePct, setServiceChargePct] = useState(0);
  const [serviceChargeFixedKobo, setServiceChargeFixedKobo] = useState(0);

  // Discounts (preview only — server recomputes the authoritative amount)
  const [promoInput, setPromoInput] = useState("");
  const [appliedCode, setAppliedCode] = useState("");
  const [discount, setDiscount] = useState<{
    label: string;
    code: string | null;
    type: string;
    discountKobo: number;
    freeDelivery: boolean;
  } | null>(null);
  const [discountError, setDiscountError] = useState("");
  const [discountChecking, setDiscountChecking] = useState(false);
  // What the loyalty reward takes off this order (reported by the loyalty card).
  const [loyaltyReward, setLoyaltyReward] = useState<{ subtotalKobo: number; deliveryKobo: number }>(
    { subtotalKobo: 0, deliveryKobo: 0 }
  );

  const [phone, setPhone] = useState("");
  const [firstName, setFirstName] = useState(preparedLink?.customerName.split(" ")[0] ?? "");
  const [lastName, setLastName] = useState(preparedLink?.customerName.split(" ").slice(1).join(" ") ?? "");
  const [email, setEmail] = useState("");
  // Set when a returning customer's number is recognised ("Welcome back, Ada.").
  const [welcomeName, setWelcomeName] = useState("");
  const storeStatus = useStoreStatus();

  // ── Scheduled orders (pre-ordering) ────────────────────────────────────────
  // scheduling_settings/opening_hours were added after type generation, so they
  // come off the context row via the same extended-cast pattern as closed-notice.
  const restExt = restaurant as unknown as {
    opening_hours?: OpeningHours | null;
    scheduling_settings?: unknown;
  };
  const schedulingSettings = useMemo(
    () => normalizeSchedulingSettings(restExt.scheduling_settings),
    [restExt.scheduling_settings]
  );
  // A manual "Accept orders" OFF blocks scheduling too (unexpected closure —
  // we can't promise a future slot); only schedule-based closure is bookable.
  const schedulingEnabled = schedulingSettings.enabled && restaurant.accepts_orders;
  const [whenMode, setWhenMode] = useState<"now" | "later">("now");
  const [scheduledFor, setScheduledFor] = useState<string | null>(null);
  const [showScheduleSheet, setShowScheduleSheet] = useState(false);
  // Outside opening hours right now? Then "Now" is impossible — auto-select
  // "Schedule for later" so the closed-store order-ahead flow needs zero taps.
  const [scheduleClosed, setScheduleClosed] = useState(false);
  useEffect(() => {
    const hours = restExt.opening_hours;
    function check() {
      setScheduleClosed(
        !!hours && Object.keys(hours).length > 0 && !isWithinOpeningHours(hours)
      );
    }
    check();
    const id = setInterval(check, 60_000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restExt.opening_hours]);
  useEffect(() => {
    if (scheduleClosed && schedulingEnabled) setWhenMode("later");
  }, [scheduleClosed, schedulingEnabled]);
  // Store is closed right now (so "Now" isn't an option) — surface a brief
  // toast explaining why, THEN open the schedule sheet, so the closed-store
  // order-ahead flow still needs zero taps but doesn't feel like the sheet
  // just materializes out of nowhere the instant checkout loads. Ref-guarded
  // so it doesn't refire as scheduleClosed re-evaluates every 60s, or reopen
  // a sheet the customer already dismissed.
  const [showClosedToast, setShowClosedToast] = useState(false);
  const autoOpenedForClosedRef = useRef(false);
  useEffect(() => {
    if (
      scheduleClosed &&
      schedulingEnabled &&
      !autoOpenedForClosedRef.current
    ) {
      autoOpenedForClosedRef.current = true;
      setShowClosedToast(true);
      const toastTimer = setTimeout(() => setShowClosedToast(false), 2400);
      const openTimer = setTimeout(() => setShowScheduleSheet(true), 900);
      return () => {
        clearTimeout(toastTimer);
        clearTimeout(openTimer);
      };
    }
  }, [scheduleClosed, schedulingEnabled]);

  // Made to Order (088): re-verified live against the CURRENT menu config on
  // every cart change — carts persist indefinitely in localStorage, so an
  // item's flag/lead-time can have changed since it was added.
  const [requiredLeadHours, setRequiredLeadHours] = useState(0);
  useEffect(() => {
    const ids = items.map((i) => i.menuItemId);
    if (ids.length === 0) {
      setRequiredLeadHours(0);
      return;
    }
    const controller = new AbortController();
    fetch("/api/checkout/made-to-order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ menuItemIds: ids }),
      signal: controller.signal,
    })
      .then((r) => r.json())
      .then((d) => setRequiredLeadHours(Number(d.requiredLeadHours ?? 0)))
      .catch(() => {});
    return () => controller.abort();
  }, [items]);
  const madeToOrderRequired = requiredLeadHours > 0;
  // A Made to Order item flagged while pre-orders are switched off is a
  // merchant misconfiguration (menu editor gates this, but defensively
  // handle it) — there's no valid slot to offer, so block checkout outright
  // rather than leaving "Now" disabled with no way forward.
  const madeToOrderBlocked = madeToOrderRequired && !schedulingEnabled;
  // A Made to Order item forces scheduling on and floors the picker's
  // earliest slot at the item's required notice — never shorter than the
  // restaurant's own minimum, only ever longer.
  const effectiveSchedulingSettings = madeToOrderRequired
    ? {
        ...schedulingSettings,
        min_lead_minutes: Math.max(schedulingSettings.min_lead_minutes, requiredLeadHours * 60),
      }
    : schedulingSettings;
  useEffect(() => {
    if (madeToOrderRequired) setWhenMode("later");
  }, [madeToOrderRequired]);
  const isScheduling = (schedulingEnabled && whenMode === "later") || madeToOrderRequired;

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  // Checkout opens straight onto the page — no phone screen first (4 Dec
  // 2026). checkout_started fires on arrival, as it did when the phone
  // screen was passed.
  useEffect(() => {
    posthog.capture("checkout_started", {
      restaurant_id: restaurant.id,
      restaurant_name: restaurant.name,
      item_count: items.reduce((s, i) => s + i.quantity, 0),
      subtotal_kobo: subtotal,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    fetch("/api/checkout/service-fee")
      .then((r) => r.json())
      .then((d) => {
        setServiceChargePct(Number(d.pct ?? 0));
        setServiceChargeFixedKobo(Number(d.fixedKobo ?? 0));
      })
      .catch(() => {});
  }, []);

  // Re-evaluate the best discount (entered code or automatic) whenever the cart
  // basis changes. The server is authoritative — this only powers the preview.
  useEffect(() => {
    if (!restaurant?.id || subtotal <= 0) {
      setDiscount(null);
      return;
    }
    const controller = new AbortController();
    const grossDelivery = fulfillmentType === "delivery" ? (deliveryFeeKobo ?? 0) : 0;
    fetch("/api/checkout/quote-discount", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        restaurantId: restaurant.id,
        code: appliedCode || undefined,
        subtotalKobo: subtotal,
        deliveryFeeKobo: grossDelivery,
        fulfillmentType,
        // Exact destination so geo-fenced free-delivery offers preview correctly.
        destLat: fulfillmentType === "delivery" && selectedLat !== null ? selectedLat : undefined,
        destLng: fulfillmentType === "delivery" && selectedLng !== null ? selectedLng : undefined,
        // Normalized to match how redemptions are stored, so per-customer
        // limits preview accurately.
        customerPhone: isValidNigerianPhone(phone) ? normalizeToE164(phone) : undefined,
      }),
      signal: controller.signal,
    })
      .then((r) => r.json())
      .then((d) => {
        if (d.discount) {
          setDiscount(d.discount);
          setDiscountError("");
        } else {
          setDiscount(null);
          if (appliedCode && d.error) {
            setDiscountError(errorText(d.error, "That code can't be applied."));
            setAppliedCode("");
          }
        }
      })
      .catch(() => {});
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restaurant?.id, subtotal, fulfillmentType, deliveryFeeKobo, appliedCode, phone, selectedLat, selectedLng]);

  async function applyPromo() {
    const code = promoInput.trim().toUpperCase();
    if (!code) return;
    setDiscountChecking(true);
    setDiscountError("");
    const grossDelivery = fulfillmentType === "delivery" ? (deliveryFeeKobo ?? 0) : 0;
    try {
      const res = await fetch("/api/checkout/quote-discount", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurantId: restaurant.id,
          code,
          subtotalKobo: subtotal,
          deliveryFeeKobo: grossDelivery,
          fulfillmentType,
          destLat: fulfillmentType === "delivery" && selectedLat !== null ? selectedLat : undefined,
          destLng: fulfillmentType === "delivery" && selectedLng !== null ? selectedLng : undefined,
          customerPhone: isValidNigerianPhone(phone) ? normalizeToE164(phone) : undefined,
        }),
      });
      const d = await res.json();
      if (d.discount && d.discount.code === code) {
        // The entered code is the best offer — apply it.
        setDiscount(d.discount);
        setAppliedCode(code);
        setPromoInput("");
        posthog.capture("promo_code_applied", {
          restaurant_id: restaurant.id,
          promo_code: code,
          discount_type: d.discount.type,
          discount_kobo: d.discount.discountKobo,
          free_delivery: d.discount.freeDelivery,
        });
      } else if (d.error) {
        // The code itself couldn't be used (expired, below minimum, etc.).
        setDiscountError(errorText(d.error, "That code can't be applied."));
      } else if (d.discount) {
        // The code is valid but an automatic offer already matches or beats it.
        setDiscount(d.discount);
        setDiscountError("A better offer is already applied to your order.");
      } else {
        setDiscountError("That code can't be applied.");
      }
    } catch {
      setDiscountError("Couldn't check that code. Please try again.");
    } finally {
      setDiscountChecking(false);
    }
  }

  function removePromo() {
    setAppliedCode("");
    setDiscount(null);
    setDiscountError("");
    setPromoInput("");
  }

  // Detect bfcache restore (iOS Safari) and reload to prevent stale checkout bundles
  useEffect(() => {
    function handlePageShow(e: PageTransitionEvent) {
      if (e.persisted) {
        window.location.reload();
      }
    }
    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
  }, []);

  // NOTE: there is deliberately NO free-text pricing path. The delivery fee is
  // only ever computed from a *selected* registered place (an autocomplete
  // suggestion or a saved address) or from device GPS — never from whatever the
  // customer typed. Pricing raw text let Google resolve an ambiguous address to
  // the wrong location and undercharge (e.g. GD-1415: "Mallam el rufai street"
  // → Garki, 9.3km, instead of River Park Estate, Lugbe, ~22km). The address
  // box is a search field, not a free-text field — like Bolt.

  const [savedAddresses, setSavedAddresses] = useState<
    Array<{ id: string; address: string; label: string | null; is_default: boolean; lat: number | null; lng: number | null }>
  >([]);
  const [phoneLoading, setPhoneLoading] = useState(false);

  useEffect(() => {
    if (fulfillmentType === "pickup") {
      setAddressInput("");
      setSelectedPlaceAddress("");
      setSelectedPlaceId(null);
      setSelectedLat(null);
      setSelectedLng(null);
      setPredictions([]);
      setShowPredictions(false);
      setDeliveryFeeKobo(null);
      setDeliveryFeeError("");
      setDistanceKm(null);
      setDurationMinutes(null);
      setAptSuiteFloor("");
      // Note: restaurantNote is intentionally NOT cleared — it applies to both
      // pickup and delivery now, so it should survive switching fulfillment type.
    }
  }, [fulfillmentType]);

  // Address autocomplete and place resolution are now served by our own
  // /api/places/* proxy (server-side key), so there is no Google Maps JS to
  // load in the browser — the old in-browser SDK silently failed in production
  // because NEXT_PUBLIC_GOOGLE_MAPS_API_KEY was never set, leaving every order
  // free-text priced.

  // Resolve a picked suggestion to coordinates, then price from those coords.
  // Trust hierarchy on the server: coordinates > place_id > free text — so a
  // failed resolve still prices correctly via place_id.
  async function selectPrediction(description: string, placeId: string | null) {
    let lat: number | null = null;
    let lng: number | null = null;
    if (placeId) {
      try {
        const res = await fetch(
          `/api/places/resolve?placeId=${encodeURIComponent(placeId)}`
        );
        if (res.ok) {
          const data = await res.json();
          if (typeof data.lat === "number" && typeof data.lng === "number") {
            lat = data.lat;
            lng = data.lng;
          }
        }
      } catch {
        // fall through — fee falls back to place_id, then text
      }
    }
    await calculateDeliveryFee(description, undefined, placeId, lat, lng);
  }

  // Device GPS → coordinates are the priced destination; the reverse-geocoded
  // string is only a label for the customer and rider.
  async function useMyLocation() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setDeliveryFeeError("Location isn't available on this device — please type your address.");
      return;
    }
    setGpsLoading(true);
    setDeliveryFeeError("");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        let label = `Pinned location (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
        try {
          const res = await fetch(`/api/places/reverse-geocode?lat=${lat}&lng=${lng}`);
          if (res.ok) {
            const data = await res.json();
            if (data.address) label = data.address as string;
          }
        } catch {
          // keep the coordinate label — pricing never depends on this
        }
        setAddressInput(label);
        setSelectedPlaceAddress(label);
        setPredictions([]);
        setShowPredictions(false);
        setGpsLoading(false);
        await calculateDeliveryFee(label, undefined, null, lat, lng);
      },
      (err) => {
        setGpsLoading(false);
        setDeliveryFeeError(
          err.code === err.PERMISSION_DENIED
            ? "Location permission denied — please type your address."
            : "Couldn't get your location — please type your address."
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  }

  async function calculateDeliveryFee(
    address: string,
    signal?: AbortSignal,
    placeId?: string | null,
    lat?: number | null,
    lng?: number | null
  ) {
    setDeliveryFeeLoading(true);
    setDeliveryFeeError("");
    const hasCoords = typeof lat === "number" && typeof lng === "number";
    try {
      const url =
        `/api/delivery/fee?restaurantId=${restaurant.id}&destinationAddress=${encodeURIComponent(address)}` +
        (hasCoords ? `&destLat=${lat}&destLng=${lng}` : "") +
        (placeId ? `&placeId=${encodeURIComponent(placeId)}` : "");
      const res = await fetch(url, signal ? { signal } : undefined);
      // If this request was aborted after it completed, discard the response so
      // the result for a stale address is never committed to state.
      if (signal?.aborted) return;
      const text = await res.text();
      if (signal?.aborted) return;
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        setDeliveryFeeError("Server returned an invalid response. Please try again.");
        setDeliveryFeeKobo(null);
        return;
      }
      if (!res.ok) {
        setDeliveryFeeError(errorText(data.error, "Could not calculate delivery fee"));
        setDeliveryFeeKobo(null);
      } else {
        setDeliveryFeeKobo(data.feeKobo);
        setDistanceKm(data.distanceKm);
        setDurationMinutes(data.durationMinutes);
        // Accept manually-typed addresses too — not just Google Places predictions
        setSelectedPlaceAddress(address);
        // Remember which place_id this fee was computed for (null = free text),
        // so checkout re-verification measures the same destination.
        setSelectedPlaceId(placeId ?? null);
        // Coordinates are the highest-trust destination — carry them to the
        // submit payload so the server re-prices to the exact pin, and so
        // geo-fenced offers (e.g. free delivery to a campus) can match. Prefer
        // the exact picked/GPS coords; otherwise use the point the fee API
        // resolved for a typed address.
        const respLat = typeof data.destLat === "number" ? data.destLat : null;
        const respLng = typeof data.destLng === "number" ? data.destLng : null;
        setSelectedLat(hasCoords ? (lat as number) : respLat);
        setSelectedLng(hasCoords ? (lng as number) : respLng);
      }
    } catch (err) {
      // AbortError is expected when the effect cleans up — don't surface it as a UI error.
      if (err instanceof DOMException && err.name === "AbortError") return;
      setDeliveryFeeError("Could not calculate delivery fee. Please try again.");
    } finally {
      // Only clear the loading spinner if this request wasn't superseded.
      if (!signal?.aborted) {
        setDeliveryFeeLoading(false);
      }
    }
  }

  useEffect(() => {
    if (items.length === 0 && !loading && !paidRef.current) {
      router.replace(`/${restaurant.slug}`);
    }
  }, [items.length, restaurant.slug, router, loading]);

  // As soon as a valid number is typed, recognise the customer: fill their
  // name, email and saved addresses, and join this browser session to the
  // same PostHog person the server's checkout events use. Once per number.
  const lookedUpRef = useRef("");
  useEffect(() => {
    if (preparedLink || !isValidNigerianPhone(phone)) return;
    const e164 = normalizeToE164(phone);
    if (lookedUpRef.current === e164) return;
    const t = setTimeout(() => {
      lookedUpRef.current = e164;
      posthog.identify(e164, { phone: e164 });
      void lookupCustomer();
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone, preparedLink]);

  if (items.length === 0) return null;

  async function lookupCustomer() {
    if (!isValidNigerianPhone(phone)) return;
    setPhoneLoading(true);
    const normalized = normalizeToE164(phone);
    // Hard ceiling. The lookup is purely an autofill convenience; it never
    // blocks the customer, who can keep typing while it runs.
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    try {
      const res = await fetch(
        `/api/customers/lookup?phone=${encodeURIComponent(normalized)}&restaurantId=${restaurant.id}`,
        { signal: controller.signal }
      );
      if (res.ok) {
        const data = await res.json();
        if (data.full_name) {
          // Fill only what the customer hasn't typed themselves.
          const parts = (data.full_name as string).trim().split(/\s+/);
          setFirstName((v) => v || (parts[0] ?? ""));
          setLastName((v) => v || parts.slice(1).join(" "));
          if (parts[0]) setWelcomeName(parts[0]);
        }
        if (data.email) setEmail((v) => v || data.email);
        if (data.addresses) {
          setSavedAddresses(data.addresses);
        }
      }
    } catch {
      // Silent for both AbortError (timeout) and network errors — the user
      // proceeds without autofill rather than being stuck on the gate.
    } finally {
      clearTimeout(timeout);
      setPhoneLoading(false);
    }
  }

  function selectSavedAddress(addr: {
    address: string;
    lat: number | null;
    lng: number | null;
  }) {
    setAddressInput(addr.address);
    setSelectedPlaceAddress(addr.address);
    // Coordinate-backed saved addresses re-price with zero geocoding; legacy
    // rows (no coords) fall back to text pricing.
    calculateDeliveryFee(addr.address, undefined, null, addr.lat, addr.lng);
  }

  function validate(): boolean {
    const errors: Record<string, string> = {};
    const result = CustomerSchema.safeParse({ phone, firstName, lastName, email });
    if (!result.success) {
      result.error.issues.forEach((i) => {
        errors[i.path[0] as string] = i.message;
      });
    }
    if (fulfillmentType === "delivery") {
      if (!addressInput.trim()) {
        errors.deliveryAddress = "Add your delivery address.";
      } else if (selectedLat === null || deliveryFeeKobo === null) {
        // A registered place must be selected (suggestion / saved / GPS) — typed
        // text alone is never accepted, so it can't resolve to the wrong place.
        errors.deliveryAddress = "Choose your address from the list.";
      }
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handlePay() {
    if (!validate()) return;
    setLoading(true);
    setError("");

    try {
      const normalizedPhone = normalizeToE164(phone);
      const res = await fetch("/api/checkout/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurantId: restaurant.id,
          paymentLinkToken: preparedLink?.token,
          customerName: `${firstName} ${lastName}`.trim(),
          customerPhone: normalizedPhone,
          customerEmail: email || undefined,
          fulfillmentType,
          deliveryAddress: selectedPlaceAddress
            ? aptSuiteFloor.trim()
              ? `${selectedPlaceAddress}, ${aptSuiteFloor.trim()}`
              : selectedPlaceAddress
            : undefined,
          deliveryBaseAddress: selectedPlaceAddress || undefined,
          deliveryAptUnit: aptSuiteFloor.trim() || undefined,
          deliveryPlaceId:
            fulfillmentType === "delivery" && selectedPlaceId
              ? selectedPlaceId
              : undefined,
          deliveryLat:
            fulfillmentType === "delivery" && selectedLat !== null
              ? selectedLat
              : undefined,
          deliveryLng:
            fulfillmentType === "delivery" && selectedLng !== null
              ? selectedLng
              : undefined,
          specialInstructions: restaurantNote.trim() || undefined,
          scheduledFor: isScheduling && scheduledFor ? scheduledFor : undefined,
          deliveryFeeKobo: fulfillmentType === "delivery" ? (deliveryFeeKobo ?? 0) : 0,
          deliveryDistanceKm: distanceKm ?? undefined,
          discountCode: appliedCode || undefined,
          items: items.map((item) => ({
            menuItemId: item.menuItemId,
            name: item.name,
            priceKobo: item.price,
            quantity: item.quantity,
            selectedOptions: item.selectedOptions,
            // The item sheet's "Special requests" note. Omitting it here is how
            // "without coconut" reached an allergic customer's plate: the note
            // rendered in the cart and on this page, so it looked delivered,
            // but it died at this boundary and never reached the kitchen.
            specialRequest: item.specialRequest,
          })),
        }),
      });

      const initData = await res.json();
      if (!res.ok) {
        // Items a merchant switched off while they sat in the cart are rejected
        // server-side (409). Strip them so the shown total matches what can
        // actually be ordered and the customer can retry without hunting.
        if (!preparedLink && Array.isArray(initData.unavailableItemIds)) {
          const dead = new Set<string>(initData.unavailableItemIds);
          items
            .filter((i) => dead.has(i.menuItemId))
            .forEach((i) => removeItem(i.menuItemId, i.optionsKey));
        }
        if (preparedLink && initData.reopenPaymentLink) {
          window.location.reload();
          return;
        }
        setError(errorText(initData.error, "Payment initialization failed"));
        setLoading(false);
        return;
      }

      // Test merchant (is_test): the order was created server-side with no
      // charge — go straight to its confirmation page.
      if (initData.provider === "test" && initData.orderId) {
        clearCart();
        router.push(`/${restaurant.slug}/orders/${initData.orderId}?placed=1`);
        return;
      }

      if (preparedLink && initData.checkoutUrl) {
        window.location.assign(initData.checkoutUrl);
        return;
      }

      const popupEmail = email || `${normalizedPhone?.replace(/\D/g, "")}@foodo.ng`;

      posthog.capture("payment_initiated", {
        restaurant_id: restaurant.id,
        restaurant_name: restaurant.name,
        provider: initData.provider,
        fulfillment_type: fulfillmentType,
        scheduled_for: isScheduling && scheduledFor ? scheduledFor : null,
        item_count: items.reduce((s, i) => s + i.quantity, 0),
        subtotal_kobo: subtotal,
        delivery_fee_kobo: fulfillmentType === "delivery" ? (deliveryFeeKobo ?? 0) : 0,
        total_kobo: initData.totalKobo,
        discount_code: appliedCode || null,
        discount_kobo: discount?.discountKobo ?? 0,
      });

      if (initData.provider === "paystack") {
        // ── Paystack inline.js v2 flow ────────────────────────────────────
        const PaystackPop = await loadPaystackScript();
        let paystackTimeout: ReturnType<typeof setTimeout> | null = null;
        const clearPaystackTimeout = () => {
          if (paystackTimeout) clearTimeout(paystackTimeout);
        };

        const callbacks = {
          // Fires when the inline iframe finishes loading — clears the
          // safety-net timeout so a slow 3DS/OTP handoff doesn't trip it.
          onLoad: () => {
            clearPaystackTimeout();
          },
          onSuccess: () => {
            paidRef.current = true;
            clearPaystackTimeout();
            clearCart();
            router.push(
              `/${restaurant.slug}/orders/pending?ref=${initData.paystackRef}&provider=paystack`
            );
          },
          onCancel: () => {
            clearPaystackTimeout();
            posthog.capture("payment_cancelled", {
              restaurant_id: restaurant.id,
              provider: "paystack",
              total_kobo: initData.totalKobo,
            });
            setError("Payment was cancelled. You can try again.");
            setLoading(false);
          },
          onError: (err: { message: string }) => {
            clearPaystackTimeout();
            console.error("[Checkout] Paystack onError:", err);
            setError(err.message || "Payment gateway error. Please try again.");
            setLoading(false);
          },
        };

        try {
          const popup = new PaystackPop();
          if (initData.accessCode) {
            popup.resumeTransaction(initData.accessCode, callbacks);
          } else {
            popup.newTransaction({
              key: process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY!,
              email: popupEmail,
              amount: initData.totalKobo,
              currency: "NGN",
              reference: initData.paystackRef,
              ...callbacks,
            });
          }
        } catch (e) {
          clearPaystackTimeout();
          console.error("[Checkout] Paystack popup failed to open:", e);
          setError("Payment gateway failed to open. Please try again.");
          setLoading(false);
          return;
        }

        paystackTimeout = setTimeout(() => {
          setLoading(false);
          setError(
            "Payment gateway timed out. If this keeps happening, the site domain may need to be registered with Paystack."
          );
        }, 30000);
        return;
      }

      // ── Monnify Web SDK flow ────────────────────────────────────────────
      const MonnifySDK = await loadMonnifyScript();
      let monnifyTimeout: ReturnType<typeof setTimeout> | null = null;
      const clearMonnifyTimeout = () => {
        if (monnifyTimeout) clearTimeout(monnifyTimeout);
      };

      // The SDK opens an inline checkout pane. Server-side we already pre-
      // initialized the transaction (paymentReference bound to a payment row);
      // the SDK call here just drives the UI.
      try {
        MonnifySDK.initialize({
          // Monnify amounts are in NGN (decimals), not kobo.
          amount: initData.totalKobo / 100,
          currency: "NGN",
          reference: initData.monnifyRef,
          customerFullName: `${firstName} ${lastName}`.trim(),
          customerEmail: popupEmail,
          apiKey: process.env.NEXT_PUBLIC_MONNIFY_API_KEY!,
          contractCode: process.env.NEXT_PUBLIC_MONNIFY_CONTRACT_CODE!,
          paymentDescription: `Order at ${restaurant.name}`,
          paymentMethods: ["ACCOUNT_TRANSFER", "CARD"],
          metadata: { paymentId: initData.paymentId },
          onLoadComplete: () => {
            clearMonnifyTimeout();
          },
          onComplete: (response: { paymentStatus?: string; paymentReference?: string }) => {
            clearMonnifyTimeout();
            if (
              response?.paymentStatus === "PAID" ||
              response?.paymentStatus === "OVERPAID"
            ) {
              paidRef.current = true;
              clearCart();
            }
            const actualRef = response?.paymentReference ?? initData.monnifyRef;
            router.push(
              `/${restaurant.slug}/orders/pending?ref=${actualRef}&pid=${initData.paymentId}&provider=monnify`
            );
          },
          onClose: (data: { paymentStatus?: string }) => {
            clearMonnifyTimeout();
            if (data?.paymentStatus !== "PAID" && data?.paymentStatus !== "OVERPAID") {
              posthog.capture("payment_cancelled", {
                restaurant_id: restaurant.id,
                provider: "monnify",
                total_kobo: initData.totalKobo,
              });
              setError("Payment was cancelled. You can try again.");
              setLoading(false);
            }
          },
        });
      } catch (e) {
        clearMonnifyTimeout();
        console.error("[Checkout] Monnify popup failed to open:", e);
        setError("Payment gateway failed to open. Please try again.");
        setLoading(false);
        return;
      }
      monnifyTimeout = setTimeout(() => {
        setLoading(false);
        setError(
          "Payment gateway timed out. If this keeps happening, please refresh and try again."
        );
      }, 30000);
    } catch (e) {
      console.error(e);
      setError("Something went wrong. Please try again.");
      setLoading(false);
    }
  }

  const effectiveDeliveryFee = fulfillmentType === "delivery" ? (deliveryFeeKobo ?? 0) : 0;
  // Promo discount: subtotal portion lowers the VAT/service base; total benefit
  // (incl. any free-delivery waiver) is subtracted from the grand total.
  const discountSubtotalKobo = discount && !discount.freeDelivery ? discount.discountKobo : 0;
  const discountTotalKobo = discount?.discountKobo ?? 0;
  // Loyalty reward — 0 when a promo is applied (promo wins, mirroring the
  // server). Its subtotal portion also lowers the VAT/service base; a delivery
  // waiver only reduces the grand total.
  const loyaltySubtotalKobo = loyaltyReward.subtotalKobo;
  const loyaltyTotalKobo = loyaltyReward.subtotalKobo + loyaltyReward.deliveryKobo;
  const discountedSubtotal = subtotal - discountSubtotalKobo - loyaltySubtotalKobo;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const vatPct = (restaurant as any).vat_percentage ? Number((restaurant as any).vat_percentage) : 0;
  const vatKobo = vatPct > 0 ? Math.round(discountedSubtotal * vatPct / 100) : 0;
  const serviceFeeKobo =
    serviceChargePct > 0 || serviceChargeFixedKobo > 0
      ? Math.round(discountedSubtotal * serviceChargePct) + serviceChargeFixedKobo
      : 0;
  const total =
    subtotal + effectiveDeliveryFee + vatKobo + serviceFeeKobo - discountTotalKobo - loyaltyTotalKobo;
  const itemCount = items.reduce((s, i) => s + i.quantity, 0);

  // What the pay button can honestly do right now (same rule as the cart).
  const gate = checkoutGate(storeStatus, restaurant.name);
  const storeClosed = !!gate;
  const needsAddress = fulfillmentType === "delivery" && !deliveryFeeLoading && deliveryFeeKobo === null;
  const needsTime = isScheduling && !scheduledFor;

  const payDisabled =
    loading ||
    storeClosed ||
    madeToOrderBlocked ||
    (fulfillmentType === "delivery" && (deliveryFeeLoading || !!deliveryFeeError));

  /**
   * The pay button never dead-ends: when something is missing it says what,
   * and tapping it takes the customer there.
   */
  function onPayTap() {
    if (needsAddress) {
      setFieldErrors((e) => ({ ...e, deliveryAddress: "Search for your address, then choose it from the list." }));
      const el = document.getElementById("checkout-address");
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.focus({ preventScroll: true });
      return;
    }
    if (needsTime) {
      setShowScheduleSheet(true);
      return;
    }
    if (!validate()) {
      document.getElementById("checkout-you")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    void handlePay();
  }

  const payLabel = loading
    ? "Opening payment…"
    : gate
      ? gate
      : madeToOrderBlocked
        ? "Remove the made-to-order item"
        : fulfillmentType === "delivery" && deliveryFeeLoading
          ? "Working out delivery…"
          : needsAddress
            ? "Add your delivery address"
            : needsTime
              ? "Choose a time"
              : `Pay ${formatKobo(total)}`;

  return (
    <div className="min-h-screen bg-canvas pb-36">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-ink-100 bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/85">
        <div className="mx-auto flex h-14 max-w-[640px] items-center gap-2 px-2">
          <button
            type="button"
            onClick={() => router.back()}
            className="flex size-11 items-center justify-center rounded-full text-ink-700 hover:bg-ink-100"
            aria-label="Back"
          >
            <ArrowLeft size={20} />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="text-[17px] font-semibold leading-tight text-ink-900">Checkout</h1>
            <p className="truncate text-[13px] text-ink-500">{restaurant.name}</p>
          </div>
        </div>
      </header>

      {preparedLink && (
        <div className="bg-primary/10 px-5 py-4 text-center text-[14px] text-ink-800">
          {preparedLink.retrying ? (
            <>Your last payment didn&rsquo;t go through, so nothing was charged. Your order is still here. Check your details and try again.</>
          ) : (
            <>{restaurant.name} prepared this order for you. Confirm your details below. To change a meal, ask {restaurant.name} for a new link.</>
          )}
        </div>
      )}

      {/* Closed-store toast — precedes the auto-opened schedule sheet so the
          reason it's about to appear is never a surprise. */}
      {showClosedToast && (
        <div className="fixed left-1/2 top-4 z-[60] flex max-w-[90vw] -translate-x-1/2 items-center gap-2 rounded-2xl bg-inverse px-4 py-3 text-[14px] font-medium text-on-inverse shadow-xl animate-fade-in">
          <CalendarClock size={15} className="flex-shrink-0" />
          {restaurant.name} is closed right now. Choose a time below.
        </div>
      )}

      <div className="mx-auto max-w-[640px] space-y-4 px-4 pt-4">
        {/* ── 1. Delivery or pickup, when, where ── */}
        <section className="overflow-hidden rounded-2xl bg-surface">
          <div className="p-3">
            {allowsDelivery && allowsPickup ? (
              <div role="radiogroup" aria-label="Delivery or pickup" className="flex gap-1 rounded-xl bg-ink-100 p-1">
                {(["delivery", "pickup"] as const).map((type) => (
                  <button
                    key={type}
                    type="button"
                    role="radio"
                    aria-checked={fulfillmentType === type}
                    onClick={() => setFulfillmentType(type)}
                    className={cn(
                      "flex h-11 flex-1 items-center justify-center gap-2 rounded-lg text-[15px] font-semibold transition-colors",
                      fulfillmentType === type ? "bg-surface text-ink-900 shadow-sm" : "text-ink-500"
                    )}
                  >
                    {type === "pickup" ? <Store size={16} /> : <Bike size={16} />}
                    {type === "pickup" ? "Pickup" : "Delivery"}
                  </button>
                ))}
              </div>
            ) : (
              <p className="flex h-11 items-center gap-2 px-1 text-[15px] font-semibold text-ink-900">
                {allowsPickup ? <Store size={16} /> : <Bike size={16} />}
                {allowsPickup ? "Pickup only" : "Delivery only"}
              </p>
            )}
          </div>
          <div className="border-t border-ink-100">
          {/* Made to Order (088) but pre-orders are off — a merchant
              misconfiguration the menu editor normally prevents. Block
              checkout outright rather than leaving "Now" disabled with no
              way forward. */}
          {madeToOrderBlocked && (
            <div className="px-4 py-4 border-b border-ink-100">
              <div className="bg-pepper-50 border border-pepper-200 rounded-xl px-3.5 py-3">
                <p className="text-sm font-semibold text-pepper-600">
                  Can&rsquo;t order this right now
                </p>
                <p className="text-xs text-pepper-500 mt-1 leading-relaxed">
                  An item in your order needs advance notice, but {restaurant.name} isn&rsquo;t
                  taking orders for later right now. Remove it to continue, or contact them.
                </p>
              </div>
            </div>
          )}
          {/* "When?" — a compact row that opens the schedule bottom sheet,
              rather than permanently expanding the card the moment a
              merchant enables pre-orders. When a Made to Order item forces
              scheduling, the row itself is called out (brand-tinted, a
              "Required" tag, the lead time spelled out) AND a line stays
              visible underneath at all times — the row label alone
              ("Pick a time") isn't enough on its own; a customer shouldn't
              have to open the sheet to learn why "Now" isn't available. */}
          {schedulingEnabled && !madeToOrderBlocked && (
            <div className={cn(madeToOrderRequired && "bg-primary/5")}>
              <button
                type="button"
                onClick={() => setShowScheduleSheet(true)}
                className={cn(
                  "w-full px-4 py-4 flex items-center gap-3 text-left transition-colors cursor-pointer",
                  madeToOrderRequired
                    ? "hover:bg-primary/10"
                    : "border-b border-ink-100 hover:bg-ink-50"
                )}
              >
                <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0">
                  <CalendarClock size={16} className="text-primary" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="text-xs text-ink-500 font-medium">When</p>
                    {madeToOrderRequired && !scheduledFor && (
                      <span className="text-[10px] font-bold uppercase tracking-wide text-primary bg-primary/15 px-1.5 py-0.5 rounded-full">
                        Required
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-ink-900 truncate">
                    {isScheduling && scheduledFor
                      ? formatLagosSlotRangeLabel(
                          new Date(scheduledFor),
                          effectiveSchedulingSettings.slot_granularity_minutes
                        )
                      : madeToOrderRequired
                        ? `Choose a time · ${noticeText(requiredLeadHours)}`
                        : isScheduling
                          ? "Pick a time"
                          : "As soon as possible"}
                  </p>
                </div>
                <ChevronRight size={16} className="text-ink-300 flex-shrink-0" />
              </button>
              {madeToOrderRequired && (
                <p className="px-4 pb-3 -mt-1 text-xs text-primary font-medium border-b border-ink-100">
                  An item in your order is made to order, so choose a time for the whole order.
                </p>
              )}
            </div>
          )}

          {showScheduleSheet && (
            <ScheduleOrderSheet
              fulfillmentType={fulfillmentType}
              openingHours={restExt.opening_hours}
              schedulingSettings={effectiveSchedulingSettings}
              allowNow={!scheduleClosed && !madeToOrderRequired}
              requiredNoticeHours={madeToOrderRequired ? requiredLeadHours : undefined}
              initialMode={whenMode}
              initialSlot={scheduledFor}
              brandColor={restaurant.primary_color ?? undefined}
              onClose={() => setShowScheduleSheet(false)}
              onConfirm={(mode, iso) => {
                setWhenMode(mode);
                setScheduledFor(iso);
                setShowScheduleSheet(false);
              }}
            />
          )}

          {/* Pickup info OR delivery address */}
          {fulfillmentType === "pickup" ? (
            <div className="px-4 py-4 flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                <Store size={16} className="text-primary" />
              </div>
              <div>
                <p className="text-xs text-ink-500 mb-0.5 font-medium">Pick up from</p>
                <p className="text-sm font-semibold text-ink-900">
                  {restaurant.address ?? restaurant.name}
                </p>
                {isScheduling && scheduledFor ? (
                  <p className="text-xs text-ink-400 mt-1">
                    Scheduled for{" "}
                    {formatLagosSlotRangeLabel(
                      new Date(scheduledFor),
                      effectiveSchedulingSettings.slot_granularity_minutes
                    )}
                  </p>
                ) : (
                  restaurant.estimated_delivery_minutes && (
                    <p className="text-xs text-ink-400 mt-1">
                      Ready in about {restaurant.estimated_delivery_minutes} min
                    </p>
                  )
                )}
              </div>
            </div>
          ) : (
            <div className="px-4 py-4 space-y-3">
              {/* Saved addresses */}
              {savedAddresses.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-ink-500">Saved addresses</p>
                  <div className="flex flex-wrap gap-2">
                    {savedAddresses.map((addr) => (
                      <button
                        key={addr.id}
                        type="button"
                        onClick={() => selectSavedAddress(addr)}
                        className={cn(
                          "text-xs px-3 py-1.5 rounded-lg border transition-colors",
                          addressInput === addr.address
                            ? "bg-primary/10 border-primary text-primary font-medium"
                            : "bg-ink-50 border-ink-200 text-ink-600 hover:border-ink-300"
                        )}
                      >
                        {addr.label ? `${addr.label}: ` : ""}
                        {addr.address}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-sm font-medium text-ink-700">
                    <span className="flex items-center gap-1.5">
                      <MapPin size={13} className="text-ink-400" />
                      Delivery address
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={useMyLocation}
                    disabled={gpsLoading}
                    className="flex items-center gap-1 text-xs font-medium text-primary hover:underline disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {gpsLoading ? (
                      <Loader2 size={12} className="animate-spin" />
                    ) : (
                      <Navigation size={12} />
                    )}
                    <span>{gpsLoading ? "Locating…" : "Use my location"}</span>
                  </button>
                </div>
                <div className="relative">
                  <input
                    type="text"
                    id="checkout-address"
                    placeholder="Search for your address"
                    aria-label="Delivery address"
                    value={addressInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAddressInput(val);
                      setSelectedPlaceAddress("");
                      // Typed text invalidates the picked place AND its coords,
                      // so a stale pin can never price a different address.
                      setSelectedPlaceId(null);
                      setSelectedLat(null);
                      setSelectedLng(null);
                      setDeliveryFeeKobo(null);
                      setDeliveryFeeError("");
                      setDistanceKm(null);
                      setDurationMinutes(null);

                      if (predictionsDebounceRef.current) clearTimeout(predictionsDebounceRef.current);

                      if (val.trim().length < 3) {
                        predictionsAbortRef.current?.abort();
                        setPredictions([]);
                        setShowPredictions(false);
                        setPlacesSearching(false);
                        return;
                      }

                      setPlacesSearching(true);
                      predictionsDebounceRef.current = setTimeout(async () => {
                        // Cancel any in-flight lookup so out-of-order responses
                        // can't overwrite suggestions for newer input.
                        predictionsAbortRef.current?.abort();
                        const controller = new AbortController();
                        predictionsAbortRef.current = controller;
                        try {
                          const res = await fetch(
                            `/api/places/autocomplete?input=${encodeURIComponent(val)}`,
                            { signal: controller.signal }
                          );
                          if (!res.ok) {
                            setPredictions([]);
                            setShowPredictions(false);
                            setPlacesSearching(false);
                            return;
                          }
                          const data = await res.json();
                          const mapped = ((data.suggestions ?? []) as Array<{
                            description: string;
                            placeId: string;
                          }>).map((s) => ({
                            description: s.description,
                            place_id: s.placeId,
                          }));
                          setPredictions(mapped);
                          setShowPredictions(mapped.length > 0);
                          setPlacesSearching(false);
                        } catch (err) {
                          if (err instanceof DOMException && err.name === "AbortError") return;
                          setPredictions([]);
                          setShowPredictions(false);
                          setPlacesSearching(false);
                        }
                      }, 300);
                    }}
                    onBlur={() => {
                      setTimeout(() => setShowPredictions(false), 150);
                    }}
                    onFocus={() => { if (predictions.length > 0) setShowPredictions(true); }}
                    className={cn(inputClass(!!fieldErrors.deliveryAddress), "w-full")}
                    autoComplete="off"
                  />
                  {showPredictions && predictions.length > 0 && (
                    <div className="absolute z-50 w-full bg-surface border border-ink-200 rounded-xl shadow-lg mt-1 overflow-hidden">
                      {predictions.map((p) => (
                        <button
                          key={p.place_id}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setAddressInput(p.description);
                            setSelectedPlaceAddress(p.description);
                            setPredictions([]);
                            setShowPredictions(false);
                            setPlacesSearching(false);
                            void selectPrediction(p.description, p.place_id || null);
                          }}
                          className="w-full text-left px-4 py-3 text-sm text-ink-900 hover:bg-ink-50 border-b border-ink-50 last:border-0 cursor-pointer transition-colors"
                        >
                          <div className="flex items-start gap-2">
                            <MapPin size={13} className="text-ink-400 mt-0.5 flex-shrink-0" />
                            {p.description}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {placesSearching && (
                  <p className="text-xs text-ink-400 mt-1 flex items-center gap-1">
                    <Loader2 size={12} className="animate-spin" /> Searching addresses…
                  </p>
                )}
                {!placesSearching &&
                  selectedLat === null &&
                  addressInput.trim().length >= 3 &&
                  predictions.length === 0 &&
                  !deliveryFeeLoading && (
                    <p className="text-xs text-ink-400 mt-1">
                      No matches. Try the estate, street or a landmark nearby.
                    </p>
                  )}
                {selectedLat !== null && deliveryFeeKobo !== null && (
                  <>
                    <p className="text-xs text-success-600 mt-1 flex items-center gap-1">
                      <Check size={12} /> Delivering here
                    </p>
                    <p className="text-xs text-ink-400 mt-1 flex items-center gap-1">
                      <Lock size={12} /> Riders deliver only to this address. It can&rsquo;t be
                      changed once a rider is booked.
                    </p>
                  </>
                )}
                {fieldErrors.deliveryAddress && (
                  <p className="text-xs text-pepper-500 mt-1">{fieldErrors.deliveryAddress}</p>
                )}
                {deliveryFeeError && (
                  <p className="text-xs text-pepper-500 mt-1">{deliveryFeeError}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-500 mb-1.5">
                  Flat, floor or gate <span className="text-ink-400 font-normal">(optional)</span>
                </label>
                <input
                  type="text"
                  placeholder="Flat 4B, 3rd floor, blue gate"
                  value={aptSuiteFloor}
                  onChange={(e) => setAptSuiteFloor(e.target.value)}
                  className={inputClass(false)}
                />
              </div>

            </div>
          )}
          </div>
        </section>

        {/* ── 2. You ── */}
        <section id="checkout-you" className="scroll-mt-20 rounded-2xl bg-surface p-4">
          <h2 className="text-[17px] font-semibold text-ink-900">Your details</h2>
          {welcomeName ? (
            <p className="mt-0.5 text-[13px] text-success-600">Welcome back, {welcomeName}.</p>
          ) : (
            <p className="mt-0.5 text-[13px] text-ink-500">
              So {restaurant.name} can reach you about this order.
            </p>
          )}
          <div className="mt-4 space-y-3">
            <Field label="Phone number" error={fieldErrors.phone}>
              <div className="relative">
                <input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    if (fieldErrors.phone) setFieldErrors((f) => ({ ...f, phone: "" }));
                  }}
                  placeholder="0812 345 6789"
                  className={inputClass(!!fieldErrors.phone)}
                />
                {phoneLoading && (
                  <Loader2 size={16} className="absolute right-4 top-1/2 -translate-y-1/2 animate-spin text-ink-400" />
                )}
              </div>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="First name" error={fieldErrors.firstName}>
                <input
                  type="text"
                  autoComplete="given-name"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className={inputClass(!!fieldErrors.firstName)}
                />
              </Field>
              <Field label="Last name" error={fieldErrors.lastName}>
                <input
                  type="text"
                  autoComplete="family-name"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className={inputClass(!!fieldErrors.lastName)}
                />
              </Field>
            </div>
            <Field label="Email (optional)" error={fieldErrors.email}>
              <input
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="For your receipt"
                className={inputClass(!!fieldErrors.email)}
              />
            </Field>
          </div>
        </section>

        {/* ── 3. Your order ── */}
        <section className="overflow-hidden rounded-2xl bg-surface">
          <div className="flex items-baseline justify-between px-4 pb-1 pt-4">
            <h2 className="text-[17px] font-semibold text-ink-900">Your order</h2>
            <span className="text-[13px] text-ink-500">{itemCountLabel(itemCount)}</span>
          </div>
          <ul className="divide-y divide-ink-100">
            {items.map((item) => {
              const options = item.selectedOptions
                .flatMap((o) => o.choices.map((c) => ((c.quantity ?? 1) > 1 ? `${c.quantity}× ${c.choiceName}` : c.choiceName)))
                .filter(Boolean)
                .join(", ");
              return (
                <li key={`${item.menuItemId}-${item.optionsKey}`} className="flex items-start justify-between gap-3 px-4 py-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span className="flex-shrink-0 text-[15px] font-semibold tabular-nums text-ink-500">
                      {item.quantity}×
                    </span>
                    <div className="min-w-0">
                      <p className="text-[15px] leading-snug text-ink-900">{item.name}</p>
                      {options && <p className="mt-0.5 text-[13px] leading-snug text-ink-500">{options}</p>}
                      {item.specialRequest && (
                        <p className="mt-0.5 text-[13px] italic leading-snug text-ink-500">“{item.specialRequest}”</p>
                      )}
                    </div>
                  </div>
                  <span className="flex-shrink-0 text-[15px] tabular-nums text-ink-900">{formatKobo(item.lineTotal)}</span>
                </li>
              );
            })}
          </ul>

          {/* Note for the restaurant — both pickup and delivery. Maps to
              orders.special_instructions. */}
          <div className="border-t border-ink-100 px-4 py-4">
            <label htmlFor="checkout-note" className="mb-1.5 block text-[14px] font-medium text-ink-700">
              Note for {restaurant.name} <span className="font-normal text-ink-400">(optional)</span>
            </label>
            <textarea
              id="checkout-note"
              placeholder="Allergies, a birthday message, where to find you…"
              value={restaurantNote}
              onChange={(e) => setRestaurantNote(e.target.value)}
              rows={2}
              className={cn(inputClass(false), "resize-none")}
            />
          </div>

          {/* Promo code */}
          <div className="border-t border-ink-100 px-4 py-4">
            {discount && (
              <div className="mb-2 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-success-600">
                  <Check size={15} strokeWidth={2.75} />
                  {discount.label}
                  {discount.code && <span className="font-mono text-[12px] text-ink-400">· {discount.code}</span>}
                </span>
                {appliedCode && (
                  <button
                    type="button"
                    onClick={removePromo}
                    className="flex size-9 items-center justify-center rounded-full text-ink-400 hover:bg-ink-100"
                    aria-label="Remove code"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>
            )}
            {!appliedCode && (
              <>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Ticket size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
                    <input
                      value={promoInput}
                      onChange={(e) => {
                        setPromoInput(e.target.value.toUpperCase());
                        if (discountError) setDiscountError("");
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          applyPromo();
                        }
                      }}
                      placeholder="Promo code"
                      aria-label="Promo code"
                      autoCapitalize="characters"
                      className="h-12 w-full rounded-xl border border-ink-200 bg-surface pl-10 pr-3 font-mono text-[15px] uppercase text-ink-900 placeholder:font-sans placeholder:normal-case placeholder:text-ink-400 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={applyPromo}
                    disabled={discountChecking || !promoInput.trim()}
                    className="h-12 rounded-xl bg-ink-100 px-5 text-[15px] font-semibold text-ink-900 hover:bg-ink-200 disabled:opacity-40"
                  >
                    {discountChecking ? <Loader2 size={16} className="animate-spin" /> : "Apply"}
                  </button>
                </div>
                {discountError && <p className="mt-1.5 text-[13px] text-pepper-600">{discountError}</p>}
              </>
            )}
          </div>

          {/* Loyalty progress */}
          {restaurant?.id && (
            <div className="border-t border-ink-100 px-4 py-4 empty:hidden">
              <LoyaltyProgressCard
                restaurantId={restaurant.id}
                restaurantSlug={restaurant.slug}
                brandColor={restaurant.primary_color ?? "#1F8A66"}
                phone={isValidNigerianPhone(phone) ? normalizeToE164(phone) : phone}
                phoneValid={isValidNigerianPhone(phone)}
                subtotalKobo={subtotal}
                deliveryFeeKobo={fulfillmentType === "delivery" ? deliveryFeeKobo ?? 0 : 0}
                items={items.map((i) => ({ menuItemId: i.menuItemId, unitPriceKobo: i.price }))}
                hasPromo={!!discount}
                onRewardChange={setLoyaltyReward}
              />
            </div>
          )}
        </section>

        {/* ── 4. Total ── */}
        <section className="space-y-2.5 rounded-2xl bg-surface p-4 text-[15px]">
          <Row label="Subtotal" value={formatKobo(subtotal)} />
          {fulfillmentType === "delivery" && (
            <Row
              label={
                <>
                  Delivery
                  {distanceKm !== null && durationMinutes !== null && (
                    <span className="ml-1.5 text-[13px] text-ink-400">
                      {distanceKm} km · about {durationMinutes} min
                    </span>
                  )}
                </>
              }
              value={
                deliveryFeeLoading ? (
                  <Loader2 size={14} className="animate-spin text-ink-400" />
                ) : deliveryFeeKobo !== null ? (
                  formatKobo(deliveryFeeKobo)
                ) : (
                  <span className="text-ink-400">Add address</span>
                )
              }
            />
          )}
          {vatKobo > 0 && <Row label={`VAT (${vatPct}%)`} value={formatKobo(vatKobo)} />}
          {serviceFeeKobo > 0 && <Row label="Service fee" value={formatKobo(serviceFeeKobo)} />}
          {discountTotalKobo > 0 && (
            <Row label="Discount" value={`−${formatKobo(discountTotalKobo)}`} tone="success" />
          )}
          {loyaltyTotalKobo > 0 && (
            <Row
              label={
                <span className="inline-flex items-center gap-1.5">
                  <Gift size={14} /> Loyalty reward
                </span>
              }
              value={`−${formatKobo(loyaltyTotalKobo)}`}
              tone="success"
            />
          )}
          <div className="flex items-baseline justify-between border-t border-ink-100 pt-3">
            <span className="text-[17px] font-semibold text-ink-900">Total</span>
            <span className="text-[20px] font-bold tabular-nums text-ink-900">{formatKobo(total)}</span>
          </div>
        </section>

        {error && (
          <div role="alert" className="rounded-2xl border border-pepper-200 bg-pepper-50 px-4 py-3 text-[14px] text-pepper-600">
            {error}
          </div>
        )}

        <p className="flex items-center justify-center gap-1.5 pb-2 text-[12px] text-ink-400">
          <Lock size={12} /> Payments are secure and encrypted.
        </p>
      </div>

      {/* Pay — pinned to the bottom, within thumb reach. */}
      <div
        className="fixed inset-x-0 bottom-0 z-20 border-t border-ink-100 bg-surface/95 px-4 pt-3 backdrop-blur supports-[backdrop-filter]:bg-surface/85"
        style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}
      >
        <div className="mx-auto max-w-[640px]">
          {isScheduling && scheduledFor && !gate && (
            <p className="mb-2 flex items-center justify-center gap-1.5 text-[13px] text-ink-600">
              <CalendarClock size={14} />
              {fulfillmentType === "pickup" ? "Pickup" : "Delivery"}{" "}
              {formatLagosSlotRangeLabel(new Date(scheduledFor), effectiveSchedulingSettings.slot_granularity_minutes)}
            </p>
          )}
          <button
            type="button"
            onClick={onPayTap}
            disabled={payDisabled}
            className={cn(
              "flex h-14 w-full items-center justify-center gap-2 rounded-2xl text-[17px] font-semibold transition-[filter]",
              storeClosed || madeToOrderBlocked
                ? "bg-ink-100 text-ink-500"
                : "bg-primary text-white hover:brightness-110 active:brightness-95 disabled:opacity-60"
            )}
          >
            {(loading || (fulfillmentType === "delivery" && deliveryFeeLoading)) && (
              <Loader2 size={18} className="animate-spin" />
            )}
            {needsAddress && !gate && !loading && <MapPin size={18} />}
            <span className="tabular-nums">{payLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  tone,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  tone?: "success";
}) {
  return (
    <div className={cn("flex items-center justify-between gap-3", tone === "success" ? "text-success-600" : "text-ink-600")}>
      <span>{label}</span>
      <span className={cn("tabular-nums", tone === "success" ? "font-medium" : "text-ink-900")}>{value}</span>
    </div>
  );
}


function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="block">
        <span className="mb-1.5 block text-[14px] font-medium text-ink-700">{label}</span>
        {children}
      </label>
      {error && <p role="alert" className="mt-1 text-[13px] text-pepper-600">{error}</p>}
    </div>
  );
}

function inputClass(hasError: boolean) {
  return cn(
    // 16px text stops iOS zooming into the field; 48px tall for thumbs.
    "min-h-12 w-full px-4 py-3 rounded-xl border text-base text-ink-900 bg-surface",
    "focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary",
    "placeholder:text-ink-400 transition-colors",
    hasError ? "border-pepper-400 bg-pepper-50/30" : "border-ink-200"
  );
}

// Monnify Web SDK surface (only the bits we use).
// Docs: https://developers.monnify.com/docs/integration-tools/sdk
type MonnifySDKConfig = {
  amount: number;
  currency: string;
  reference: string;
  customerFullName: string;
  customerEmail: string;
  apiKey: string;
  contractCode: string;
  paymentDescription: string;
  paymentMethods?: Array<"ACCOUNT_TRANSFER" | "CARD" | "USSD" | "PHONE_NUMBER">;
  metadata?: Record<string, unknown>;
  onLoadStart?: () => void;
  onLoadComplete?: () => void;
  onComplete?: (response: {
    paymentStatus?: string;
    transactionReference?: string;
    paymentReference?: string;
    amountPaid?: number;
    [key: string]: unknown;
  }) => void;
  onClose?: (data: { paymentStatus?: string; redirectUrl?: string }) => void;
};
type MonnifySDKInstance = {
  initialize: (config: MonnifySDKConfig) => void;
};

function loadMonnifyScript(): Promise<MonnifySDKInstance> {
  return new Promise((resolve, reject) => {
    const existing = (window as unknown as { MonnifySDK?: MonnifySDKInstance }).MonnifySDK;
    if (existing) {
      resolve(existing);
      return;
    }
    const script = document.createElement("script");
    script.src = "https://sdk.monnify.com/plugin/monnify.js";
    script.onload = () => {
      const sdk = (window as unknown as { MonnifySDK?: MonnifySDKInstance }).MonnifySDK;
      if (sdk) resolve(sdk);
      else reject(new Error("MonnifySDK did not register on window"));
    };
    script.onerror = reject;
    document.head.appendChild(script);
  });
}

// Paystack inline.js v2 API surface (only the bits we use).
// Docs: https://github.com/PaystackHQ/inline-js
type PaystackPopCallbacks = {
  onSuccess?: (txn: { id: number; reference: string; message: string }) => void;
  onCancel?: () => void;
  onError?: (err: { message: string }) => void;
  onLoad?: (txn: { id: number; customer: unknown; accessCode: string }) => void;
};
type PaystackPopInstance = {
  resumeTransaction: (accessCode: string, callbacks: PaystackPopCallbacks) => void;
  newTransaction: (
    config: Record<string, unknown> & PaystackPopCallbacks
  ) => void;
};
type PaystackPopConstructor = new () => PaystackPopInstance;

function loadPaystackScript(): Promise<PaystackPopConstructor> {
  return new Promise((resolve, reject) => {
    const existing = (window as unknown as { PaystackPop?: PaystackPopConstructor })
      .PaystackPop;
    if (existing) {
      resolve(existing);
      return;
    }
    const script = document.createElement("script");
    script.src = "https://js.paystack.co/v2/inline.js";
    script.onload = () => {
      const ctor = (window as unknown as { PaystackPop?: PaystackPopConstructor })
        .PaystackPop;
      if (ctor) resolve(ctor);
      else reject(new Error("PaystackPop did not register on window"));
    };
    script.onerror = reject;
    document.head.appendChild(script);
  });
}
