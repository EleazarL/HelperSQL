<div align="center">

# ✨ HelperSQL

**Asistente flotante nativo de Windows con IA para SQL Server y SQLite — 100% Solo Lectura**

![Windows](https://img.shields.io/badge/Windows-10%20%2F%2011%20x64-0078D6?logo=windows&logoColor=white)
![Electron](https://img.shields.io/badge/Electron-33-47848F?logo=electron&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![SQL Server & SQLite](https://img.shields.io/badge/SQL%20Server%20%26%20SQLite-Solo%20Lectura-CC2927)
![License](https://img.shields.io/badge/License-MIT-22c55e)

[⬇️ Descargar última versión (.exe)](https://github.com/EleazarL/HelperSQL/releases/latest) · [📋 Notas de Release](CHANGELOG.md) · [🐛 Reportar problema](https://github.com/EleazarL/HelperSQL/issues)

<br />

<img src="docs/screenshots/diagrama-er.png" alt="HelperSQL — Diagrama ER interactivo en Windows" width="95%" />

</div>

---

**HelperSQL** es una aplicación de escritorio nativa para Windows (`.exe`) diseñada como un **asistente flotante siempre encima de SQL Server Management Studio (SSMS)**.

Está pensada para gestores de sistemas, soporte y desarrolladores que trabajan a diario con **SQL Server** y **SQLite**: lee el esquema real de tu base de datos por sesión, traduce tus preguntas en español a **SQL / T-SQL**, te **explica cada palabra clave con un botón `?`**, traza relaciones FK y genera diagramas ER interactivos — **todo en modo solo lectura estricto**.

---

## 📸 Así se ve HelperSQL

<table>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/chat-sesion.png">
        <img src="docs/screenshots/chat-sesion.png" alt="Sesiones constantes y Chat SQL en español" width="100%" />
      </a>
      <br />
      <strong>💬 Sesiones constantes y Chat en español</strong>
      <br />
      <sub>Pregunta en lenguaje natural sobre el esquema real de cada sesión sin comandos <code>/</code>.</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/esquema-real.png">
        <img src="docs/screenshots/esquema-real.png" alt="Explorador de Esquema Real y Buscador de Relaciones FK" width="100%" />
      </a>
      <br />
      <strong>🗂️ Esquema Real y Relaciones FK por sesión</strong>
      <br />
      <sub>Explora tablas, columnas, tipos, PK/FK y descubre automáticamente el <code>JOIN</code> entre dos tablas.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <a href="docs/screenshots/diagrama-er.png">
        <img src="docs/screenshots/diagrama-er.png" alt="Diagrama ER interactivo y responsive" width="100%" />
      </a>
      <br />
      <strong>🕸️ Diagrama ER interactivo y responsive</strong>
      <br />
      <sub>Auto-ajuste, arrastrar, zoom, modo <em>Compacto</em> para ventanas estrechas y exportación a SVG.</sub>
    </td>
    <td width="50%" align="center">
      <a href="docs/screenshots/recetario-sql.png">
        <img src="docs/screenshots/recetario-sql.png" alt="Recetario SQL y T-SQL libre con Favoritos" width="100%" />
      </a>
      <br />
      <strong>📖 Recetario SQL / T-SQL libre + ⭐ Favoritos</strong>
      <br />
      <sub>Buscador instantáneo por categorías, recetas listas para copiar y favoritos propios sin requerir BD.</sub>
    </td>
  </tr>
</table>

---

## ✨ Características principales

- **Ventana flotante nativa y responsive (desde `320×360`):** arrastrable, redimensionable con el acomodo nativo de Windows, siempre encima de SSMS, opacidad ajustable, ícono en la bandeja del sistema, opción de **abrir al iniciar Windows** y atajo global **`Ctrl + Shift + Espacio`**.
- **Sesiones constantes por BD o esquema:** abre múltiples bases de datos al mismo tiempo (ej. `northwind.db`, `VentasDB [dbo]`, `ERP [rrhh]`). Las sesiones permanecen guardadas al cerrar pestañas o reiniciar Windows y solo se borran cuando tú las eliminas explícitamente.
- **Conexión emergente por sesión:** configura **SQL Server** o **SQLite** (archivo o carpeta completa) una sola vez desde la ventana emergente **+ Nueva** y reutiliza tus conexiones guardadas cuando quieras.
- **Esquema real y Diagrama ER separados por sesión:** cada sesión conserva su propio filtro, buscador de relaciones FK y **Diagrama ER ultra-responsive** exportable a SVG.
- **Chat en lenguaje natural (sin comandos `/`):** escribe directamente en español, ejecuta la consulta en solo lectura, exporta resultados a CSV y haz clic en cualquier palabra clave (`?`) para aprender qué hace.
- **Seguridad — Solo lectura estricta siempre:** validador multi-dialecto (T-SQL + SQLite) de doble capa que bloquea cualquier `INSERT`, `UPDATE`, `DELETE`, `MERGE`, `DROP`, `TRUNCATE`, `ALTER`, `CREATE`, `EXEC`, `PRAGMA`, `VACUUM` o `SELECT INTO`.
- **IA en la nube (sin enviar datos de tus tablas):** compatible con **OpenAI**, **Azure OpenAI** y **Google Gemini**. Solo envía metadatos del esquema.
- **Recetario SQL / T-SQL libre + ⭐ Mis favoritos:** buscador instantáneo clasificado por categorías con recetas populares y soporte para guardar tus propias consultas favoritas.
- **Campanita de notificaciones y actualizaciones silenciosas (`🔔`):** avisa automáticamente con notificaciones nativas de Windows cuando sale una nueva versión, muestra el historial completo de **Notas de Release** dentro de la app, permite actualizar en **1 clic con reinicio automático** (sin asistente) e incluye modo opcional de **mantener actualizado automáticamente**.
- **Plugins DBA:** marcados como *Próximamente* para futuras versiones.
- **Credenciales cifradas:** contraseñas SQL y API Key cifradas localmente con **Windows DPAPI** (`safeStorage`).

---

## ⬇️ Instalación rápida en Windows

### Opción 1: Descargar el `.exe` listo (recomendado)

Descarga la última versión desde **[Releases](https://github.com/EleazarL/HelperSQL/releases/latest)**:

- **`HelperSQL-Setup-*.exe`** — Instalador clásico de Windows (con actualizaciones silenciosas y reinicio automático).
- **`HelperSQL-Portable-*.exe`** — Versión portable (doble clic y listo, sin instalar).

> **Nota sobre Windows SmartScreen:** al ser software comunitario open-source sin certificado comercial de firma, la primera vez Windows puede mostrar *"Windows protegió su PC"*. Haz clic en **Más información → Ejecutar de todas formas**.

---

### Opción 2: Instalar y ejecutar desde código fuente (consola)

Requisitos: **Node.js 22+** y **Git**.

```bash
git clone https://github.com/EleazarL/HelperSQL.git
cd HelperSQL
npm install
npm start
```

Para ejecutar las pruebas unitarias o compilar tu propio instalador `.exe` en Windows:

```bash
npm test
npm run dist:win
```

Los instaladores generados aparecerán en la carpeta `release/`.

---

## 🚀 Primeros pasos después de abrir HelperSQL

1. Pulsa **Conectar SQL Server**, **Abrir archivo SQLite** o **+ Nueva** para configurar tu primera sesión desde la ventana emergente.
2. Abre **Configuración (⚙)** en la parte inferior de la barra lateral izquierda para agregar tu API Key de **IA en la nube** (**OpenAI**, **Azure OpenAI** o **Google Gemini**) y activar si deseas **Abrir al iniciar Windows**.
3. Usa la **Campanita (`🔔`)** en la barra izquierda para ver las **Notas de Release** y activar si lo prefieres **Mantener actualizado automáticamente**.
4. Usa **`Ctrl + Shift + Espacio`** en cualquier momento para mostrar u ocultar HelperSQL encima de SSMS.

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

## 📁 Estructura del proyecto

```text
├── docs/screenshots/           # Capturas oficiales de la aplicación
├── electron/
│   ├── main.ts                 # Ventana flotante, Tray, notificaciones, inicio Windows e IPC
│   ├── preload.ts              # Puente seguro window.helperSql
│   └── services/
│       ├── sqlService.ts       # Conexión real mssql + multi-conexión
│       ├── sqliteService.ts    # Lectura en memoria de archivos y carpetas SQLite (sql.js)
│       ├── sqlValidator.ts     # Validador estricto de solo lectura (T-SQL + SQLite)
│       ├── relationPath.ts     # Buscador BFS de relaciones FK y generador JOIN
│       ├── aiService.ts        # OpenAI, Azure OpenAI y Google Gemini
│       ├── updateService.ts    # Actualizador silencioso y Notas de Release desde GitHub
│       └── storeService.ts     # Persistencia cifrada con Windows DPAPI
├── src/                        # Interfaz React + TypeScript + Tailwind
├── tests/                      # Pruebas unitarias (Vitest)
└── .github/workflows/          # Compilación automática de .exe y Releases en Windows
```

---

## 🤝 Contribuir

¡Las contribuciones de la comunidad son bienvenidas!

1. Haz un **Fork** del repositorio.
2. Crea tu rama: `git checkout -b feat/mi-mejora`.
3. Verifica tipos y pruebas: `npm run typecheck && npm test`.
4. Abre un **Pull Request** describiendo el cambio.

---

## 📄 Licencia

Distribuido bajo licencia **MIT**. Consulta [LICENSE](LICENSE) para más detalles.
