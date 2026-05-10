/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['DM Sans', 'system-ui', 'sans-serif'],
        display: ['Outfit', 'system-ui', 'sans-serif'],
      },
      colors: {
        surface: {
          DEFAULT: '#0f1419',
          raised: '#161c24',
          border: '#243040',
        },
        accent: {
          DEFAULT: '#3d8bfd',
          muted: '#2a5a9e',
        },
      },
    },
  },
  plugins: [],
};
