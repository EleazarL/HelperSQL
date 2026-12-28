## Resumen del cambio

<!-- Describe brevemente qué se modificó en esta rama y qué fase cubre -->

## Tipo de cambio

- [ ] `style` / `refactor` — Cambio visual puro (tokens, tipografía, layout, componentes UI)
- [ ] `ci` / `docs` — Workflow de vista previa, documentación o capturas README
- [ ] `fix` — Corrección visual o de accesibilidad

## Contrato de Alcance (100% Visual)

- [ ] **0 cambios en lógica de negocio** (`sqlValidator`, `dbService`, `sqliteService`, `aiService`, `storeService`, `updateService`, `preload`)
- [ ] **Modo Solo Lectura estricto intacto** (`npm test` en verde)
- [ ] **Sin publicación accidental** de GitHub Release desde rama de diseño

## Matriz Responsive y Calidad Visual

- [ ] Ventana flotante mini (`320×360` — sin desbordes horizontales)
- [ ] Ventana mediana (`768px` — grids fluidos de 1–2 columnas)
- [ ] Monitor completo (`1440px` / `1920px` — aprovechamiento completo del ancho)
- [ ] Contraste de lectura WCAG AA y tipografía legible (`IBM Plex Sans` + `JetBrains Mono`)

## Verificación técnica

- [ ] `npm run typecheck`
- [ ] `npm test`
- [ ] `npm run build`
