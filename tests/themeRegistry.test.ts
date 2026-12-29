import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_THEME_ID,
  HELPER_SQL_THEMES,
  isValidThemeId
} from '../src/styles/themeRegistry';

const REQUIRED_RGB_TOKENS = [
  '--rgb-code',
  '--rgb-canvas',
  '--rgb-rail',
  '--rgb-panel',
  '--rgb-elevated',
  '--rgb-hover',
  '--rgb-line-subtle',
  '--rgb-line-strong',
  '--rgb-ink-primary',
  '--rgb-ink-secondary',
  '--rgb-ink-muted',
  '--rgb-accent-300',
  '--rgb-accent-400',
  '--rgb-accent-500',
  '--rgb-accent-600',
  '--rgb-accent-700',
  '--rgb-status-300',
  '--rgb-status-400',
  '--rgb-status-500',
  '--rgb-status-600'
];

describe('Sistema de temas y tokens CSS (themes.css + themeRegistry.ts)', () => {
  it('mantiene graphite-copper como tema por defecto y valida los IDs registrados', () => {
    expect(DEFAULT_THEME_ID).toBe('graphite-copper');
    expect(isValidThemeId('graphite-copper')).toBe(true);
    expect(isValidThemeId('obsidian-cyan')).toBe(true);
    expect(isValidThemeId('nord-frost')).toBe(true);
    expect(isValidThemeId('workbench-light')).toBe(true);
    expect(isValidThemeId('tema-inexistente')).toBe(false);
  });

  it('garantiza que cada tema registrado en themeRegistry exista completo en src/styles/themes.css', () => {
    const cssPath = path.resolve(process.cwd(), 'src/styles/themes.css');
    const css = fs.readFileSync(cssPath, 'utf8');

    for (const theme of HELPER_SQL_THEMES) {
      const blockRegex = new RegExp(`\\[data-theme='${theme.id}'\\]\\s*\\{([\\s\\S]*?)\\}`, 'm');
      const match = css.match(blockRegex);
      expect(match, `Falta bloque [data-theme='${theme.id}'] en themes.css`).not.toBeNull();
      const blockBody = match![1];

      for (const token of REQUIRED_RGB_TOKENS) {
        expect(
          blockBody,
          `El tema '${theme.id}' debe definir el token ${token}`
        ).toContain(`${token}:`);
      }
    }
  });
});
