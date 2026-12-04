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
    },
  },
  plugins: [],
};

export default config;
