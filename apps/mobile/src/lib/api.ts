/**
 * Thin client for the web dashboard's Bearer-authenticated API routes.
 *
 * The order-status and rider-dispatch mutations live in apps/web (they touch
 * service-role logic: wallet splits, Telegram alerts, platform-rider locks).
 * Mobile reuses them verbatim — it only needs to attach a Bearer access token
 * (the same Supabase JWT) and point at the web app's origin
 * (`EXPO_PUBLIC_API_BASE_URL`).
 *
 * Every call:
 *   - resolves the live access token from the Supabase session,
 *   - sends `Authorization: Bearer <jwt>` + `Content-Type: application/json`,
 *   - surfaces the API's `{ error }` message (so the platform-rider 403 etc.
 *     reach the UI as readable text).
 */
import { getSupabase } from "./supabase";
import { env } from "./env";
import type { MerchantPaymentLinksData, PaymentLinkLine, RiderContactStatus } from "@foodo/utils";

export function fetchPaymentLinks(): Promise<MerchantPaymentLinksData> {
  return apiGet("/api/dashboard/payment-links");
}
export function createPaymentLink(payload: { requestKey: string; customerName: string; items: PaymentLinkLine[] }): Promise<{ id: string; url: string }> {
  return apiPost("/api/dashboard/payment-links", payload);
}
export function cancelPaymentLink(id: string): Promise<{ success: true }> {
  return apiSend("DELETE", `/api/dashboard/payment-links/${id}`);
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function getAccessToken(): Promise<string> {
  const supabase = getSupabase();
  if (!supabase) throw new ApiError("Supabase is not configured", 0);
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ApiError("Your session has expired. Sign in again.", 401);
  return token;
}

function resolveUrl(path: string): string {
  const base = env.apiBaseUrl;
  if (!base) {
    throw new ApiError(
      "Action endpoint not configured. Set EXPO_PUBLIC_API_BASE_URL.",
      0
    );
  }
  return `${base.replace(/\/$/, "")}${path}`;
}

async function apiPost<T>(path: string, body: unknown, accessToken?: string): Promise<T> {
  const url = resolveUrl(path);
  const token = accessToken ?? (await getAccessToken());

  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError("You’re offline. Check your connection and try again.", 0);
  }

  const payload = (await res.json().catch(() => ({}))) as {
    error?: string;
  } & T;

  if (!res.ok) {
    throw new ApiError(payload.error || "Something went wrong. Please try again.", res.status);
  }
  return payload as T;
}

async function apiGet<T>(path: string): Promise<T> {
  const url = resolveUrl(path);
  const token = await getAccessToken();

  let res: Response;
  try {
    res = await fetch(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new ApiError("You’re offline. Check your connection and try again.", 0);
  }

  const payload = (await res.json().catch(() => ({}))) as {
    error?: string;
  } & T;

  if (!res.ok) {
    throw new ApiError(payload.error || "Something went wrong. Please try again.", res.status);
  }
  return payload as T;
}

/**
 * Shared sender for the mutating verbs the settings/marketing screens need
 * (PATCH the merchant's delivery pricing + location, DELETE the staff account).
 * Identical envelope to `apiPost`: Bearer'd, JSON in/out, `{ error }` surfaced.
 */
async function apiSend<T>(
  method: "PATCH" | "DELETE",
  path: string,
  body?: unknown
): Promise<T> {
  const url = resolveUrl(path);
  const token = await getAccessToken();

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError("You’re offline. Check your connection and try again.", 0);
  }

  const payload = (await res.json().catch(() => ({}))) as {
    error?: string;
  } & T;

  if (!res.ok) {
    throw new ApiError(payload.error || "Something went wrong. Please try again.", res.status);
  }
  return payload as T;
}

/**
 * The rider track as it stands after a write, echoed by both order routes.
 *
 * Either route can request a rider as a side effect — Mark Ready at a platform
 * merchant, or the hybrid picker — so these three columns can change without the
 * caller being able to predict them. Applying the echo beats guessing: it is
 * right even when Realtime is down, which on a kitchen tablet it regularly is.
 */
export interface OrderDispatchFields {
  /** NOT NULL in the database — safe to apply straight onto a card's row. */
  status: string;
  dispatch_type: string | null;
  dispatch_state: string | null;
  rider_requested_at: string | null;
}

/** POST /api/dashboard/orders/update-status */
export function updateOrderStatus(
  orderId: string,
  status: string,
  estimatedReadyMinutes?: number
): Promise<{ success: true; dispatch?: OrderDispatchFields }> {
  return apiPost("/api/dashboard/orders/update-status", {
    orderId,
    status,
    ...(estimatedReadyMinutes != null ? { estimatedReadyMinutes } : {}),
  });
}

