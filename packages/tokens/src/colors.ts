/**
 * Legacy colour names, kept only so older imports still compile.
 *
 * New code uses `light` / `dark` from `./themes` (or the Tailwind classes from
 * `./tailwind`). These aliases point at the LIGHT theme and do not follow dark
 * mode. Remove once nothing imports them.
 */
import { brand } from "./palette";
import { light } from "./themes";

/** @deprecated Use `light.leaf` / `bg-brand`, `text-leaf-*`. */
export const primary = light.leaf;

/** @deprecated Use `light.pepper` / `text-pepper-*`, `bg-danger`. */
export const cinnabar = light.pepper;

/** @deprecated Use `light.saffron` / `bg-saffron-100 text-saffron-700`. */
export const dixie = light.saffron;

/** @deprecated Use `light.leaf` (success = Leaf) / `text-success-*`. */
export const viridian = light.leaf;

/** @deprecated Use `brand.saffron` / `bg-accent`. */
export const gold = brand.saffron;

/** @deprecated Use `light.ink` / `text-ink-*`, `border-ink-*`. */
export const black = light.ink;

/** @deprecated Use `light.surface` / `bg-surface`. */
export const white = "#FFFFFF" as const;

/** @deprecated */
export const semantic = {
  error: cinnabar,
  warning: dixie,
  success: viridian,
} as const;

/** @deprecated */
export const colors = {
  primary,
  cinnabar,
  dixie,
  viridian,
  gold,
  black,
  white,
} as const;

export type BrandColors = typeof colors;
