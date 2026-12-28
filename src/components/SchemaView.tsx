import React, { useMemo, useState } from 'react';
import { GitBranch, RefreshCw, Search } from 'lucide-react';
import { DatabaseSchema, RelationPathResult } from '../types';

interface SchemaViewProps {
  connectionId: string | null;
  schema: DatabaseSchema | null;
  schemaFilter?: string;
  onReloadSchema: () => void;
  onSendCommandToChat: (cmd: string) => void;
}

export const SchemaView: React.FC<SchemaViewProps> = ({
  connectionId,
  schema,
  schemaFilter,
  onReloadSchema,
  onSendCommandToChat
}) => {
  const [search, setSearch] = useState('');
  const [tableA, setTableA] = useState('');
  const [tableB, setTableB] = useState('');
  const [relResult, setRelResult] = useState<RelationPathResult | null>(null);

  const scopedTables = useMemo(() => {
    if (!schema) return [];
    if (!schemaFilter) return schema.tables;
    return schema.tables.filter((t) => t.schema.toLowerCase() === schemaFilter.toLowerCase());
  }, [schema, schemaFilter]);

  const filteredTables = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return scopedTables;
    return scopedTables.filter(
      (t) =>
        t.fullName.toLowerCase().includes(q) ||
        t.columns.some((c) => c.name.toLowerCase().includes(q))
    );
  }, [scopedTables, search]);

  if (!schema || !connectionId) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 text-xs text-slate-400 text-center">
        Abre o conecta un chat con SQL Server o SQLite para explorar su esquema real.
      </div>
    );
  }

  const handleCheckRelation = async () => {
    const a = tableA || scopedTables[0]?.fullName;
    const b = tableB || scopedTables[1]?.fullName || a;
    if (!a || !b) return;
    const res = await window.helperSql.findRelations(connectionId, a, b);
    setRelResult(res);
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-y-auto p-3 space-y-3 text-xs bg-slate-950">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
        <div>
          <h2 className="font-semibold text-sm text-slate-100">
            Esquema real — {schema.database} ({schema.tables.length} tablas)
          </h2>
          <p className="text-slate-400">
            {schema.foreignKeys.length} llaves foráneas · {schema.routines.length} vistas/procedimientos
          </p>
        </div>
        <button
          onClick={onReloadSchema}
          className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Recargar
        </button>
      </div>

      {/* Relation Checker */}
      <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 space-y-2">
        <div className="font-semibold text-slate-200 flex items-center gap-1.5">
          <GitBranch className="w-3.5 h-3.5 text-sky-400" />
          ¿Se relacionan estas dos tablas?
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={tableA || schema.tables[0]?.fullName || ''}
            onChange={(e) => setTableA(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-200 max-w-[200px]"
          >
            {schema.tables.map((t) => (
              <option key={t.fullName} value={t.fullName}>
                {t.fullName}
              </option>
            ))}
          </select>
          <span className="text-slate-500">↔</span>
          <select
            value={tableB || schema.tables[1]?.fullName || schema.tables[0]?.fullName || ''}
            onChange={(e) => setTableB(e.target.value)}
            className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-200 max-w-[200px]"
          >
            {schema.tables.map((t) => (
              <option key={t.fullName} value={t.fullName}>
                {t.fullName}
              </option>
            ))}
          </select>
          <button
            onClick={handleCheckRelation}
            className="px-3 py-1 rounded-md bg-sky-600 hover:bg-sky-500 text-white font-medium cursor-pointer"
          >
            Buscar camino FK
          </button>
        </div>

        {relResult && (
          <div className="pt-2 border-t border-slate-800 space-y-2">
            {!relResult.found ? (
              <div className="text-rose-400">No existe relación por llave foránea entre estas dos tablas.</div>
            ) : relResult.same ? (
              <div className="text-slate-400">Elige dos tablas diferentes.</div>
            ) : (
              <>
                <div className="text-emerald-400 font-medium">
                  ✓ Relación encontrada ({relResult.edges.length} salto{relResult.edges.length > 1 ? 's' : ''}):{' '}
                  {relResult.path.join(' → ')}
                </div>
                {relResult.joinSql && (
                  <pre className="p-2 rounded bg-slate-950 border border-slate-800 font-mono text-slate-200 overflow-x-auto">
                    {relResult.joinSql}
                  </pre>
                )}
                <button
                  onClick={() =>
                    onSendCommandToChat(`/relaciones ${relResult.path[0]} ${relResult.path[relResult.path.length - 1]}`)
                  }
                  className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white font-medium cursor-pointer"
                >
                  Llevar este JOIN al chat
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Search Tables / Columns */}
      <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5">
        <Search className="w-3.5 h-3.5 text-slate-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filtrar por nombre de tabla o columna..."
          className="flex-1 bg-transparent text-slate-100 placeholder-slate-500 focus:outline-none"
        />
      </div>

      {/* Table Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {filteredTables.slice(0, 60).map((t) => (
          <div key={t.fullName} className="p-3 rounded-lg bg-slate-900 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-semibold text-sky-300 truncate">{t.fullName}</span>
              <span className="text-slate-400 shrink-0">
                {t.rowCount.toLocaleString()} filas · {t.sizeMB} MB
              </span>
            </div>
            {t.description && <p className="text-slate-400">{t.description}</p>}
            <div className="max-h-40 overflow-y-auto space-y-0.5 pr-1">
              {t.columns.map((c) => (
                <div
                  key={c.name}
                  className="flex items-center justify-between gap-2 py-0.5 border-t border-slate-800/70"
                >
                  <span className="font-mono text-slate-200 truncate">
                    {c.name}{' '}
                    {c.isPrimaryKey && <strong className="text-sky-400">PK</strong>}{' '}
                    {c.isForeignKey && <strong className="text-amber-400">FK</strong>}
                  </span>
                  <span className="font-mono text-slate-500 shrink-0">{c.dataType}</span>
                </div>
              ))}
            </div>
            <button
              onClick={() => onSendCommandToChat(`/esquema ${t.fullName}`)}
              className="w-full py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            >
              Ver en chat
            </button>
          </div>
        ))}
      </div>
      {filteredTables.length > 60 && (
        <p className="text-slate-500 text-center">
          Mostrando 60 de {filteredTables.length} tablas. Usa el buscador arriba para filtrar.
        </p>
      )}
    </div>
  );
};
