/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,ts,tsx}", "./components/**/*.{js,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        primary: "#0D5C45",
        "primary-dark": "#0A3D2E",
        online: "#0D5C45",
        cinnabar: {
          500: "#E63946",
        },
      },
      borderRadius: {
        card: "16px",
        btn: "12px",
        chip: "999px",
      },
    },
  },
  plugins: [],
};
