import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Download,
  LayoutGrid,
  Maximize,
  MessageSquare,
  Network,
  Search,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { DatabaseSchema, TableMeta } from '../types';

interface ErDiagramViewProps {
  sessionId: string | null;
  sessionTitle?: string;
  schema: DatabaseSchema | null;
  schemaFilter?: string;
  onAskInChat: (prompt: string) => void;
}

type DiagramMode = 'map' | 'cards';

interface SessionDiagramUiState {
  filterText: string;
  selectedTable: string | null;
  zoom: number;
  fitMode: boolean;
  mode: DiagramMode;
}

const diagramUiCache = new Map<string, SessionDiagramUiState>();

export const ErDiagramView: React.FC<ErDiagramViewProps> = ({
  sessionId,
  sessionTitle,
  schema,
  schemaFilter,
  onAskInChat
}) => {
  const cached = sessionId ? diagramUiCache.get(sessionId) : undefined;
  const [filterText, setFilterText] = useState(cached?.filterText || '');
  const [selectedTable, setSelectedTable] = useState<string | null>(cached?.selectedTable || null);
  const [zoom, setZoom] = useState(cached?.zoom ?? 1);
  const [fitMode, setFitMode] = useState(cached?.fitMode ?? true);
  const [mode, setMode] = useState<DiagramMode>(cached?.mode || 'map');
  const [containerSize, setContainerSize] = useState({ width: 520, height: 420 });

  // Drag-to-pan state
  const scrollRef = useRef<HTMLDivElement>(null);
  const dragState = useRef<{ active: boolean; startX: number; startY: number; scrollLeft: number; scrollTop: number; moved: boolean }>({
    active: false,
    startX: 0,
    startY: 0,
    scrollLeft: 0,
    scrollTop: 0,
    moved: false
  });
  const [isPanning, setIsPanning] = useState(false);

  // Restore isolated state when switching sessions
  useEffect(() => {
    if (!sessionId) {
      setFilterText('');
      setSelectedTable(null);
      setZoom(1);
      setFitMode(true);
      setMode('map');
      return;
    }
    const saved = diagramUiCache.get(sessionId);
    setFilterText(saved?.filterText || '');
    setSelectedTable(saved?.selectedTable || null);
    setZoom(saved?.zoom ?? 1);
    setFitMode(saved?.fitMode ?? true);
    setMode(saved?.mode || 'map');
  }, [sessionId]);

  useEffect(() => {
    if (!sessionId) return;
    diagramUiCache.set(sessionId, { filterText, selectedTable, zoom, fitMode, mode });
  }, [sessionId, filterText, selectedTable, zoom, fitMode, mode]);

  // Live responsive container measurement via ResizeObserver
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      setContainerSize((prev) =>
        Math.abs(prev.width - rect.width) > 4 || Math.abs(prev.height - rect.height) > 4
          ? { width: Math.max(240, rect.width), height: Math.max(200, rect.height) }
          : prev
      );
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [mode, sessionId]);

  const scopedTables = useMemo<TableMeta[]>(() => {
    if (!schema) return [];
    return schemaFilter
      ? schema.tables.filter((t) => t.schema.toLowerCase() === schemaFilter.toLowerCase())
      : schema.tables;
  }, [schema, schemaFilter]);

  const visibleTables = useMemo<TableMeta[]>(() => {
    if (!schema) return [];
    const q = filterText.trim().toLowerCase();
    let list = scopedTables;
    if (q) {
      const matched = new Set(
        list
          .filter(
            (t) =>
              t.fullName.toLowerCase().includes(q) ||
              t.name.toLowerCase().includes(q) ||
              t.columns.some((c) => c.name.toLowerCase().includes(q))
          )
          .map((t) => t.fullName)
      );
      // Include 1-hop FK neighbors so relationships stay visible
      for (const fk of schema.foreignKeys) {
        if (matched.has(fk.fromFullName)) matched.add(fk.toFullName);
        if (matched.has(fk.toFullName)) matched.add(fk.fromFullName);
      }
      list = list.filter((t) => matched.has(t.fullName));
    }
    return list.slice(0, 32);
  }, [schema, scopedTables, filterText]);

  const visibleSet = useMemo(() => new Set(visibleTables.map((t) => t.fullName)), [visibleTables]);

  const visibleFks = useMemo(() => {
    if (!schema) return [];
    return schema.foreignKeys.filter(
      (fk) => visibleSet.has(fk.fromFullName) && visibleSet.has(fk.toFullName)
    );
  }, [schema, visibleSet]);

  // Responsive SVG layout tuned to container width
  const layout = useMemo(() => {
    const isTiny = containerSize.width < 410;
    const isMedium = containerSize.width >= 410 && containerSize.width < 720;
    const maxCols = isTiny ? 2 : isMedium ? 3 : 4;
    const colCount = Math.min(
      maxCols,
      Math.max(1, visibleTables.length <= 2 ? visibleTables.length : Math.ceil(Math.sqrt(visibleTables.length)))
    );

    const boxW = isTiny ? 180 : 205;
    const maxColsShown = isTiny ? 5 : 6;
    const gapX = isTiny ? 34 : 52;
    const gapY = isTiny ? 28 : 38;
    const pad = 18;

    const positions = new Map<string, { x: number; y: number; w: number; h: number }>();
    const rowHeights: number[] = [];

    // Order tables with most FK connections first for cleaner central connectivity
    const degree = new Map<string, number>();
    for (const fk of visibleFks) {
      degree.set(fk.fromFullName, (degree.get(fk.fromFullName) || 0) + 1);
      degree.set(fk.toFullName, (degree.get(fk.toFullName) || 0) + 1);
    }
    const ordered = [...visibleTables].sort(
      (a, b) => (degree.get(b.fullName) || 0) - (degree.get(a.fullName) || 0)
    );

    ordered.forEach((t, idx) => {
      const row = Math.floor(idx / colCount);
      const shownCols = Math.min(maxColsShown, t.columns.length);
      const h = 34 + shownCols * 17 + (t.columns.length > maxColsShown ? 17 : 8);
      rowHeights[row] = Math.max(rowHeights[row] || 0, h);
    });

    ordered.forEach((t, idx) => {
      const col = idx % colCount;
      const row = Math.floor(idx / colCount);
      let y = pad;
      for (let r = 0; r < row; r++) y += rowHeights[r] + gapY;
      const x = pad + col * (boxW + gapX);
      const shownCols = Math.min(maxColsShown, t.columns.length);
      const h = 34 + shownCols * 17 + (t.columns.length > maxColsShown ? 17 : 8);
      positions.set(t.fullName, { x, y, w: boxW, h });
    });

    const totalW = pad * 2 + colCount * boxW + Math.max(0, colCount - 1) * gapX;
    const totalH =
      pad * 2 +
      rowHeights.reduce((a, b) => a + b, 0) +
      Math.max(0, rowHeights.length - 1) * gapY;

    return {
      ordered,
      positions,
      maxColsShown,
      totalW: Math.max(320, totalW),
      totalH: Math.max(240, totalH)
    };
  }, [visibleTables, visibleFks, containerSize.width]);

  if (!schema || !sessionId) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 text-xs text-slate-400 text-center">
        Selecciona o crea una sesión arriba para visualizar el Diagrama ER real de esa base de datos.
      </div>
    );
  }

  const labelOf = (t: TableMeta) => (schema.engine === 'sqlite' ? t.name : t.fullName);
  const shortNameOf = (fullName: string) => {
    const found = scopedTables.find((t) => t.fullName === fullName);
    return found ? labelOf(found) : fullName;
  };

  // Compute responsive render scale
  const autoScale = Math.min(
    1.15,
    Math.max(0.32, (containerSize.width - 16) / layout.totalW)
  );
  const effectiveScale = fitMode ? autoScale : zoom;

  const connected = new Set<string>();
  const selectedRelations: Array<{ dir: 'out' | 'in'; other: string; fromCol: string; toCol: string }> = [];
  if (selectedTable) {
    connected.add(selectedTable);
    visibleFks.forEach((fk) => {
      if (fk.fromFullName === selectedTable) {
        connected.add(fk.toFullName);
        selectedRelations.push({
          dir: 'out',
          other: fk.toFullName,
          fromCol: fk.fromColumn,
          toCol: fk.toColumn
        });
      }
      if (fk.toFullName === selectedTable) {
        connected.add(fk.fromFullName);
        selectedRelations.push({
          dir: 'in',
          other: fk.fromFullName,
          fromCol: fk.fromColumn,
          toCol: fk.toColumn
        });
      }
    });
  }

  const handleExportSvg = async () => {
    const el = document.getElementById('real-er-svg');
    if (!el) return;
    await window.helperSql.saveFile(
      `${sessionTitle || schema.database}_diagrama_ER.svg`,
      el.outerHTML,
      'Imagen vectorial SVG',
      'svg'
    );
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !scrollRef.current) return;
    dragState.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: scrollRef.current.scrollLeft,
      scrollTop: scrollRef.current.scrollTop,
      moved: false
    };
    setIsPanning(true);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragState.current.active || !scrollRef.current) return;
    const dx = e.clientX - dragState.current.startX;
    const dy = e.clientY - dragState.current.startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      dragState.current.moved = true;
    }
    scrollRef.current.scrollLeft = dragState.current.scrollLeft - dx;
    scrollRef.current.scrollTop = dragState.current.scrollTop - dy;
  };

  const stopPan = () => {
    dragState.current.active = false;
    setIsPanning(false);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    const base = effectiveScale;
    const next = Math.max(0.3, Math.min(2, +(base + (e.deltaY < 0 ? 0.12 : -0.12)).toFixed(2)));
    setFitMode(false);
    setZoom(next);
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 p-2 sm:p-3 space-y-2 text-xs bg-slate-950">
      {/* Compact Responsive Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800 shrink-0">
        <div className="min-w-0">
          <h2 className="font-semibold text-sm text-slate-100 truncate">
            Diagrama ER — {sessionTitle || schema.database}
          </h2>
          <p className="text-[11px] text-slate-400 truncate">
            {visibleTables.length} de {scopedTables.length} tablas · {visibleFks.length} FKs
            {schemaFilter ? ` · [${schemaFilter}]` : ''}
          </p>
        </div>

        {/* Responsive Controls Row */}
        <div className="flex flex-wrap items-center gap-1">
          <div className="flex items-center gap-1 bg-slate-900 border border-slate-700 focus-within:border-sky-500 rounded px-2 py-1">
            <Search className="w-3 h-3 text-slate-400 shrink-0" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filtrar..."
              className="bg-transparent text-slate-100 placeholder-slate-500 focus:outline-none w-20 sm:w-28 text-[11px]"
            />
          </div>

          {/* Mode Toggle: Visual Map vs Compact Cards */}
          <div className="inline-flex rounded bg-slate-900 border border-slate-700 p-0.5">
            <button
              onClick={() => setMode('map')}
              title="Vista mapa visual ER"
              className={`px-1.5 py-0.5 rounded inline-flex items-center gap-1 cursor-pointer ${
                mode === 'map' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Network className="w-3 h-3" />
              <span className="hidden sm:inline">Mapa</span>
            </button>
            <button
              onClick={() => setMode('cards')}
              title="Vista compacta ideal para ventanas estrechas"
              className={`px-1.5 py-0.5 rounded inline-flex items-center gap-1 cursor-pointer ${
                mode === 'cards' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <LayoutGrid className="w-3 h-3" />
              <span className="hidden sm:inline">Compacto</span>
            </button>
          </div>

          {mode === 'map' && (
            <>
              <button
                onClick={() => {
                  setFitMode(false);
                  setZoom(Math.max(0.3, +(effectiveScale - 0.15).toFixed(2)));
                }}
                className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                title="Alejar"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => {
                  setFitMode(true);
                  setZoom(1);
                }}
                className={`px-1.5 py-1 rounded text-[11px] inline-flex items-center gap-1 cursor-pointer ${
                  fitMode
                    ? 'bg-sky-600/25 border border-sky-500/50 text-sky-200'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                }`}
                title="Ajustar diagrama al ancho de ventana"
              >
                <Maximize className="w-3 h-3" />
                <span className="hidden md:inline">Ajustar</span>
              </button>
              <button
                onClick={() => {
                  setFitMode(false);
                  setZoom(Math.min(2, +(effectiveScale + 0.15).toFixed(2)));
                }}
                className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                title="Acercar"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={handleExportSvg}
                title="Exportar diagrama como SVG"
                className="px-2 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">SVG</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Responsive Body */}
      {mode === 'map' ? (
        <div
          ref={scrollRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={stopPan}
          onMouseLeave={stopPan}
          onWheel={handleWheel}
          className={`flex-1 bg-slate-900/50 border border-slate-800 rounded-lg overflow-auto p-1.5 min-h-0 select-none ${
            isPanning ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          {visibleTables.length === 0 ? (
            <div className="h-full flex items-center justify-center text-slate-400 p-4 text-center">
              No hay tablas que coincidan con &quot;{filterText}&quot;.
            </div>
          ) : (
            <svg
              id="real-er-svg"
              xmlns="http://www.w3.org/2000/svg"
              width={Math.round(layout.totalW * effectiveScale)}
              height={Math.round(layout.totalH * effectiveScale)}
              viewBox={`0 0 ${layout.totalW} ${layout.totalH}`}
              className="bg-slate-950 rounded mx-auto block"
            >
              {/* Curved FK edges between table box edges */}
              {visibleFks.map((fk, fkIdx) => {
                const p1 = layout.positions.get(fk.fromFullName);
                const p2 = layout.positions.get(fk.toFullName);
                if (!p1 || !p2) return null;

                const sameRow = Math.abs(p1.y - p2.y) < 30;
                let x1 = p1.x + p1.w / 2;
                let y1 = p1.y + p1.h / 2;
                let x2 = p2.x + p2.w / 2;
                let y2 = p2.y + p2.h / 2;

                if (p1.x + p1.w < p2.x) {
                  x1 = p1.x + p1.w;
                  x2 = p2.x;
                } else if (p2.x + p2.w < p1.x) {
                  x1 = p1.x;
                  x2 = p2.x + p2.w;
                } else if (p1.y + p1.h < p2.y) {
                  y1 = p1.y + p1.h;
                  y2 = p2.y;
                } else if (p2.y + p2.h < p1.y) {
                  y1 = p1.y;
                  y2 = p2.y + p2.h;
                }

                const dx = Math.abs(x2 - x1);
                const dy = Math.abs(y2 - y1);
                const offset = ((fkIdx % 3) - 1) * 10;
                const c1x = sameRow ? x1 + (x2 > x1 ? dx * 0.4 : -dx * 0.4) : x1 + offset;
                const c1y = sameRow ? y1 - 24 + offset : y1 + (y2 > y1 ? dy * 0.45 : -dy * 0.45);
                const c2x = sameRow ? x2 - (x2 > x1 ? dx * 0.4 : -dx * 0.4) : x2 + offset;
                const c2y = sameRow ? y2 - 24 + offset : y2 - (y2 > y1 ? dy * 0.45 : -dy * 0.45);
                const d = `M ${x1} ${y1} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${x2} ${y2}`;

                const hi =
                  !selectedTable ||
                  fk.fromFullName === selectedTable ||
                  fk.toFullName === selectedTable;

                return (
                  <g key={`${fk.name}-${fk.fromColumn}-${fkIdx}`}>
                    <path
                      d={d}
                      fill="none"
                      stroke={hi ? '#38bdf8' : '#334155'}
                      strokeWidth={hi && selectedTable ? 2.4 : 1.4}
                      strokeOpacity={hi ? 0.85 : 0.22}
                    />
                    <circle
                      cx={x2}
                      cy={y2}
                      r={hi && selectedTable ? 3.5 : 2.5}
                      fill={hi ? '#fbbf24' : '#334155'}
                      fillOpacity={hi ? 0.9 : 0.3}
                    />
                  </g>
                );
              })}

              {/* Table boxes */}
              {layout.ordered.map((t) => {
                const pos = layout.positions.get(t.fullName);
                if (!pos) return null;
                const isSel = selectedTable === t.fullName;
                const dim = Boolean(selectedTable && !connected.has(t.fullName));
                const title = labelOf(t);
                const maxChars = Math.floor((pos.w - 20) / 7);
                return (
                  <g
                    key={t.fullName}
                    onClick={() => {
                      if (dragState.current.moved) return;
                      setSelectedTable((cur) => (cur === t.fullName ? null : t.fullName));
                    }}
                    style={{ cursor: 'pointer', opacity: dim ? 0.28 : 1 }}
                  >
                    <rect
                      x={pos.x}
                      y={pos.y}
                      width={pos.w}
                      height={pos.h}
                      rx={8}
                      fill="#0f172a"
                      stroke={isSel ? '#38bdf8' : '#334155'}
                      strokeWidth={isSel ? 2.4 : 1.2}
                    />
                    <rect x={pos.x} y={pos.y} width={pos.w} height={26} rx={8} fill="#1e293b" />
                    <text
                      x={pos.x + 9}
                      y={pos.y + 17}
                      fontSize="11.5"
                      fontWeight="700"
                      fill="#f8fafc"
                      fontFamily="Segoe UI, sans-serif"
                    >
                      {title.length > maxChars ? `${title.slice(0, maxChars - 1)}…` : title}
                    </text>
                    {t.columns.slice(0, layout.maxColsShown).map((c, idx) => {
                      const prefix = c.isPrimaryKey ? 'PK ' : c.isForeignKey ? 'FK ' : '· ';
                      const fill = c.isPrimaryKey
                        ? '#38bdf8'
                        : c.isForeignKey
                        ? '#fbbf24'
                        : '#94a3b8';
                      const colLabel = `${prefix}${c.name}`;
                      return (
                        <text
                          key={c.name}
                          x={pos.x + 9}
                          y={pos.y + 43 + idx * 17}
                          fontSize="11"
                          fill={fill}
                          fontFamily="Consolas, monospace"
                        >
                          {colLabel.length > maxChars
                            ? `${colLabel.slice(0, maxChars - 1)}…`
                            : colLabel}
                        </text>
                      );
                    })}
                    {t.columns.length > layout.maxColsShown && (
                      <text
                        x={pos.x + 9}
                        y={pos.y + 43 + layout.maxColsShown * 17}
                        fontSize="10.5"
                        fill="#64748b"
                        fontFamily="Segoe UI, sans-serif"
                      >
                        +{t.columns.length - layout.maxColsShown} columnas más
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          )}
        </div>
      ) : (
        /* Ultra-Compact Responsive Card Mode (ideal for 320px corner windows) */
        <div
          ref={scrollRef}
          className="flex-1 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 content-start min-h-0 pr-0.5"
        >
          {layout.ordered.map((t) => {
            const isSel = selectedTable === t.fullName;
            const dim = Boolean(selectedTable && !connected.has(t.fullName));
            const outFks = visibleFks.filter((fk) => fk.fromFullName === t.fullName);
            const inFks = visibleFks.filter((fk) => fk.toFullName === t.fullName);
            return (
              <div
                key={t.fullName}
                onClick={() =>
                  setSelectedTable((cur) => (cur === t.fullName ? null : t.fullName))
                }
                className={`p-2.5 rounded-xl border transition-all cursor-pointer space-y-1.5 ${
                  isSel
                    ? 'bg-sky-950/40 border-sky-400'
                    : 'bg-slate-900 border-slate-800 hover:border-slate-600'
                } ${dim ? 'opacity-40' : 'opacity-100'}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-sky-300 truncate">
                    {labelOf(t)}
                  </span>
                  <span className="text-[10px] text-slate-400 shrink-0">
                    {t.columns.length} cols
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {t.columns
                    .filter((c) => c.isPrimaryKey || c.isForeignKey)
                    .map((c) => (
                      <span
                        key={c.name}
                        className={`px-1.5 py-0.5 rounded font-mono text-[10px] ${
                          c.isPrimaryKey
                            ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                            : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                        }`}
                      >
                        {c.isPrimaryKey ? 'PK' : 'FK'} {c.name}
                      </span>
                    ))}
                </div>
                {(outFks.length > 0 || inFks.length > 0) && (
                  <div className="pt-1 border-t border-slate-800/80 flex flex-wrap gap-1 text-[10px]">
                    {outFks.map((fk, i) => (
                      <span
                        key={`o-${i}`}
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-950 text-amber-300 font-mono"
                      >
                        <ArrowRight className="w-2.5 h-2.5" />
                        {shortNameOf(fk.toFullName)}
                      </span>
                    ))}
                    {inFks.map((fk, i) => (
                      <span
                        key={`i-${i}`}
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-950 text-sky-300 font-mono"
                      >
                        ← {shortNameOf(fk.fromFullName)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Compact Inspector Footer */}
      <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
        {selectedTable ? (
          <>
            <div className="min-w-0 flex-1">
              <div className="text-slate-300 truncate">
                Tabla:{' '}
                <strong className="font-mono text-sky-300">{shortNameOf(selectedTable)}</strong>
                <span className="text-slate-500 ml-1.5">
                  ({selectedRelations.length} relación{selectedRelations.length === 1 ? '' : 'es'})
                </span>
              </div>
              {selectedRelations.length > 0 && (
                <div className="text-[10px] text-slate-400 truncate mt-0.5">
                  {selectedRelations
                    .slice(0, 4)
                    .map((r) => `${r.dir === 'out' ? '→' : '←'} ${shortNameOf(r.other)}`)
                    .join('  ·  ')}
                </div>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => setSelectedTable(null)}
                className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              >
                Limpiar
              </button>
              <button
                onClick={() =>
                  onAskInChat(
                    `Explícame las relaciones de la tabla ${shortNameOf(selectedTable)} y muéstrame una consulta ejemplo`
                  )
                }
                className="px-2 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <MessageSquare className="w-3 h-3" />
                Consultar
              </button>
            </div>
          </>
        ) : (
          <span className="text-[11px] text-slate-400">
            Toca una tabla para resaltar sus FKs · Arrastra para mover · Ctrl+Rueda para zoom.
          </span>
        )}
      </div>
    </div>
  );
};
