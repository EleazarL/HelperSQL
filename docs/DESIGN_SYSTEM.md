# 🎨 Sistema de Diseño y Plantilla de Colores — HelperSQL

HelperSQL utiliza una arquitectura de **Design Tokens semánticos** basada en **CSS Custom Properties con canales RGB** (`src/styles/themes.css`) conectados directamente a Tailwind CSS (`tailwind.config.cjs`).

Gracias a esto, **ningún componente necesita colores hexadecimales fijos** y cambiar toda la aplicación a otra paleta (oscura o clara) solo requiere cambiar el atributo `data-theme` en `<html>`.

---

## 1. Paleta Oficial: `graphite-copper` (Default v1.4)

### Superficies (jerarquía de profundidad)
| Token Tailwind | Variable CSS (`RGB`) | Hex | Uso recomendado |
| :--- | :--- | :--- | :--- |
| `bg-code` | `--rgb-code` (`13 14 17`) | `#0D0E11` | Bloques de código SQL, inputs, lienzo ER |
| `bg-canvas` | `--rgb-canvas` (`17 18 21`) | `#111215` | Fondo base de la ventana |
| `bg-rail` | `--rgb-rail` (`20 22 26`) | `#14161A` | `TitleBar`, barra lateral IDE y cabeceras |
| `bg-panel` | `--rgb-panel` (`23 25 30`) | `#17191E` | Tarjetas, paneles principales y modales |
| `bg-elevated` | `--rgb-elevated` (`30 33 40`) | `#1E2128` | Botones secundarios, chips y controles |
| `bg-hover` | `--rgb-hover` (`37 41 50`) | `#252932` | Hover de filas, listas y botones |

### Bordes y Tipografía
| Token Tailwind | Variable CSS (`RGB`) | Hex | Uso recomendado |
| :--- | :--- | :--- | :--- |
| `border-line-subtle` | `--rgb-line-subtle` (`38 41 50`) | `#262932` | Separadores suaves de `1px` |
| `border-line-strong` | `--rgb-line-strong` (`52 56 68`) | `#343844` | Inputs, tarjetas activas, bordes de foco |
| `text-ink-primary` | `--rgb-ink-primary` (`243 244 246`) | `#F3F4F6` | Títulos, texto principal, código SQL |
| `text-ink-secondary` | `--rgb-ink-secondary` (`161 167 181`) | `#A1A7B5` | Subtítulos, etiquetas, texto auxiliar |
| `text-ink-muted` | `--rgb-ink-muted` (`110 116 133`) | `#6E7485` | Metadatos, placeholders, numeración `#` |

### Acento Principal y Estado Semántico
| Token Tailwind | Variable CSS (`RGB`) | Hex | Uso recomendado |
| :--- | :--- | :--- | :--- |
| `accent-500` / `copper-500` | `--rgb-accent-500` (`229 154 60`) | `#E59A3C` | Botón CTA primario, barra activa, keywords `?`, `PK` |
| `accent-400` / `copper-400` | `--rgb-accent-400` (`238 171 83`) | `#EEAB53` | Hover del CTA primario e iconos destacados |
| `accent-300` / `copper-300` | `--rgb-accent-300` (`245 193 122`) | `#F5C17A` | Texto en badges tintados (`bg-accent-500/15`) |
| `status-500` / `jade-500` | `--rgb-status-500` (`16 185 129`) | `#10B981` | **Exclusivo** para `SOLO LECTURA`, conexión viva, `FK` y updates listos |

---

## 2. Variantes ya incluidas y listas para usar

En [`src/styles/themes.css`](../src/styles/themes.css) y [`src/styles/themeRegistry.ts`](../src/styles/themeRegistry.ts) ya están definidas 4 paletas listas:

1. **`graphite-copper`** *(Oficial por defecto)* — Grafito Carbono + Ámbar Cobre + Esmeralda.
2. **`obsidian-cyan`** — Obsidiana Profunda + Cian Técnico + Esmeralda.
3. **`nord-frost`** — Polar Nord + Azul Ártico + Menta.
4. **`workbench-light`** — Modo claro técnico diurno + Cobre Quemado + Esmeralda.

Para probar o aplicar cualquier variante desde código:

```ts
import { applyWorkbenchTheme } from './styles/themeRegistry';

applyWorkbenchTheme('nord-frost');
```

---

## 3. Cómo agregar una nueva variante de color en 3 pasos

1. **Define los canales RGB** en [`src/styles/themes.css`](../src/styles/themes.css) usando la plantilla comentada al final del archivo (`[data-theme='mi-tema'] { ... }`).
2. **Registra el tema** en el arreglo `HELPER_SQL_THEMES` de [`src/styles/themeRegistry.ts`](../src/styles/themeRegistry.ts) añadiendo su `id`, nombre, descripción y 4 colores de vista previa (`swatches`).
3. **Usa siempre clases semánticas en tus nuevos componentes** (por ejemplo los próximos **Plugins DBA**):
   - ✅ **Correcto:** `bg-panel border-line-subtle text-ink-primary bg-accent-500/15 text-status-400`
   - ❌ **Evitar:** colores fijos como `bg-[#17191E]`, `bg-slate-900` o `text-sky-400`.

---

## 4. Tipografía y Reglas de Consistencia

- **UI general:** `IBM Plex Sans` (empaquetada offline vía `@fontsource/ibm-plex-sans`).
- **SQL, esquemas, puertos, métricas y tablas:** `JetBrains Mono` (`font-mono tabular-nums`, ligaduras desactivadas para evitar confusiones con `!=`, `>=`, `<=`).
- **Responsividad obligatoria:** toda nueva vista o plugin debe adaptarse limpiamente desde **`320×360`** hasta **`1920px+`** usando contenedores `min-w-0`, grids fluidos y sin anchos fijos que recorten controles.
