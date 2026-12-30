---
name: helpersql-workflow
description: >-
  Procedimiento oficial de trabajo, Git Flow (ramas beta/* + Draft PR hacia main),
  puertas de calidad (typecheck, vitest, build, npm audit), publicación de releases
  Windows Beta/Estable en GitHub Actions y reglas de arquitectura/seguridad para HelperSQL.
  Actívala siempre al trabajar en el repositorio EleazarL/HelperSQL o al preparar,
  probar, compilar o publicar una actualización.
---

# HelperSQL — Runbook Oficial de Desarrollo y Publicación

Usa este procedimiento cada vez que desarrolles, valides o publiques cambios en **HelperSQL** (`EleazarL/HelperSQL`).

## 1. Diagnóstico Inicial (Siempre al abrir un chat nuevo)
1. Sincroniza referencias y revisa si existe una rama Beta y un Draft PR activos:
   ```bash
   git fetch --all --prune
   git status
   git branch -a
   gh pr list --state open
   gh release list --limit 5
   ```
2. **Importante:** si un chat nuevo arrancó en `main`, pero existe `origin/beta/*` con trabajo en curso, cambia a esa rama (`git checkout beta/...`) antes de hacer cambios para no trabajar sobre código desactualizado ni duplicar PRs.

## 2. Planificación y Desarrollo
1. Si el cambio es mediano o grande, redacta un plan breve y claro antes de escribir código.
2. Respeta los invariantes de `AGENTS.md`:
   - 100% Solo Lectura en 3 capas + Modo Solo Copiar para DML/DDL.
   - 3 motores remotos (`SQL Server`, `PostgreSQL/Supabase`, `MySQL/MariaDB`), sin SQLite.
   - Sin emojis en UI (solo iconos vectoriales Lucide/SVG), responsive `320px → 1920px+`, tokens CSS RGB de `src/styles/themes.css`.
   - Consola SQL Local sin API Key (`Enter` = salto de línea, `Tab` = autocompletar, `Ctrl+Enter` = ejecutar) y actualizador blindado (`UpdateLockOverlay`, SHA-256, `build/installer.nsh`).
3. Añade o actualiza pruebas unitarias en `tests/*.test.ts`.
4. Actualiza `CHANGELOG.md` y, si aplica, las notas Beta en `.github/workflows/build-windows.yml`.

## 3. Puertas de Calidad Locales (Obligatorio antes de push)
Ejecuta y confirma salida limpia (`exit 0`):
```bash
npm run typecheck
npm test
npm run build
npm audit --omit=dev
```
No hagas `git push` si falla algún test, typecheck, build o si aparecen vulnerabilidades en dependencias de producción.

## 4. Publicación en Canal Beta (Flujo por defecto)
1. Verifica que estás en una rama `beta/<nombre>` (nunca directo en `main`):
   ```bash
   git add -A
   git commit -m "feat(<scope>): <descripción clara>"
   gh auth status
   git push -u origin beta/<nombre>
   ```
2. Si aún no existe PR para esa rama, abre un **Draft PR** hacia `main`:
   ```bash
   gh pr create --draft --base main --head beta/<nombre> --title "..." --body "..."
   ```
3. Monitorea el workflow de Windows hasta que termine en verde:
   ```bash
   RUN_ID=$(gh run list --branch beta/<nombre> --event push --limit 1 --json databaseId -q '.[0].databaseId')
   gh run watch "$RUN_ID" --exit-status
   ```
4. Verifica el Pre-release publicado y sus 3 artefactos (`Setup.exe`, `Portable.exe`, `SHA256SUMS.txt`):
   ```bash
   gh release list --limit 3
   gh release view <tag> --json tagName,isPrerelease,assets -q '{tag: .tagName, pre: .isPrerelease, assets: [.assets[].name]}'
   ```
5. Confirma que `Latest` (Estable) **no fue modificado** y comparte al usuario los pasos de prueba desde la app (`🔔 Actualizaciones y Notas Release`).

## 5. Promoción a Versión Estable (`main`) — Solo con Visto Bueno Explícito
1. **Nunca** fusiones a `main` sin confirmación explícita del usuario tras probar la Beta.
2. En la rama `beta/*`, ajusta el encabezado de `CHANGELOG.md` a la versión Estable (`vX.Y`) y verifica `README.md`.
3. Corre nuevamente `npm run typecheck && npm test && npm run build`.
4. Sube el commit final, quita el estado Draft y fusiona el PR:
   ```bash
   gh pr ready <PR_NUMBER>
   gh pr merge <PR_NUMBER> --merge --delete-branch
   ```
5. Vigila la compilación Estable en `main`:
   ```bash
   RUN_ID=$(gh run list --branch main --event push --limit 1 --json databaseId -q '.[0].databaseId')
   gh run watch "$RUN_ID" --exit-status
   ```
6. Comprueba que el nuevo tag `vX.Y.<run>` quedó marcado como `Latest`, con `HelperSQL-Setup-*.exe`, `HelperSQL-Portable-*.exe` y `SHA256SUMS.txt`, y con notas claras para la comunidad.
