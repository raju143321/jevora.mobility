/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#050C17',
          900: '#0A1628',
          800: '#10213D',
          700: '#183056',
          600: '#244273',
        },
        lime: {
          DEFAULT: '#C6F135',
          400: '#D4F65C',
          500: '#C6F135',
          600: '#A5D11B',
          700: '#7EA50D',
        },
        warm: {
          50: '#FAF9F6',
          100: '#F4F1EA',
          200: '#E8E3D8',
          300: '#D6CFC0',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Space Grotesk"', '"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        card: '0 10px 30px -10px rgba(10, 22, 40, 0.10)',
        glow: '0 0 24px rgba(198, 241, 53, 0.32)',
      },
    },
  },
  plugins: [],
};
