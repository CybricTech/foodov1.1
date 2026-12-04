import type { Config } from "tailwindcss";
import { foodoPreset } from "@foodo/tokens";

/**
 * Colours, fonts, shadows and dark mode all come from @foodo/tokens (see
 * packages/tokens/src/tailwind.ts). Add a colour there, not here, so web and
 * the apps stay identical.
 */
const config: Config = {
  presets: [foodoPreset as Partial<Config>],
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx}",
    "../../packages/ui/src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // White-label: each restaurant's own colour on its storefront, injected
        // as --brand-color by app/[restaurant_slug]/layout.tsx. Foodo's own
        // surfaces get Leaf from globals.css.
        primary: "var(--brand-color, #0D5C45)",
        "primary-foreground": "#ffffff",
      },
      keyframes: {
        "ticket-in": {
          from: { opacity: "0", transform: "translateY(6px) scale(0.99)" },
          to: { opacity: "1", transform: "none" },
        },
      },
      animation: {
        // A card arriving in its new lane: the motion confirms the tap.
        "ticket-in": "ticket-in 220ms cubic-bezier(0.22, 1, 0.36, 1)",
      },
    },
  },
  plugins: [],
};

export default config;
