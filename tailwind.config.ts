import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/game/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        rickshaw: {
          yellow: "#FACC15",
          gold: "#F59E0B",
          orange: "#F97316",
          teal: "#14B8A6",
          navy: "#0F172A",
          dark: "#090D16",
          green: "#16A34A",
        },
      },
      fontFamily: {
        display: ["Impact", "Haettenschweiler", "'Arial Narrow Bold'", "sans-serif"],
        sans: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
