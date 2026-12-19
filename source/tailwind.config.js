/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Accent colour comes from the theme picker (CSS variables set in src/lib/theme.tsx).
        orange: {
          50: 'rgb(var(--brand-50) / <alpha-value>)',
          100: 'rgb(var(--brand-100) / <alpha-value>)',
          200: 'rgb(var(--brand-200) / <alpha-value>)',
          300: 'rgb(var(--brand-300) / <alpha-value>)',
          400: 'rgb(var(--brand-400) / <alpha-value>)',
          500: 'rgb(var(--brand-500) / <alpha-value>)',
          600: 'rgb(var(--brand-600) / <alpha-value>)',
          700: 'rgb(var(--brand-700) / <alpha-value>)',
          800: 'rgb(var(--brand-800) / <alpha-value>)',
          900: 'rgb(var(--brand-900) / <alpha-value>)',
          950: 'rgb(var(--brand-950) / <alpha-value>)',
        },
        ink: {
          950: '#060A14',
          900: '#0A101C',
          850: '#0D1422',
          800: '#111A2B',
          700: '#17223A',
        },
        brand: {
          DEFAULT: 'rgb(var(--brand-500) / <alpha-value>)',
          soft: 'rgb(var(--brand-400) / <alpha-value>)',
          dark: 'rgb(var(--brand-600) / <alpha-value>)',
        },
        gold: {
          DEFAULT: '#D8B36A',
          soft: '#EBD6A9',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['Manrope', 'Inter', 'ui-sans-serif', 'sans-serif'],
      },
      boxShadow: {
        card: '0 30px 70px -50px #000, inset 0 1px 0 rgba(255,255,255,.06)',
        glow: '0 20px 50px -30px rgb(var(--brand-500) / .65)',
      },
      keyframes: {
        rise: { from: { opacity: '0', transform: 'translateY(10px)' }, to: { opacity: '1', transform: 'none' } },
        fade: { from: { opacity: '0' }, to: { opacity: '1' } },
      },
      animation: { rise: 'rise .35s ease both', fade: 'fade .25s ease both' },
    },
  },
  plugins: [],
}
