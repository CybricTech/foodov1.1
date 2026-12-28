/**
 * The Settings form, without the screen: what each field starts as, what is
 * wrong with it, and what gets written when it changes.
 *
 * The rule that matters: only fields the owner changed are ever saved. Writing
 * the whole form back used to undo things done elsewhere since the page opened,
 * like reopening a store that had just been closed from Home.
 */
import {
  DELIVERY_BASE_FEE_KOBO,
  DELIVERY_MAX_FEE_KOBO,
  DELIVERY_MAX_RADIUS_KM,
  DELIVERY_PER_KM_RATE_KOBO,
  formatPhoneDisplay,
  isWithinOpeningHours,
  nairaToKobo,
  nextOpenLabel,
  normalizeNigerianMobile,
  normalizeSchedulingSettings,
  nowInLagos,
  parseRiderContactInput,
  resolveDispatchPolicy,
  roundDeliveryFeeKobo,
  type DispatchPolicy,
  type OpeningHours,
  type PausedRange,
} from "@foodo/utils";

export type SectionKey = "store" | "hours" | "delivery" | "payouts" | "alerts" | "staff" | "account";

export const SECTIONS: { key: SectionKey; label: string }[] = [
  { key: "store", label: "Store" },
  { key: "hours", label: "Hours" },
  { key: "delivery", label: "Delivery" },
  { key: "payouts", label: "Payouts" },
  { key: "alerts", label: "Alerts" },
  { key: "staff", label: "Staff" },
  { key: "account", label: "Account" },
];

export const DAYS = [
  { key: "mon", label: "Monday" },
  { key: "tue", label: "Tuesday" },
  { key: "wed", label: "Wednesday" },
  { key: "thu", label: "Thursday" },
  { key: "fri", label: "Friday" },
  { key: "sat", label: "Saturday" },
  { key: "sun", label: "Sunday" },
] as const;

export const DEFAULT_HOURS: OpeningHours = Object.fromEntries(
  DAYS.map(({ key }) => [key, { enabled: true, open: "09:00", close: "22:00" }])
);

export type Point = { x: number; y: number };

export type PickedAddress = { address: string; lat: number; lng: number; placeId: string };

export type ScheduleForm = {
  enabled: boolean;
  horizonHours: string;
  slotMinutes: number;
  noticeMinutes: string;
  perSlot: string;
  remindMinutes: string;
  cancelMinutes: string;
  daysOff: PausedRange[];
};

export type SettingsForm = {
  name: string;
  description: string;
  phone: string;
  city: string;
  state: string;
  color: string;
  focalPhone: Point;
  focalComputer: Point;
  instagram: string;
  facebook: string;
  twitter: string;
  youtube: string;
  /** Only ever a place picked from the suggestions. Null = not changing it. */
  address: PickedAddress | null;
  closureMessage: string;
  hours: OpeningHours | null;
  schedule: ScheduleForm;
  acceptsDelivery: boolean;
  acceptsPickup: boolean;
  policy: DispatchPolicy;
  baseFee: string;
  perKm: string;
  maxFee: string;
  radius: string;
  minOrder: string;
  rider: { choice: "whatsapp" | "custom"; custom: string };
  vat: string;
  email: string;
  whatsapp: string;
};

export type Field = keyof SettingsForm;

export const FIELD_SECTION: Record<Field, SectionKey> = {
  name: "store", description: "store", phone: "store", city: "store", state: "store", color: "store",
  focalPhone: "store", focalComputer: "store", instagram: "store", facebook: "store", twitter: "store",
  youtube: "store", address: "store",
  closureMessage: "hours", hours: "hours", schedule: "hours",
  acceptsDelivery: "delivery", acceptsPickup: "delivery", policy: "delivery", baseFee: "delivery",
  perKm: "delivery", maxFee: "delivery", radius: "delivery", minOrder: "delivery", rider: "delivery",
  vat: "payouts",
  email: "alerts", whatsapp: "alerts",
};

