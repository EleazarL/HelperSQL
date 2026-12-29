/** @type {import('tailwindcss').Config} */
const rgbVar = (name) => `rgb(var(${name}) / <alpha-value>)`;

const accentScale = {
  300: rgbVar('--rgb-accent-300'),
  400: rgbVar('--rgb-accent-400'),
  500: rgbVar('--rgb-accent-500'),
  600: rgbVar('--rgb-accent-600'),
  700: rgbVar('--rgb-accent-700')
};

const statusScale = {
  300: rgbVar('--rgb-status-300'),
  400: rgbVar('--rgb-status-400'),
  500: rgbVar('--rgb-status-500'),
  600: rgbVar('--rgb-status-600')
};

module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"IBM Plex Sans"', '"Segoe UI Variable"', '"Segoe UI"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"Cascadia Code"', 'Consolas', 'monospace']
      },
      colors: {
        /* Superficies semánticas (definidas en src/styles/themes.css) */
        canvas: rgbVar('--rgb-canvas'),
        rail: rgbVar('--rgb-rail'),
        panel: rgbVar('--rgb-panel'),
        elevated: rgbVar('--rgb-elevated'),
        hover: rgbVar('--rgb-hover'),
        code: rgbVar('--rgb-code'),

        /* Bordes y líneas divisorias */
        line: {
          subtle: rgbVar('--rgb-line-subtle'),
          strong: rgbVar('--rgb-line-strong')
        },

        /* Jerarquía tipográfica */
        ink: {
          primary: rgbVar('--rgb-ink-primary'),
          secondary: rgbVar('--rgb-ink-secondary'),
          muted: rgbVar('--rgb-ink-muted')
        },

        /* Acento principal (alias `accent-*` y `copper-*` apuntan al tema activo) */
        copper: accentScale,
        accent: accentScale,

        /* Estado semántico Solo Lectura / Conectado (alias `status-*` y `jade-*`) */
        jade: statusScale,
        status: statusScale
      },
      boxShadow: {
        workbench: 'var(--shadow-workbench)'
      }
    }
  },
  plugins: []
};
