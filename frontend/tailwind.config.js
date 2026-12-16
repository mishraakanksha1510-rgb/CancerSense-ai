/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: "#F5F3FA", muted: "#AAA4B8", faint: "#7D7690" },
        canvas: "#090611",
        card: { DEFAULT: "#171025", raised: "#1E1531", line: "#2B2140" },
        brand: { DEFAULT: "#A33CFF", soft: "#C98BFF", deep: "#6B1FB3" },
        accent: { DEFAULT: "#42D9F5" },
        status: { warn: "#F2B84B", danger: "#FF6B81", ok: "#4ADE9B" },
      },
      fontFamily: {
        sans: ['"Inter"', "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
        display: ['"Space Grotesk"', '"Inter"', "system-ui", "sans-serif"],
      },
      boxShadow: {
        glow: "0 0 0 1px rgba(163,60,255,0.25), 0 10px 40px -10px rgba(163,60,255,0.35)",
      },
    },
  },
  plugins: [],
};
