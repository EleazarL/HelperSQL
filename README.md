# SQL Copilot — Asistente Nativo de Windows para SQL Server

Aplicación de escritorio nativa para Windows (`.exe` instalable) diseñada como un **minichat flotante siempre encima de SQL Server Management Studio (SSMS)**, con conexión real a SQL Server, IA en la nube y **modo solo lectura estricto**.

## Características

- **Ventana flotante de Windows:** arrastrable, redimensionable, opacidad ajustable, siempre encima de SSMS, ícono en la bandeja del sistema y atajo global **`Ctrl + Shift + Espacio`**.
- **Conexión real a SQL Server (`mssql`):** autenticación de SQL Server o Windows/Dominio (NTLM), instancias nombradas (`SERVIDOR\INSTANCIA`), cifrado TLS y confianza en certificados internos.
- **Solo lectura estricta siempre:** validador T-SQL (análisis léxico + AST) que bloquea cualquier `INSERT`, `UPDATE`, `DELETE`, `DROP`, `TRUNCATE`, `ALTER`, `CREATE`, `EXEC` o `SELECT INTO` antes de tocar el servidor, con límite de filas y timeout configurables.
- **IA en la nube real:** compatible con **OpenAI**, **Azure OpenAI** y **Google Gemini**. Solo envía metadatos relevantes del esquema (nombres de tablas, columnas y llaves foráneas), nunca los datos de tus tablas.
- **Aprendizaje T-SQL integrado:** botón **`?`** junto a cada palabra clave SQL (`SELECT`, `INNER JOIN`, `WHERE`, `GROUP BY`…) con explicaciones en 3 niveles (*Principiante / Intermedio / Experto*) y panel **"Lo que ya sabes"**.
- **Plugins reales con `/`:**
  - `/esquema Tabla` — columnas, tipos, PK, FK, filas y tamaño.
  - `/relaciones TablaA TablaB` — camino mínimo de llaves foráneas y `INNER JOIN` listo para ejecutar.
  - `/diagrama` — diagrama Entidad-Relación interactivo en SVG (con filtro, zoom y exportación `.svg`).
  - `/buscar texto` — busca tablas, columnas y procedimientos en toda la base.
  - `/sp dbo.NombreSP` — lee y explica procedimientos almacenados o vistas.
  - `/salud`, `/indices`, `/jobs`, `/backups`, `/espacio` — monitoreo DBA diario usando DMVs reales.
- **Credenciales cifradas:** las contraseñas de SQL Server y tu API Key de IA se cifran localmente con **Windows DPAPI** (`safeStorage`).

## Cómo descargar el instalador `.exe`

Cada cambio en `main` compila automáticamente en un servidor Windows de GitHub Actions:

1. Entra a la pestaña **Releases** de este repositorio y descarga **`SQL-Copilot-Setup-1.0.0.exe`** (instalador completo con acceso directo) o **`SQL-Copilot-Portable-1.0.0.exe`** (sin instalación).
2. Ejecútalo en tu Windows 10/11.
3. Abre **Ajustes (⚙)** en la barra superior para agregar tu servidor SQL Server y tu API Key de IA (OpenAI, Azure OpenAI o Gemini).

## Permisos recomendados en SQL Server

Se recomienda crear un usuario dedicado de solo lectura:

```sql
USE [TuBaseDeDatos];
CREATE USER [sql_copilot_reader] FOR LOGIN [sql_copilot_reader];
ALTER ROLE [db_datareader] ADD MEMBER [sql_copilot_reader];
GRANT VIEW DEFINITION TO [sql_copilot_reader];

-- Opcional, solo si quieres usar /salud, /indices, /jobs y /backups:
USE [master];
GRANT VIEW SERVER STATE TO [sql_copilot_reader];
USE [msdb];
CREATE USER [sql_copilot_reader] FOR LOGIN [sql_copilot_reader];
ALTER ROLE [SQLAgentReaderRole] ADD MEMBER [sql_copilot_reader];
```

## Compilar manualmente en tu PC con Windows

Requisitos: Node.js 22+.

```powershell
npm install
npm test
npm run dist:win
```

Los ejecutables aparecerán en la carpeta `release\`.
