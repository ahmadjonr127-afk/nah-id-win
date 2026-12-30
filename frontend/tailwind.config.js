/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: "rgb(var(--color-primary-rgb) / <alpha-value>)",
          hover: "rgb(var(--color-primary-hover-rgb) / <alpha-value>)",
          soft: "var(--color-primary-soft)",
        },
        surface: "rgb(var(--color-surface-rgb) / <alpha-value>)",
        canvas: "rgb(var(--color-bg-rgb) / <alpha-value>)",
        muted: "rgb(var(--color-surface-muted-rgb) / <alpha-value>)",
        ink: "rgb(var(--color-text-rgb) / <alpha-value>)",
        "ink-secondary": "rgb(var(--color-text-secondary-rgb) / <alpha-value>)",
        line: "rgb(var(--color-border-rgb) / <alpha-value>)",
        gold: "#F59E0B",
        crimson: "#E11D48",
        pine: "#059669",
      },
      fontFamily: {
        sans: ["Manrope", "Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      borderRadius: {
        sm: "8px",
        md: "12px",
        lg: "18px",
      },
      boxShadow: {
        card: "0 1px 2px rgba(15, 23, 42, 0.04), 0 6px 20px -8px rgba(15, 23, 42, 0.08)",
        "card-hover": "0 4px 12px rgba(0, 98, 255, 0.08), 0 18px 36px -14px rgba(0, 98, 255, 0.18)",
        glass: "0 20px 50px -16px rgba(7, 11, 20, 0.42)",
      },
    },
  },
  plugins: [],
};
