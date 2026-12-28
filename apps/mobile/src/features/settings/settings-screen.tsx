/**
 * Owner Settings — RN port of the web `SettingsClient` (full parity).
 *
 * Read components/dashboard/settings-client.tsx for the canonical behaviour.
 * Mirrored here:
 *   - Restaurant profile: name/description/phone/address/city/state/brand colour
 *     + min order + VAT + default logistics mode, saved with ONE `restaurants`
 *     update via the authed `getSupabase()` client (RLS), same columns as web.
 *   - Logo + hero banner upload to the `menu-images` bucket — reuses the
 *     menu-manager image-upload helper (pick → downscale → ArrayBuffer → upload),
 *     banner downscaled to 2000px like web, then the public URL persisted.
 *   - Notifications: order-alert email + WhatsApp number (with the same format
 *     validation as web).
 *   - Social links, "close store" toggle + closure message, and per-day
 *     operating hours (the same `opening_hours` JSON shape web writes).
 *   - "How your deliveries are handled" (`dispatch_policy`, read-only once an
 *     admin locks it) and Pre-orders (`scheduling_settings`), saved with the
 *     profile like web.
 *   - Password change via `getSupabase().auth.updateUser({ password })`.
 *   - Bank account, merchant agreement, delivery pricing, location (Google
 *     place picker), rider pickup point, rider contact and staff are their own
 *     sections (all go through Bearer'd routes). The address is NOT part of the
 *     profile save: it's written by the location route together with the
 *     coordinates it was resolved from.
 *
 * Money fields are entered/stored in naira → kobo with the same `* 100` web
 * uses; no kobo math is hand-rolled beyond that.
 */
import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import {
  Dimensions,
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  Switch,
  Text,
  View,
} from "react-native";

import {
  Store,
  Bell,
  Share2,
  ShoppingBag,
  Power,
  Clock,
  Banknote,
  Lock,
  ImagePlus,
  Bike,
} from "lucide-react-native";

import { router } from "expo-router";

import type { Restaurant } from "@foodo/database";
import {
  normalizeSchedulingSettings,
  resolveDispatchPolicy,
  type DispatchPolicy,
  type SchedulingSettings,
} from "@foodo/utils";

import { getSupabase } from "../../lib/supabase";
import { LoadError } from "../../components/load-error";
import { nairaToKobo } from "../../lib/money";
import { ScreenHeader } from "../../components/screen-header";
import { saveDeliveryPricing, saveStoreRules, ApiError } from "../../lib/api";
import { useTheme, type AppTheme } from "../../theme";
import { sizedImageUrl } from "../../lib/images";
import { pickMenuImage, uploadMenuImage } from "../menu-manager/image-upload";
import {
  Section,
  Field,
  Input,
  PrimaryButton,
  SecondaryButton,
  ErrorText,
} from "./ui";
import { BankSection } from "./bank-section";
import { AppearanceSection } from "./appearance-section";
import { StaffSection } from "./staff-section";
import { RiderContactSection } from "./rider-contact-section";
import { AgreementSection } from "./agreement-section";
import { LocationSection } from "./location-section";
import { PickupPointSection } from "./pickup-point-section";
import { SchedulingSection } from "./scheduling-section";

/** What each dispatch policy actually means for the merchant's day (web copy). */
const DISPATCH_POLICY_OPTIONS: { value: DispatchPolicy; label: string; hint: string }[] = [
  {
    value: "platform",
    label: "Foodo delivers for me",
    hint: "We send you a rider automatically, timed to arrive as the food is ready. You just cook and mark it ready.",
  },
  {
    value: "in_house",
    label: "I use my own riders",
    hint: "Your own riders take every delivery. We never send one.",
  },
  {
    value: "hybrid",
    label: "Both. I choose for each order",
    hint: "You pick who delivers each order when you mark it ready: your rider or one of ours.",
  },
];

type DayHours = { enabled: boolean; open: string; close: string };
type OpeningHours = Record<string, DayHours>;

const DAYS = [
  { key: "mon", label: "Monday" },
  { key: "tue", label: "Tuesday" },
  { key: "wed", label: "Wednesday" },
  { key: "thu", label: "Thursday" },
  { key: "fri", label: "Friday" },
  { key: "sat", label: "Saturday" },
  { key: "sun", label: "Sunday" },
] as const;

const DEFAULT_HOURS: OpeningHours = Object.fromEntries(
  DAYS.map(({ key }) => [key, { enabled: true, open: "09:00", close: "22:00" }])
);