/** The columns of `restaurants` that Settings reads. */
export type SettingsRow = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  phone: string | null;
  city?: string | null;
  state?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  location_verified_at?: string | null;
  pickup_label?: string | null;
  pickup_lat?: number | null;
  primary_color: string | null;
  logo_url: string | null;
  banner_url: string | null;
  banner_focal_x?: number | null;
  banner_focal_y?: number | null;
  banner_focal_x_mobile?: number | null;
  banner_focal_y_mobile?: number | null;
  instagram_url?: string | null;
  facebook_url?: string | null;
  twitter_url?: string | null;
  youtube_url?: string | null;
  accepts_orders: boolean;
  accepts_delivery?: boolean | null;
  accepts_pickup?: boolean | null;
  closure_message?: string | null;
  closure_message_history?: string[] | null;
  opening_hours?: OpeningHours | null;
  scheduling_settings?: unknown;
  dispatch_policy?: string | null;
  dispatch_policy_locked_at?: string | null;
  restaurant_base_fee_kobo?: number | null;
  restaurant_per_km_rate_kobo?: number | null;
  restaurant_max_fee_kobo?: number | null;
  max_delivery_radius_km?: number | null;
  min_order_amount?: number | null;
  vat_percentage?: number | null;
  notification_email?: string | null;
  whatsapp_number?: string | null;
  bank_code?: string | null;
  bank_account_number?: string | null;
  bank_account_name?: string | null;
  paystack_recipient_code?: string | null;
  monnify_bank_verified_at?: string | null;
};

const naira = (kobo: number | null | undefined) => (kobo != null ? String(Number(kobo) / 100) : "");
const text = (v: string | null | undefined) => v ?? "";

export function formFromRow(r: SettingsRow, riderPhone: string | null): SettingsForm {
  const s = normalizeSchedulingSettings(r.scheduling_settings);
  return {
    name: r.name,
    description: text(r.description),
    phone: text(r.phone),
    city: text(r.city),
    state: text(r.state),
    color: r.primary_color ?? "#0D5C45",
    focalPhone: { x: r.banner_focal_x_mobile ?? 50, y: r.banner_focal_y_mobile ?? 50 },
    focalComputer: { x: r.banner_focal_x ?? 50, y: r.banner_focal_y ?? 50 },
    instagram: text(r.instagram_url),
    facebook: text(r.facebook_url),
    twitter: text(r.twitter_url),
    youtube: text(r.youtube_url),
    address: null,
    closureMessage: text(r.closure_message),
    hours: r.opening_hours && Object.keys(r.opening_hours).length > 0 ? r.opening_hours : null,
    schedule: {
      enabled: s.enabled,
      horizonHours: String(s.booking_horizon_hours),
      slotMinutes: s.slot_granularity_minutes,
      noticeMinutes: String(s.min_lead_minutes),
      perSlot: s.capacity_per_slot != null ? String(s.capacity_per_slot) : "",
      remindMinutes: String(s.alert_lead_minutes),
      cancelMinutes: String(s.self_cancel_cutoff_minutes),
      daysOff: s.paused_ranges,
    },
    acceptsDelivery: r.accepts_delivery ?? true,
    acceptsPickup: r.accepts_pickup ?? true,
    policy: resolveDispatchPolicy(r.dispatch_policy),
    baseFee: naira(r.restaurant_base_fee_kobo),
    perKm: naira(r.restaurant_per_km_rate_kobo),
    maxFee: naira(r.restaurant_max_fee_kobo),
    radius: r.max_delivery_radius_km != null ? String(r.max_delivery_radius_km) : "",
    minOrder: r.min_order_amount ? naira(r.min_order_amount) : "",
    rider: { choice: riderPhone ? "custom" : "whatsapp", custom: riderPhone ? formatPhoneDisplay(riderPhone) : "" },
    vat: r.vat_percentage != null ? String(r.vat_percentage) : "",
    email: text(r.notification_email),
    whatsapp: formatPhoneDisplay(text(r.whatsapp_number)),
  };
}

function same(a: unknown, b: unknown): boolean {
  if (typeof a === "string" && typeof b === "string") return a.trim() === b.trim();
  if (a && b && typeof a === "object" && typeof b === "object") {
    const x = a as Record<string, unknown>;
    const y = b as Record<string, unknown>;
    const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
    return [...keys].every((k) => same(x[k], y[k]));
  }
  return a === b;
}

