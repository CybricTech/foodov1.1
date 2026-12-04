/**
 * The Foodo brand palette, exactly as the Brand Book v1.0 (Nov 2026) lists it,
 * plus the three values approved on 3 Dec 2026 (success, warning, Ink 400).
 *
 * These are the ONLY hand-picked colours. Every theme value in `themes.ts` is
 * either one of these or a step derived between two of them, so a brand change
 * starts here.
 */
export const brand = {
  /** Primary. Buttons, active nav, links. */
  leaf700: "#0D5C45",
  leaf900: "#0A3D2E",
  leaf500: "#1F8A66",
  leaf100: "#DCEFE6",
  leaf50: "#EFF7F2",
  /** Accent, the ping. Ink text only, never white. */
  saffron: "#F5B52E",
  saffron100: "#FDEFCB",
  /** Ground. */
  cream: "#F8F3E8",
  /** Text. */
  ink: "#12271F",
  ink600: "#4B5D55",
  /** Approved extra: placeholders and disabled text. */
  ink400: "#8A978F",
  /** Dividers, inputs. */
  line: "#E3DDCF",
  /** Errors only. */
  pepper: "#B93219",
  info: "#1F5FA8",
  /** Approved extra: success = Leaf 500. */
  success: "#1F8A66",
  /** Approved extra: warning = Saffron 100 with Ink text. */
  warning: "#FDEFCB",
} as const;

export type BrandPalette = typeof brand;