/** POST /api/dashboard/orders/dispatch */
export function dispatchOrder(
  orderId: string,
  dispatchType: "platform_rider" | "own_rider"
): Promise<{
  ok: true;
  status: string;
  dispatch_type?: string;
  dispatch?: OrderDispatchFields;
}> {
  return apiPost("/api/dashboard/orders/dispatch", {
    order_id: orderId,
    dispatch_type: dispatchType,
  });
}

/** POST /api/dashboard/orders/activate-now — pull a scheduled order into the live queue now. */
export function activateScheduledOrder(orderId: string): Promise<{ success: true }> {
  return apiPost("/api/dashboard/orders/activate-now", { orderId });
}

/** POST /api/dashboard/orders/reschedule — move a scheduled order to a new slot. */
export function rescheduleOrder(
  orderId: string,
  scheduledFor: string
): Promise<{ success: true; scheduledFor: string }> {
  return apiPost("/api/dashboard/orders/reschedule", { orderId, scheduledFor });
}

/** POST /api/dashboard/orders/decline-scheduled — decline a not-yet-started scheduled order. */
export function declineScheduledOrder(
  orderId: string,
  reason: string
): Promise<{ success: true }> {
  return apiPost("/api/dashboard/orders/decline-scheduled", { orderId, reason });
}

/** A single line item within a customer's historical order. */
export interface CustomerOrderItem {
  id: string;
  item_name: string;
  quantity: number;
  item_price_kobo: number;
  line_total_kobo: number;
  /** Shown with optionsLabel() from @foodo/utils. */
  selected_options: unknown;
}

/** One order in a customer's history (shape returned by the dashboard route). */
export interface CustomerOrder {
  id: string;
  order_number: string;
  status: string;
  fulfillment_type: string;
  customer_name: string | null;
  customer_phone: string | null;
  subtotal_kobo: number;
  vat_kobo: number;
  delivery_fee_kobo: number;
  service_fee_kobo: number;
  total_kobo: number;
  created_at: string;
  delivery_address: string | null;
  special_instructions: string | null;
  payment_status: string;
  order_items: CustomerOrderItem[];
}

/**
 * GET /api/dashboard/customers/[id]/orders — per-customer order history.
 *
 * This read goes through the Bearer'd web route (not direct Supabase) because
 * the route joins on customer phone + scopes to the merchant's restaurant in a
 * single place that web + mobile share. Read-only; no mutations.
 */
export function fetchCustomerOrders(
  customerId: string
): Promise<{ orders: CustomerOrder[] }> {
  return apiGet(`/api/dashboard/customers/${customerId}/orders`);
}

/* ───────────────────────── Settings ─────────────────────────────── */
/*
 * Bank, delivery pricing, location and staff all go through Bearer'd web
 * routes (not direct Supabase) because they run privileged service-client
 * logic — Monnify name-enquiry on banking, and Supabase Auth admin operations
 * on staff (create/delete/reset-password) — that mobile cannot perform itself.
 * Every route re-derives `restaurant_id` from the caller's own profile.
 */

/** The bank details stored on a restaurant (subset returned by the route). */
export interface BankingInfo {
  bank_code: string | null;
  bank_account_number: string | null;
  bank_account_name: string | null;
  monnify_bank_verified_at?: string | null;
  paystack_recipient_code?: string | null;
}

/** GET /api/merchant/banking?restaurantId=… */
export function fetchBanking(restaurantId: string): Promise<BankingInfo> {
  return apiGet(`/api/merchant/banking?restaurantId=${encodeURIComponent(restaurantId)}`);
}

/**
 * PATCH /api/merchant/store-rules. VAT and who delivers: the database refuses
 * these from a merchant's own session, so they can't go in the profile update.
 */
export function saveStoreRules(payload: {
  vat_percentage?: number | null;
  dispatch_policy?: "platform" | "in_house" | "hybrid";
}): Promise<{ success: true }> {
  return apiSend("PATCH", "/api/merchant/store-rules", payload);
}

/** PATCH /api/merchant/delivery-pricing */
export function saveDeliveryPricing(payload: {
  restaurant_base_fee_kobo: number | null;
  restaurant_per_km_rate_kobo: number | null;
  restaurant_max_fee_kobo: number | null;
  max_delivery_radius_km: number | null;
}): Promise<{ success: true }> {
  return apiSend("PATCH", "/api/merchant/delivery-pricing", payload);
}

/**
 * PATCH /api/merchant/location — address, coordinates and place_id travel
 * together and only ever come from a picked Google place. Omit the address
 * fields to save just the radius without disturbing a confirmed address.
 */
export function saveLocation(payload: {
  address?: string;
  latitude?: number;
  longitude?: number;
  place_id?: string;
  max_delivery_radius_km: number | null;
}): Promise<{ success: true }> {
  return apiSend("PATCH", "/api/merchant/location", payload);
}

