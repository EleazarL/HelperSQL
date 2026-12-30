# Historial de cambios — HelperSQL

Todas las novedades relevantes de **HelperSQL** para la comunidad se documentan en este archivo y en la pestaña [Releases](https://github.com/EleazarL/HelperSQL/releases).

---

## v1.6.0-beta — Validación Semántica de JOIN/Agregaciones, Sellos Separados, Memoria IA Visible y DeepSeek

### Novedades (Canal Beta)
- **Validación semántica de `LEFT JOIN` y agregaciones + autocorrección automática:** detecta trampas relacionales donde el SQL es sintácticamente válido pero incumple filtros de negocio (filtros en `LEFT JOIN ... ON` que no excluyen filas en `SUM`/`AVG`/`COUNT`, filtros `WHERE` o `INNER JOIN` posteriores que eliminan registros sin coincidencias, y `COUNT(*)` sobre `LEFT JOIN`) y dispara automáticamente 1 autocorrección silenciosa antes de entregar la consulta.
- **Sellos separados de nombres vs. lógica + barra de `Supuestos`:** se matizó el antiguo sello generalista por dos indicadores independientes (**`Tablas/cols OK`** para existencia de identificadores y **`JOIN/SUM OK`** / **`Alerta lógica`** para semántica de uniones y agregaciones), además de mostrar explícitamente los supuestos aplicados (conservación de filas sin coincidencias en `LEFT JOIN`, conversión de `NULL` a `0` y criterio de desempate).
- **Explicaciones breves, claras y con origen diferenciado (`Resumen IA` vs `Desglose local`):** las explicaciones de IA se limitan a 1 frase directa + máximo 3–4 viñetas cortas en español sencillo; en modo local o comandos rápidos, **Explicar** genera un desglose instantáneo sobre tu esquema sin llamadas externas y sin jerga innecesaria en la interfaz.
- **Controles visibles en la barra del chat y comandos `/` ejecutables:** **Esquema** (`/recargar`), **Memoria IA (`N/8`)** (`/contexto` / `/memoria`) y **Limpiar** (`/limpiar`) ahora viven directamente en la barra de la consola (fuera del menú oculto superior). Además, al alcanzar 6+ turnos en modo IA, aparece un aviso preventivo con botón **Reiniciar memoria** en 1 clic.
- **Copiar resultados en tabla (TSV) + tarjetas separadas para múltiples `SELECT`:** botón **Copiar tabla** junto a **Exportar CSV** para pegar resultados directo en Excel/Sheets, y separación automática en tarjetas ejecutables independientes cuando una respuesta incluye varios `SELECT`/`WITH` de solo lectura.
- **Integración nativa con DeepSeek API:** soporte completo para `api.deepseek.com` (`deepseek-chat`, `deepseek-reasoner` y futuros modelos habilitados en tu cuenta).
- **Selector de proveedor con logos vectoriales (0 emojis):** desplegable personalizado con isotipo SVG oficial para **OpenAI**, **DeepSeek**, **Google Gemini** y **Azure OpenAI**.
- **Selector de modelo vacío y bloqueado hasta validar tu clave:** el campo **Modelo** inicia vacío y bloqueado; al ingresar tu API Key consulta automáticamente la API del proveedor (`GET /models`) y muestra únicamente los modelos habilitados en tu cuenta.
- **Bóveda sellada de solo escritura (Windows DPAPI):** al guardar tu clave ya no vuelve en texto plano a la interfaz, no tiene botón de revelar ni permite editarla; si quieres rotarla o probar otra, usa **«Agregar otro token»** o **Eliminar**.
- **Compatibilidad OpenAI GPT-5 / o-series (`max_completion_tokens`):** soporte completo para `gpt-5.4-mini`, `gpt-5*`, `o3*`, `o4*` (sin `max_tokens` ni `temperature` incompatible y con reintento automático ante `HTTP 400`).

---

## v1.5 — Motores Remotos (SQL Server, PostgreSQL/Supabase y MySQL), Consola SQL Local y Actualizador Blindado

### Novedades de v1.5 Estable
- **Soporte nativo multi-motor remoto (100% Solo Lectura):**
  - **PostgreSQL / Supabase / Neon** (`pg` con transacciones `BEGIN READ ONLY`, `statement_timeout` y filtrado automático de esquemas internos de Supabase dejando limpios tus esquemas como `public`).
  - **MySQL / MariaDB** (`mysql2` con `multipleStatements: false` y `START TRANSACTION READ ONLY`).
  - **Microsoft SQL Server** (`mssql` `v12.8.9` con `readOnlyIntent: true`).
- **Formulario de conexión simplificado e inteligente:**
  - Selector visual de los 3 motores y caja rápida de **pegado de Connection String / URI** (`postgresql://...`, `mysql://...`, `mssql://...`, `Server=...`) con detección automática de Supabase y del placeholder `[YOUR-DATABASE-PASSWORD]`.
  - Solo **4 campos esenciales** a la vista (*Servidor, Base de datos, Usuario, Contraseña*); Puerto, Esquema, Autenticación NTLM y SSL agrupados en **`▸ Opciones avanzadas`**.
- **Enfoque 100% bases de datos remotas:** se retiró **SQLite** (y `sql.js`) con migración automática limpia de configuraciones previas.
- **Validador Solo Lectura, Generador JOIN e IA multi-dialecto:** protección léxica + AST para `TransactSQL`, `PostgreSQL` y `MySQL`, manteniendo activo el **Modo Solo Copiar** para scripts de referencia `INSERT`/`UPDATE`/`DELETE`.
- **Consola SQL Local sin IA (estilo VS Code) + Switch `SQL Local` ↔ `IA`:**
  - Funciona al 100% sin API Key: ejecuta consultas `SELECT` / `WITH` de solo lectura directamente con autocompletado predictivo sobre tu esquema real (tablas, columnas tras `tabla.`, auto-`JOIN` por llaves foráneas, funciones SQL por motor y corrección rápida de typos como `SELECT * FROMT`), ghost-text con `Tab`, salto de línea con `Enter` y ejecución con `Ctrl+Enter`.
  - **Sistema local de comandos rápidos (`/`):** `/tablas`, `/buscar`, `/ver`, `/top`, `/contar`, `/join`, `/funciones`, `/limpiar` y `/ayuda` con respuesta inmediata y `0` tokens.
  - **Botón Switch `SQL Local` ↔ `IA`** directo en la barra de la consola para encender o apagar la IA en cualquier momento.
- **Diagrama ER con iconografía vectorial profesional (0 emojis):** iconos SVG nativos de tabla, llave primaria (`PK`), llave foránea (`FK`) y tipo de dato (`Num`, `Texto`, `Fecha`, `Bool`, `Otros`) preservados al exportar `.svg`, más leyenda integrada.
- **Actualizador e instalador blindados contra corrupción:**
  - Pantalla de bloqueo completa (`UpdateLockOverlay`) durante descarga, verificación e instalación: impide cambiar de pestaña, abrir modales, cerrar (`[X]`, `Alt+F4`, bandeja del sistema) o lanzar descargas simultáneas.
  - Descarga atómica en archivo temporal `.part`, verificación de tamaño exacto, encabezado ejecutable Windows (`PE/MZ`) y hash criptográfico **SHA-256** contra `SHA256SUMS.txt` oficial de cada Release (borrado automático si algo falla).
  - Cierre ordenado de pools de base de datos antes del reinicio, progreso nativo en la barra de tareas de Windows y bloqueo de **Cancelar**, **`[X]`** y apagado de Windows en el instalador NSIS (`build/installer.nsh`) mientras se escriben los archivos.

---

## v1.4 (Hardening de Seguridad y Estabilidad) — Auditoría Pre-Plugins DBA

### Seguridad, Tokens y Estabilidad de Conexiones
- **Modo "Solo Copiar" para scripts de escritura (`INSERT` / `UPDATE` / `DELETE` / `DDL`):** ahora puedes preguntarle a la IA *cómo* insertar, actualizar o eliminar registros y recibir el script adaptado a tu esquema real para **copiarlo y pegarlo en tu consola o SSMS**, mientras HelperSQL bloquea visual y técnicamente su ejecución directa (`Solo copiar · No ejecutable`).
- **Validador SQL de solo lectura reforzado (`sqlLexicalCheck.ts` + `sqlValidator.ts`):** bloquea ataques T-SQL sin punto y coma (`USE`, `DISABLE/ENABLE TRIGGER`, `DECLARE`, `SET`, `BEGIN TRANSACTION`, `WAITFOR`), lotes `GO`, funciones `OPENROWSET`/`OPENQUERY`/`load_extension`, comentarios anidados o cadenas sin cerrar, permitiendo sin falsos positivos `REPLACE(col, ...)` y paginación `OFFSET ... FETCH NEXT`.
- **Protección de Tokens, API Keys y Privacidad (`aiService.ts`):** autenticación de Gemini movida al header `x-goog-api-key` (fuera de la URL), redacción automática de secretos en mensajes de error, exigencia de `HTTPS` en Azure OpenAI, timeout de `45s`, límite de `1600` tokens de salida y priorización inteligente de columnas (`PK`/`FK`) en tablas ERP anchas.
- **Estabilidad de conexiones BD y dependencias (`0` vulnerabilidades):** actualización de `mssql` a `v12.8.9` (corrige `GHSA-2mw9-3rwf-qwcg` en `tedious`), protección contra caídas por desconexión de red/VPN en pools SQL Server con reconexión automática, validación de cabecera mágica y límite de `512 MB` en SQLite, y cierre inmediato de pools al borrar conexiones.
- **Blindaje Electron, Persistencia Atómica y CSV:** `sandbox: true` en `BrowserWindow`, `Content-Security-Policy` estricta en producción, escritura atómica de `settings.json` con respaldo ante corrupción, validación estricta de URLs `HTTPS` de GitHub en el actualizador y protección contra inyección de fórmulas en exportación CSV.

---

## v1.4 — Rediseño Visual "Graphite & Copper SQL Workbench" + Canal Beta Integrado

### Refactorización Visual + Canal de Actualizaciones Unificado
- **App unificada con interruptor de Canal Beta (`🔔 Actualizaciones y Notas Release`):** una sola aplicación en Windows (`com.helpersql.desktop`) que conserva todas tus conexiones, credenciales DPAPI y sesiones. Activa **"Recibir versiones Beta / Pruebas"** cuando quieras probar novedades o desactívalo para volver en 1 clic a la versión Estable.
- **Identidad visual clara entre Beta y Estable:** las compilaciones Beta muestran el icono de Windows con insignia **BETA** (`build/icon-beta.ico`) y el badge `BETA` en la barra superior; al actualizar o volver a una versión Estable, se quita automáticamente el logo Beta y se aplica el nuevo icono limpio **Graphite & Copper** (`build/icon.ico`).
- **Identidad visual propia (fuera del cliché de IA):** paleta **Grafito Carbono** (`#111215` / `#17191E`), acento técnico **Ámbar Cobre** (`#E59A3C`) y verde **Esmeralda** (`#10B981`) reservado para conexiones vivas y el sello `SOLO LECTURA`. Eliminados por completo los gradientes neón, burbujas de chat y destellos `<Sparkles />`.
- **Tipografía offline de ingeniería:** `IBM Plex Sans` (UI) y `JetBrains Mono` (SQL, tipos de datos y cifras `tabular-nums` sin ligaduras ambiguas) empaquetados dentro del binario.
- **Shell de escritorio nativo:** `TitleBar` con controles proporcionados estilo Windows 11, riel lateral IDE con indicador vertical en Ámbar Cobre y `SessionBar` con pestañas continuas tipo Workbench.
- **Consola SQL + Editor con numeración + Data Grid:** cuaderno estructurado (`CONSULTA` / `ANÁLISIS SQL`), margen de números de línea, keywords interactivos (`?`) en Cobre y tabla de resultados con columna `#`, filas cebra y chips `NULL`.
- **Exploradores de datos renovados:** tarjetas de tablas estilo TablePlus (`PK` Cobre / `FK` Esmeralda), Diagrama ER en lienzo punteado técnico con aristas Bézier Cobre y Recetario técnico.

---

## v1.3.10 — Bloqueo limpio del chat sin API Key de IA

### Correcciones
- **Chat deshabilitado mientras no haya API Key configurada:** bloquea la caja de escritura, el envío, el dictado por voz y las sugerencias cuando falta la API Key de IA, evitando mensajes de error innecesarios o estados inconsistentes en la sesión.
- **Acceso directo en 1 clic:** muestra un aviso claro con el botón **Configurar IA en la nube**, manteniendo habilitados el **Esquema Real**, el **Diagrama ER** y el **Recetario SQL**.

---

## v1.3.9 — Responsive total en todos los apartados y Tamaño de letra en Chat

### Novedades
- **Actualizaciones y Notas Release 100% responsive:** se eliminó el límite de ancho fijo; ahora aprovecha todo el ancho en pantallas grandes con un grid adaptable (`1 → 2 → 3` columnas) y un botón principal mucho más llamativo de **Buscar actualizaciones** (y **Actualizar y reiniciar**).
- **Configuración → Chat (Tamaño de letra):** nueva pestaña para ajustar el tamaño de letra del chat (`12px` a `20px`) con botones rápidos (*Compacta, Normal, Grande, Muy grande*), control fino y **vista previa en vivo**. Se aplica a mensajes, código SQL, tablas de resultados y caja de escritura.
- **Pase responsive global obligatorio:** **Configuración**, **Esquema Real**, **Recetario SQL** y **Plugins DBA** ahora se adaptan limpiamente desde ventanas compactas (`320px`) hasta pantalla completa (`1920px+`).

---

## v1.2.8 — Campanita de notificaciones, actualización automática opcional e inicio con Windows

### Novedades
- **Campanita de notificaciones (`🔔`) en la barra lateral:** acceso en 1 clic a **Actualizaciones y Notas Release** sin pasar por Configuración.
- **Avisos automáticos al publicarse una nueva versión:** HelperSQL revisa GitHub Releases en segundo plano cada 10 minutos, ilumina la campanita con insignia (`1`) y muestra una **notificación nativa de Windows** (al hacer clic te lleva directo a las notas y actualización).
- **Mantener actualizado automáticamente (opcional):** interruptor dentro de **Actualizaciones y Notas Release** para descargar, instalar silenciosamente y reiniciar HelperSQL solo cuando haya nueva versión.
- **Abrir al iniciar Windows (opcional):** nueva casilla en **Configuración → General** usando el inicio nativo de Windows.
- **Configuración más simple:** enfocada únicamente en **IA en la nube** y **General**.

---

## v1.2.7 — Conexión emergente por sesión y pestaña de Actualizaciones + Notas de Release

### Novedades
- **Conexión a BD emergente por sesión (fuera de Configuración):** ahora al pulsar **Conectar SQL Server** o **+ Nueva**, se abre una ventana emergente limpia con pestañas de **SQL Server**, **SQLite** y **Guardadas** para configurar tu base de datos una sola vez, probarla, guardarla y abrir la sesión al instante.
- **Configuración 100% global y más limpia:** quedó organizada en **IA en la nube**, **General** y la nueva pestaña dedicada de **Actualizaciones y Notas Release**.
- **Apartado de Notas de Release integrado:** consulta directamente desde la app el historial de novedades de cada versión publicada en GitHub junto al botón **Verificar actualizaciones** y **Actualizar y reiniciar**.

---

## v1.2.6 — Actualizaciones silenciosas con reinicio automático

### Novedades
- **Actualización sin asistente (1 clic y reinicio):** al actualizar desde la aplicación, el instalador ahora se ejecuta en modo silencioso (`--updated /S --force-run`), omitiendo los pasos de *"Siguiente → Instalar"* y reiniciando HelperSQL automáticamente al terminar.
- **Estado claro en Configuración:** el botón de actualización muestra el progreso en vivo (`Actualizar y reiniciar a vX.Y.Z`) y conserva tus sesiones, conexiones y favoritos intactos.

---

## v1.2.5 — Sesiones constantes, Diagrama ER responsive y nueva interfaz limpia

### Novedades y mejoras
- **Sesiones persistentes por base de datos o esquema:** las sesiones ahora permanecen guardadas de forma constante en la app (incluso al cerrar pestañas o reiniciar Windows). Cerrar una pestaña (`✕`) solo la oculta; solo se borra al eliminarla explícitamente desde el menú **Sesiones**.
- **Esquema Real y Diagrama ER separados por sesión:** barra global de sesiones compartida entre Chat, Esquema y Diagrama ER, con estado aislado por sesión (filtros, tablas seleccionadas, relaciones FK y zoom).
- **Diagrama ER ultra-responsive:** se adapta dinámicamente al tamaño de la ventana (`ResizeObserver`), incluye ajuste automático (**Ajustar**), arrastrar (*pan*), zoom (`Ctrl + Rueda`), conectores curvos Bézier y vista **Compacto** ideal para ventanas estrechas.
- **Chat en lenguaje natural puro:** se eliminaron todos los comandos `/` y el selector de nivel (*Principiante / Intermedio / Experto*) para una conversación directa y sin fricción.
- **Recetario SQL / T-SQL libre con ⭐ Mis favoritos:** funciona de forma independiente sin conectar una BD, permite marcar recetas favoritas con estrella y guardar consultas SQL personalizadas del chat directamente en el Recetario. Se eliminó la vista redundante de *Favoritos y Auditoría*.
- **Configuración en la barra lateral izquierda:** vista integrada y adaptable al pie de la barra izquierda, con botón **Verificar actualizaciones** y aviso verde automático cuando hay nueva versión.
- **Ventana 100% nativa de Windows:** se quitaron las opciones manuales de acomodo en esquinas para aprovechar el acomodo nativo de Windows manteniendo toda la interfaz responsive.
- **Plugins DBA:** marcados en estado **Próximamente** para futuras versiones.

---

## v1.1.4 — Multi-BD, soporte SQLite local, Recetario y actualizador desde GitHub

### Novedades
- Soporte real de lectura en memoria para archivos **SQLite** (`.db`, `.sqlite`, `.sqlite3`) y escaneo de carpetas completas.
- Múltiples conexiones simultáneas entre **SQL Server** y **SQLite**.
- Nuevo **Recetario SQL / T-SQL** buscable y clasificado por categorías con recetas más populares.
- Ventana compacta desde `320×360` y verificación/descarga de actualizaciones desde GitHub Releases.

---

## v1.0.0 — Lanzamiento inicial de HelperSQL

### Novedades
- Aplicación de escritorio nativa para Windows (instalador NSIS y ejecutable portable `.exe`) flotante sobre SSMS con atajo global `Ctrl + Shift + Espacio`.
- Conexión real a **SQL Server** (`mssql` con autenticación SQL y Windows NTLM) en **modo solo lectura estricto** con validación AST.
- Asistente con IA en la nube (**OpenAI**, **Azure OpenAI** y **Google Gemini**), explicación por palabra clave (`?`), explorador de esquema, buscador de relaciones FK, Diagrama ER exportable a SVG y credenciales cifradas con Windows DPAPI.
