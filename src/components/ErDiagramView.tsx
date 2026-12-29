import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Braces,
  Calendar,
  Download,
  Hash,
  KeyRound,
  LayoutGrid,
  Link2,
  Maximize,
  Network,
  Search,
  Table2,
  TerminalSquare,
  ToggleLeft,
  Type,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { ColumnMeta, DatabaseSchema, TableMeta } from '../types';
import { buildSelectPreviewSql } from '../utils/sqlIntelliSense';

interface ErDiagramViewProps {
  sessionId: string | null;
  sessionTitle?: string;
  schema: DatabaseSchema | null;
  schemaFilter?: string;
  onAskInChat: (prompt: string, directSql?: string) => void;
}

type ColumnIconCategory = 'pk' | 'fk' | 'number' | 'text' | 'date' | 'bool' | 'other';

function classifyColumnIcon(col: ColumnMeta): ColumnIconCategory {
  if (col.isPrimaryKey) return 'pk';
  if (col.isForeignKey) return 'fk';
  const dt = (col.dataType || '').toLowerCase();
  if (/int|serial|num|dec|float|double|real|money|bigint|smallint|tinyint/.test(dt)) return 'number';
  if (/date|time|year|interval/.test(dt)) return 'date';
  if (/bool|^bit\b/.test(dt)) return 'bool';
  if (/char|text|clob|string|enum|citext/.test(dt)) return 'text';
  return 'other';
}

/**
 * Pure vector SVG icon glyph (11x11 coordinate box) embedded directly inside #real-er-svg
 * so exported .svg diagrams preserve crisp Lucide-style iconography with zero emojis.
 */
function renderSvgColumnGlyph(category: ColumnIconCategory, x: number, y: number): React.ReactNode {
  switch (category) {
    case 'pk':
      return (
        <g transform={`translate(${x}, ${y}) scale(0.46)`} fill="none" stroke="#E59A3C" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="8" cy="15" r="4.5" />
          <path d="m11.5 11.5 8.5-8.5" />
          <path d="m17 6 2.5 2.5" />
          <path d="m14.5 8.5 2 2" />
        </g>
      );
    case 'fk':
      return (
        <g transform={`translate(${x}, ${y}) scale(0.46)`} fill="none" stroke="#34D399" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 17H7A5 5 0 0 1 7 7h2" />
          <path d="M15 7h2a5 5 0 1 1 0 10h-2" />
          <line x1="8" y1="12" x2="16" y2="12" />
        </g>
      );
    case 'number':
      return (
        <g transform={`translate(${x}, ${y}) scale(0.44)`} fill="none" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <line x1="4" y1="9" x2="20" y2="9" />
          <line x1="4" y1="15" x2="20" y2="15" />
          <line x1="10" y1="3" x2="8" y2="21" />
          <line x1="16" y1="3" x2="14" y2="21" />
        </g>
      );
    case 'date':
      return (
        <g transform={`translate(${x}, ${y}) scale(0.44)`} fill="none" stroke="#7DD3FC" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="4" width="18" height="17" rx="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
        </g>
      );
    case 'bool':
      return (
        <g transform={`translate(${x}, ${y}) scale(0.44)`} fill="none" stroke="#C4B5FD" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="2" y="6" width="20" height="12" rx="6" />
          <circle cx="8" cy="12" r="2.5" />
        </g>
      );
    case 'text':
      return (
        <g transform={`translate(${x}, ${y}) scale(0.44)`} fill="none" stroke="#9CA3AF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="4 7 4 4 20 4 20 7" />
          <line x1="9" y1="20" x2="15" y2="20" />
          <line x1="12" y1="4" x2="12" y2="20" />
        </g>
      );
    default:
      return (
        <g transform={`translate(${x}, ${y}) scale(0.44)`} fill="none" stroke="#9CA3AF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5c0 1.1.9 2 2 2h1" />
          <path d="M16 21h1a2 2 0 0 0 2-2v-5c0-1.1.9-2 2-2a2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1" />
        </g>
      );
  }
}

