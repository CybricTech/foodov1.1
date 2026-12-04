/**
 * Merchant app theme: light and dark, from the same @foodo/tokens as web.
 *
 *   const theme = useTheme();
 *   <View style={{ backgroundColor: theme.colors.surface }}>
 *     <Text style={{ color: theme.colors.ink[900] }}>…</Text>
 *
 * Scale steps keep their ROLE in both themes (ink[900] is always primary text,
 * leaf[50] always a tint), so a component written once works in both. Solid
 * fills that carry text use the semantic pairs: brand/onBrand, danger/onDanger,
 * accent/onAccent, inverse/onInverse. `white` is literal white, for text on a
 * solid fill only; use `surface` for backgrounds.
 *
 * Components re-render when the scheme changes (useColorScheme), so nothing
 * remounts and no form or navigation state is lost.
 */
import { useEffect, useState } from "react";
import { Appearance, useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { dark, fontFamily, light, radius, type ThemeColors } from "@foodo/tokens";

export type SchemeName = "light" | "dark";

function build(c: ThemeColors, scheme: SchemeName) {
  return {
    scheme,
    isDark: scheme === "dark",
    colors: {
      ...c,
      /** Success is Leaf (brand book, approved 3 Dec 2026). */
      success: c.leaf,
      /** Literal white: text and icons on brand / danger fills. */
      white: "#FFFFFF",
      /** Hairline dividers: one step quieter than input borders. */
      divider: c.ink[100],
    },
    /** expo-status-bar style for content drawn on `canvas` / `surface`. */
    statusBar: (scheme === "dark" ? "light" : "dark") as "light" | "dark",
    /** TextInput keyboardAppearance (iOS). */
    keyboard: scheme,
    radius,
    fontFamily,
  } as const;
}

export const lightTheme = build(light, "light");
export const darkTheme = build(dark, "dark");
export type AppTheme = typeof lightTheme;

/** The current theme. Call at the top of a component, like any hook. */
export function useTheme(): AppTheme {
  return useColorScheme() === "dark" ? darkTheme : lightTheme;
}

// ── Appearance preference (Auto / Light / Dark) ─────────────────────────────

export type AppearancePreference = "system" | "light" | "dark";
const STORAGE_KEY = "foodo.appearance.v1";
let current: AppearancePreference = "system";
const listeners = new Set<(p: AppearancePreference) => void>();

function apply(pref: AppearancePreference) {
  // Native override: keyboards, alerts and date pickers follow too.
  // null hands control back to the device setting.
  Appearance.setColorScheme(pref === "system" ? null : pref);
}

/** Read the saved preference and apply it. Call once at startup. */
export async function restoreAppearance(): Promise<void> {
  try {
    const saved = await AsyncStorage.getItem(STORAGE_KEY);
    if (saved === "light" || saved === "dark") {
      current = saved;
      apply(saved);
      listeners.forEach((l) => l(saved));
    }
  } catch {
    // Storage unavailable: follow the device.
  }
}

export function setAppearance(pref: AppearancePreference): void {
  current = pref;
  apply(pref);
  listeners.forEach((l) => l(pref));
  AsyncStorage.setItem(STORAGE_KEY, pref).catch(() => {});
}

/** For the settings switch. */
export function useAppearancePreference(): [AppearancePreference, (p: AppearancePreference) => void] {
  const [pref, setPref] = useState(current);
  useEffect(() => {
    listeners.add(setPref);
    return () => {
      listeners.delete(setPref);
    };
  }, []);
  return [pref, setAppearance];
}