/** The fields that differ from what is saved. */
export function changedFields(saved: SettingsForm, edits: Partial<SettingsForm>): Field[] {
  return (Object.keys(edits) as Field[]).filter((f) => {
    if (f === "rider") {
      // A number typed and then left behind by choosing WhatsApp isn't a change.
      const [a, b] = [saved.rider, edits.rider!];
      return a.choice !== b.choice || (b.choice === "custom" && !same(a.custom, b.custom));
    }
    return !same(saved[f], edits[f]);
  });
}

// ── Reading what was typed ──────────────────────────────────────────────────

/** "0803 123 4567" or "+44 7911 123456", as +countrycode digits. */
export function whatsappToE164(value: string): string | null {
  const nigerian = normalizeNigerianMobile(value);
  if (nigerian) return nigerian;
  const clean = value.replace(/[\s()-]/g, "");
  return /^\+[0-9]{9,14}$/.test(clean) && !clean.startsWith("+234") ? clean : null;
}

const SOCIAL_BASE = {
  instagram: "https://instagram.com/",
  facebook: "https://facebook.com/",
  twitter: "https://x.com/",
  youtube: "https://youtube.com/@",
} as const;
export type Social = keyof typeof SOCIAL_BASE;

/** A full link, "instagram.com/name" or just "@name", as a web address. Null if none of those. */
export function socialUrl(kind: Social, value: string): string | null {
  const v = value.trim();
  if (/^https?:\/\//i.test(v)) {
    try {
      return new URL(v).hostname.includes(".") ? v : null;
    } catch {
      return null;
    }
  }
  if (/^@?[\w.-]+$/.test(v)) return SOCIAL_BASE[kind] + v.replace(/^@/, "");
  if (/^[\w-]+(\.[\w-]+)+\/\S+$/.test(v)) return `https://${v}`;
  return null;
}

function wholeBetween(value: string, min: number, max: number): number | null {
  if (!/^\d+$/.test(value.trim())) return null;
  const n = Number(value);
  return n >= min && n <= max ? n : null;
}

/** What's wrong with a field, in words the owner can act on. Null = fine. */
export function fieldProblem(field: Field, form: SettingsForm): string | null {
  const value = form[field];
  switch (field) {
    case "name":
      return form.name.trim() ? null : "Your restaurant needs a name.";
    case "color":
      return /^#[0-9A-Fa-f]{6}$/.test(form.color.trim()) ? null : "Enter a colour like #0D5C45.";
    case "instagram":
    case "facebook":
    case "twitter":
    case "youtube":
      return !form[field].trim() || socialUrl(field, form[field]) ? null : "Paste the link to your page, or type your name on it, like @yourname.";
    case "baseFee":
    case "perKm":
    case "maxFee":
    case "minOrder":
      return !form[field].trim() || nairaToKobo(form[field]) !== null ? null : "Enter an amount, like 1500.";
    case "radius":
      return !form.radius.trim() || wholeBetween(form.radius, 1, 100) !== null ? null : "Enter a whole number of kilometres, from 1 to 100.";
    case "vat": {
      const v = form.vat.trim();
      return !v || (/^\d*\.?\d+$|^\d+\.$/.test(v) && Number(v) <= 100) ? null : "Enter a number from 0 to 100, like 7.5.";
    }
    case "email":
      return !form.email.trim() || /^\S+@\S+\.\S+$/.test(form.email.trim()) ? null : "Check this email address.";
    case "whatsapp":
      return !form.whatsapp.trim() || whatsappToE164(form.whatsapp) ? null : "Check this number. It should look like 0803 123 4567.";
    case "rider": {
      if (form.rider.choice === "whatsapp") return null;
      if (!form.rider.custom.trim()) return "Enter the number riders should call.";
      const parsed = parseRiderContactInput(form.rider.custom);
      return parsed.ok ? null : parsed.error;
    }
    case "hours": {
      const day = DAYS.find(({ key }) => {
        const d = form.hours?.[key];
        return d?.enabled && !(/^\d{2}:\d{2}$/.test(d.open) && /^\d{2}:\d{2}$/.test(d.close));
      });
      return day ? `Add an opening and closing time for ${day.label}.` : null;
    }
    case "schedule": {
      const s = value as ScheduleForm;
      if (wholeBetween(s.horizonHours, 1, 720) === null) return "Customers can order between 1 and 720 hours ahead.";
      if (wholeBetween(s.noticeMinutes, 0, 1440) === null) return "The notice you need should be between 0 and 1440 minutes.";
      if (s.perSlot.trim() && wholeBetween(s.perSlot, 1, 9999) === null) return "Orders per slot should be a whole number, or blank for no limit.";
      if (wholeBetween(s.remindMinutes, 1, 1440) === null) return "Your reminder should be between 1 and 1440 minutes before.";
      if (wholeBetween(s.cancelMinutes, 0, 1440) === null) return "The time to cancel should be between 0 and 1440 minutes before.";
      return null;
    }
    case "acceptsDelivery":
    case "acceptsPickup":
      return form.acceptsDelivery || form.acceptsPickup ? null : "Keep delivery or pickup on.";
    default:
      return null;
  }
}

