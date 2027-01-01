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
        "pop-in": {
          from: { transform: "scale(0.7)" },
          "60%": { transform: "scale(1.12)" },
          to: { transform: "none" },
        },
        flow: { to: { backgroundPosition: "16px 0" } },
        confetti: {
          "0%": { opacity: "1", transform: "translateY(0) rotate(0deg)" },
          "80%": { opacity: "1" },
          "100%": { opacity: "0", transform: "translateY(440px) rotate(620deg)" },
        },
      },
      animation: {
        // A card arriving in its new lane: the motion confirms the tap.
        "ticket-in": "ticket-in 220ms cubic-bezier(0.22, 1, 0.36, 1)",
        "pop-in": "pop-in 420ms cubic-bezier(0.22, 1, 0.36, 1)",
        flow: "flow 900ms linear infinite",
        confetti: "confetti 2s ease-in both",
      },
    },
  },
  plugins: [],
};

export default config;
