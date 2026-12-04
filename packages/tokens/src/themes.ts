/**
 * Light and dark themes: every colour the product UI may use, by role.
 *
 * Two kinds of token live here.
 *
 *   Scales (ink, leaf, pepper, saffron, info). Steps keep their ROLE across
 *   themes, not their lightness: `ink-900` is always "primary text" and
 *   `ink-50` is always "subtle fill". In light mode 900 is dark; in dark mode it
 *   is light. That is what lets one class name serve both themes.
 *
 *     25-100  fills and tints       200-300  borders
 *     400     placeholder, meta     500-600  secondary text, icons
 *     700-950 primary text, headings
 *
 *   Semantic solids (brand, danger, inverse, accent). A button background and
 *   the text on it need different lightness in dark mode than a text colour of
 *   the same hue, so solids are their own tokens with an `on*` partner.
 *
 * Dark mode is Foodo after service: an Ink-green night ground instead of black
 * or grey, Cream text instead of white, Leaf turned luminous for links and
 * active states, and Saffron kept as the one warm light on the screen.
 */
import { brand } from "./palette";

export type Scale<K extends string | number> = Readonly<Record<K, string>>;
export type InkStep = 25 | 50 | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900 | 950;
export type HueStep = 50 | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900;

export interface ThemeColors {
  /** Page ground behind cards. */
  canvas: string;
  /** Cards, panels, nav, inputs. Replaces `bg-white`. */
  surface: string;
  /** Sheets, dialogs, popovers, menus: one step above surface. */
  elevated: string;
  /** Overlay behind sheets and dialogs. Use with opacity, e.g. `bg-scrim/50`. */
  scrim: string;

  /** Primary action fill (Leaf 700 in light). */
  brand: string;
  brandHover: string;
  brandActive: string;
  onBrand: string;

  /** Destructive action fill (Pepper). */
  danger: string;
  dangerHover: string;
  onDanger: string;

  /** Marketing CTAs and the ping (Saffron). Ink text only. */
  accent: string;
  accentHover: string;
  onAccent: string;

  /** High-emphasis neutral fill: toasts, tooltips, dark chips. */
  inverse: string;
  inverseHover: string;
  onInverse: string;

  /** Focus ring. */
  focus: string;

  /** App chrome: the Leaf sidebar. Text on it is white / Cream. */
  chrome: string;
  chromeRaised: string;

  ink: Scale<InkStep>;
  leaf: Scale<HueStep>;
  pepper: Scale<HueStep>;
  saffron: Scale<HueStep>;
  info: Scale<HueStep>;
}

export const light: ThemeColors = {
  canvas: brand.cream,
  surface: "#FFFFFF",
  elevated: "#FFFFFF",
  scrim: "#06100C",

  brand: brand.leaf700,
  brandHover: "#0A4836",
  brandActive: brand.leaf900,
  onBrand: "#FFFFFF",

  danger: brand.pepper,
  dangerHover: "#9C2913",
  onDanger: "#FFFFFF",

  accent: brand.saffron,
  accentHover: "#F6BE44",
  onAccent: brand.ink,

  inverse: brand.ink,
  inverseHover: "#22352C",
  onInverse: brand.cream,

  focus: brand.leaf500,

  chrome: brand.leaf700,
  chromeRaised: "#0F6A50",

  ink: {
    25: "#FCFAF6",
    50: brand.cream,
    100: "#F0EBDF",
    200: brand.line,
    300: "#C2C4B8",
    400: brand.ink400,
    500: "#66766E",
    600: brand.ink600,
    700: "#34463E",
    800: "#22352C",
    900: brand.ink,
    950: "#0A1813",
  },
  leaf: {
    50: brand.leaf50,
    100: brand.leaf100,
    200: "#A9DAC4",
    300: "#80C2A6",
    400: "#57AB89",
    500: brand.leaf500,
    600: "#147457",
    700: brand.leaf700,
    800: "#0A4836",
    900: brand.leaf900,
  },
  pepper: {
    50: "#FDF3F0",
    100: "#FBE7E2",
    200: "#F4C7BC",
    300: "#E59A88",
    400: "#D0644B",
    500: brand.pepper,
    600: "#9C2913",
    700: "#7E210F",
    800: "#62190B",
    900: "#481208",
  },
  saffron: {
    50: "#FEF9EC",
    100: brand.saffron100,
    200: "#FADF9A",
    300: "#F8CD62",
    400: "#F6BE44",
    500: brand.saffron,
    600: "#94620A",
    700: "#7A4E05",
    800: "#5E3C04",
    900: "#432B03",
  },
  info: {
    50: "#EEF4FB",
    100: "#DCE8F6",
    200: "#B5CDEC",
    300: "#86ACDD",
    400: "#4F83C4",
    500: brand.info,
    600: "#1A5190",
    700: "#154276",
    800: "#10335C",
    900: "#0B2442",
  },
};

export const dark: ThemeColors = {
  canvas: "#08120E",
  surface: "#0E1A15",
  elevated: "#14231C",
  scrim: "#000000",

  brand: "#17805D",
  brandHover: "#198763",
  brandActive: "#126B4E",
  onBrand: "#FFFFFF",

  danger: "#C63B20",
  dangerHover: "#D04528",
  onDanger: "#FFFFFF",

  accent: brand.saffron,
  accentHover: "#F7C658",
  onAccent: brand.ink,

  inverse: "#F1ECE0",
  inverseHover: "#DEE3DA",
  onInverse: "#0E1A15",

  focus: "#5CC79C",

  chrome: "#0B1E17",
  chromeRaised: "#112A21",

  ink: {
    25: "#111D18",
    50: "#14221C",
    100: "#1B2B24",
    200: "#26382F",
    300: "#3A4E44",
    400: "#768A80",
    500: "#93A59B",
    600: "#AEBDB4",
    700: "#C8D3CB",
    800: "#DEE3DA",
    900: "#F1ECE0",
    950: brand.cream,
  },
  leaf: {
    50: "#0F241B",
    100: "#133025",
    200: "#1A4434",
    300: "#23614A",
    400: "#2F8A67",
    500: "#3FAE84",
    600: "#5CC79C",
    700: "#7DD6B1",
    800: "#A3E4C8",
    900: "#C9F0DE",
  },
  pepper: {
    50: "#2A120D",
    100: "#351710",
    200: "#4F2016",
    300: "#7A3020",
    400: "#C4543A",
    500: "#EF7C62",
    600: "#F39A84",
    700: "#F7B7A7",
    800: "#FAD0C5",
    900: "#FCE5DF",
  },
  saffron: {
    50: "#221A08",
    100: "#2D220B",
    200: "#45340F",
    300: "#6B5016",
    400: "#C9932A",
    500: brand.saffron,
    600: "#F7C658",
    700: "#F9D47E",
    800: "#FBE2A8",
    900: "#FDEFCF",
  },
  info: {
    50: "#0C1828",
    100: "#102136",
    200: "#183252",
    300: "#24497A",
    400: "#4A7FC2",
    500: "#6FA3E0",
    600: "#8DB7EA",
    700: "#AFCDF2",
    800: "#CBDEF6",
    900: "#E3EDFA",
  },
};

export const themes = { light, dark } as const;
export type ThemeName = keyof typeof themes;
