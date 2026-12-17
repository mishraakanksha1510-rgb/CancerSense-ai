/** @type {import('tailwindcss').Config} */
// Forest-green / emerald theme (matches the approved CancerSense AI reference design).
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: "#F2F7F5", muted: "#A7BDB4", faint: "#6F877E" },
        canvas: "#04120D",
        card: { DEFAULT: "#0B1F19", raised: "#10291F", line: "#1C4033" },
        brand: { DEFAULT: "#2EE59D", soft: "#7CF2C4", deep: "#0F9F6E" },
        accent: { DEFAULT: "#2DD4BF" },
        status: { warn: "#F2B84B", danger: "#FF7A66", ok: "#4ADE9B" },
      },
      fontFamily: {
        sans: ['"Inter"', "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
        display: ['"Outfit"', '"Inter"', "system-ui", "sans-serif"],
      },
      boxShadow: {
        glow: "0 0 0 1px rgba(46,229,157,0.30), 0 10px 40px -12px rgba(46,229,157,0.45)",
        "glow-soft": "0 0 30px -10px rgba(46,229,157,0.35)",
      },
    },
  },
  plugins: [],
};
