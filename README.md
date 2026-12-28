<div align="center">

<img src="build/icon.png" alt="HelperSQL Logo" width="76" />

# HelperSQL

**Workbench flotante nativo de Windows con IA para SQL Server y SQLite — 100% Solo Lectura**

![Windows](https://img.shields.io/badge/Windows-10%20%2F%2011%20x64-17191E?style=flat-square&logo=windows&logoColor=E59A3C)
![Electron](https://img.shields.io/badge/Electron-33-17191E?style=flat-square&logo=electron&logoColor=E59A3C)
![TypeScript](https://img.shields.io/badge/TypeScript-5-17191E?style=flat-square&logo=typescript&logoColor=E59A3C)
![Solo Lectura](https://img.shields.io/badge/SQL%20Server%20%26%20SQLite-Solo%20Lectura-10B981?style=flat-square)
![Canal Beta](https://img.shields.io/badge/Canal%20Beta-Opcional%20en%20la%20app-E59A3C?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-17191E?style=flat-square)

[⬇️ Versión Estable (.exe)](https://github.com/EleazarL/HelperSQL/releases/latest) · [🧪 Releases y Beta](https://github.com/EleazarL/HelperSQL/releases) · [📋 Notas de Release](CHANGELOG.md) · [🐛 Reportar problema](https://github.com/EleazarL/HelperSQL/issues)

<br />

<img src="docs/screenshots/chat-sesion.png" alt="HelperSQL v1.4 — Consola SQL Workbench en Grafito y Ámbar Cobre" width="96%" />

</div>

---

**HelperSQL** es una aplicación de escritorio nativa para Windows (`.exe`) diseñada como un **SQL Engineering Workbench flotante siempre encima de SQL Server Management Studio (SSMS)**.

Está pensada para gestores de sistemas, soporte y desarrolladores que trabajan a diario con **SQL Server** y **SQLite**: lee el esquema real de cada base de datos por sesión, traduce tus preguntas en español a **SQL / T-SQL**, te **explica cada palabra clave con botones interactivos `?`**, traza relaciones FK y genera diagramas ER interactivos — **todo en modo solo lectura estricto**.

---

## 🎨 Nuevo Diseño v1.4: "Graphite & Copper SQL Workbench"

En la rama `design/visual-refresh-v1.4` (**disponible como Pre-release Beta opcional dentro de la misma app**) renovamos por completo el apartado visual para separarnos de la estética genérica de chatbot de IA y ofrecer una herramienta sobria de ingeniería de datos:

- **Paleta Grafito Carbono + Ámbar Cobre + Esmeralda:** fondos neutros de bajo cansancio visual (`#111215` / `#17191E`), acentos precisos en Cobre (`#E59A3C`) y verde Esmeralda (`#10B981`) reservado exclusivamente para conexiones vivas y el sello `SOLO LECTURA`.
- **Nuevo icono nativo de Windows + distinción visual Beta/Estable:** nuevo isotipo Graphite & Copper para versiones Estables y variante con insignia **BETA** cuando ejecutas una compilación Beta.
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

## ⬇️ Descargar e Instalar en Windows (1 App Unificada · Canal Estable o Beta)

**HelperSQL** es una sola aplicación en Windows que conserva todas tus conexiones, credenciales DPAPI y sesiones al cambiar entre versiones **Estables** y **Beta**:

| Canal | Rama Git | Identidad visual | Cómo obtenerlo |
| :--- | :--- | :--- | :--- |
| **Estable (por defecto)** | `main` | Nuevo icono limpio **Graphite & Copper** (sin etiqueta Beta) | [Descargar Última Estable](https://github.com/EleazarL/HelperSQL/releases/latest) |
| **Beta / Pruebas (opcional)** | `design/visual-refresh-v1.4` | Icono con insignia **BETA** en Windows + badge `BETA` en barra superior | Activa **"Recibir versiones Beta / Pruebas"** en `🔔 Actualizaciones` o usa el comando rápido abajo |

> Al desactivar **"Recibir versiones Beta / Pruebas"** dentro de la app, HelperSQL vuelve a seguir solo versiones **Estables** y te ofrece el botón **Volver a versión Estable** (eliminando automáticamente el logo de Beta al instalar una versión Estable).

### ⚡ Instalar o actualizar a la última Beta en 1 solo comando (PowerShell)

Pega esta línea en **PowerShell** para descargar el instalador de la última **Beta (`Pre-release`)** y actualizar tu instalación de HelperSQL conservando todos tus datos:

```powershell
$r = (irm "https://api.github.com/repos/EleazarL/HelperSQL/releases?per_page=10" | Where-Object { $_.prerelease } | Select-Object -First 1); $a = $r.assets | Where-Object { $_.name -match 'Setup.*\.exe$' } | Select-Object -First 1; iwr $a.browser_download_url -OutFile "$env:USERPROFILE\Downloads\$($a.name)"; Start-Process "$env:USERPROFILE\Downloads\$($a.name)"
```

*(También puedes descargar manualmente el instalador o la versión **Portable** desde [GitHub Releases](https://github.com/EleazarL/HelperSQL/releases).)*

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

Este repositorio sigue un modelo de **rama integradora + sub-ramas atómicas por fase** con validación automática en GitHub Actions:

- `main`: versión **Estable** (cada merge publica el Release oficial `Latest` con el icono limpio Graphite & Copper).
- `design/visual-refresh-v1.4`: rama integradora del rediseño visual (**publica Pre-releases Beta versionados `v1.4.0-beta.N`** con icono **BETA**, sin afectar `main`).
- Sub-ramas `design/vr-*` / `feat/*` / `fix/*`: Pull Requests pequeños con `typecheck`, `vitest` y `build` en verde antes de integrarse.

¡Las contribuciones de la comunidad son bienvenidas! Abre un Issue o un Pull Request usando la plantilla del repositorio.

---

## 📄 Licencia

Distribuido bajo licencia **MIT**. Consulta [LICENSE](LICENSE) para más detalles.