function renderSvgTableGlyph(x: number, y: number, selected: boolean): React.ReactNode {
  return (
    <g
      transform={`translate(${x}, ${y}) scale(0.5)`}
      fill="none"
      stroke={selected ? '#F3B462' : '#E59A3C'}
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="3" width="18" height="18" rx="2.5" />
      <line x1="3" y1="9" x2="21" y2="9" />
      <line x1="9" y1="9" x2="9" y2="21" />
    </g>
  );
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

    const boxW = isTiny ? 192 : 224;
    const maxColsShown = isTiny ? 5 : 6;
    const gapX = isTiny ? 32 : 48;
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
      <div className="flex-1 flex items-center justify-center p-6 text-xs text-ink-secondary text-center bg-canvas">
        Selecciona o crea una sesión arriba para visualizar el Diagrama ER real de esa base de datos.
      </div>
    );
  }

  const labelOf = (t: TableMeta) => (schema.engine === 'mysql' ? t.name : t.fullName);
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
    <div className="flex-1 flex flex-col min-w-0 min-h-0 p-2.5 sm:p-3 space-y-2.5 text-xs bg-canvas">
      {/* Compact Responsive Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-line-subtle shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Network className="w-4 h-4 text-copper-400 shrink-0" />
            <h2 className="font-semibold text-sm text-ink-primary truncate">
              Diagrama ER — {sessionTitle || schema.database}
            </h2>
          </div>
          <p className="text-[11px] font-mono text-ink-secondary truncate mt-0.5 tabular-nums">
            <span className="text-ink-primary">{visibleTables.length}</span>/{scopedTables.length} tablas ·{' '}
            <span className="text-ink-primary">{visibleFks.length}</span> FKs
            {schemaFilter ? ` · [${schemaFilter}]` : ''}
          </p>
        </div>

        {/* Responsive HUD Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1.5 bg-code border border-line-strong focus-within:border-copper-500 rounded-md px-2 py-1 transition-colors">
            <Search className="w-3 h-3 text-ink-muted shrink-0" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filtrar..."
              className="bg-transparent text-ink-primary placeholder-ink-muted focus:outline-none w-20 sm:w-28 text-[11px]"
            />
          </div>

          {/* Mode Toggle: Visual Map vs Compact Cards */}
          <div className="inline-flex rounded-md bg-code border border-line-subtle p-0.5">
            <button
              onClick={() => setMode('map')}
              title="Vista mapa visual ER"
              className={`px-2 py-0.5 rounded inline-flex items-center gap-1 cursor-pointer transition-colors ${
                mode === 'map'
                  ? 'bg-copper-500 text-canvas font-semibold'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              <Network className="w-3 h-3" />
              <span className="hidden sm:inline">Mapa</span>
            </button>
            <button
              onClick={() => setMode('cards')}
              title="Vista compacta ideal para ventanas estrechas"
              className={`px-2 py-0.5 rounded inline-flex items-center gap-1 cursor-pointer transition-colors ${
                mode === 'cards'
                  ? 'bg-copper-500 text-canvas font-semibold'
                  : 'text-ink-secondary hover:text-ink-primary'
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
                className="p-1.5 rounded-md bg-elevated hover:bg-hover border border-line-subtle text-ink-primary cursor-pointer transition-colors"
                title="Alejar"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => {
                  setFitMode(true);
                  setZoom(1);
                }}
                className={`px-2 py-1 rounded-md text-[11px] inline-flex items-center gap-1 cursor-pointer border transition-colors ${
                  fitMode
                    ? 'bg-copper-500/15 border-copper-500/45 text-copper-300 font-medium'
                    : 'bg-elevated hover:bg-hover border-line-subtle text-ink-primary'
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
                className="p-1.5 rounded-md bg-elevated hover:bg-hover border border-line-subtle text-ink-primary cursor-pointer transition-colors"
                title="Acercar"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={handleExportSvg}
                title="Exportar diagrama como SVG"
                className="px-2.5 py-1 rounded-md bg-copper-500 hover:bg-copper-400 text-canvas font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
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
          className={`flex-1 workbench-dot-canvas border border-line-subtle rounded-lg overflow-auto p-2 min-h-0 select-none ${
            isPanning ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          {visibleTables.length === 0 ? (
            <div className="h-full flex items-center justify-center text-ink-secondary p-4 text-center">
              No hay tablas que coincidan con &quot;{filterText}&quot;.
            </div>
          ) : (
            <svg
              id="real-er-svg"
              xmlns="http://www.w3.org/2000/svg"
              width={Math.round(layout.totalW * effectiveScale)}
              height={Math.round(layout.totalH * effectiveScale)}
              viewBox={`0 0 ${layout.totalW} ${layout.totalH}`}
              className="rounded mx-auto block"
              style={{ backgroundColor: '#0D0E11' }}
            >
              {/* Curved FK edges in Graphite & Copper */}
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
                      stroke={hi ? '#E59A3C' : '#343844'}
                      strokeWidth={hi && selectedTable ? 2.2 : 1.4}
                      strokeOpacity={hi ? 0.85 : 0.25}
                    />
                    <circle
                      cx={x2}
                      cy={y2}
                      r={hi && selectedTable ? 3.5 : 2.5}
                      fill={hi ? '#10B981' : '#343844'}
                      fillOpacity={hi ? 0.95 : 0.35}
                    />
                  </g>
                );
              })}

              {/* Table Entity Nodes with Professional Vector SVG Icons (0 emojis) */}
              {layout.ordered.map((t) => {
                const pos = layout.positions.get(t.fullName);
                if (!pos) return null;
                const isSel = selectedTable === t.fullName;
                const dim = Boolean(selectedTable && !connected.has(t.fullName));
                const title = labelOf(t);
                const maxTitleChars = Math.floor((pos.w - 36) / 6.8);
                const maxColChars = Math.floor((pos.w - 48) / 6.6);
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
                      rx={6}
                      fill="#17191E"
                      stroke={isSel ? '#E59A3C' : '#343844'}
                      strokeWidth={isSel ? 2.2 : 1.2}
                    />
                    <rect
                      x={pos.x}
                      y={pos.y}
                      width={pos.w}
                      height={26}
                      rx={6}
                      fill={isSel ? '#241F1A' : '#1E2128'}
                    />
                    <line
                      x1={pos.x}
                      y1={pos.y + 26}
                      x2={pos.x + pos.w}
                      y2={pos.y + 26}
                      stroke={isSel ? '#E59A3C' : '#262932'}
                      strokeWidth="1"
                    />
                    {renderSvgTableGlyph(pos.x + 8, pos.y + 7, isSel)}
                    <text
                      x={pos.x + 25}
                      y={pos.y + 17}
                      fontSize="11.2"
                      fontWeight="600"
                      fill="#F3F4F6"
                      fontFamily="JetBrains Mono, Consolas, monospace"
                    >
                      {title.length > maxTitleChars
                        ? `${title.slice(0, maxTitleChars - 1)}…`
                        : title}
                    </text>
                    {t.columns.slice(0, layout.maxColsShown).map((c, idx) => {
                      const cat = classifyColumnIcon(c);
                      const rowY = pos.y + 43 + idx * 17;
                      const fill = c.isPrimaryKey
                        ? '#E59A3C'
                        : c.isForeignKey
                        ? '#34D399'
                        : '#A1A7B5';
                      const badgeText = c.isPrimaryKey ? 'PK' : c.isForeignKey ? 'FK' : null;
                      return (
                        <g key={c.name}>
                          {renderSvgColumnGlyph(cat, pos.x + 8, rowY - 9)}
                          <text
                            x={pos.x + 24}
                            y={rowY}
                            fontSize="10.6"
                            fill={fill}
                            fontFamily="JetBrains Mono, Consolas, monospace"
                          >
                            {c.name.length > maxColChars
                              ? `${c.name.slice(0, maxColChars - 1)}…`
                              : c.name}
                          </text>
                          {badgeText && (
                            <g>
                              <rect
                                x={pos.x + pos.w - 26}
                                y={rowY - 9.5}
                                width={19}
                                height={12}
                                rx={3}
                                fill={c.isPrimaryKey ? '#2A2117' : '#112921'}
                                stroke={c.isPrimaryKey ? '#E59A3C' : '#34D399'}
                                strokeOpacity={0.55}
                                strokeWidth={0.8}
                              />
                              <text
                                x={pos.x + pos.w - 16.5}
                                y={rowY - 0.5}
                                textAnchor="middle"
                                fontSize="8"
                                fontWeight="700"
                                fill={c.isPrimaryKey ? '#E59A3C' : '#34D399'}
                                fontFamily="JetBrains Mono, Consolas, monospace"
                              >
                                {badgeText}
                              </text>
                            </g>
                          )}
                        </g>
                      );
                    })}
                    {t.columns.length > layout.maxColsShown && (
                      <text
                        x={pos.x + 10}
                        y={pos.y + 43 + layout.maxColsShown * 17}
                        fontSize="10"
                        fill="#6E7485"
                        fontFamily="IBM Plex Sans, Segoe UI, sans-serif"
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
          className="flex-1 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 content-start min-h-0 pr-0.5"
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
                className={`p-3 rounded-lg border transition-all cursor-pointer space-y-2 ${
                  isSel
                    ? 'bg-elevated border-copper-500'
                    : 'bg-panel border-line-subtle hover:border-line-strong'
                } ${dim ? 'opacity-40' : 'opacity-100'}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-ink-primary truncate">
                    <Table2 className="w-3.5 h-3.5 text-copper-400 shrink-0" />
                    <span className="truncate">{labelOf(t)}</span>
                  </span>
                  <span className="text-[10px] font-mono text-ink-muted shrink-0 tabular-nums">
                    {t.columns.length} cols
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {t.columns
                    .filter((c) => c.isPrimaryKey || c.isForeignKey)
                    .map((c) => (
                      <span
                        key={c.name}
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono text-[10px] ${
                          c.isPrimaryKey
                            ? 'bg-copper-500/15 text-copper-300 border border-copper-500/35'
                            : 'bg-jade-500/15 text-jade-300 border border-jade-500/35'
                        }`}
                      >
                        {c.isPrimaryKey ? (
                          <KeyRound className="w-2.5 h-2.5 shrink-0" />
                        ) : (
                          <Link2 className="w-2.5 h-2.5 shrink-0" />
                        )}
                        {c.name}
                      </span>
                    ))}
                </div>
                {(outFks.length > 0 || inFks.length > 0) && (
                  <div className="pt-1.5 border-t border-line-subtle flex flex-wrap gap-1 text-[10px]">
                    {outFks.map((fk, i) => (
                      <span
                        key={`o-${i}`}
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-code border border-line-subtle text-jade-300 font-mono"
                      >
                        <ArrowRight className="w-2.5 h-2.5" />
                        {shortNameOf(fk.toFullName)}
                      </span>
                    ))}
                    {inFks.map((fk, i) => (
                      <span
                        key={`i-${i}`}
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-code border border-line-subtle text-copper-300 font-mono"
                      >
                        <ArrowLeft className="w-2.5 h-2.5" />
                        {shortNameOf(fk.fromFullName)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Compact Inspector Footer + Vector Icon Legend */}
      <div className="px-3 py-2 rounded-lg bg-panel border border-line-subtle flex flex-wrap items-center justify-between gap-2 shrink-0">
        {selectedTable ? (
          <>
            <div className="min-w-0 flex-1">
              <div className="text-ink-secondary truncate inline-flex items-center gap-1.5 max-w-full">
                <Table2 className="w-3.5 h-3.5 text-copper-400 shrink-0" />
                <strong className="font-mono text-copper-300 truncate">
                  {shortNameOf(selectedTable)}
                </strong>
                <span className="text-ink-muted font-mono shrink-0">
                  ({selectedRelations.length} relación{selectedRelations.length === 1 ? '' : 'es'})
                </span>
              </div>
              {selectedRelations.length > 0 && (
                <div className="text-[10px] font-mono text-ink-muted truncate mt-0.5">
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
                className="px-2.5 py-1 rounded-md bg-elevated hover:bg-hover border border-line-subtle text-ink-secondary hover:text-ink-primary cursor-pointer transition-colors"
              >
                Limpiar
              </button>
              <button
                onClick={() => {
                  const found = scopedTables.find((t) => t.fullName === selectedTable);
                  onAskInChat(
                    `Explícame las relaciones de la tabla ${shortNameOf(selectedTable)} y muéstrame una consulta ejemplo`,
                    found ? buildSelectPreviewSql(found, schema.engine, 50) : undefined
                  );
                }}
                className="px-2.5 py-1 rounded-md bg-copper-500 hover:bg-copper-400 text-canvas font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <TerminalSquare className="w-3 h-3" />
                Consultar
              </button>
            </div>
          </>
        ) : (
          <div className="w-full flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-ink-muted">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1 text-copper-300">
                <KeyRound className="w-3 h-3" /> PK
              </span>
              <span className="inline-flex items-center gap-1 text-jade-300">
                <Link2 className="w-3 h-3" /> FK
              </span>
              <span className="inline-flex items-center gap-1">
                <Hash className="w-3 h-3 text-slate-400" /> Num
              </span>
              <span className="inline-flex items-center gap-1">
                <Type className="w-3 h-3 text-ink-secondary" /> Texto
              </span>
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3 h-3 text-sky-300" /> Fecha
              </span>
              <span className="hidden md:inline-flex items-center gap-1">
                <ToggleLeft className="w-3 h-3 text-violet-300" /> Bool
              </span>
              <span className="hidden lg:inline-flex items-center gap-1">
                <Braces className="w-3 h-3 text-ink-secondary" /> Otros
              </span>
            </div>
            <span className="truncate">
              Clic en tabla resalta FKs · Arrastra para mover · Ctrl+Rueda zoom
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
