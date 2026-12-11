import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        main: "var(--main)",
        "main-foreground": "var(--main-foreground)",
        background: "var(--background)",
        "secondary-background": "var(--secondary-background)",
        foreground: "var(--foreground)",
        popover: "var(--secondary-background)",
        "popover-foreground": "var(--foreground)",
        accent: "var(--main)",
        "accent-foreground": "var(--main-foreground)",
        muted: "var(--secondary-background)",
        "muted-foreground": "var(--foreground)",
        border: "var(--border)",
        ring: "var(--ring)",
        overlay: "var(--overlay)",
        bar: {
          bg: "#120F0D",
          card: "#1C1714",
          elevated: "#261F1B",
          border: "#362C26",
          amber: "#F59E0B",
          amberHover: "#D97706",
          cream: "#FAF5EE",
          muted: "#A89B8F",
        },
      },
      borderRadius: {
        base: "5px",
      },
      boxShadow: {
        shadow: "var(--shadow)",
      },
      translate: {
        boxShadowX: "4px",
        boxShadowY: "4px",
        reverseBoxShadowX: "-4px",
        reverseBoxShadowY: "-4px",
      },
      fontWeight: {
        base: "500",
        heading: "700",
      },
    },
  },
  plugins: [],
};

export default config;
