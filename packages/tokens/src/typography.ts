/**
 * Typography tokens.
 *
 * Font family *names* are platform-agnostic; the actual font files / loading
 * mechanism differ per platform. Mobile loads these via expo-font (or system
 * fallbacks) and maps them in the NativeWind theme.
 */
export const fontFamily = {
  /** Body / UI text. Inter on web; system stack fallback elsewhere. */
  sans: ["Inter", "system-ui", "sans-serif"],
  /** Display / headings. Gabarito or Plus Jakarta Sans. */
  display: ["Gabarito", "system-ui", "sans-serif"],
} as const;

export type FontFamilyTokens = typeof fontFamily;

/**
 * Resolved per-weight native family names used by the mobile app (React Native
 * needs one family per weight; see `apps/mobile/src/lib/fonts.ts`). Kept here so
 * the mapping lives alongside the platform-agnostic font tokens, but it's only
 * consumed by the mobile runtime. Web continues to use `fontFamily` above.
 */
export const nativeFontFamily = {
  /** Body / UI — Inter (matches web `sans`). */
  body: {
    regular: "Inter_400Regular",
    medium: "Inter_500Medium",
    semibold: "Inter_600SemiBold",
    bold: "Inter_700Bold",
    extrabold: "Inter_800ExtraBold",
  },
  /** Display / headings — Gabarito (matches web display family). */
  display: {
    regular: "Gabarito_400Regular",
    medium: "Gabarito_500Medium",
    semibold: "Gabarito_600SemiBold",
    bold: "Gabarito_700Bold",
    extrabold: "Gabarito_800ExtraBold",
  },
} as const;

export type NativeFontFamilyTokens = typeof nativeFontFamily;
