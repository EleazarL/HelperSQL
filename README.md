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

- **Ventana flotante nativa y responsive (desde `320×360`):** arrastrable, redimensionable con el acomodo nativo de Windows, siempre encima de SSMS, opacidad ajustable, ícono en la bandeja del sistema y atajo global **`Ctrl + Shift + Espacio`**.
- **Sesiones constantes por BD o esquema:** abre múltiples bases de datos al mismo tiempo (ej. `northwind.db`, `VentasDB [dbo]`, `ERP [rrhh]`). Las sesiones permanecen guardadas en la app al cerrar pestañas o reiniciar Windows y solo se borran cuando tú las eliminas explícitamente.
- **Esquema real y Diagrama ER separados por sesión:** cada sesión conserva su propio filtro de tablas, buscador de relaciones FK y **Diagrama ER ultra-responsive** con auto-ajuste, arrastrar/zoom y vista compacta para ventanas estrechas.
- **Chat en lenguaje natural (sin comandos `/`):** escribe directamente lo que necesitas en español sobre la sesión activa y ejecuta la consulta generada en modo solo lectura con exportación a CSV y botones `?` por palabra clave.
- **Conexión real a SQL Server (`mssql`) y SQLite (`sql.js`):**
  - **SQL Server:** autenticación SQL y Windows/Dominio (NTLM), instancias nombradas (`SERVIDOR\INSTANCIA`), TLS y certificados internos.
  - **SQLite:** abre archivos `.db` / `.sqlite` / `.sqlite3` o **escanea una carpeta completa** para crear sesiones por archivo en solo lectura (en memoria, sin modificar tus archivos).
- **Seguridad — Solo lectura estricta siempre:** validador multi-dialecto (T-SQL + SQLite) de doble capa que bloquea cualquier `INSERT`, `UPDATE`, `DELETE`, `MERGE`, `DROP`, `TRUNCATE`, `ALTER`, `CREATE`, `EXEC`, `PRAGMA`, `VACUUM` o `SELECT INTO`.
- **Recetario SQL / T-SQL libre + ⭐ Mis favoritos:** buscador instantáneo clasificado por tipo (*Consultas, Filtros, Uniones, Agregación, Ventana, Fechas y Texto, Lógica y CTEs*), recetas populares listas para copiar y favoritos propios sin necesidad de conectar una BD.
- **Plugins DBA:** marcados como *Próximamente* para futuras versiones.
- **Actualización directa desde la aplicación:** al subir cambios a `main`, GitHub Actions publica un nuevo Release que HelperSQL detecta automáticamente y puedes comprobar/instalar desde **Configuración → General y Actualizaciones**.
- **Credenciales cifradas:** contraseñas SQL y API Key cifradas localmente con **Windows DPAPI** (`safeStorage`).

---

## Instalación rápida en Windows

### Opción 1: Descargar el `.exe` listo (recomendado)

Descarga la última versión desde **[Releases](https://github.com/EleazarL/HelperSQL/releases/latest)**:

- **`HelperSQL-Setup-*.exe`** — Instalador clásico de Windows (*Siguiente → Siguiente → Instalar*, con acceso directo en Escritorio y Menú Inicio).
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

## Primeros pasos después de abrir HelperSQL

1. Abre **Configuración (⚙)** en la parte inferior de la barra lateral izquierda.
2. En **Bases de datos**, conecta un servidor **SQL Server** o abre un archivo/carpeta **SQLite** para crear tus sesiones persistentes.
3. En **IA en la nube**, selecciona **OpenAI**, **Azure OpenAI** o **Google Gemini**, pega tu API Key y pulsa **Probar conexión con IA → Guardar cambios**.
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
