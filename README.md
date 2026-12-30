<div align="center">

<img src="build/icon.png" alt="HelperSQL Logo" width="76" />

# HelperSQL

**Workbench flotante nativo de Windows con IA para SQL Server, PostgreSQL / Supabase y MySQL — 100% Solo Lectura**

![Windows](https://img.shields.io/badge/Windows-10%20%2F%2011%20x64-17191E?style=flat-square&logo=windows&logoColor=E59A3C)
![Electron](https://img.shields.io/badge/Electron-33-17191E?style=flat-square&logo=electron&logoColor=E59A3C)
![TypeScript](https://img.shields.io/badge/TypeScript-5-17191E?style=flat-square&logo=typescript&logoColor=E59A3C)
![Solo Lectura](https://img.shields.io/badge/MSSQL%20%7C%20PostgreSQL%20%7C%20MySQL-Solo%20Lectura-10B981?style=flat-square)
![Canal Beta](https://img.shields.io/badge/Canal%20Beta-Opcional%20en%20la%20app-E59A3C?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-17191E?style=flat-square)

[⬇️ Versión Estable (.exe)](https://github.com/EleazarL/HelperSQL/releases/latest) · [🧪 Releases y Beta](https://github.com/EleazarL/HelperSQL/releases) · [📋 Notas de Release](CHANGELOG.md) · [🐛 Reportar problema](https://github.com/EleazarL/HelperSQL/issues)

<br />

<img src="docs/screenshots/chat-sesion.png" alt="HelperSQL v1.4 — Consola SQL Workbench en Grafito y Ámbar Cobre" width="96%" />

</div>

---

**HelperSQL** es una aplicación de escritorio nativa para Windows (`.exe`) diseñada como un **SQL Engineering Workbench flotante siempre encima de SSMS, DBeaver o tu terminal**.

Está pensada para gestores de sistemas, soporte y desarrolladores que trabajan a diario con **SQL Server**, **PostgreSQL / Supabase / Neon** y **MySQL / MariaDB**: lee el esquema real de cada base de datos remota por sesión, traduce tus preguntas en español a **SQL / T-SQL**, te **explica cada palabra clave con botones interactivos `?`**, traza relaciones FK y genera diagramas ER interactivos — **todo en modo solo lectura estricto**.

---

## 🎨 Diseño v1.4 / v1.5: "Graphite & Copper SQL Workbench"

En **HelperSQL** renovamos por completo el apartado visual para separarnos de la estética genérica de chatbot de IA y ofrecer una herramienta sobria de ingeniería de datos:

- **Paleta Grafito Carbono + Ámbar Cobre + Esmeralda:** fondos neutros de bajo cansancio visual (`#111215` / `#17191E`), acentos precisos en Cobre (`#E59A3C`) y verde Esmeralda (`#10B981`) reservado exclusivamente para conexiones vivas y el sello `SOLO LECTURA`.
- **Nuevo icono nativo de Windows + distinción visual Beta/Estable:** nuevo isotipo Graphite & Copper para versiones Estables y variante con insignia **BETA** cuando ejecutas una compilación de pruebas.
- **Tipografía offline de ingeniería:** `IBM Plex Sans` para la interfaz y `JetBrains Mono` (con cifras tabulares y sin ligaduras ambiguas) empaquetadas directo dentro del ejecutable.
- **Consola SQL Workbench (sin burbujas):** entradas estructuradas (`CONSULTA` / `ANÁLISIS SQL`), editor SQL con margen de numeración de líneas y **Data Grid tabular** con columna `#`, filas cebra y chips `NULL`.
- **Shell nativo Windows 11:** controles de ventana proporcionados, riel lateral IDE con indicador vertical Ámbar Cobre y pestañas continuas tipo Workbench.
- **Plantilla de colores y temas extensible:** tokens CSS RGB en [`src/styles/themes.css`](src/styles/themes.css) + guía completa en [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) con 4 paletas listas (`graphite-copper`, `obsidian-cyan`, `nord-frost`, `workbench-light`).

---

## 📸 Capturas de HelperSQL

<table>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/chat-sesion.png">
        <img src="docs/screenshots/chat-sesion.png" alt="Consola SQL Workbench con editor numerado y Data Grid tabular" width="100%" />
      </a>
      <br />
      <strong>Consola SQL Workbench + Data Grid</strong>
      <br />
      <sub>Pregunta en español, revisa el SQL con keywords interactivos <code>?</code>, ejecuta en solo lectura y exporta a CSV.</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/esquema-real.png">
        <img src="docs/screenshots/esquema-real.png" alt="Explorador de Esquema Real estilo TablePlus y Buscador FK" width="100%" />
      </a>
      <br />
      <strong>Esquema Real y Buscador de Relaciones FK</strong>
      <br />
      <sub>Tarjetas técnicas con badges <code>PK</code>/<code>FK</code>, tipos en <code>JetBrains Mono</code> y generador automático de <code>JOIN</code>.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/diagrama-er.png">
        <img src="docs/screenshots/diagrama-er.png" alt="Diagrama ER técnico sobre lienzo punteado con aristas Cobre" width="100%" />
      </a>
      <br />
      <strong>Diagrama ER Técnico e Interactivo</strong>
      <br />
      <sub>Lienzo punteado Grafito, aristas Bézier Cobre/Esmeralda, auto-ajuste, arrastrar, zoom, modo <em>Compacto</em> y exportación SVG.</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/recetario-sql.png">
        <img src="docs/screenshots/recetario-sql.png" alt="Recetario Técnico SQL y T-SQL libre con Favoritos" width="100%" />
      </a>
      <br />
      <strong>Recetario Técnico SQL / T-SQL + Favoritos</strong>
      <br />
      <sub>Referencia rápida por categorías, bloques listos para copiar y recetas favoritas sin requerir conexión a BD.</sub>
    </td>
  </tr>
</table>

---

## ⬇️ Descargar e Instalar en Windows (1 App Unificada · Canal Estable o Beta)

**HelperSQL** es una sola aplicación en Windows que conserva todas tus conexiones, credenciales DPAPI y sesiones al cambiar entre versiones **Estables** y **Beta**:

| Canal | Rama Git | Identidad visual | Cómo obtenerlo |
| :--- | :--- | :--- | :--- |
| **Estable (por defecto)** | `main` | Nuevo icono limpio **Graphite & Copper** (sin etiqueta Beta) | [Descargar Última Estable](https://github.com/EleazarL/HelperSQL/releases/latest) |
| **Beta / Pruebas (opcional)** | `beta/*` | Icono con insignia **BETA** en Windows + badge `BETA` en barra superior | Activa **"Recibir versiones Beta / Pruebas"** en `🔔 Actualizaciones` |

> Al desactivar **"Recibir versiones Beta / Pruebas"** dentro de la app, HelperSQL vuelve a seguir solo versiones **Estables** y te ofrece el botón **Volver a versión Estable** (eliminando automáticamente el logo de Beta al instalar una versión Estable).

### ⚡ Instalar la última versión Estable en 1 solo comando (PowerShell)

```powershell
$r = irm "https://api.github.com/repos/EleazarL/HelperSQL/releases/latest"; $a = $r.assets | Where-Object { $_.name -match 'Setup.*\.exe$' } | Select-Object -First 1; iwr $a.browser_download_url -OutFile "$env:USERPROFILE\Downloads\$($a.name)"; Start-Process "$env:USERPROFILE\Downloads\$($a.name)"
```

*(También puedes descargar manualmente el instalador o la versión **Portable** desde [GitHub Releases](https://github.com/EleazarL/HelperSQL/releases).)*

> **Nota sobre Windows SmartScreen:** al ser software comunitario open-source sin certificado comercial de firma, la primera vez Windows puede mostrar *"Windows protegió su PC"*. Haz clic en **Más información → Ejecutar de todas formas**.

---

## ✨ Características principales

- **Ventana flotante nativa y 100% responsive (`320×360` → `1920px+`):** arrastrable, redimensionable con el acomodo nativo de Windows, siempre encima de SSMS, opacidad ajustable, ícono en la bandeja del sistema, opción de **abrir al iniciar Windows** y atajo global **`Ctrl + Shift + Espacio`**.
- **Consola SQL Local sin IA (estilo VS Code) + Switch `SQL Local ↔ IA`:** funciona al 100% sin API Key con autocompletado predictivo sobre tu esquema real (tablas, `tabla.columna`, auto-`JOIN` por FKs, funciones del motor y corrección rápida de typos como `SELECT * FROMT`), `Tab` para completar, `Enter` salto de línea, `Ctrl+Enter` ejecutar y comandos rápidos (`/tablas`, `/buscar`, `/ver`, `/top`, `/contar`, `/join`, `/funciones`).
- **Motores SQL remotos más populares:** conecta **PostgreSQL / Supabase / Neon**, **SQL Server / Azure SQL** y **MySQL / MariaDB** pegando tu **Connection String / URI** o llenando solo 4 campos esenciales.
- **Sesiones constantes por BD o esquema:** abre múltiples bases de datos al mismo tiempo (ej. `Supabase [public]`, `ERP_Produccion [dbo]`, `Tienda_MySQL`). Las sesiones se conservan al ocultar pestañas o reiniciar Windows y solo se borran cuando tú lo confirmas.
- **Esquema real y Diagrama ER con iconografía vectorial (0 emojis):** buscador automático de relaciones FK con generación de `JOIN` por dialecto y Diagrama ER interactivo con iconos SVG nativos (`PK`, `FK`, tipos de dato) exportable a `.svg`.
- **Actualizador e instalador blindados:** descarga atómica `.part`, verificación criptográfica **SHA-256** (`SHA256SUMS.txt`) + encabezado `PE/MZ`, pantalla de bloqueo contra cierre accidental y protección NSIS durante la copia de archivos.
- **Consola SQL con tamaño de letra configurable (`12px` – `20px`):** pregunta en español normal, ejecuta `SELECT` en solo lectura, exporta resultados a CSV (con protección contra inyección de fórmulas) y ajusta la tipografía desde **Configuración → Chat** con vista previa en vivo.
- **Seguridad — Solo lectura estricta + Modo Solo Copiar:** triple barrera (léxica + AST multi-dialecto + transacciones `READ ONLY` a nivel motor). Si preguntas *cómo* insertar, actualizar o borrar registros, genera el script adaptado a tu esquema real marcado como **Solo copiar · No ejecutable** para pegarlo directo en tu consola o SSMS.
- **IA en la nube opcional (sin enviar datos de tus tablas):** compatible con **OpenAI**, **Azure OpenAI** y **Google Gemini**. Solo envía metadatos del esquema y puedes activarla o desactivarla en cualquier momento con el switch **`SQL Local ↔ IA`** (sin API Key la consola trabaja al 100% en Modo SQL Local).
- **Campanita de notificaciones, canal Beta opcional y actualizaciones silenciosas (`🔔`):** revisa GitHub Releases automáticamente, permite elegir entre **solo Estables** o **Estables + Beta**, muestra **Notas de Release** integradas y actualiza en **1 clic con reinicio automático**.
- **Credenciales cifradas:** contraseñas SQL y API Key cifradas localmente con **Windows DPAPI** (`safeStorage`).

---

## 🛠️ Compilar desde código fuente

Requisitos: **Node.js 22+** y **Git**.

```bash
git clone https://github.com/EleazarL/HelperSQL.git
cd HelperSQL
npm install
npm start
```

Para ejecutar validación de tipos, pruebas unitarias o compilar tu propio `.exe` en Windows:

```bash
npm run typecheck
npm test
npm run dist:win
```

Los instaladores generados aparecerán en la carpeta `release/`.

---

## 🔐 Permisos recomendados en SQL Server

Se recomienda crear un login dedicado de solo lectura para HelperSQL:

```sql
USE [TuBaseDeDatos];
CREATE USER [helpersql_reader] FOR LOGIN [helpersql_reader];
ALTER ROLE [db_datareader] ADD MEMBER [helpersql_reader];
GRANT VIEW DEFINITION TO [helpersql_reader];
```

---

## 🌿 Flujo de Ramas y Contribución

Este repositorio sigue un modelo de **ramas integradoras + sub-ramas atómicas por fase** con validación automática en GitHub Actions:

- `main`: versión **Estable** (cada merge publica el Release oficial `Latest` con el icono limpio Graphite & Copper).
- Ramas integradoras (`design/*` / `feat/*`): publican Pre-releases Beta versionados (`vX.Y.0-beta.N`) con icono **BETA**, sin afectar `main`.
- Pull Requests pequeños con `typecheck`, `vitest` y `build` en verde antes de integrarse.

¡Las contribuciones de la comunidad son bienvenidas! Abre un Issue o un Pull Request usando la plantilla del repositorio.

---

## 📄 Licencia

Distribuido bajo licencia **MIT**. Consulta [LICENSE](LICENSE) para más detalles.
