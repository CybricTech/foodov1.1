/**
 * Tailwind preset: turns `themes.ts` into CSS variables plus class names.
 *
 *   presets: [foodoPreset]  →  bg-surface, text-ink-900, border-ink-200,
 *                              bg-brand hover:bg-brand-hover text-on-brand,
 *                              bg-leaf-50 text-leaf-600, bg-scrim/50 …
 *
 * Every colour class resolves to `rgb(var(--c-…) / <alpha-value>)`, so opacity
 * modifiers keep working and the SAME class re-colours itself when an ancestor
 * carries `data-theme="dark"`. The variables are injected by the preset itself
 * (addBase), so there is no generated CSS file to keep in sync.
 *
 * Kept free of a `tailwindcss` import so this package stays dependency-free;
 * Tailwind accepts a plain function as a plugin.
 */
import { dark, light, type ThemeColors } from "./themes";

/** Selector that switches a subtree to the dark theme. */
export const DARK_SELECTOR = '[data-theme="dark"]';

const SCALES = ["ink", "leaf", "pepper", "saffron", "info"] as const;

/** Semantic tokens: CSS variable suffix → ThemeColors key. */
const SOLIDS = {
  canvas: "canvas",
  surface: "surface",
  elevated: "elevated",
  scrim: "scrim",
  brand: "brand",
  "brand-hover": "brandHover",
  "brand-active": "brandActive",
  "on-brand": "onBrand",
  danger: "danger",
  "danger-hover": "dangerHover",
  "on-danger": "onDanger",
  accent: "accent",
  "accent-hover": "accentHover",
  "on-accent": "onAccent",
  inverse: "inverse",
  "inverse-hover": "inverseHover",
  "on-inverse": "onInverse",
  focus: "focus",
  chrome: "chrome",
  "chrome-raised": "chromeRaised",
} as const satisfies Record<string, keyof ThemeColors>;

/** "#0D5C45" → "13 92 69" (space-separated channels for `rgb(var() / a)`). */
export function hexToChannels(hex: string): string {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(full, 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

/** All `--c-*` custom properties for one theme. */
export function cssVariables(theme: ThemeColors): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [name, key] of Object.entries(SOLIDS)) {
    vars[`--c-${name}`] = hexToChannels(theme[key] as string);
  }
  for (const scale of SCALES) {
    for (const [step, hex] of Object.entries(theme[scale])) {
      vars[`--c-${scale}-${step}`] = hexToChannels(hex as string);
    }
  }
  return vars;
}

/** Elevation tokens: shadows read as tone in light, as a hairline in dark. */
const shadows = {
  light: {
    // Brand book: elevation by tone first. Cards sit on Cream with a Line
    // border and no shadow; the one soft shadow is for overlays.
    "--shadow-card": "0 0 #0000",
    "--shadow-overlay":
      "0 2px 6px rgb(18 39 31 / 0.06), 0 16px 40px -12px rgb(18 39 31 / 0.22)",
  },
  dark: {
    "--shadow-card": "inset 0 1px 0 rgb(248 243 232 / 0.04), 0 0 0 1px rgb(248 243 232 / 0.05)",
    "--shadow-overlay":
      "inset 0 1px 0 rgb(248 243 232 / 0.06), 0 0 0 1px rgb(248 243 232 / 0.07), 0 24px 48px -12px rgb(0 0 0 / 0.7)",
  },
};

const v = (name: string) => `rgb(var(--c-${name}) / <alpha-value>)`;

function scaleColors(scale: (typeof SCALES)[number]) {
  return Object.fromEntries(Object.keys(light[scale]).map((step) => [step, v(`${scale}-${step}`)]));
}

export const foodoColors = {
  canvas: v("canvas"),
  surface: v("surface"),
  elevated: v("elevated"),
  scrim: v("scrim"),
  brand: { DEFAULT: v("brand"), hover: v("brand-hover"), active: v("brand-active") },
  "on-brand": v("on-brand"),
  danger: { DEFAULT: v("danger"), hover: v("danger-hover") },
  "on-danger": v("on-danger"),
  accent: { DEFAULT: v("accent"), hover: v("accent-hover") },
  "on-accent": v("on-accent"),
  inverse: { DEFAULT: v("inverse"), hover: v("inverse-hover") },
  "on-inverse": v("on-inverse"),
  focus: v("focus"),
  chrome: { DEFAULT: v("chrome"), raised: v("chrome-raised") },
  ink: scaleColors("ink"),
  leaf: scaleColors("leaf"),
  /** Success is Leaf (approved 3 Dec 2026): same variables, clearer intent. */
  success: scaleColors("leaf"),
  pepper: scaleColors("pepper"),
  saffron: scaleColors("saffron"),
  info: scaleColors("info"),
} as const;

type AddBase = (styles: Record<string, Record<string, string>>) => void;

export const foodoPreset = {
  darkMode: ["selector", DARK_SELECTOR] as ["selector", string],
  theme: {
    extend: {
      colors: foodoColors,
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
        display: ["Gabarito", "Arial Rounded MT Bold", "system-ui", "sans-serif"],
      },
      boxShadow: {
        card: "var(--shadow-card)",
        overlay: "var(--shadow-overlay)",
      },
      transitionTimingFunction: {
        out: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
    },
  },
  plugins: [
    ({ addBase }: { addBase: AddBase }) => {
      addBase({
        ':root, [data-theme="light"]': {
          ...cssVariables(light),
          ...shadows.light,
          "color-scheme": "light",
        },
        [DARK_SELECTOR]: {
          ...cssVariables(dark),
          ...shadows.dark,
          "color-scheme": "dark",
        },
      });
    },
  ],
};
