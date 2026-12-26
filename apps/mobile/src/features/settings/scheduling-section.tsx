/**
 * Pre-orders (scheduled orders) — RN port of the web "Pre-orders" section.
 *
 * Controlled: the parent owns `scheduling_settings` and writes it with the
 * rest of the restaurant profile on "Save changes", exactly like web. Number
 * fields keep their own draft text, so clearing a field mid-edit doesn't snap
 * back to the default; valid input is clamped in as it's typed.
 */
import { useState } from "react";
import { Pressable, Switch, Text, View } from "react-native";
import { CalendarClock } from "lucide-react-native";

import {
  SCHEDULING_DEFAULTS,
  type PausedRange,
  type SchedulingSettings,
} from "@foodo/utils";

import { useTheme, type AppTheme } from "../../theme";
import { ErrorText, Field, Input, SecondaryButton, Section } from "./ui";

const SLOT_SIZES = [15, 30, 60] as const;

function clampInt(raw: string, min: number, max: number, fallback: number): number {
  const v = parseInt(raw, 10);
  if (!Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, v));
}

export function SchedulingSection({
  value,
  onChange,
}: {
  value: SchedulingSettings;
  onChange: (next: SchedulingSettings) => void;
}) {
  const theme = useTheme();
  const styles = stylesFor(theme);
  const [bookingWindow, setBookingWindow] = useState(String(value.booking_horizon_hours));
  const [earliest, setEarliest] = useState(String(value.min_lead_minutes));
  const [alertBefore, setAlertBefore] = useState(String(value.alert_lead_minutes));
  const [selfCancel, setSelfCancel] = useState(String(value.self_cancel_cutoff_minutes));

  const set = (patch: Partial<SchedulingSettings>) => onChange({ ...value, ...patch });

  function numberField(
    label: string,
    hint: string,
    draft: string,
    setDraft: (v: string) => void,
    key: "booking_horizon_hours" | "min_lead_minutes" | "alert_lead_minutes" | "self_cancel_cutoff_minutes",
    min: number,
    max: number
  ) {
    return (
      <Field label={label} hint={hint}>
        <Input
          value={draft}
          onChangeText={(t) => {
            setDraft(t);
            // Commit valid input right away: on native, tapping "Save changes"
            // doesn't blur the field first, so blur alone could drop the edit.
            if (Number.isFinite(parseInt(t, 10))) set({ [key]: clampInt(t, min, max, SCHEDULING_DEFAULTS[key]) });
          }}
          keyboardType="number-pad"
          onBlur={() => {
            const clamped = clampInt(draft, min, max, SCHEDULING_DEFAULTS[key]);
            setDraft(String(clamped));
            set({ [key]: clamped });
          }}
        />
      </Field>
    );
  }

  return (
    <Section
      title="Pre-orders"
      icon={<CalendarClock size={18} color={theme.colors.leaf[700]} strokeWidth={2.25} />}
      subtitle="Customers can order ahead for a time they choose, even while you’re closed. They pay when they order, and it joins your queue at the right time."
    >
      <View style={styles.toggleRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.toggleTitle}>Take pre-orders</Text>
          <Text style={styles.toggleSub}>Adds a “Schedule for later” option at checkout</Text>
        </View>
        <Switch
          value={value.enabled}
          onValueChange={(enabled) => set({ enabled })}
          trackColor={{ false: theme.colors.ink[200], true: theme.colors.brand }}
          thumbColor={theme.colors.white}
        />
      </View>

      {value.enabled && (
        <>
          {numberField("How far ahead (hours)", "The furthest ahead a customer can book", bookingWindow, setBookingWindow, "booking_horizon_hours", 1, 720)}

          <Field label="Time between slots">
            <View style={{ flexDirection: "row", gap: 8 }}>
              {SLOT_SIZES.map((m) => {
                const active = value.slot_granularity_minutes === m;
                return (
                  <Pressable
                    key={m}
                    onPress={() => set({ slot_granularity_minutes: m })}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{m} min</Text>
                  </Pressable>
                );
              })}
            </View>
          </Field>

          {numberField("Notice you need (minutes)", "The soonest a customer can book", earliest, setEarliest, "min_lead_minutes", 0, 1440)}

          <Field label="Orders per slot" hint="Optional. Only you see this.">
            <Input
              value={value.capacity_per_slot != null ? String(value.capacity_per_slot) : ""}
              onChangeText={(t) => {
                const v = t.trim();
                set({ capacity_per_slot: v ? Math.max(1, parseInt(v, 10) || 1) : null });
              }}
              keyboardType="number-pad"
              placeholder="No limit"
            />
          </Field>

          {numberField("Remind me before (minutes)", "When we alert you that a pre-order is due", alertBefore, setAlertBefore, "alert_lead_minutes", 1, 1440)}
          {numberField("Customers can cancel until (minutes before)", "After this, only you can cancel", selfCancel, setSelfCancel, "self_cancel_cutoff_minutes", 0, 1440)}

          <PausedRangesField
            ranges={value.paused_ranges}
            onChange={(paused_ranges) => set({ paused_ranges })}
          />
        </>
      )}
    </Section>
  );
}

