/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Instrument Serif"', 'Fraunces', 'ui-serif', 'Georgia', 'serif'],
        display: ['"Instrument Serif"', 'Fraunces', 'ui-serif', 'Georgia', 'serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        // Tungsten & Bone — the single palette. No literals in components.
        bg: {
          DEFAULT: '#0b0907',
          1: '#14100c',
        },
        bone: '#e9e2d3',
        amber: '#d9a15b',
        oxide: '#a4492f',
        verdigris: '#5f8f84',
        slate: '#8a9aa6',
      },
      keyframes: {
        marquee: {
          '0%': { transform: 'translateX(0)' },
          '100%': { transform: 'translateX(-50%)' },
        },
        marqueeReverse: {
          '0%': { transform: 'translateX(-50%)' },
          '100%': { transform: 'translateX(0)' },
        },
        caret: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0' },
        },
        grain: {
          '0%, 100%': { transform: 'translate(0, 0)' },
          '25%': { transform: 'translate(-2%, 2%)' },
          '50%': { transform: 'translate(2%, -1%)' },
          '75%': { transform: 'translate(1%, 2%)' },
        },
      },
      animation: {
        marquee: 'marquee 38s linear infinite',
        marqueeReverse: 'marqueeReverse 38s linear infinite',
        caret: 'caret 1s step-end infinite',
        grain: 'grain 8s steps(10) infinite',
      },
    },
  },
  plugins: [],
}
