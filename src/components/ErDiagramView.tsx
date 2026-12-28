import React, { useMemo, useState } from 'react';
import { Download, Search, ZoomIn, ZoomOut } from 'lucide-react';
import { DatabaseSchema, TableMeta } from '../types';

interface ErDiagramViewProps {
  schema: DatabaseSchema | null;
  schemaFilter?: string;
  onSendCommandToChat: (cmd: string) => void;
}

export const ErDiagramView: React.FC<ErDiagramViewProps> = ({
  schema,
  schemaFilter,
  onSendCommandToChat
}) => {
  const [filterText, setFilterText] = useState('');
  const [selectedTable, setSelectedTable] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

  const visibleTables = useMemo<TableMeta[]>(() => {
    if (!schema) return [];
    const q = filterText.trim().toLowerCase();
    let list = schemaFilter
      ? schema.tables.filter((t) => t.schema.toLowerCase() === schemaFilter.toLowerCase())
      : schema.tables;
    if (q) {
      const matched = new Set(
        list.filter((t) => t.fullName.toLowerCase().includes(q)).map((t) => t.fullName)
      );
      // Include 1-hop FK neighbors so relationships stay visible
      for (const fk of schema.foreignKeys) {
        if (matched.has(fk.fromFullName)) matched.add(fk.toFullName);
        if (matched.has(fk.toFullName)) matched.add(fk.fromFullName);
      }
      list = list.filter((t) => matched.has(t.fullName));
    }
    return list.slice(0, 24);
  }, [schema, filterText]);

  const layout = useMemo(() => {
    const colCount = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(visibleTables.length))));
    const boxW = 210;
    const gapX = 48;
    const gapY = 38;
    const pad = 24;

    const positions = new Map<string, { x: number; y: number; w: number; h: number }>();
    const rowHeights: number[] = [];

    visibleTables.forEach((t, idx) => {
      const row = Math.floor(idx / colCount);
      const shownCols = Math.min(6, t.columns.length);
      const h = 36 + shownCols * 18 + (t.columns.length > 6 ? 18 : 8);
      rowHeights[row] = Math.max(rowHeights[row] || 0, h);
    });

    visibleTables.forEach((t, idx) => {
      const col = idx % colCount;
      const row = Math.floor(idx / colCount);
      let y = pad;
      for (let r = 0; r < row; r++) y += rowHeights[r] + gapY;
      const x = pad + col * (boxW + gapX);
      const shownCols = Math.min(6, t.columns.length);
      const h = 36 + shownCols * 18 + (t.columns.length > 6 ? 18 : 8);
      positions.set(t.fullName, { x, y, w: boxW, h });
    });

    const totalW = pad * 2 + colCount * boxW + Math.max(0, colCount - 1) * gapX;
    const totalH =
      pad * 2 + rowHeights.reduce((a, b) => a + b, 0) + Math.max(0, rowHeights.length - 1) * gapY;

    return { positions, totalW: Math.max(500, totalW), totalH: Math.max(320, totalH) };
  }, [visibleTables]);

  if (!schema) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 text-xs text-slate-400">
        Conéctate a SQL Server en Ajustes para generar el diagrama ER real de tu base de datos.
      </div>
    );
  }

  const visibleSet = new Set(visibleTables.map((t) => t.fullName));
  const visibleFks = schema.foreignKeys.filter(
    (fk) => visibleSet.has(fk.fromFullName) && visibleSet.has(fk.toFullName)
  );

  const connected = new Set<string>();
  if (selectedTable) {
    connected.add(selectedTable);
    visibleFks.forEach((fk) => {
      if (fk.fromFullName === selectedTable) connected.add(fk.toFullName);
      if (fk.toFullName === selectedTable) connected.add(fk.fromFullName);
    });
  }

  const handleExportSvg = async () => {
    const el = document.getElementById('real-er-svg');
    if (!el) return;
    await window.helperSql.saveFile(
      `${schema.database}_diagrama_ER.svg`,
      el.outerHTML,
      'Imagen vectorial SVG',
      'svg'
    );
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 p-3 space-y-2.5 text-xs bg-slate-950">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800 shrink-0">
        <div>
          <h2 className="font-semibold text-sm text-slate-100">Diagrama ER — {schema.database}</h2>
          <p className="text-slate-400">
            Mostrando {visibleTables.length} de {schema.tables.length} tablas · {visibleFks.length} FKs
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded px-2 py-1">
            <Search className="w-3.5 h-3.5 text-slate-400" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filtrar tablas..."
              className="bg-transparent text-slate-100 placeholder-slate-500 focus:outline-none w-28"
            />
          </div>
          <button
            onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.15).toFixed(2)))}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            title="Alejar"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setZoom((z) => Math.min(1.6, +(z + 0.15).toFixed(2)))}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            title="Acercar"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={handleExportSvg}
            className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar SVG
          </button>
        </div>
      </div>

      <div className="flex-1 bg-slate-900/50 border border-slate-800 rounded-lg overflow-auto p-2 min-h-0">
        <svg
          id="real-er-svg"
          xmlns="http://www.w3.org/2000/svg"
          width={Math.round(layout.totalW * zoom)}
          height={Math.round(layout.totalH * zoom)}
          viewBox={`0 0 ${layout.totalW} ${layout.totalH}`}
          className="bg-slate-950 rounded"
        >
          {/* FK edges */}
          {visibleFks.map((fk) => {
            const p1 = layout.positions.get(fk.fromFullName);
            const p2 = layout.positions.get(fk.toFullName);
            if (!p1 || !p2) return null;
            const x1 = p1.x + p1.w / 2;
            const y1 = p1.y + p1.h / 2;
            const x2 = p2.x + p2.w / 2;
            const y2 = p2.y + p2.h / 2;
            const hi = !selectedTable || fk.fromFullName === selectedTable || fk.toFullName === selectedTable;
            return (
              <line
                key={`${fk.name}-${fk.fromColumn}`}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={hi ? '#38bdf8' : '#334155'}
                strokeWidth={hi && selectedTable ? 2.4 : 1.4}
                strokeOpacity={hi ? 0.85 : 0.25}
              />
            );
          })}

          {/* Table boxes */}
          {visibleTables.map((t) => {
            const pos = layout.positions.get(t.fullName);
            if (!pos) return null;
            const isSel = selectedTable === t.fullName;
            const dim = Boolean(selectedTable && !connected.has(t.fullName));
            return (
              <g
                key={t.fullName}
                onClick={() => setSelectedTable((cur) => (cur === t.fullName ? null : t.fullName))}
                style={{ cursor: 'pointer', opacity: dim ? 0.3 : 1 }}
              >
                <rect
                  x={pos.x}
                  y={pos.y}
                  width={pos.w}
                  height={pos.h}
                  rx={8}
                  fill="#0f172a"
                  stroke={isSel ? '#38bdf8' : '#334155'}
                  strokeWidth={isSel ? 2.2 : 1.2}
                />
                <rect x={pos.x} y={pos.y} width={pos.w} height={28} rx={8} fill="#1e293b" />
                <text
                  x={pos.x + 10}
                  y={pos.y + 18}
                  fontSize="12"
                  fontWeight="700"
                  fill="#f8fafc"
                  fontFamily="Segoe UI, sans-serif"
                >
                  {t.fullName.length > 26 ? `${t.fullName.slice(0, 25)}…` : t.fullName}
                </text>
                {t.columns.slice(0, 6).map((c, idx) => {
                  const prefix = c.isPrimaryKey ? 'PK ' : c.isForeignKey ? 'FK ' : '· ';
                  const fill = c.isPrimaryKey ? '#38bdf8' : c.isForeignKey ? '#fbbf24' : '#94a3b8';
                  const label = `${prefix}${c.name}`;
                  return (
                    <text
                      key={c.name}
                      x={pos.x + 10}
                      y={pos.y + 46 + idx * 18}
                      fontSize="11.5"
                      fill={fill}
                      fontFamily="Consolas, monospace"
                    >
                      {label.length > 26 ? `${label.slice(0, 25)}…` : label}
                    </text>
                  );
                })}
                {t.columns.length > 6 && (
                  <text
                    x={pos.x + 10}
                    y={pos.y + 46 + 6 * 18}
                    fontSize="11"
                    fill="#64748b"
                    fontFamily="Segoe UI, sans-serif"
                  >
                    +{t.columns.length - 6} columnas más...
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Inspector Footer */}
      <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
        {selectedTable ? (
          <>
            <span className="text-slate-300">
              Seleccionada: <strong className="font-mono text-sky-300">{selectedTable}</strong>
            </span>
            <div className="flex gap-2">
              <button
                onClick={() => setSelectedTable(null)}
                className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              >
                Limpiar selección
              </button>
              <button
                onClick={() => onSendCommandToChat(`/esquema ${selectedTable}`)}
                className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white font-medium cursor-pointer"
              >
                Ver /esquema en chat
              </button>
            </div>
          </>
        ) : (
          <span className="text-slate-400">
            Haz clic en cualquier tabla del diagrama para resaltar sus relaciones FK o filtra por nombre arriba.
          </span>
        )}
      </div>
    </div>
  );
};
