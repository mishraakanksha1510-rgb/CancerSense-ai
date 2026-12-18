/** @type {import('tailwindcss').Config} */
// Light theme from the product design brief. Token names are shared by every component.
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: "#1F2937", muted: "#6B7280", faint: "#8B95A3" },
        canvas: "#F6F8F7",                                   // page background
        card: { DEFAULT: "#FFFFFF", raised: "#F1F5F3", line: "#E2E8E5" },
        brand: { DEFAULT: "#1C9770", soft: "#D4F6EC", deep: "#136B4F" },
        accent: { DEFAULT: "#2A78D6" },
        status: { warn: "#F59E0B", warnbg: "#FFF7E6", warntext: "#78350F", danger: "#C8553D", ok: "#1C9770" },
      },
      fontFamily: {
        sans: ['"Inter"', "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
        display: ['"DM Sans"', '"Inter"', "system-ui", "sans-serif"],
      },
      borderRadius: { card: "22px", btn: "14px" },
      boxShadow: {
        soft: "0 1px 2px rgba(16,24,20,0.04), 0 8px 24px -12px rgba(16,24,20,0.10)",
        glow: "0 6px 18px -8px rgba(28,151,112,0.55)",
        "glow-soft": "0 1px 2px rgba(16,24,20,0.04), 0 8px 24px -12px rgba(16,24,20,0.10)",
        warn: "0 0 0 4px rgba(245,158,11,0.18)",
      },
      keyframes: {
        warnpulse: { "0%,100%": { boxShadow: "0 0 0 0 rgba(245,158,11,0.35)" }, "50%": { boxShadow: "0 0 0 8px rgba(245,158,11,0.10)" } },
      },
      animation: { warnpulse: "warnpulse 2.4s ease-in-out infinite" },
    },
  },
  plugins: [],
};