/** "9:00", "9", "9am" and "21.30" all become the "HH:MM" customers' hours use. */
function toClock(text: string): string | null {
  const m = text.trim().toLowerCase().match(/^(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (m[3]) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (m[3] === "pm" ? 12 : 0);
  }
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

/** Columns the database only accepts through /api/merchant/store-rules. */
const RULE_FIELDS = ["vat_percentage", "dispatch_policy"];

const WHATSAPP_RE = /^\+[0-9]{9,14}$/;

export function SettingsScreen({ restaurantId }: { restaurantId: string }) {
  const theme = useTheme();
  const styles = stylesFor(theme);
  const supabase = getSupabase();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [r, setR] = useState<Restaurant | null>(null);

  // Profile
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [stateField, setStateField] = useState("");
  const [primaryColor, setPrimaryColor] = useState("#0D5C45");
  const [minOrderNgn, setMinOrderNgn] = useState("");
  const [vatPercentage, setVatPercentage] = useState("");
  const [dispatchPolicy, setDispatchPolicy] = useState<DispatchPolicy>("platform");
  // Admins can freeze the policy; the API enforces it too.
  const [dispatchPolicyLocked, setDispatchPolicyLocked] = useState(false);
  const [schedulingSettings, setSchedulingSettings] = useState<SchedulingSettings>(
    normalizeSchedulingSettings(null)
  );
  const [acceptsOrders, setAcceptsOrders] = useState(true);
  const [acceptsDelivery, setAcceptsDelivery] = useState(true);
  const [acceptsPickup, setAcceptsPickup] = useState(true);
  const [fulfillmentHint, setFulfillmentHint] = useState("");
  const [closureMessage, setClosureMessage] = useState("");
  const [openingHours, setOpeningHours] = useState<OpeningHours>(DEFAULT_HOURS);

  // Notifications + social
  const [notificationEmail, setNotificationEmail] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [instagramUrl, setInstagramUrl] = useState("");
  const [facebookUrl, setFacebookUrl] = useState("");
  const [twitterUrl, setTwitterUrl] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");

  // Images (committed immediately on pick, like web)
  const [logoUrl, setLogoUrl] = useState("");
  const [bannerUrl, setBannerUrl] = useState("");
  const [logoUploading, setLogoUploading] = useState(false);
  const [bannerUploading, setBannerUploading] = useState(false);
  const [imageError, setImageError] = useState("");

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  // Delivery pricing
  const [baseFeeNgn, setBaseFeeNgn] = useState("");
  const [perKmNgn, setPerKmNgn] = useState("");
  const [maxFeeNgn, setMaxFeeNgn] = useState("");
  const [pricingRadius, setPricingRadius] = useState("");
  // The distance as last saved: the address route writes it too, and must not
  // put an old one back.
  const [savedRadius, setSavedRadius] = useState<number | null>(null);
  const [pricingSaving, setPricingSaving] = useState(false);
  const [pricingSaved, setPricingSaved] = useState(false);
  const [pricingError, setPricingError] = useState("");

  // Location — a newly confirmed address resets the pickup point (DB trigger),
  // so the pickup section remounts from this state when it changes.
  const [locationVerified, setLocationVerified] = useState(false);
  const [pickupLabel, setPickupLabel] = useState<string | null>(null);
  const [pickupIsStorefront, setPickupIsStorefront] = useState(true);
  const [locationVersion, setLocationVersion] = useState(0);

  // Password
  const [pw1, setPw1] = useState("");
  const [pw2, setPw2] = useState("");
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState("");
  const [pwSuccess, setPwSuccess] = useState("");

  const toNgn = (kobo: number | null | undefined) =>
    kobo != null ? String(Math.round(kobo / 100)) : "";

  const load = useCallback(async () => {
    if (!supabase) {
      setLoadError("App is not configured.");
      setLoading(false);
      return;
    }
    setLoadError(null);
    const { data, error: err } = await supabase
      .from("restaurants")
      .select("*")
      .eq("id", restaurantId)
      .single();
    if (err || !data) {
      setLoadError("failed");
      setLoading(false);
      return;
    }
    const row = data as Restaurant & {
      restaurant_base_fee_kobo?: number | null;
      restaurant_per_km_rate_kobo?: number | null;
      restaurant_max_fee_kobo?: number | null;
      dispatch_policy?: string | null;
      dispatch_policy_locked_at?: string | null;
      scheduling_settings?: unknown;
      location_verified_at?: string | null;
      pickup_label?: string | null;
      pickup_lat?: number | null;
    };
    setR(row);
    setName(row.name ?? "");
    setDescription(row.description ?? "");
    setPhone(row.phone ?? "");
    setCity(row.city ?? "");
    setStateField(row.state ?? "");
    setPrimaryColor(row.primary_color ?? "#0D5C45");
    setMinOrderNgn(row.min_order_amount ? String(row.min_order_amount / 100) : "");
    setVatPercentage(row.vat_percentage != null ? String(row.vat_percentage) : "");
    setDispatchPolicy(resolveDispatchPolicy(row.dispatch_policy));
    setDispatchPolicyLocked(Boolean(row.dispatch_policy_locked_at));
    setSchedulingSettings(normalizeSchedulingSettings(row.scheduling_settings));
    setAcceptsOrders(row.accepts_orders);
    setAcceptsDelivery(row.accepts_delivery ?? true);
    setAcceptsPickup(row.accepts_pickup ?? true);
    setClosureMessage(row.closure_message ?? "");
    setOpeningHours((row.opening_hours as OpeningHours | null) ?? DEFAULT_HOURS);
    setNotificationEmail(row.notification_email ?? "");
    setWhatsappNumber(row.whatsapp_number ?? "");
    setInstagramUrl(row.instagram_url ?? "");
    setFacebookUrl(row.facebook_url ?? "");
    setTwitterUrl(row.twitter_url ?? "");
    setYoutubeUrl(row.youtube_url ?? "");
    setLogoUrl(row.logo_url ?? "");
    setBannerUrl(row.banner_url ?? "");

    setBaseFeeNgn(toNgn(row.restaurant_base_fee_kobo));
    setPerKmNgn(toNgn(row.restaurant_per_km_rate_kobo));
    setMaxFeeNgn(toNgn(row.restaurant_max_fee_kobo));
    setSavedRadius(row.max_delivery_radius_km ?? null);
    setPricingRadius(row.max_delivery_radius_km != null ? String(row.max_delivery_radius_km) : "");

    setLocationVerified(Boolean(row.location_verified_at));
    setPickupLabel(row.pickup_label ?? null);
    setPickupIsStorefront(row.pickup_lat == null);

    setLoading(false);
  }, [restaurantId, supabase]);

  useEffect(() => {
    void load();
  }, [load]);

  // ── Image uploads (commit immediately, mirroring web) ────────────────────────
  async function handleImage(kind: "logo" | "banner") {
    if (!supabase) return;
    setImageError("");
    let picked;
    try {
      picked = await pickMenuImage();
    } catch {
      setImageError("We couldn’t open your photos. Try again.");
      return;
    }
    if (!picked) return;

    const setUploading = kind === "logo" ? setLogoUploading : setBannerUploading;
    setUploading(true);
    try {
      const url = await uploadMenuImage(supabase, restaurantId, picked, {
        prefix: kind === "logo" ? "logo-" : "banner-",
        maxEdge: kind === "banner" ? 2000 : undefined,
      });
      // A new hero photo makes the old focal point meaningless, so it resets
      // to center on both breakpoints along with the URL (same as web).
      const update =
        kind === "logo"
          ? { logo_url: url }
          : {
              banner_url: url,
              banner_focal_x: 50,
              banner_focal_y: 50,
              banner_focal_x_mobile: 50,
              banner_focal_y_mobile: 50,
            };
      const { error: dbErr } = await supabase
        .from("restaurants")
        .update(update)
        .eq("id", restaurantId);
      if (dbErr) {
        setImageError("We couldn’t save that. Check your connection and try again.");
      } else if (kind === "logo") {
        setLogoUrl(url);
      } else {
        setBannerUrl(url);
      }
    } catch {
      setImageError("We couldn’t upload that photo. Check your connection and try again.");
    } finally {
      setUploading(false);
    }
  }

  async function removeImage(kind: "logo" | "banner") {
    if (!supabase) return;
    const column = kind === "logo" ? "logo_url" : "banner_url";
    const { error: dbErr } = await supabase
      .from("restaurants")
      .update({ [column]: null })
      .eq("id", restaurantId);
    if (dbErr) setImageError("We couldn’t save that. Check your connection and try again.");
    else if (kind === "logo") setLogoUrl("");
    else setBannerUrl("");
  }

  // ── Save the profile (one restaurants update, same columns as web) ───────────
  /** The form as it would be saved. */
  function profileFields(): Record<string, unknown> {
    return {
      name: name.trim(),
      description: description.trim() || null,
      phone: phone.trim() || null,
      // address is owned by LocationSection / /api/merchant/location, which
      // writes it atomically with the coordinates it was resolved from.
      city: city.trim() || null,
      state: stateField.trim() || null,
      primary_color: primaryColor.trim(),
      min_order_amount: minOrderNgn.trim() ? nairaToKobo(minOrderNgn) : null,
      vat_percentage: vatPercentage.trim() ? Number(vatPercentage) : null,
      // A locked policy is left out so the save can't trip the server guard.
      ...(dispatchPolicyLocked ? {} : { dispatch_policy: dispatchPolicy }),
      accepts_orders: acceptsOrders,
      accepts_delivery: acceptsDelivery,
      accepts_pickup: acceptsPickup,
      closure_message: closureMessage.trim() || null,
      opening_hours: openingHours,
      scheduling_settings: schedulingSettings,
      instagram_url: instagramUrl.trim() || null,
      facebook_url: facebookUrl.trim() || null,
      twitter_url: twitterUrl.trim() || null,
      youtube_url: youtubeUrl.trim() || null,
      whatsapp_number: whatsappNumber.trim() || null,
      notification_email: notificationEmail.trim() || null,
    };
  }

  // What was loaded. Only fields that differ are written, so saving a new phone
  // number can't undo something changed elsewhere since: reopening a store you
  // just closed from Home, for one.
  const loadedFields = useRef<Record<string, unknown>>({});
  useEffect(() => {
    // No hours stored yet: the ones on screen still need saving.
    if (r) loadedFields.current = { ...profileFields(), ...(r.opening_hours ? {} : { opening_hours: null }) };
    // Every field is set in the same update as `r`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r]);

  function problem(): string | null {
    if (!name.trim()) return "Your restaurant needs a name.";
    if (!/^#[0-9A-Fa-f]{6}$/.test(primaryColor.trim())) return "Enter your brand colour like #1F8A66.";
    if (minOrderNgn.trim() && nairaToKobo(minOrderNgn) === null) return "Enter the minimum order as an amount, like 2000.";
    const vat = Number(vatPercentage);
    if (vatPercentage.trim() && !(vat >= 0 && vat <= 100)) return "VAT should be between 0 and 100.";
    if (whatsappNumber.trim() && !WHATSAPP_RE.test(whatsappNumber.trim())) return "Check your WhatsApp number. It should look like +2348012345678.";
    if (notificationEmail.trim() && !/^\S+@\S+\.\S+$/.test(notificationEmail.trim())) return "Check the email for order alerts.";
    for (const { key, label } of DAYS) {
      const day = openingHours[key];
      if (day?.enabled && (!toClock(day.open) || !toClock(day.close))) return `Check your hours for ${label}. Use times like 09:00 or 9pm.`;
    }
    return null;
  }

  async function handleSave() {
    if (!supabase) return;
    const issue = problem();
    setError(issue ?? "");
    if (issue) return;
    const hours = Object.fromEntries(
      Object.entries(openingHours).map(([key, d]) => [
        key,
        { ...d, open: toClock(d.open) ?? d.open, close: toClock(d.close) ?? d.close },
      ])
    );
    setOpeningHours(hours);
    const next: Record<string, unknown> = { ...profileFields(), opening_hours: hours };
    const changed = Object.fromEntries(
      Object.entries(next).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(loadedFields.current[k]))
    );
    // VAT and who delivers have their own route; everything else is one update.
    const rules = Object.fromEntries(Object.entries(changed).filter(([k]) => RULE_FIELDS.includes(k)));
    const profile = Object.fromEntries(Object.entries(changed).filter(([k]) => !RULE_FIELDS.includes(k)));
    if (Object.keys(changed).length > 0) {
      setSaving(true);
      try {
        if (Object.keys(profile).length > 0) {
          const { data, error: updateErr } = await supabase
            .from("restaurants")
            .update(profile as never)
            .eq("id", restaurantId)
            .select("id");
          if (updateErr || !data?.length) throw new Error(updateErr?.message ?? "no row changed");
          loadedFields.current = { ...loadedFields.current, ...profile };
        }
        if (Object.keys(rules).length > 0) {
          await saveStoreRules(rules);
          loadedFields.current = { ...loadedFields.current, ...rules };
        }
      } catch (e) {
        console.warn("[settings] save failed:", e instanceof Error ? e.message : e);
        setError(
          e instanceof ApiError && e.status === 409
            ? e.message
            : "We couldn’t save your changes. Check your connection and try again."
        );
        return;
      } finally {
        setSaving(false);
      }
    }
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  }

  async function handleSavePricing() {
    const amounts = [baseFeeNgn, perKmNgn, maxFeeNgn];
    if (amounts.some((a) => a.trim() && nairaToKobo(a) === null)) {
      setPricingError("Enter amounts as numbers, like 1500.");
      return;
    }
    if (pricingRadius.trim() && !(Number(pricingRadius) > 0)) {
      setPricingError("Enter how far you deliver in kilometres, like 10.");
      return;
    }
    setPricingSaving(true);
    setPricingError("");
    const radius = pricingRadius.trim() ? Math.max(1, Math.round(Number(pricingRadius))) : null;
    try {
      await saveDeliveryPricing({
        restaurant_base_fee_kobo: baseFeeNgn.trim() ? nairaToKobo(baseFeeNgn) : null,
        restaurant_per_km_rate_kobo: perKmNgn.trim() ? nairaToKobo(perKmNgn) : null,
        restaurant_max_fee_kobo: maxFeeNgn.trim() ? nairaToKobo(maxFeeNgn) : null,
        max_delivery_radius_km: radius,
      });
      setSavedRadius(radius);
      setPricingRadius(radius != null ? String(radius) : "");
      setPricingSaved(true);
      setTimeout(() => setPricingSaved(false), 3000);
    } catch (e) {
      setPricingError(e instanceof ApiError ? e.message : "We couldn’t save your delivery prices. Try again.");
    } finally {
      setPricingSaving(false);
    }
  }

  async function handleChangePassword() {
    if (!supabase) return;
    if (pw1.length < 8) {
      setPwError("Use at least 8 characters.");
      return;
    }
    if (pw1 !== pw2) {
      setPwError("Those passwords don’t match.");
      return;
    }
    setPwSaving(true);
    setPwError("");
    setPwSuccess("");
    const { error: pwErr } = await supabase.auth.updateUser({ password: pw1 });
    setPwSaving(false);
    if (pwErr) {
      setPwError(
        /different from the old/i.test(pwErr.message)
          ? "Choose a password you haven’t used before."
          : /weak|pwned|easy to guess/i.test(pwErr.message)
            ? "That password is easy to guess. Try a longer one."
            : "We couldn’t change your password. Check your connection and try again."
      );
    } else {
      setPwSuccess("Your password is changed.");
      setPw1("");
      setPw2("");
      setTimeout(() => setPwSuccess(""), 4000);
    }
  }

  const pricingPreview = useMemo(() => {
    const base = (nairaToKobo(baseFeeNgn) ?? 0) / 100 || 0;
    const rate = (nairaToKobo(perKmNgn) ?? 0) / 100 || 0;
    const cap = (nairaToKobo(maxFeeNgn) ?? 0) / 100 || 999999;
    const fee = (km: number) => Math.round(Math.min(base + km * rate, cap));
    return `3km → ₦${fee(3).toLocaleString()}  ·  7km → ₦${fee(7).toLocaleString()}  ·  15km → ₦${fee(15).toLocaleString()}`;
  }, [baseFeeNgn, perKmNgn, maxFeeNgn]);

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={theme.colors.leaf[700]} size="large" />
      </View>
    );
  }

  if (loadError || !r) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.canvas }}>
        <ScreenHeader title="Settings" onBack={() => router.back()} />
        <LoadError
          what="your settings"
          onRetry={() => {
            setLoading(true);
            void load();
          }}
        />
      </View>
    );
  }

  const whatsappValid = !whatsappNumber || WHATSAPP_RE.test(whatsappNumber);

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: theme.colors.canvas }}>
      <ScreenHeader title="Settings" onBack={() => router.back()} />

      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
      >
        <AppearanceSection />

        {/* Restaurant profile */}
        <Section
          title="Restaurant profile"
          icon={<Store size={18} color={theme.colors.leaf[700]} strokeWidth={2.25} />}
        >
          <Field label="Restaurant name">
            <Input value={name} onChangeText={setName} />
          </Field>
          <Field label="Description">
            <Input value={description} onChangeText={setDescription} multiline />
          </Field>
          <Field label="Phone">
            <Input
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              placeholder="+2348012345678"
            />
          </Field>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Field label="City">
                <Input value={city} onChangeText={setCity} placeholder="e.g. Abuja" />
              </Field>
            </View>
            <View style={{ flex: 1 }}>
              <Field label="State">
                <Input value={stateField} onChangeText={setStateField} placeholder="e.g. FCT" />
              </Field>
            </View>
          </View>
          <Field label="Brand colour" hint="Hex value, e.g. #1F8A66">
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: theme.colors.ink[200],
                  backgroundColor: /^#[0-9A-Fa-f]{6}$/.test(primaryColor)
                    ? primaryColor
                    : theme.colors.ink[100],
                }}
              />
              <Input
                value={primaryColor}
                onChangeText={setPrimaryColor}
                autoCapitalize="characters"
                style={{ flex: 1 }}
              />
            </View>
          </Field>

          {/* Logo */}
          <Field label="Store logo" hint="Recommended square, e.g. 500x500">
            {logoUrl ? (
              <View style={{ gap: 8 }}>
                <Image source={{ uri: sizedImageUrl(logoUrl, 96, 96) }} style={styles.logoPreview} />
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <SecondaryButton
                    label={logoUploading ? "Uploading…" : "Replace logo"}
                    onPress={() => handleImage("logo")}
                    busy={logoUploading}
                  />
                  <SecondaryButton label="Remove" onPress={() => removeImage("logo")} destructive />
                </View>
              </View>
            ) : (
              <Pressable onPress={() => handleImage("logo")} style={styles.uploadBox} disabled={logoUploading}>
                <ImagePlus size={24} color={theme.colors.ink[400]} strokeWidth={1.75} />
                <Text style={styles.uploadHint}>{logoUploading ? "Uploading…" : "Upload store logo"}</Text>
                <Text style={styles.uploadSub}>JPG, PNG or WebP</Text>
              </Pressable>
            )}
          </Field>

          {/* Banner */}
          <Field label="Hero photo">
            {bannerUrl ? (
              <View style={{ gap: 8 }}>
                <Image
                  source={{ uri: sizedImageUrl(bannerUrl, Dimensions.get("window").width, Dimensions.get("window").width / 3) }}
                  style={styles.bannerPreview}
                  resizeMode="cover"
                />
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <SecondaryButton
                      label={bannerUploading ? "Uploading…" : "Replace photo"}
                      onPress={() => handleImage("banner")}
                      busy={bannerUploading}
                    />
                  </View>
                  <SecondaryButton label="Remove" onPress={() => removeImage("banner")} destructive />
                </View>
              </View>
            ) : (
              <Pressable onPress={() => handleImage("banner")} style={styles.uploadBox} disabled={bannerUploading}>
                <ImagePlus size={24} color={theme.colors.ink[400]} strokeWidth={1.75} />
                <Text style={styles.uploadHint}>{bannerUploading ? "Uploading…" : "Upload hero photo"}</Text>
                <Text style={styles.uploadSub}>JPG, PNG or WebP</Text>
              </Pressable>
            )}
          </Field>
          {imageError ? <ErrorText>{imageError}</ErrorText> : null}
        </Section>

        {/* Notifications */}
        <Section
          title="Notifications"
          icon={<Bell size={18} color={theme.colors.leaf[700]} strokeWidth={2.25} />}
        >
          <Field
            label="Order alert email"
            hint="New order alerts will be sent to this email address"
          >
            <Input
              value={notificationEmail}
              onChangeText={setNotificationEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              placeholder="orders@yourrestaurant.com"
            />
          </Field>
          <Field
            label="WhatsApp alert number"
            hint="International format, e.g. +2348012345678. Leave blank to get alerts by SMS."
          >
            <Input
              value={whatsappNumber}
              onChangeText={setWhatsappNumber}
              keyboardType="phone-pad"
              placeholder="+2348012345678"
              style={!whatsappValid ? { borderColor: theme.colors.pepper[700] } : undefined}
            />
            {!whatsappValid && (
              <ErrorText>Start with + and your country code, like +2348012345678.</ErrorText>
            )}
          </Field>
        </Section>

        {/* Social */}
        <Section
          title="Social media"
          icon={<Share2 size={18} color={theme.colors.leaf[700]} strokeWidth={2.25} />}
        >
          <Field label="Instagram">
            <Input value={instagramUrl} onChangeText={setInstagramUrl} autoCapitalize="none" placeholder="https://instagram.com/yourhandle" />
          </Field>
          <Field label="Facebook">
            <Input value={facebookUrl} onChangeText={setFacebookUrl} autoCapitalize="none" placeholder="https://facebook.com/yourpage" />
          </Field>
          <Field label="Twitter / X">
            <Input value={twitterUrl} onChangeText={setTwitterUrl} autoCapitalize="none" placeholder="https://x.com/yourhandle" />
          </Field>
          <Field label="YouTube">
            <Input value={youtubeUrl} onChangeText={setYoutubeUrl} autoCapitalize="none" placeholder="https://youtube.com/@yourchannel" />
          </Field>
        </Section>

        {/* Ordering */}
        <Section
          title="Ordering"
          icon={<ShoppingBag size={18} color={theme.colors.leaf[700]} strokeWidth={2.25} />}
        >
          <Field label="Minimum order (₦)">
            <Input value={minOrderNgn} onChangeText={setMinOrderNgn} keyboardType="numeric" placeholder="0" />
          </Field>
          <Field label="VAT (%)" hint="Applied to the order subtotal. Leave blank if you don't charge VAT.">
            <Input value={vatPercentage} onChangeText={setVatPercentage} keyboardType="numeric" placeholder="e.g. 7.5" />
          </Field>
          <Field label="How your deliveries are handled">
            <View style={{ gap: 8, opacity: dispatchPolicyLocked ? 0.6 : 1 }}>
              {DISPATCH_POLICY_OPTIONS.map((opt) => (
                <RadioRow
                  key={opt.value}
                  label={opt.label}
                  selected={dispatchPolicy === opt.value}
                  onPress={() => {
                    if (!dispatchPolicyLocked) setDispatchPolicy(opt.value);
                  }}
                />
              ))}
            </View>
            <Text style={styles.toggleSub}>
              {dispatchPolicyLocked
                ? "This is set by your Foodo account manager. Get in touch to change it."
                : DISPATCH_POLICY_OPTIONS.find((o) => o.value === dispatchPolicy)?.hint}
            </Text>
          </Field>
        </Section>

        {/* Fulfillment methods */}
        <Section
          title="Delivery and pickup"
          icon={<Bike size={18} color={theme.colors.leaf[700]} strokeWidth={2.25} />}
          subtitle="How customers can get their food. Keep at least one on."
        >
          <View style={styles.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.toggleTitle}>Delivery</Text>
              <Text style={styles.toggleSub}>Customers can order for delivery</Text>
            </View>
            <Switch
              value={acceptsDelivery}
              onValueChange={(v) => {
                if (!v && !acceptsPickup) {
                  setFulfillmentHint("Keep delivery or pickup on.");
                  return;
                }
                setFulfillmentHint("");
                setAcceptsDelivery(v);
              }}
              trackColor={{ false: theme.colors.ink[200], true: theme.colors.brand }}
              thumbColor={theme.colors.white}
            />
          </View>
          <View style={styles.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.toggleTitle}>Pickup</Text>
              <Text style={styles.toggleSub}>Customers can collect orders themselves</Text>
            </View>
            <Switch
              value={acceptsPickup}
              onValueChange={(v) => {
                if (!v && !acceptsDelivery) {
                  setFulfillmentHint("Keep delivery or pickup on.");
                  return;
                }
                setFulfillmentHint("");
                setAcceptsPickup(v);
              }}
              trackColor={{ false: theme.colors.ink[200], true: theme.colors.brand }}
              thumbColor={theme.colors.white}
            />
          </View>
          {fulfillmentHint ? <ErrorText>{fulfillmentHint}</ErrorText> : null}
        </Section>

        {/* Close store */}
        <Section
          title="Close store"
          icon={<Power size={18} color={theme.colors.leaf[700]} strokeWidth={2.25} />}
          subtitle="For breaks, holidays and surprises. Your usual hours stay the same."
        >
          <View style={styles.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.toggleTitle}>Store is open</Text>
              <Text style={styles.toggleSub}>Turn off and save to stop new orders</Text>
            </View>
            <Switch
              value={acceptsOrders}
              onValueChange={setAcceptsOrders}
              trackColor={{ false: theme.colors.ink[200], true: theme.colors.brand }}
              thumbColor={theme.colors.white}
            />
          </View>
          <Field label="Closure message" hint="Shown to customers when the store is manually closed. Leave blank for the default.">
            <Input
              value={closureMessage}
              onChangeText={setClosureMessage}
              multiline
              maxLength={200}
              placeholder="e.g. We're taking a short break. Back tomorrow at noon!"
            />
          </Field>
        </Section>

        {/* Opening hours */}
        <Section
          title="Opening hours"
          icon={<Clock size={18} color={theme.colors.leaf[700]} strokeWidth={2.25} />}
          subtitle="Customers can’t order outside these hours."
        >
          {DAYS.map(({ key, label }) => {
            const day = openingHours[key] ?? { enabled: true, open: "09:00", close: "22:00" };
            return (
              <View key={key} style={styles.dayRow}>
                <Switch
                  value={day.enabled}
                  onValueChange={(v) =>
                    setOpeningHours((prev) => ({ ...prev, [key]: { ...day, enabled: v } }))
                  }
                  accessibilityLabel={`Open on ${label}`}
                  trackColor={{ false: theme.colors.ink[200], true: theme.colors.brand }}
                  thumbColor={theme.colors.white}
                />
                <Text
                  style={[
                    styles.dayLabel,
                    !day.enabled && { color: theme.colors.ink[400] },
                  ]}
                >
                  {label}
                </Text>
                {day.enabled ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
                    <Input
                      value={day.open}
                      onChangeText={(t) =>
                        setOpeningHours((prev) => ({ ...prev, [key]: { ...day, open: t } }))
                      }
                      placeholder="09:00"
                      style={{ flex: 1, minWidth: 0, paddingVertical: 8, paddingHorizontal: 4, textAlign: "center" }}
                    />
                    <Text style={{ fontSize: 12, color: theme.colors.ink[400] }}>to</Text>
                    <Input
                      value={day.close}
                      onChangeText={(t) =>
                        setOpeningHours((prev) => ({ ...prev, [key]: { ...day, close: t } }))
                      }
                      placeholder="22:00"
                      style={{ flex: 1, minWidth: 0, paddingVertical: 8, paddingHorizontal: 4, textAlign: "center" }}
                    />
                  </View>
                ) : (
                  <Text style={{ flex: 1, fontSize: 12, color: theme.colors.ink[400], fontStyle: "italic" }}>
                    Closed
                  </Text>
                )}
              </View>
            );
          })}
        </Section>

        {/* Pre-orders */}
        <SchedulingSection value={schedulingSettings} onChange={setSchedulingSettings} />

        {/* Save profile */}
        <PrimaryButton
          label={saved ? "Saved" : "Save changes"}
          onPress={handleSave}
          busy={saving}
        />
        {error ? <ErrorText>{error}</ErrorText> : null}

        {/* Bank account */}
        <BankSection restaurantId={restaurantId} />

        {/* Merchant agreement */}
        <AgreementSection />

        {/* Delivery pricing */}
        <Section
          title="Delivery pricing"
          icon={<Banknote size={18} color={theme.colors.leaf[700]} strokeWidth={2.25} />}
          subtitle="What customers pay: the base fee plus the distance, up to your highest fee. Leave blank to use ours."
        >
          <View style={{ flexDirection: "row", gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Field label="Base fee (₦)">
                <Input value={baseFeeNgn} onChangeText={setBaseFeeNgn} keyboardType="numeric" placeholder="Default" />
              </Field>
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Per km (₦/km)">
                <Input value={perKmNgn} onChangeText={setPerKmNgn} keyboardType="numeric" placeholder="Default" />
              </Field>
            </View>
          </View>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Field label="Highest fee (₦)">
                <Input value={maxFeeNgn} onChangeText={setMaxFeeNgn} keyboardType="numeric" placeholder="Default" />
              </Field>
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Deliver up to (km)">
                <Input value={pricingRadius} onChangeText={setPricingRadius} keyboardType="numeric" placeholder="Default" />
              </Field>
            </View>
          </View>
          {(baseFeeNgn || perKmNgn) ? (
            <View style={styles.previewBox}>
              <Text style={styles.previewText}>{pricingPreview}</Text>
            </View>
          ) : null}
          {pricingError ? <ErrorText>{pricingError}</ErrorText> : null}
          <PrimaryButton
            label={pricingSaved ? "Saved" : "Save delivery pricing"}
            onPress={handleSavePricing}
            busy={pricingSaving}
          />
        </Section>

        {/* Location */}
        <LocationSection
          initialAddress={r.address ?? null}
          initialLat={r.latitude ?? null}
          initialLng={r.longitude ?? null}
          initialVerified={locationVerified}
          maxRadiusKm={savedRadius}
          onSaved={() => {
            // The DB trigger clears the pickup point when the address moves.
            setLocationVerified(true);
            setPickupLabel(null);
            setPickupIsStorefront(true);
            setLocationVersion((v) => v + 1);
          }}
        />

        {/* Rider pickup point */}
        <PickupPointSection
          key={locationVersion}
          verified={locationVerified}
          initialLabel={pickupLabel}
          initialIsStorefront={pickupIsStorefront}
        />

        {/* Who riders call when they arrive to collect */}
        <RiderContactSection whatsappNumber={whatsappNumber} />

        {/* Staff */}
        <StaffSection />

        {/* Password */}
        <Section
          title="Change password"
          icon={<Lock size={18} color={theme.colors.leaf[700]} strokeWidth={2.25} />}
        >
          {pwSuccess ? (
            <View style={styles.pwSuccessBox}>
              <Text style={styles.pwSuccessText}>{pwSuccess}</Text>
            </View>
          ) : null}
          <Field label="New password">
            <Input value={pw1} onChangeText={setPw1} secureTextEntry autoCapitalize="none" placeholder="At least 8 characters" />
          </Field>
          <Field label="Type it again">
            <Input value={pw2} onChangeText={setPw2} secureTextEntry autoCapitalize="none" placeholder="The same password" />
          </Field>
          {pwError ? <ErrorText>{pwError}</ErrorText> : null}
          <PrimaryButton label="Update password" onPress={handleChangePassword} busy={pwSaving} />
        </Section>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function RadioRow({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const styles = stylesFor(theme);
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.radioRow,
        selected && { borderColor: theme.colors.brand, backgroundColor: theme.colors.leaf[50] },
      ]}
    >
      <View style={[styles.radioDot, selected && { borderColor: theme.colors.brand }]}>
        {selected && <View style={styles.radioDotInner} />}
      </View>
      <Text style={[styles.radioLabel, selected && { color: theme.colors.leaf[700], fontWeight: "700" }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const stylesFor = (theme: AppTheme) => ({
  uploadBox: {
    borderWidth: 2,
    borderColor: theme.colors.ink[200],
    borderStyle: "dashed" as const,
    borderRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 4,
    paddingVertical: 24,
  },
  uploadHint: { fontSize: 14, fontWeight: "600" as const, color: theme.colors.ink[500] },
  uploadSub: { fontSize: 11, color: theme.colors.ink[400] },
  logoPreview: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 1,
    borderColor: theme.colors.ink[100],
    backgroundColor: theme.colors.ink[100],
  },
  bannerPreview: {
    width: "100%" as const,
    aspectRatio: 3,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.ink[100],
    backgroundColor: theme.colors.ink[100],
  },
  toggleRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    paddingBottom: 4,
  },
  toggleTitle: { fontSize: 14, fontWeight: "600" as const, color: theme.colors.ink[900] },
  toggleSub: { fontSize: 12, color: theme.colors.ink[400], marginTop: 1 },
  dayRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 10 },
  dayLabel: { width: 78, fontSize: 13, fontWeight: "600" as const, color: theme.colors.ink[900] },
  previewBox: { backgroundColor: theme.colors.ink[50], borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10 },
  previewText: { fontSize: 12, color: theme.colors.ink[500] },
  radioRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    borderWidth: 1,
    borderColor: theme.colors.ink[200],
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  radioDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: theme.colors.ink[400],
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  radioDotInner: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.brand },
  radioLabel: { fontSize: 14, color: theme.colors.ink[900] },
  pwSuccessBox: {
    backgroundColor: theme.colors.success[100],
    borderWidth: 1,
    borderColor: theme.colors.success[500],
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  pwSuccessText: { fontSize: 13, color: theme.colors.success[600], fontWeight: "600" as const },
});