// ── Writing ─────────────────────────────────────────────────────────────────

export type Write = {
  /** Which form fields this covers, so they can be marked saved on their own. */
  fields: Field[];
  /** `store` goes straight to the database; the rest have their own checked route. */
  to: "store" | "/api/merchant/store-rules" | "/api/merchant/delivery-pricing" | "/api/merchant/location" | "/api/merchant/rider-contact";
  body: Record<string, unknown>;
};

const orNull = (v: string) => v.trim() || null;
const kobo = (v: string) => (v.trim() ? nairaToKobo(v) : null);

function columns(field: Field, f: SettingsForm): [Write["to"], Record<string, unknown>] {
  const store = (body: Record<string, unknown>): [Write["to"], Record<string, unknown>] => ["store", body];
  const pricing = (body: Record<string, unknown>): [Write["to"], Record<string, unknown>] => ["/api/merchant/delivery-pricing", body];
  switch (field) {
    case "name": return store({ name: f.name.trim() });
    case "description": return store({ description: orNull(f.description) });
    case "phone": return store({ phone: orNull(f.phone) });
    case "city": return store({ city: orNull(f.city) });
    case "state": return store({ state: orNull(f.state) });
    case "color": return store({ primary_color: f.color.trim() });
    case "focalPhone": return store({ banner_focal_x_mobile: f.focalPhone.x, banner_focal_y_mobile: f.focalPhone.y });
    case "focalComputer": return store({ banner_focal_x: f.focalComputer.x, banner_focal_y: f.focalComputer.y });
    case "instagram":
    case "facebook":
    case "twitter":
    case "youtube": return store({ [`${field}_url`]: f[field].trim() ? socialUrl(field, f[field]) : null });
    case "closureMessage": return store({ closure_message: orNull(f.closureMessage) });
    case "hours": return store({ opening_hours: f.hours });
    case "schedule": return store({
      scheduling_settings: {
        enabled: f.schedule.enabled,
        booking_horizon_hours: Number(f.schedule.horizonHours),
        slot_granularity_minutes: f.schedule.slotMinutes,
        min_lead_minutes: Number(f.schedule.noticeMinutes),
        capacity_per_slot: f.schedule.perSlot.trim() ? Number(f.schedule.perSlot) : null,
        alert_lead_minutes: Number(f.schedule.remindMinutes),
        self_cancel_cutoff_minutes: Number(f.schedule.cancelMinutes),
        paused_ranges: f.schedule.daysOff,
      },
    });
    case "acceptsDelivery": return store({ accepts_delivery: f.acceptsDelivery });
    case "acceptsPickup": return store({ accepts_pickup: f.acceptsPickup });
    case "minOrder": return store({ min_order_amount: kobo(f.minOrder) || null });
    case "email": return store({ notification_email: orNull(f.email) });
    case "whatsapp": return store({ whatsapp_number: f.whatsapp.trim() ? whatsappToE164(f.whatsapp) : null });
    case "policy": return ["/api/merchant/store-rules", { dispatch_policy: f.policy }];
    case "vat": return ["/api/merchant/store-rules", { vat_percentage: f.vat.trim() ? Number(f.vat) : null }];
    case "baseFee": return pricing({ restaurant_base_fee_kobo: kobo(f.baseFee) });
    case "perKm": return pricing({ restaurant_per_km_rate_kobo: kobo(f.perKm) });
    case "maxFee": return pricing({ restaurant_max_fee_kobo: kobo(f.maxFee) });
    case "radius": return pricing({ max_delivery_radius_km: f.radius.trim() ? Number(f.radius) : null });
    case "address": return ["/api/merchant/location", {
      address: f.address!.address, latitude: f.address!.lat, longitude: f.address!.lng, place_id: f.address!.placeId,
    }];
    case "rider": {
      const parsed = parseRiderContactInput(f.rider.custom);
      return ["/api/merchant/rider-contact", { phone: f.rider.choice === "custom" && parsed.ok ? parsed.phone : null }];
    }
  }
}

