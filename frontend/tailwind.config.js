/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-inter)', 'Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        mirai: {
          50: '#eef2ff',
          100: '#e0e7ff',
          200: '#c7d2fe',
          500: '#5b6bf0',
          600: '#4a5ae0',
          700: '#3f4cc8',
        },
        canvas: {
          light: '#f7f8fc',
          dark: '#0e1117',
        },
        surface: {
          dark: '#161a23',
        },
      },
    },
  },
  plugins: [],
};
