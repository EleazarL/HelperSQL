---
description: Reglas oficiales de arquitectura, Git Flow, seguridad, pruebas y publicación de HelperSQL para todos los agentes IA.
---

# AGENTS.md — Guía de Trabajo Oficial de HelperSQL (`EleazarL/HelperSQL`)

Este archivo define **cómo trabajamos** en **HelperSQL**. Todo agente que abra un nuevo chat en este repositorio **debe leer y seguir estas reglas desde el primer turno** antes de editar código, crear ramas o publicar versiones.

---

## 1. Contexto del Proyecto y Comunicación
- **Producto:** **HelperSQL** — Workbench SQL flotante nativo para Windows (Electron + React + TypeScript + Tailwind CSS) enfocado en servidores SQL remotos (**SQL Server**, **PostgreSQL / Supabase / Neon**, **MySQL / MariaDB**), **100% Solo Lectura**.
- **Idioma:** Responde siempre en **español**, de forma concisa, práctica y directa.
- **Planes antes de cambios grandes:** Para nuevas funciones, rediseños o cambios estructurales, **arma primero un plan claro** (alcance, archivos, fases, riesgos) y espera aprobación antes de programar.
- **Cero secretos en el chat:** Nunca pidas ni imprimas contraseñas de BD, API keys ni tokens reales. Usa almacenamiento cifrado (`safeStorage` / DPAPI) en la app.

---

## 2. Control de Versiones y Git Flow (Obligatorio)

### Regla de Oro: Nunca hacer `push` directo a `main` para desarrollo
Antes de empezar cualquier tarea, **inspecciona siempre las ramas remotas y PRs abiertos**:
```bash
git fetch --all --prune
git branch -a
gh pr list --state open
```
Si ya existe una rama `beta/*` activa con un **Draft PR** abierto (por ejemplo `beta/v1.5-remote-engines`), **trabaja sobre esa rama** salvo que el usuario pida una nueva rama independiente.

### Convención de Ramas y Canales
| Rama | Propósito | Qué publica GitHub Actions (`.github/workflows/build-windows.yml`) |
| :--- | :--- | :--- |
| `main` | **Producción / Canal Estable** | Compila Windows x64 con icono limpio (`build/icon.ico`), genera `SHA256SUMS.txt` y publica **GitHub Release `Latest`** (`vX.Y.<run>`). |
| `beta/<tema>` o `design/<tema>` | **Pruebas / Canal Beta** | Compila Windows x64 con icono **BETA** (`build/icon-beta.ico`), genera `SHA256SUMS.txt` y publica **Pre-release** (`vX.Y.0-beta.<run>`) **sin tocar `Latest`**. |
| `feat/<tema>`, `fix/<tema>`, `chore/<tema>`, `security/<tema>` | Cambios puntuales hacia `main` o hacia `beta/*` | Corre validación (`typecheck`, `tests`, `build`) en PR. |

### Ciclo Completo de una Feature / Update
1. **Crear o continuar rama Beta:** trabaja en `beta/<feature>` y mantén un **Draft PR** hacia `main` para visibilidad del árbol y revisión.
2. **Commits semánticos y limpios:** usa Conventional Commits (`feat(...)`, `fix(...)`, `security(...)`, `refactor(...)`, `docs(...)`, `chore(...)`).
3. **Subir primero a Beta:** al hacer `git push origin beta/<feature>`, GitHub Actions genera automáticamente la Pre-release Beta descargable desde la app (`🔔 Actualizaciones y Notas Release`).
4. **Monitorear CI obligatoriamente:** nunca des por terminado un push sin verificar que GitHub Actions pasó al 100%:
   ```bash
   RUN_ID=$(gh run list --branch <rama> --event push --limit 1 --json databaseId -q '.[0].databaseId')
   gh run watch "$RUN_ID" --exit-status
   ```
5. **Promoción a Estable (`main`):** **SOLO** cuando el usuario pruebe la Beta en su Windows y dé su **visto bueno explícito**:
   - Actualiza `CHANGELOG.md` (quita el sufijo `-beta` del encabezado) y `README.md` si aplica.
   - Marca el PR como listo (`gh pr ready <num>`), haz merge (`gh pr merge <num> --merge --delete-branch`).
   - Verifica el workflow en `main` (`gh run watch`), confirma que el Release quedó como `Latest` y verifica que las notas de la comunidad estén claras.
6. **Cambios solo de documentación sin nuevo `.exe`:** si actualizas únicamente docs/guías en `main` sin cambios de app, usa `[skip ci]` para no disparar un instalador innecesario.

---

## 3. Puertas de Calidad Antes de Cada `git push` (Obligatorio)