/** The changed fields as the fewest writes. Nothing unchanged is ever included. */
export function writesFor(changed: Field[], form: SettingsForm): Write[] {
  const out: Write[] = [];
  for (const field of changed) {
    const [to, body] = columns(field, form);
    const existing = out.find((w) => w.to === to);
    if (existing) {
      existing.fields.push(field);
      Object.assign(existing.body, body);
    } else {
      out.push({ to, fields: [field], body });
    }
  }
  return out;
}

// ── Delivery price ──────────────────────────────────────────────────────────

export type FeeDefaults = { baseKobo: number; perKmKobo: number; maxKobo: number; radiusKm: number };

export function feeDefaults(row: {
  delivery_base_fee_kobo?: number | null;
  delivery_per_km_rate_kobo?: number | null;
  delivery_max_fee_kobo?: number | null;
  delivery_max_radius_km?: number | null;
} | null): FeeDefaults {
  return {
    baseKobo: Number(row?.delivery_base_fee_kobo ?? DELIVERY_BASE_FEE_KOBO),
    perKmKobo: Number(row?.delivery_per_km_rate_kobo ?? DELIVERY_PER_KM_RATE_KOBO),
    maxKobo: Number(row?.delivery_max_fee_kobo ?? DELIVERY_MAX_FEE_KOBO),
    radiusKm: Number(row?.delivery_max_radius_km ?? DELIVERY_MAX_RADIUS_KM),
  };
}

/**
 * What a customer this far away pays, exactly as /api/delivery/fee works it
 * out. Null when it's further than the store delivers.
 */
export function deliveryFeeAt(
  km: number,
  form: Pick<SettingsForm, "baseFee" | "perKm" | "maxFee" | "radius">,
  defaults: FeeDefaults
): number | null {
  const radius = wholeBetween(form.radius, 1, 100) ?? defaults.radiusKm;
  if (km > radius) return null;
  const base = kobo(form.baseFee) ?? defaults.baseKobo;
  const perKm = kobo(form.perKm) ?? defaults.perKmKobo;
  const max = kobo(form.maxFee) ?? defaults.maxKobo;
  return roundDeliveryFeeKobo(Math.min(base + Math.round(km * perKm), max));
}

// ── Times ───────────────────────────────────────────────────────────────────

