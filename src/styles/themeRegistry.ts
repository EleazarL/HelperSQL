export type ThemeId =
  | 'graphite-copper'
  | 'obsidian-cyan'
  | 'nord-frost'
  | 'workbench-light';

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  description: string;
  colorScheme: 'dark' | 'light';
  /** Preview hex swatches for theme pickers and documentation */
  swatches: {
    canvas: string;
    panel: string;
    accent: string;
    status: string;
  };
}

export const DEFAULT_THEME_ID: ThemeId = 'graphite-copper';

/**
 * Central registry of HelperSQL Workbench color themes.
 * Each entry maps 1:1 to a `[data-theme="<id>"]` block in `src/styles/themes.css`.
 */
export const HELPER_SQL_THEMES: readonly ThemeDefinition[] = [
  {
    id: 'graphite-copper',
    name: 'Graphite & Copper',
    description: 'Tema oficial v1.4: grafito carbono neutro con acento Ámbar Cobre y Esmeralda.',
    colorScheme: 'dark',
    swatches: {
      canvas: '#111215',
      panel: '#17191E',
      accent: '#E59A3C',
      status: '#10B981'
    }
  },
  {
    id: 'obsidian-cyan',
    name: 'Obsidian & Cyan',
    description: 'Variante nocturna fría con azul obsidiana profundo y acento cian técnico.',
    colorScheme: 'dark',
    swatches: {
      canvas: '#0E1218',
      panel: '#151B24',
      accent: '#0EA5E9',
      status: '#10B981'
    }
  },
  {
    id: 'nord-frost',
    name: 'Nord Frost',
    description: 'Paleta polar escandinava de bajo contraste para jornadas prolongadas.',
    colorScheme: 'dark',
    swatches: {
      canvas: '#2E3440',
      panel: '#3B4252',
      accent: '#81A1C1',
      status: '#8FBC8F'
    }
  },
  {
    id: 'workbench-light',
    name: 'Workbench Light',
    description: 'Modo claro técnico de alto contraste para oficinas muy iluminadas.',
    colorScheme: 'light',
    swatches: {
      canvas: '#F8F9FB',
      panel: '#FFFFFF',
      accent: '#B45309',
      status: '#10B981'
    }
  }
] as const;

export function isValidThemeId(value: string): value is ThemeId {
  return HELPER_SQL_THEMES.some((t) => t.id === value);
}

/**
 * Applies a registered theme to the root HTML element (`data-theme`).
 * All Tailwind semantic tokens and CSS variables update instantaneously.
 */
export function applyWorkbenchTheme(themeId: ThemeId = DEFAULT_THEME_ID): ThemeDefinition {
  const chosen = HELPER_SQL_THEMES.find((t) => t.id === themeId) || HELPER_SQL_THEMES[0];
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = chosen.id;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', chosen.swatches.canvas);
    }
  }
  return chosen;
}
