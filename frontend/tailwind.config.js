/** @type {import('tailwindcss').Config} */

// Theme-aware colors. The actual values live in src/index.css as CSS variables
// (:root = light, .dark = dark), so every existing `bg-slate-50`, `text-slate-700`,
// `border-red-200`... class flips automatically — no per-component `dark:` classes.
// Variables hold "R G B" channels so opacity modifiers (bg-brand-500/40) still work.
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;
const stops = (hue, list) => Object.fromEntries(list.map((s) => [s, v(`${hue}-${s}`)]));

// Light tints / borders of each hue (dark values are in index.css). The strong
// stops (400-600) are intentionally NOT themed: buttons keep their color in both modes.
const tints = [50, 100, 200, 300];

export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        // Dark navy sidebar tones (same in both themes)
        navy: {
          950: "#0f172a",
          900: "#141d31",
          800: "#1c2842",
        },
        // Cards / panels / inputs (was bg-white)
        surface: v("surface"),
        slate: stops("slate", [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]),
        brand: {
          50: v("brand-50"),
          500: "#4f6ef7",
          600: "#3d5cf0",
          700: "#3448c9",
        },
        red: stops("red", tints),
        emerald: stops("emerald", tints),
        amber: stops("amber", tints),
        indigo: stops("indigo", tints),
        blue: stops("blue", tints),
        purple: stops("purple", tints),
        pink: stops("pink", tints),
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
