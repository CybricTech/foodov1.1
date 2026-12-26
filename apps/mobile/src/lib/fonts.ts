import {
  createContext,
  createElement,
  useContext,
  type ComponentType,
  type ReactNode,
} from "react";
import { StyleSheet, type TextStyle } from "react-native";

import { useFonts } from "expo-font";

// The live exports object, not an import copy: applyBrandFontPatch swaps
// entries on it. (`import * as` would hand us a frozen snapshot.)
// eslint-disable-next-line @typescript-eslint/no-require-imports
const ReactNative = require("react-native") as typeof import("react-native");

/**
 * Resolved native family names, grouped by role. These are the strings RN's
 * font system looks up — they MUST match the keys passed to `useFonts`.
 */
export const fonts = {
  /** Body / UI — Inter (matches the web `sans` family). */
  body: {
    regular: "Inter_400Regular",
    medium: "Inter_500Medium",
    semibold: "Inter_600SemiBold",
    bold: "Inter_700Bold",
    extrabold: "Inter_800ExtraBold",
  },
  /** Display / headings — Gabarito (matches the web display family). */
  display: {
    regular: "Gabarito_400Regular",
    medium: "Gabarito_500Medium",
    semibold: "Gabarito_600SemiBold",
    bold: "Gabarito_700Bold",
    extrabold: "Gabarito_800ExtraBold",
  },
} as const;

/**
 * The exact font asset map handed to `useFonts`. Every family name referenced
 * above (for any role) must be present here so the lookup succeeds.
 */
const fontAssets = {
  Inter_400Regular: require("../../assets/fonts/inter-400.ttf"),
  Inter_500Medium: require("../../assets/fonts/inter-500.ttf"),
  Inter_600SemiBold: require("../../assets/fonts/inter-600.ttf"),
  Inter_700Bold: require("../../assets/fonts/inter-700.ttf"),
  Inter_800ExtraBold: require("../../assets/fonts/inter-800.ttf"),
  Gabarito_400Regular: require("../../assets/fonts/gabarito-400.ttf"),
  Gabarito_500Medium: require("../../assets/fonts/gabarito-500.ttf"),
  Gabarito_600SemiBold: require("../../assets/fonts/gabarito-600.ttf"),
  Gabarito_700Bold: require("../../assets/fonts/gabarito-700.ttf"),
  Gabarito_800ExtraBold: require("../../assets/fonts/gabarito-800.ttf"),
};

/**
 * Loads all brand font weights. Returns `[loaded, error]`. The root layout
 * gates the branded splash on `loaded` so there's no flash of system-font text
 * that later restyles.
 */
export function useBrandFonts(): [boolean, Error | null] {
  const [loaded, error] = useFonts(fontAssets);
  return [loaded, error ?? null];
}

/**
 * Normalises a RN `fontWeight` (number | string | 'bold' | 'normal') to one of
 * our family buckets. RN inline styles in this app use '400'|'500'|'600'|'700'
 * |'800'. We bucket by numeric weight:
 *   ≤400 → regular, 500 → medium, 600 → semibold, 700 → bold, ≥800 → extrabold.
 */
function bucketForWeight(
  weight: TextStyle["fontWeight"]
): keyof (typeof fonts)["body"] {
  if (weight === "bold") return "bold";
  if (weight == null || weight === "normal") return "regular";

  const n =
    typeof weight === "number" ? weight : parseInt(String(weight), 10);
  if (Number.isNaN(n)) return "regular";

  if (n <= 400) return "regular";
  if (n <= 500) return "medium";
  if (n <= 600) return "semibold";
  if (n <= 700) return "bold";
  return "extrabold";
}

/**
 * Picks the brand `fontFamily` for a given flattened style. Headings (weight
 * ≥700) render in the Gabarito display family; everything else renders in Inter.
 * If the style already sets a `fontFamily` (e.g. an icon font), we leave it
 * alone.
 */
function familyForStyle(style: TextStyle): string | undefined {
  if (style.fontFamily) return undefined; // caller already chose a family
  const bucket = bucketForWeight(style.fontWeight);
  const useDisplay = bucket === "bold" || bucket === "extrabold";
  return useDisplay ? fonts.display[bucket] : fonts.body[bucket];
}

const flatten = (style: unknown) => (StyleSheet.flatten(style as TextStyle) ?? {}) as TextStyle;

/** True inside a <Text>, where React Native inherits the parent's font. */
const InsideText = createContext(false);

let patched = false;

/**
 * Makes every <Text> and <TextInput> in the app use the brand fonts, chosen
 * from its fontWeight.
 *
 * React Native 0.81 made both plain components, so the old trick of wrapping
 * `Text.render` silently did nothing and the app fell back to the system font.
 * Instead we swap the `Text` / `TextInput` exports for thin wrappers; compiled
 * imports read them at render time, so every screen (and library) picks them up.
 *
 * Each weight is its own font file, so fontWeight is cleared once it has picked
 * the file: Android falls back to the system font when asked for "Inter_700Bold"
 * AND weight 700.
 */
export function applyBrandFontPatch(): void {
  if (patched) return;
  patched = true;

  const wrap = <P extends { style?: unknown; children?: ReactNode }>(
    name: "Text" | "TextInput",
    Original: ComponentType<P>
  ) => {
    const nests = name === "Text";
    const Branded = (props: P) => {
      const nested = useContext(InsideText);
      const style = flatten(props.style);
      // Nested text with no weight of its own keeps its parent's font.
      const family = nested && style.fontWeight == null ? undefined : familyForStyle(style);
      const next = family
        ? { ...props, style: { ...style, fontFamily: family, fontWeight: undefined } }
        : props;
      const element = createElement(Original, next);
      // Only text that contains other elements needs to tell them so.
      return nests && !nested && typeof props.children === "object" && props.children !== null
        ? createElement(InsideText.Provider, { value: true }, element)
        : element;
    };
    Branded.displayName = name;
    // Keep statics such as TextInput.State.
    Object.assign(Branded, Original);
    try {
      Object.defineProperty(ReactNative, name, {
        configurable: true,
        enumerable: true,
        get: () => Branded,
      });
    } catch (e) {
      console.warn(`[fonts] could not brand ${name}:`, e);
    }
  };

  wrap("Text", ReactNative.Text as unknown as ComponentType<{ style?: unknown; children?: ReactNode }>);
  wrap("TextInput", ReactNative.TextInput as unknown as ComponentType<{ style?: unknown; children?: ReactNode }>);
}