/** "22:00" as "10pm", "09:30" as "9:30am". */
export function clock(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""}${h >= 12 ? "pm" : "am"}`;
}

const JS_DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/** One line on whether customers can order now, and until or from when. */
export function openLine(acceptsOrders: boolean, hours: OpeningHours | null, now: Date = nowInLagos()): string {
  if (!acceptsOrders) return "Closed until you open";
  if (!hours) return "Open all the time";
  if (isWithinOpeningHours(hours, now)) {
    const today = hours[JS_DAYS[now.getDay()]];
    return today.open === today.close ? "Open all day" : `Open until ${clock(today.close)}`;
  }
  const next = nextOpenLabel(hours, now);
  return next
    ? next.replace(/(\d+):(\d\d)(AM|PM)/, (_, h, m, p) => `${h}${m === "00" ? "" : `:${m}`}${p.toLowerCase()}`)
    : "Closed for now";
}

/** The same times on every day. Days that are closed stay closed. */
export function copyHoursToAll(hours: OpeningHours, from: string): OpeningHours {
  const source = hours[from];
  return Object.fromEntries(
    DAYS.map(({ key }) => [key, { enabled: hours[key]?.enabled ?? false, open: source.open, close: source.close }])
  );
}

// Lagos is UTC+1 all year.
const LAGOS_MS = 60 * 60 * 1000;
const DAY_MS = 24 * LAGOS_MS;
const lagosInstant = (date: string, time: string) => new Date(`${date}T${time}:00Z`).getTime() - LAGOS_MS;

/**
 * Days off from two date pickers, both days included. With times, it's exactly
 * from one to the other. Null when the end isn't after the start.
 */
export function daysOffRange(from: string, to: string, times?: { from: string; to: string }): PausedRange | null {
  if (!from || !to || (times && (!times.from || !times.to))) return null;
  const start = lagosInstant(from, times?.from ?? "00:00");
  const end = times ? lagosInstant(to, times.to) : lagosInstant(to, "00:00") + DAY_MS;
  if (!(end > start)) return null;
  return { from: new Date(start).toISOString(), to: new Date(end).toISOString() };
}

const dayText = (ms: number) =>
  new Date(ms).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Lagos" }).replace(",", "");

export function daysOffLabel(range: PausedRange): string {
  const from = Date.parse(range.from);
  const to = Date.parse(range.to);
  const midnight = (ms: number) => (ms + LAGOS_MS) % DAY_MS === 0;
  if (midnight(from) && midnight(to)) {
    const last = to - DAY_MS;
    return last <= from ? dayText(from) : `${dayText(from)} to ${dayText(last)}`;
  }
  const at = (ms: number) => clock(new Date(ms + LAGOS_MS).toISOString().slice(11, 16));
  return dayText(from) === dayText(to)
    ? `${dayText(from)}, ${at(from)} to ${at(to)}`
    : `${dayText(from)}, ${at(from)} to ${dayText(to)}, ${at(to)}`;
}

// ── The line beside each section ────────────────────────────────────────────

export type SummaryInput = {
  form: SettingsForm;
  acceptsOrders: boolean;
  hasLogo: boolean;
  hasAddress: boolean;
  defaults: FeeDefaults;
  bankName: string | null;
  bankLast4: string | null;
  /** undefined = we couldn't check. */
  staffName: string | null | undefined;
  agreementStatus: string | null;
  now?: Date;
};

/** `todo` marks something still missing that stops the store working well. */
export function sectionSummaries(s: SummaryInput): Record<SectionKey, { text: string; todo?: boolean }> {
  const { form } = s;
  const ways = [form.acceptsDelivery && "delivery", form.acceptsPickup && "pickup"].filter(Boolean).join(" and ");
  const alerts = [form.email.trim() && "Email", form.whatsapp.trim() ? "WhatsApp" : "SMS"].filter(Boolean) as string[];
  return {
    store: !s.hasAddress
      ? { text: "Add your address", todo: true }
      : !s.hasLogo
        ? { text: "Add your logo", todo: true }
        : { text: [form.name.trim(), form.city.trim()].filter(Boolean).join(", ") },
    hours: { text: openLine(s.acceptsOrders, form.hours, s.now) },
    delivery: {
      text: form.acceptsDelivery
        ? `${ways[0].toUpperCase()}${ways.slice(1)}, ${wholeBetween(form.radius, 1, 100) ?? s.defaults.radiusKm} km`
        : "Pickup only",
    },
    payouts: s.bankLast4
      ? { text: `${s.bankName ?? "Bank account"} ••${s.bankLast4}` }
      : { text: "Add your bank account", todo: true },
    alerts: { text: alerts.join(" and ") },
    staff: { text: s.staffName === undefined ? "Orders and menu only" : (s.staffName ?? "No one yet") },
    account:
      s.agreementStatus === "sent"
        ? { text: "Sign your agreement", todo: true }
        : { text: s.agreementStatus === "completed" ? "Agreement signed" : "Agreement and appearance" },
  };
}