Antes de hacer commit y push, ejecuta **siempre** y verifica **0 errores**:
```bash
npm run typecheck
npm test
npm run build
```
Y cuando cambies `package.json` o dependencias:
```bash
npm audit --omit=dev
```
- **Meta de seguridad en dependencias:** `0 vulnerabilities` en producción.
- **Pruebas unitarias obligatorias:** toda nueva lógica de validación SQL, conexión, URI, seguridad, SemVer, IntelliSense o comandos locales debe incluir pruebas en `tests/*.test.ts`.
- **No uses drivers nativos C++ (`node-gyp`)** si existe alternativa pura en JS/TS (`pg`, `mysql2`, `mssql`) para mantener rápido y confiable el empaquetado en `windows-latest`.

---

## 4. Invariantes de Seguridad y Arquitectura (No Romper Jamás)

1. **Modo Solo Lectura Estricto (3 Capas):**
   - **Capa 1 — Léxica** (`electron/services/sqlLexicalCheck.ts`): bloquea DML/DDL, comentarios maliciosos, múltiples sentencias, `$$` de Postgres, `LOAD DATA`, `OUTFILE`, `EXEC`, `USE`, `BEGIN TRAN`, etc.
   - **Capa 2 — AST por dialecto** (`electron/services/sqlValidator.ts`): `TransactSQL`, `PostgreSQL`, `MySQL`.
   - **Capa 3 — Motor de BD:** `readOnlyIntent: true` (SQL Server), `BEGIN TRANSACTION READ ONLY` + `statement_timeout` + `ROLLBACK` (PostgreSQL/Supabase), `START TRANSACTION READ ONLY` + `multipleStatements: false` (MySQL).
   - **Modo Solo Copiar:** si el usuario pide a la IA *cómo* hacer un `INSERT`/`UPDATE`/`DELETE`, se permite mostrar el script marcado como **`Solo copiar · No ejecutable`**, con el botón de ejecución bloqueado tanto en UI como en backend.
   - **Nunca agregar edición de celdas en tablas de resultados.**
2. **Solo 3 Motores Remotos (Sin SQLite):**
   - Soportar únicamente **SQL Server**, **PostgreSQL / Supabase / Neon** y **MySQL / MariaDB**. No reintroducir `sql.js` ni SQLite local.
   - En PostgreSQL/Supabase mantener el filtrado de esquemas internos (`pg_catalog`, `information_schema`, `auth`, `storage`, `realtime`, `vault`, `extensions`, `graphql*`, `pgsodium*`, etc.).
3. **Seguridad Electron, Tokens y Actualizador:**
   - Mantener `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false` y CSP de producción.
   - Redactar secretos en errores, enviar Gemini API key por header `x-goog-api-key`, exigir `HTTPS` en Azure OpenAI y en URLs del actualizador (`updateSecurity.ts`).
   - Preservar el **actualizador blindado**: bloqueo UI (`UpdateLockOverlay`), bloqueo de cierre/bandeja, descarga atómica `.part`, verificación `PE/MZ` + **SHA-256** (`SHA256SUMS.txt`) y endurecimiento NSIS (`build/installer.nsh`).
   - Mantener persistencia atómica en `storeService.ts` y sanitización anti-fórmulas en exportación CSV.

---

## 5. Estándares Visuales y UX (Graphite & Copper Workbench)
- **Sistema de temas modular:** usa exclusivamente los tokens RGB de `src/styles/themes.css` y `tailwind.config.cjs` (consulta `docs/DESIGN_SYSTEM.md`). Evita colores hex sueltos en componentes React.
- **0 emojis en la interfaz:** usa iconos vectoriales profesionales (`lucide-react` o trazos SVG nativos en diagramas).
- **Responsive obligatorio (`320px → 1920px+`):** toda pantalla y modal debe verse bien tanto en ventana flotante compacta sobre SSMS como en pantalla completa.
- **Consola SQL Local sin peso extra:** la consola debe seguir funcionando al 100% sin API Key (switch `SQL Local ↔ IA`, `Enter` = salto de línea, `Tab` = autocompletar, `Ctrl+Enter` = ejecutar) sin introducir editores pesados tipo Monaco.

---

## 6. Notas de Release y Documentación para la Comunidad
- Cada vez que se publique una Beta o Estable con mejoras visibles, actualiza:
  1. `CHANGELOG.md` (entrada clara para la comunidad).
  2. Notas del workflow en `.github/workflows/build-windows.yml` (para Beta) o notas del GitHub Release (para Estable).
  3. `README.md` si cambió la interfaz, motores soportados o capturas.
