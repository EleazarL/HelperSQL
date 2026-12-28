# HelperSQL — Minichat Nativo de Windows con IA para SQL Server

![Windows](https://img.shields.io/badge/Windows-10%20%2F%2011%20x64-0078D6?logo=windows&logoColor=white)
![Electron](https://img.shields.io/badge/Electron-33-47848F?logo=electron&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![SQL Server](https://img.shields.io/badge/SQL%20Server-T--SQL%20Solo%20Lectura-CC2927)
![License](https://img.shields.io/badge/License-MIT-22c55e)

**HelperSQL** es una aplicación de escritorio nativa para Windows (`.exe`) diseñada como un **minichat flotante siempre encima de SQL Server Management Studio (SSMS)**.

Está pensada para gestores de sistemas, soporte y desarrolladores que trabajan a diario con **SQL Server**: lee el esquema real de tu base de datos, traduce tus preguntas en español a **T-SQL**, te **explica cada palabra clave del comando con un botón `?`** para que aprendas con el uso, e incluye plugins prácticos de esquema, relaciones, diagrama ER y monitoreo DBA — **todo en modo solo lectura estricto**.

---

## Características principales

- **Ventana flotante adaptable y compacta (desde `320×360`):** arrastrable, redimensionable, botones rápidos para acomodar en **esquina inferior derecha (Mini)**, **esquina superior derecha** o **panel lateral derecho**, opacidad ajustable, ícono en la bandeja del sistema y atajo global **`Ctrl + Shift + Espacio`**.
- **Múltiples chats independientes (1 chat por BD o por esquema):** mantén conversaciones separadas al mismo tiempo (ej. Chat 1 en SQL Server `VentasDB [dbo]`, Chat 2 en `ERP [rrhh]` y Chat 3 en un archivo `SQLite`).
- **Conexión real a SQL Server (`mssql`) y SQLite (`sql.js`):**
  - **SQL Server:** autenticación SQL y Windows/Dominio (NTLM), instancias nombradas (`SERVIDOR\INSTANCIA`), TLS y certificados internos.
  - **SQLite:** abre archivos `.db` / `.sqlite` / `.sqlite3` o **escanea una carpeta completa** para crear chats por archivo en solo lectura (en memoria, sin modificar tus archivos).
- **Seguridad — Solo lectura estricta siempre:**
  - Validador multi-dialecto (T-SQL + SQLite) de doble capa que bloquea cualquier `INSERT`, `UPDATE`, `DELETE`, `MERGE`, `DROP`, `TRUNCATE`, `ALTER`, `CREATE`, `EXEC`, `PRAGMA`, `VACUUM` o `SELECT INTO`.
  - Límite máximo de filas y timeout configurables + log de auditoría local.
- **IA en la nube (sin enviar datos de tus tablas):** compatible con **OpenAI**, **Azure OpenAI** y **Google Gemini**. Solo envía los metadatos relevantes del esquema.
- **Recetario SQL / T-SQL integrado:** buscador instantáneo, categorías por tipo (*Consultas, Filtros, Uniones, Agregación, Ventana, Fechas y Texto, Lógica y CTEs*), recetas **más populares** listas para copiar y botones **`?`** por palabra clave.
- **Actualización directa desde la aplicación:** cada push a `main` genera automáticamente un nuevo Release en GitHub que HelperSQL detecta, descarga con barra de progreso e instala desde **Ajustes → Ventana y Actualización**.
- **Plugins integrados (`/`):** `/esquema`, `/relaciones`, `/diagrama` (SVG exportable), `/buscar`, `/sp`, `/salud`, `/indices`, `/jobs`, `/backups`, `/espacio`, dictado por voz, exportación CSV y favoritos.
- **Credenciales cifradas:** contraseñas SQL y API Key cifradas localmente con **Windows DPAPI** (`safeStorage`).

---

## Instalación rápida en Windows

### Opción 1: Descargar el `.exe` listo (recomendado)

Descarga desde la pestaña **[Releases](https://github.com/EleazarL/HelperSQL/releases/latest)**:

- **`HelperSQL-Setup-1.0.0.exe`** — Instalador clásico de Windows (*Siguiente → Siguiente → Instalar*, con acceso directo en Escritorio y Menú Inicio).
- **`HelperSQL-Portable-1.0.0.exe`** — Versión portable (doble clic y listo, sin instalar).

O descárgalo y ábrelo directo desde **PowerShell**:

```powershell
curl.exe -L -o HelperSQL-Setup-1.0.0.exe https://github.com/EleazarL/HelperSQL/releases/download/v1.0.0/HelperSQL-Setup-1.0.0.exe
.\HelperSQL-Setup-1.0.0.exe
```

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

## Primeros pasos después de abrir HelperSQL

1. Haz clic en el botón **Ajustes (⚙)** en la barra superior.
2. En **Conexiones SQL Server**, captura tu servidor (`SERVIDOR` o `SERVIDOR\INSTANCIA`), base de datos y credenciales, y pulsa **Probar conexión → Guardar y conectar ahora**.
3. En **IA en la nube**, selecciona **OpenAI**, **Azure OpenAI** o **Google Gemini**, pega tu API Key y pulsa **Probar conexión con IA → Guardar ajustes**.
4. Usa **`Ctrl + Shift + Espacio`** en cualquier momento para mostrar u ocultar HelperSQL encima de SSMS.

---

## Permisos recomendados en SQL Server

Se recomienda crear un login dedicado de solo lectura para HelperSQL:

```sql
USE [TuBaseDeDatos];
CREATE USER [helpersql_reader] FOR LOGIN [helpersql_reader];
ALTER ROLE [db_datareader] ADD MEMBER [helpersql_reader];
GRANT VIEW DEFINITION TO [helpersql_reader];

-- Opcional: solo si deseas usar los plugins DBA (/salud, /indices, /jobs, /backups)
USE [master];
GRANT VIEW SERVER STATE TO [helpersql_reader];

USE [msdb];
CREATE USER [helpersql_reader] FOR LOGIN [helpersql_reader];
ALTER ROLE [SQLAgentReaderRole] ADD MEMBER [helpersql_reader];
```

---

## Estructura del proyecto

```text
├── electron/
│   ├── main.ts                 # Ventana flotante, Tray, atajo global e IPC
│   ├── preload.ts              # Puente seguro window.helperSql
│   └── services/
│       ├── sqlService.ts       # Conexión real mssql, introspección y plugins DBA
│       ├── sqlValidator.ts     # Validador estricto de solo lectura T-SQL
│       ├── relationPath.ts     # Buscador BFS de relaciones FK y generador JOIN
│       ├── aiService.ts        # OpenAI, Azure OpenAI y Google Gemini
│       └── storeService.ts     # Persistencia cifrada con Windows DPAPI
├── src/                        # Interfaz React + TypeScript + Tailwind
├── tests/                      # Pruebas unitarias (Vitest)
└── .github/workflows/          # Compilación automática de .exe en Windows
```

---

## Contribuir

¡Las contribuciones de la comunidad son bienvenidas!

1. Haz un **Fork** del repositorio.
2. Crea tu rama: `git checkout -b feat/mi-mejora`.
3. Verifica tipos y pruebas: `npm run typecheck && npm test`.
4. Abre un **Pull Request** describiendo el cambio.

---

## Licencia

Distribuido bajo licencia **MIT**. Consulta [LICENSE](LICENSE) para más detalles.
