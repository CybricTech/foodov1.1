"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  THEME_INIT_SCRIPT,
  applyTheme,
  readThemePreference,
  setThemePreference,
  subscribeTheme,
  systemPrefersDark,
  type ResolvedTheme,
  type ThemePreference,
} from "@/lib/theme";

/**
 * Put once at the top of a layout that should follow the theme. Renders the
 * no-flash script (for the first paint) and keeps <html data-theme> in sync
 * afterwards: device changes, other tabs, client-side navigation in. On unmount
 * (navigating to a storefront in the same tab) it hands <html> back to light.
 */
export function ThemeRoot() {
  useEffect(() => {
    const sync = () => applyTheme(readThemePreference());
    sync();
    const unsubscribe = subscribeTheme(sync);
    return () => {
      unsubscribe();
      delete document.documentElement.dataset.theme;
    };
  }, []);

  return <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />;
}

// Snapshot is a primitive so useSyncExternalStore can compare it cheaply.
const snapshot = () => `${readThemePreference()}:${systemPrefersDark() ? "dark" : "light"}`;
const serverSnapshot = () => "system:light";

/** Current preference and what it resolves to, for toggles and charts. */
export function useTheme(): {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  setPreference: (p: ThemePreference) => void;
} {
  const snap = useSyncExternalStore(subscribeTheme, snapshot, serverSnapshot);
  const [preference, system] = snap.split(":") as [ThemePreference, ResolvedTheme];
  return {
    preference,
    resolved: preference === "system" ? system : preference,
    setPreference: setThemePreference,
  };
}
