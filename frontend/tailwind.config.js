/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        // Dark navy sidebar tones
        navy: {
          950: "#0f172a",
          900: "#141d31",
          800: "#1c2842",
        },
        brand: {
          50: "#eef2ff",
          500: "#4f6ef7",
          600: "#3d5cf0",
          700: "#3448c9",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        mono: ["Menlo", "Consolas", "monospace"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(15, 23, 42, 0.06), 0 1px 3px rgba(15, 23, 42, 0.08)",
      },
    },
  },
  plugins: [],
};
