/**
 * Restaurant location — RN port of the web `RestaurantLocationSection` +
 * `AddressPicker`.
 *
 * Coordinates are derived from a *picked* Google place, never typed: the API
 * (PATCH /api/merchant/location) rejects coordinates that don't arrive with
 * their address + place_id, because a coordinate that disagrees with its
 * address misprices every delivery and sends riders to the wrong pickup.
 * Editing the text clears the picked place, so a stale pin can't survive.
 *
 * Suggestions come from the web app's server-proxied /api/places/* routes, so
 * the Maps key stays server-side.
 */
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { MapPin } from "lucide-react-native";

import { useTheme, type AppTheme } from "../../theme";
import { ApiError, resolvePlace, saveLocation, searchPlaces } from "../../lib/api";
import { ErrorText, Field, Input, PrimaryButton, Section } from "./ui";

interface PickedPlace {
  address: string;
  lat: number;
  lng: number;
  placeId: string;
}

export function LocationSection({
  initialAddress,
  initialLat,
  initialLng,
  initialVerified,
  maxRadiusKm,
  onSaved,
}: {
  initialAddress: string | null;
  initialLat: number | null;
  initialLng: number | null;
  /** True when the stored coordinates came from a picked place. */
  initialVerified: boolean;
  /** Saved with the address by the same route, so it has to be passed back. */
  maxRadiusKm: number | null;
  /** Fired after a new address is saved (the pickup point depends on it). */
  onSaved?: (place: PickedPlace) => void;
}) {
  const theme = useTheme();
  const styles = stylesFor(theme);
  const [input, setInput] = useState(initialAddress ?? "");
  const [predictions, setPredictions] = useState<{ description: string; placeId: string }[]>([]);
  const [searching, setSearching] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [picked, setPicked] = useState<PickedPlace | null>(null);
  const [savedAddress, setSavedAddress] = useState(initialAddress ?? "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  // The last confirmed state, so a successful save updates the status pill.
  const [confirmed, setConfirmed] = useState({
    lat: initialLat,
    lng: initialLng,
    verified: initialVerified,
  });

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestSeq = useRef(0);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  function handleChange(value: string) {
    setInput(value);
    setError("");
    // Editing the text invalidates the picked place and its coordinates.
    if (picked) setPicked(null);
    if (debounceRef.current) clearTimeout(debounceRef.current);

    if (value.trim().length < 3) {
      requestSeq.current++;
      setPredictions([]);
      setSearching(false);
      return;
    }

    setSearching(true);
    debounceRef.current = setTimeout(async () => {
      // Drop out-of-order responses so older input can't overwrite newer.
      const seq = ++requestSeq.current;
      try {
        const data = await searchPlaces(value);
        if (seq !== requestSeq.current) return;
        setPredictions((data.suggestions ?? []).filter((s) => s.description && s.placeId));
      } catch {
        if (seq !== requestSeq.current) return;
        setPredictions([]);
      }
      setSearching(false);
    }, 300);
  }

  async function selectPrediction(description: string, placeId: string) {
    requestSeq.current++;
    setInput(description);
    setPredictions([]);
    setSearching(false);
    setResolving(true);
    setError("");
    try {
      const data = await resolvePlace(placeId);
      const value: PickedPlace = {
        address: data.formattedAddress ?? description,
        lat: data.lat,
        lng: data.lng,
        placeId,
      };
      setInput(value.address);
      setPicked(value);
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 0
          ? e.message
          : "We couldn’t find that spot on the map. Try another suggestion."
      );
    }
    setResolving(false);
  }

  async function handleSave() {
    if (!picked) return;
    setSaving(true);
    setError("");
    try {
      await saveLocation({
        address: picked.address,
        latitude: picked.lat,
        longitude: picked.lng,
        place_id: picked.placeId,
        max_delivery_radius_km: maxRadiusKm,
      });
      setConfirmed({ lat: picked.lat, lng: picked.lng, verified: true });
      setSavedAddress(picked.address);
      onSaved?.(picked);
      setPicked(null);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (e) {
      setError(e instanceof ApiError && e.status < 500 ? e.message : "We couldn’t save your address. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  const activeLat = picked?.lat ?? confirmed.lat;
  const activeLng = picked?.lng ?? confirmed.lng;
  const isVerified = picked !== null || confirmed.verified;
  const hasCoords = activeLat != null && activeLng != null;
  // Typed text that hasn't been turned into a place yet would be silently
  // ignored by the save, so say so.
  const unpickedEdit = !picked && input.trim() !== savedAddress.trim() && input.trim().length > 0;

  return (
    <Section
      title="Your address"
      icon={<MapPin size={18} color={theme.colors.leaf[700]} strokeWidth={2.25} />}
      subtitle="Customers see this address, delivery fees are measured from it, and riders come here to collect."
    >
      <Field label="Store address" hint="Choose from the suggestions so we get the exact spot.">
        <Input
          value={input}
          onChangeText={handleChange}
          placeholder="Start typing your street, estate or a landmark"
          autoCorrect={false}
        />
        {predictions.length > 0 && (
          <View style={styles.suggestBox}>
            {predictions.map((p) => (
              <Pressable
                key={p.placeId}
                accessibilityRole="button"
                onPress={() => void selectPrediction(p.description, p.placeId)}
                style={styles.suggestRow}
              >
                <MapPin size={13} color={theme.colors.ink[400]} />
                <Text style={styles.suggestText}>{p.description}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </Field>

      {searching && <StatusLine text="Searching addresses…" />}
      {resolving && <StatusLine text="Finding it on the map…" />}
      {!searching && !resolving && input.trim().length >= 3 && predictions.length === 0 && unpickedEdit && (
        <Text style={styles.muted}>
          No match. Try the area, the estate or a landmark nearby.
        </Text>
      )}

      {!searching && !resolving && hasCoords && (
        <View style={[styles.pill, { backgroundColor: isVerified ? theme.colors.success[100] : theme.colors.saffron[100] }]}>
          <Text style={[styles.pillTitle, { color: isVerified ? theme.colors.success[700] : theme.colors.ink[900] }]}>
            {isVerified ? "Address confirmed" : "Address not confirmed"}
          </Text>
          <Text style={styles.muted}>
            {isVerified ? "We know exactly where you are." : "Pick your address above to confirm it."}
          </Text>
        </View>
      )}
      {!hasCoords && !searching && !resolving && (
        <View style={[styles.pill, { backgroundColor: theme.colors.saffron[100] }]}>
          <Text style={[styles.pillTitle, { color: theme.colors.ink[900] }]}>No address yet</Text>
          <Text style={styles.muted}>Until you add one, every delivery is charged the base fee.</Text>
        </View>
      )}


      {unpickedEdit && (
        <Text style={[styles.muted, { color: theme.colors.ink[500] }]}>
          Pick a suggestion to change your address. Typing alone doesn&apos;t save it.
        </Text>
      )}
      {error ? <ErrorText>{error}</ErrorText> : null}
      <PrimaryButton label={saved && !picked ? "Saved" : "Save address"} onPress={handleSave} busy={saving} disabled={!picked && !saved} />
    </Section>
  );
}

function StatusLine({ text }: { text: string }) {
  const theme = useTheme();
  const styles = stylesFor(theme);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <ActivityIndicator size="small" color={theme.colors.ink[400]} />
      <Text style={styles.muted}>{text}</Text>
    </View>
  );
}

const stylesFor = (theme: AppTheme) => ({
  suggestBox: {
    borderWidth: 1,
    borderColor: theme.colors.ink[200],
    borderRadius: 12,
    overflow: "hidden" as const,
    backgroundColor: theme.colors.surface,
  },
  suggestRow: {
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.ink[50],
  },
  suggestText: { flex: 1, fontSize: 13, color: theme.colors.ink[900] },
  muted: { fontSize: 12, color: theme.colors.ink[400], lineHeight: 17 },
  pill: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, gap: 2 },
  pillTitle: { fontSize: 12, fontWeight: "700" as const },
});
