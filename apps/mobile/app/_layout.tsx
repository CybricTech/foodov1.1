/**
 * Root layout for the Foodo Merchant app.
 *
 * - `react-native-url-polyfill/auto` MUST be the first import so supabase-js URL
 *   parsing works in the RN runtime.
 * - Initializes observability (Sentry + PostHog) once at boot — guarded on env.
 * - Wraps the whole router stack in:
 *     SafeAreaProvider → AuthProvider → ConnectionProvider
 *   so every screen can read the session/profile and connection status.
 *
 * Phase 1: auth-gated entry (index redirects), a login route, and the frontline
 * route group ((frontline) bottom tabs: Orders, Menu).
 */
import "react-native-url-polyfill/auto";
import "../global.css";

import { useEffect } from "react";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { ActivityIndicator, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { initObservability } from "../src/lib/observability";
import { initPushHandlers } from "../src/lib/push";
import { AuthProvider } from "../src/lib/auth";
import { ConnectionProvider } from "../src/lib/connection";
import { useBrandFonts, applyBrandFontPatch } from "../src/lib/fonts";
import { useTheme, restoreAppearance } from "../src/theme";

// Patch RN's <Text>/<TextInput> defaults once at module eval so the brand
// fontFamily is injected globally based on each element's fontWeight. Idempotent
// + crash-guarded (see src/lib/fonts.ts).
applyBrandFontPatch();

// Apply the saved Auto / Light / Dark choice as early as possible; it resolves
// while fonts load, so the first real screen already has the right theme.
void restoreAppearance();

// Matches the native splash background (app.config.ts ICON_BACKGROUND) so the
// hand-off from native splash to this font-loading screen is seamless.
const SPLASH_BACKGROUND = "#0D5C45";

export default function RootLayout() {
  const theme = useTheme();
  const [fontsLoaded, fontError] = useBrandFonts();

  // Native root view colour: no white flash behind screen transitions or the
  // keyboard in dark mode.
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(theme.colors.canvas).catch(() => {});
  }, [theme]);

  useEffect(() => {
    initObservability();
    // Mount the notification presentation + tap-response handlers once. No-ops
    // safely when the notifications module is unavailable (e.g. web).
    initPushHandlers();
    // App-wide default = portrait. app.config sets orientation:"default" so the
    // OS permits rotation; we enforce portrait here so existing screens (owner
    // dashboard, forms, login) never rotate. Only the frontline orders screen
    // unlocks landscape, then re-locks on blur. Fully guarded so the app still
    // runs where the native module is absent (web / Expo Go).
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const ScreenOrientation = require("expo-screen-orientation");
      ScreenOrientation?.lockAsync?.(
        ScreenOrientation.OrientationLock.PORTRAIT_UP
      ).catch(() => {});
    } catch {
      // expo-screen-orientation unavailable — no-op (web / Expo Go).
    }
  }, []);

  // AuthProvider sits OUTSIDE the font gate on purpose: it starts reading the
  // stored session and cached profile at the same moment the fonts start
  // loading, instead of waiting for them. Only the visible shell is gated on
  // fonts, so there's still no flash of system-font text. If fonts fail to
  // load we proceed anyway (system font) rather than hang forever.
  const fontsReady = fontsLoaded || !!fontError;

  return (
    <SafeAreaProvider>
      <AuthProvider>
        {fontsReady ? (
          <>
            {/* Status bar text follows the theme: dark on light screens,
                light on the dark ones. The Leaf splash below keeps light text. */}
            <StatusBar style={theme.statusBar} backgroundColor={theme.colors.canvas} />
            <ConnectionProvider>
              <Stack
                screenOptions={{
                  headerShown: false,
                  contentStyle: { backgroundColor: theme.colors.canvas },
                }}
              />
            </ConnectionProvider>
          </>
        ) : (
          <>
            <StatusBar style="light" backgroundColor={SPLASH_BACKGROUND} />
            <View
              style={{
                flex: 1,
                backgroundColor: SPLASH_BACKGROUND,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ color: "#fff", fontSize: 28, fontWeight: "800", marginBottom: 16 }}>
                Foodo
              </Text>
              <ActivityIndicator color="#fff" />
            </View>
          </>
        )}
      </AuthProvider>
    </SafeAreaProvider>
  );
}