/** GET /api/places/autocomplete — server-proxied Google Places suggestions. */
export function searchPlaces(
  input: string
): Promise<{ suggestions: { description: string; placeId: string }[] }> {
  return apiGet(`/api/places/autocomplete?input=${encodeURIComponent(input)}`);
}

/** GET /api/places/resolve — a picked place's coordinates + formatted address. */
export function resolvePlace(
  placeId: string
): Promise<{ lat: number; lng: number; formattedAddress: string | null }> {
  return apiGet(`/api/places/resolve?placeId=${encodeURIComponent(placeId)}`);
}

/** A spot a rider could be sent to around the store. */
export interface PickupCandidate {
  label: string;
  lat: number;
  lng: number;
  distanceM: number;
  direction: string;
}

/** GET /api/merchant/pickup-point — the pickup labels reachable around the store. */
export function fetchPickupOptions(): Promise<{
  current: { lat: number; lng: number; label: string | null; isStorefront: boolean };
  candidates: PickupCandidate[];
}> {
  return apiGet("/api/merchant/pickup-point");
}

/** PATCH /api/merchant/pickup-point — both null reverts to the storefront pin. */
export function savePickupPoint(
  latitude: number | null,
  longitude: number | null
): Promise<{ success: true; label?: string | null }> {
  return apiSend("PATCH", "/api/merchant/pickup-point", { latitude, longitude });
}

/* ───────────────────────── Merchant agreement ───────────────────── */

export interface MerchantAgreement {
  id: string;
  status: string;
  final_pdf_path: string | null;
}

/** GET /api/merchant/agreement — latest agreement + a live signing link when it's the merchant's turn. */
export function fetchAgreement(): Promise<{
  agreement: MerchantAgreement | null;
  sign_url: string | null;
}> {
  return apiGet("/api/merchant/agreement");
}

/** GET /api/merchant/agreement/file?format=json — a short-lived URL to the signed PDF. */
export function fetchAgreementFileUrl(): Promise<{ url: string }> {
  return apiGet("/api/merchant/agreement/file?format=json");
}

/** GET /api/merchant/rider-contact — the number riders call at pickup, and whether it's live yet. */
export function fetchRiderContact(): Promise<RiderContactStatus> {
  return apiGet("/api/merchant/rider-contact");
}

/** PATCH /api/merchant/rider-contact — a number, or null to follow the WhatsApp alert number. */
export function saveRiderContact(phone: string | null): Promise<RiderContactStatus> {
  return apiSend("PATCH", "/api/merchant/rider-contact", { phone });
}

/* ───────────────────────── Staff ────────────────────────────────── */

/** The single frontline-staff account a restaurant may have. */
export interface StaffUser {
  id: string;
  email: string;
  full_name: string;
  is_active: boolean;
}

/** GET /api/dashboard/staff — the one staff account (or null). */
export function fetchStaff(): Promise<{ staff: StaffUser | null }> {
  return apiGet("/api/dashboard/staff");
}

/** POST /api/dashboard/staff/create */
export function createStaff(payload: {
  email: string;
  password: string;
  fullName: string;
}): Promise<{ success: true }> {
  return apiPost("/api/dashboard/staff/create", payload);
}

/** DELETE /api/dashboard/staff/delete */
export function deleteStaff(): Promise<{ success: true }> {
  return apiSend("DELETE", "/api/dashboard/staff/delete");
}

/** POST /api/dashboard/staff/reset-password */
export function resetStaffPassword(
  newPassword: string
): Promise<{ success: true }> {
  return apiPost("/api/dashboard/staff/reset-password", { newPassword });
}

/* ───────────────────────── Push notifications ───────────────────── */

/**
 * POST /api/merchant/notifications/register — store this device's Expo push
 * token against the caller's restaurant. The web route re-derives restaurant_id
 * from the caller's profile (no client-supplied id trusted).
 */
export function registerPushToken(
  token: string,
  platform: string
): Promise<{ success: true }> {
  return apiPost("/api/merchant/notifications/register", { token, platform });
}

/** POST /api/merchant/notifications/unregister — drop this device's token. */
export function unregisterPushToken(
  token: string,
  accessToken: string
): Promise<{ success: true }> {
  // Runs while signing out, so it carries the outgoing session's own token.
  return apiPost("/api/merchant/notifications/unregister", { token }, accessToken);
}

/* ───────────────────────── Account ──────────────────────────────── */

/**
 * POST /api/merchant/account/deletion-request — idempotent: repeat calls return
 * the already-pending request.
 */
export function requestAccountDeletion(): Promise<{ ok: true; requestedAt: string }> {
  return apiPost("/api/merchant/account/deletion-request", {});
}
