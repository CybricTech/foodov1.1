import { Text, TextInput, type TextStyle } from "react-native";

import { useFonts } from "expo-font";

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

/**
 * Flattens a (possibly array / nested / falsy) RN style prop into a single
 * object so we can read `fontWeight` / `fontFamily`. Guards against undefined
 * and arrays so the patch never throws.
 */
function flattenStyle(style: unknown): TextStyle {
  if (!style) return {};
  if (Array.isArray(style)) {
    return style.reduce<TextStyle>((acc, s) => {
      return { ...acc, ...flattenStyle(s) };
    }, {});
  }
  if (typeof style === "object") return style as TextStyle;
  return {};
}

let patched = false;

/**
 * Patches `Text.render` and `TextInput.render` once so the brand `fontFamily`
 * is injected based on each element's resolved `fontWeight`. Inline styles still
 * win for everything except `fontFamily` (which the app never sets), because we
 * prepend our family as the FIRST entry of the style array — later (caller)
 * styles override it, but they don't set fontFamily, so ours stands.
 *
 * Idempotent + crash-guarded: safe to call at every module eval / fast-refresh.
 */
export function applyBrandFontPatch(): void {
  if (patched) return;
  patched = true;

  type RenderComponent = {
    render?: (...args: unknown[]) => unknown;
  };

  const patch = (Component: unknown) => {
    const comp = Component as RenderComponent;
    const original = comp.render;
    if (typeof original !== "function") return;

    comp.render = function patchedRender(...args: unknown[]) {
      // The element being rendered is the first arg (props) on forwardRef
      // render fns: render(props, ref). We mutate a shallow copy of props so we
      // don't accidentally share style references.
      const [props, ref] = args as [
        { style?: unknown } | undefined,
        unknown,
      ];

      let family: string | undefined;
      try {
        family = familyForStyle(flattenStyle(props?.style));
      } catch {
        family = undefined;
      }

      if (!family || !props) {
        return original.apply(this, args as never);
      }

      const nextProps = {
        ...props,
        // Our family goes FIRST so any caller-provided style still overrides
        // it; callers never set fontFamily, so the brand family wins in
        // practice while their fontWeight/size/etc. are preserved.
        style: [{ fontFamily: family }, props.style],
      };

      return original.apply(this, [nextProps, ref] as never);
    };
  };

  patch(Text);
  patch(TextInput);
}
