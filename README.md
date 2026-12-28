<div align="center">

<img src="build/icon.png" alt="HelperSQL Logo" width="76" />

# HelperSQL

**Workbench flotante nativo de Windows con IA para SQL Server y SQLite — 100% Solo Lectura**

![Windows](https://img.shields.io/badge/Windows-10%20%2F%2011%20x64-17191E?style=flat-square&logo=windows&logoColor=E59A3C)
![Electron](https://img.shields.io/badge/Electron-33-17191E?style=flat-square&logo=electron&logoColor=E59A3C)
![TypeScript](https://img.shields.io/badge/TypeScript-5-17191E?style=flat-square&logo=typescript&logoColor=E59A3C)
![Solo Lectura](https://img.shields.io/badge/SQL%20Server%20%26%20SQLite-Solo%20Lectura-10B981?style=flat-square)
![Canal Beta](https://img.shields.io/badge/HelperSQL--Beta-v1.4.0--beta-E59A3C?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-17191E?style=flat-square)

[⬇️ Versión Estable (.exe)](https://github.com/EleazarL/HelperSQL/releases/latest) · [🧪 Probar HelperSQL-Beta](https://github.com/EleazarL/HelperSQL/releases/tag/v1.4.0-beta) · [📋 Notas de Release](CHANGELOG.md) · [🐛 Reportar problema](https://github.com/EleazarL/HelperSQL/issues)

<br />

<img src="docs/screenshots/chat-sesion.png" alt="HelperSQL v1.4 — Consola SQL Workbench en Grafito y Ámbar Cobre" width="96%" />

</div>

---

**HelperSQL** es una aplicación de escritorio nativa para Windows (`.exe`) diseñada como un **SQL Engineering Workbench flotante siempre encima de SQL Server Management Studio (SSMS)**.

Está pensada para gestores de sistemas, soporte y desarrolladores que trabajan a diario con **SQL Server** y **SQLite**: lee el esquema real de cada base de datos por sesión, traduce tus preguntas en español a **SQL / T-SQL**, te **explica cada palabra clave con botones interactivos `?`**, traza relaciones FK y genera diagramas ER interactivos — **todo en modo solo lectura estricto**.

---

## 🎨 Nuevo Diseño v1.4: "Graphite & Copper SQL Workbench"

En la rama `design/visual-refresh-v1.4` (**disponible ya para toda la comunidad en `HelperSQL-Beta`**) renovamos por completo el apartado visual para separarnos de la estética genérica de chatbot de IA y ofrecer una herramienta sobria de ingeniería de datos:

- **Paleta Grafito Carbono + Ámbar Cobre + Esmeralda:** fondos neutros de bajo cansancio visual (`#111215` / `#17191E`), acentos precisos en Cobre (`#E59A3C`) y verde Esmeralda (`#10B981`) reservado exclusivamente para conexiones vivas y el sello `SOLO LECTURA`.
- **Tipografía offline de ingeniería:** `IBM Plex Sans` para la interfaz y `JetBrains Mono` (con cifras tabulares y sin ligaduras ambiguas) empaquetadas directo dentro del ejecutable.
- **Consola SQL Workbench (sin burbujas):** entradas estructuradas (`CONSULTA` / `ANÁLISIS SQL`), editor SQL con margen de numeración de líneas y **Data Grid tabular** con columna `#`, filas cebra y chips `NULL`.
- **Shell nativo Windows 11:** controles de ventana proporcionados, riel lateral IDE con indicador vertical Ámbar Cobre y pestañas continuas tipo Workbench.

---

## 📸 Capturas del Nuevo Diseño

<table>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/chat-sesion.png">
        <img src="docs/screenshots/chat-sesion.png" alt="Consola SQL Workbench con editor numerado y Data Grid tabular" width="100%" />
      </a>
      <br />
      <strong>Consola SQL Workbench + Data Grid</strong>
      <br />
      <sub>Pregunta en español, revisa el T-SQL con keywords interactivos <code>?</code>, ejecuta en solo lectura y exporta a CSV.</sub>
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

## ⬇️ Descargar e Instalar en Windows (Estable y Beta por separado)

HelperSQL ofrece **dos aplicaciones independientes** que pueden convivir instaladas y abiertas **al mismo tiempo** en Windows (con 2 iconos propios, 2 accesos directos en el Escritorio y datos aislados):

| App / Canal | Rama Git | Identidad en Windows | Descarga |
| :--- | :--- | :--- | :--- |
| **HelperSQL (Estable)** | `main` | `HelperSQL` · `com.helpersql.desktop` · actualizaciones automáticas | [Descargar Estable (`v1.3.x`)](https://github.com/EleazarL/HelperSQL/releases/latest) |
| **HelperSQL Beta (`Pre-release`)** | `design/visual-refresh-v1.4` | `HelperSQL Beta` · `com.helpersql.beta` · **icono propio con insignia `BETA`** y acceso directo aparte | [Descargar `HelperSQL-Beta-Setup.exe`](https://github.com/EleazarL/HelperSQL/releases/tag/v1.4.0-beta) |

### ⚡ Instalar `HelperSQL Beta` en 1 solo comando (Windows PowerShell)

Pega esta línea en **PowerShell** para descargar el instalador de **HelperSQL Beta**, crear su acceso directo propio en el Escritorio (con el icono **BETA**) y abrirla al lado de tu versión Estable sin ningún conflicto:

```powershell
iwr "https://github.com/EleazarL/HelperSQL/releases/download/v1.4.0-beta/HelperSQL-Beta-Setup.exe" -OutFile "$env:USERPROFILE\Downloads\HelperSQL-Beta-Setup.exe"; Start-Process "$env:USERPROFILE\Downloads\HelperSQL-Beta-Setup.exe"
```

*(Si prefieres no instalar nada, en la misma página de [HelperSQL-Beta](https://github.com/EleazarL/HelperSQL/releases/tag/v1.4.0-beta) también tienes `HelperSQL-Beta-Portable.exe` ejecutable en paralelo con Estable.)*

> **Nota sobre Windows SmartScreen:** al ser software comunitario open-source sin certificado comercial de firma, la primera vez Windows puede mostrar *"Windows protegió su PC"*. Haz clic en **Más información → Ejecutar de todas formas**.

---

## ✨ Características principales

- **Ventana flotante nativa y 100% responsive (`320×360` → `1920px+`):** arrastrable, redimensionable con el acomodo nativo de Windows, siempre encima de SSMS, opacidad ajustable, ícono en la bandeja del sistema, opción de **abrir al iniciar Windows** y atajo global **`Ctrl + Shift + Espacio`**.
- **Sesiones constantes por BD o esquema:** abre múltiples bases de datos al mismo tiempo (ej. `ERP_Produccion`, `Inventario.sqlite`, `VentasDB [dbo]`). Las sesiones se conservan al ocultar pestañas o reiniciar Windows y solo se borran cuando tú lo confirmas.
- **Conexión emergente por sesión:** configura **SQL Server** o **SQLite** (archivo o carpeta completa) una sola vez desde **+ Nueva** y reutiliza tus conexiones guardadas.
- **Esquema real y Diagrama ER separados por sesión:** buscador automático de relaciones FK con generación de `JOIN` y Diagrama ER exportable a SVG.
- **Consola SQL con tamaño de letra configurable (`12px` – `20px`):** pregunta en español normal, ejecuta `SELECT` en solo lectura, exporta resultados a CSV y ajusta la tipografía desde **Configuración → Chat** con vista previa en vivo.
- **Seguridad — Solo lectura estricta siempre:** validador multi-dialecto (T-SQL + SQLite) de doble capa que bloquea cualquier `INSERT`, `UPDATE`, `DELETE`, `MERGE`, `DROP`, `TRUNCATE`, `ALTER`, `CREATE`, `EXEC`, `PRAGMA`, `VACUUM` o `SELECT INTO`.
- **IA en la nube (sin enviar datos de tus tablas):** compatible con **OpenAI**, **Azure OpenAI** y **Google Gemini**. Solo envía metadatos del esquema; bloquea limpiamente la consola mientras no exista API Key configurada.
- **Campanita de notificaciones y actualizaciones silenciosas (`🔔`):** avisa automáticamente cuando sale una nueva versión Estable, muestra **Notas de Release** integradas y actualiza en **1 clic con reinicio automático** (o en segundo plano si activas auto-actualización).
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

Este repositorio sigue un modelo de **rama integradora + sub-ramas atómicas por fase** con validación automática en GitHub Actions:

- `main`: versión **Estable** (cada merge publica el Release oficial `Latest`).
- `design/visual-refresh-v1.4`: rama integradora del rediseño visual (**publica el Pre-release comunitario `HelperSQL-Beta`** sin afectar `main`).
- Sub-ramas `design/vr-*` / `feat/*` / `fix/*`: Pull Requests pequeños con `typecheck`, `vitest` y `build` en verde antes de integrarse.

¡Las contribuciones de la comunidad son bienvenidas! Abre un Issue o un Pull Request usando la plantilla del repositorio.

---

## 📄 Licencia

Distribuido bajo licencia **MIT**. Consulta [LICENSE](LICENSE) para más detalles.
