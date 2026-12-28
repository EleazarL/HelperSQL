/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"IBM Plex Sans"', '"Segoe UI Variable"', '"Segoe UI"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"Cascadia Code"', 'Consolas', 'monospace']
      },
      colors: {
        canvas: '#111215',
        rail: '#14161A',
        panel: '#17191E',
        elevated: '#1E2128',
        hover: '#252932',
        code: '#0D0E11',
        line: {
          subtle: '#262932',
          strong: '#343844'
        },
        ink: {
          primary: '#F3F4F6',
          secondary: '#A1A7B5',
          muted: '#6E7485'
        },
        copper: {
          300: '#F5C17A',
          400: '#EEAB53',
          500: '#E59A3C',
          600: '#C97E22',
          700: '#9F6117'
        },
        jade: {
          300: '#6EE7B7',
          400: '#34D399',
          500: '#10B981',
          600: '#059669'
        }
      },
      boxShadow: {
        workbench: '0 12px 32px -8px rgba(0, 0, 0, 0.65), 0 0 0 1px rgba(255, 255, 255, 0.04)'
      }
    }
  },
  plugins: []
};