/** "2026-12-24 18:00", Lagos time, or null if malformed. */
function parseLocal(raw: string): Date | null {
  const m = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number);
  const wall = new Date(Date.UTC(y, mo - 1, d, h, mi));
  // Reject roll-overs like 2026-02-31 or 25:00.
  if (wall.getUTCMonth() !== mo - 1 || wall.getUTCDate() !== d || wall.getUTCHours() !== h || wall.getUTCMinutes() !== mi) return null;
  return new Date(wall.getTime() - 60 * 60 * 1000); // Lagos is UTC+1 all year.
}

function formatRangeEnd(iso: string): string {
  return new Date(iso).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" });
}

/** Blackout windows (holidays, private events) — no bookable slots inside these. */
function PausedRangesField({
  ranges,
  onChange,
}: {
  ranges: PausedRange[];
  onChange: (ranges: PausedRange[]) => void;
}) {
  const theme = useTheme();
  const styles = stylesFor(theme);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [error, setError] = useState("");

  function addRange() {
    const fromDate = parseLocal(from);
    const toDate = parseLocal(to);
    if (!fromDate || !toDate) {
      setError("Write the date and time like 2026-12-24 18:00.");
      return;
    }
    if (toDate <= fromDate) {
      setError("The end must be after the start.");
      return;
    }
    setError("");
    onChange([...ranges, { from: fromDate.toISOString(), to: toDate.toISOString() }]);
    setFrom("");
    setTo("");
  }

  return (
    <Field
      label="Days off"
      hint="Customers can’t book between these times."
    >
      {ranges.map((r, idx) => (
        <View key={`${r.from}-${r.to}`} style={styles.rangeRow}>
          <Text style={styles.rangeText}>
            {formatRangeEnd(r.from)} → {formatRangeEnd(r.to)}
          </Text>
          <Pressable
            onPress={() => onChange(ranges.filter((_, i) => i !== idx))}
            hitSlop={8}
            accessibilityLabel="Remove these days off"
          >
            <Text style={styles.removeX}>✕</Text>
          </Pressable>
        </View>
      ))}
      <Input value={from} onChangeText={setFrom} placeholder="From, like 2026-12-24 18:00" autoCapitalize="none" />
      <Input value={to} onChangeText={setTo} placeholder="To, like 2026-12-26 09:00" autoCapitalize="none" />
      {error ? <ErrorText>{error}</ErrorText> : null}
      <SecondaryButton label="Add days off" onPress={addRange} disabled={!from || !to} />
    </Field>
  );
}

const stylesFor = (theme: AppTheme) => ({
  toggleRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 12 },
  toggleTitle: { fontSize: 14, fontWeight: "600" as const, color: theme.colors.ink[900] },
  toggleSub: { fontSize: 12, color: theme.colors.ink[400], marginTop: 1 },
  chip: {
    flex: 1,
    borderWidth: 1,
    borderColor: theme.colors.ink[200],
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center" as const,
  },
  chipActive: { borderColor: theme.colors.brand, backgroundColor: theme.colors.leaf[50] },
  chipText: { fontSize: 13, fontWeight: "600" as const, color: theme.colors.ink[500] },
  chipTextActive: { color: theme.colors.leaf[700] },
  rangeRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    backgroundColor: theme.colors.ink[50],
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  rangeText: { flex: 1, fontSize: 12, color: theme.colors.ink[900] },
  removeX: { fontSize: 13, color: theme.colors.pepper[700], fontWeight: "700" as const },
});
