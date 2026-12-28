import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, GitBranch, MessageSquare, RefreshCw, Search } from 'lucide-react';
import { DatabaseSchema, RelationPathResult } from '../types';

interface SchemaViewProps {
  sessionId: string | null;
  sessionTitle?: string;
  connectionId: string | null;
  schema: DatabaseSchema | null;
  schemaFilter?: string;
  onReloadSchema: () => void;
  onAskInChat: (prompt: string) => void;
}

interface SessionSchemaUiState {
  search: string;
  tableA: string;
  tableB: string;
  relResult: RelationPathResult | null;
}

const sessionUiCache = new Map<string, SessionSchemaUiState>();

export const SchemaView: React.FC<SchemaViewProps> = ({
  sessionId,
  sessionTitle,
  connectionId,
  schema,
  schemaFilter,
  onReloadSchema,
  onAskInChat
}) => {
  const cached = sessionId ? sessionUiCache.get(sessionId) : undefined;
  const [search, setSearch] = useState(cached?.search || '');
  const [tableA, setTableA] = useState(cached?.tableA || '');
  const [tableB, setTableB] = useState(cached?.tableB || '');
  const [relResult, setRelResult] = useState<RelationPathResult | null>(cached?.relResult || null);
  const [copiedJoin, setCopiedJoin] = useState(false);

  // Restore isolated per-session UI state whenever the active session changes
  useEffect(() => {
    if (!sessionId) {
      setSearch('');
      setTableA('');
      setTableB('');
      setRelResult(null);
      return;
    }
    const saved = sessionUiCache.get(sessionId);
    setSearch(saved?.search || '');
    setTableA(saved?.tableA || '');
    setTableB(saved?.tableB || '');
    setRelResult(saved?.relResult || null);
  }, [sessionId]);

  useEffect(() => {
    if (!sessionId) return;
    sessionUiCache.set(sessionId, { search, tableA, tableB, relResult });
  }, [sessionId, search, tableA, tableB, relResult]);

  const scopedTables = useMemo(() => {
    if (!schema) return [];
    if (!schemaFilter) return schema.tables;
    return schema.tables.filter((t) => t.schema.toLowerCase() === schemaFilter.toLowerCase());
  }, [schema, schemaFilter]);

  const scopedFks = useMemo(() => {
    if (!schema) return [];
    const set = new Set(scopedTables.map((t) => t.fullName));
    return schema.foreignKeys.filter((fk) => set.has(fk.fromFullName) && set.has(fk.toFullName));
  }, [schema, scopedTables]);

  const filteredTables = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return scopedTables;
    return scopedTables.filter(
      (t) =>
        t.fullName.toLowerCase().includes(q) ||
        t.name.toLowerCase().includes(q) ||
        t.columns.some((c) => c.name.toLowerCase().includes(q))
    );
  }, [scopedTables, search]);

  if (!schema || !connectionId || !sessionId) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 text-xs text-slate-400 text-center">
        Selecciona o crea una sesión arriba para explorar el esquema real de esa base de datos.
      </div>
    );
  }

  const effectiveA =
    scopedTables.some((t) => t.fullName === tableA) ? tableA : scopedTables[0]?.fullName || '';
  const effectiveB =
    scopedTables.some((t) => t.fullName === tableB)
      ? tableB
      : scopedTables[1]?.fullName || scopedTables[0]?.fullName || '';

  const handleCheckRelation = async () => {
    if (!effectiveA || !effectiveB) return;
    const res = await window.helperSql.findRelations(connectionId, effectiveA, effectiveB);
    setRelResult(res);
  };

  const handleCopyJoin = async (sql: string) => {
    await navigator.clipboard.writeText(sql).catch(() => {});
    setCopiedJoin(true);
    setTimeout(() => setCopiedJoin(false), 1400);
  };

  const displayName = (fullName: string, name: string) =>
    schema.engine === 'sqlite' ? name : fullName;

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-y-auto p-2.5 sm:p-3 space-y-3 text-xs bg-slate-950">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <h2 className="font-semibold text-sm text-slate-100 truncate">
              Esquema real — {sessionTitle || schema.database}
            </h2>
            {schemaFilter && (
              <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[10px]">
                [{schemaFilter}]
              </span>
            )}
          </div>
          <p className="text-slate-400 truncate">
            {schema.database} · {scopedTables.length} tablas · {scopedFks.length} FKs ·{' '}
            {schema.routines.length} vistas/SPs
          </p>
        </div>
        <button
          onClick={onReloadSchema}
          className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Recargar
        </button>
      </div>

      {/* Relation Checker (Responsive for 320px+) */}
      <div className="p-2.5 sm:p-3 rounded-lg bg-slate-900 border border-slate-800 space-y-2">
        <div className="font-semibold text-slate-200 flex items-center gap-1.5">
          <GitBranch className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          ¿Se relacionan estas dos tablas?
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr_auto] items-center gap-2">
          <select
            value={effectiveA}
            onChange={(e) => setTableA(e.target.value)}
            className="w-full min-w-0 bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-slate-200"
          >
            {scopedTables.map((t) => (
              <option key={t.fullName} value={t.fullName}>
                {displayName(t.fullName, t.name)}
              </option>
            ))}
          </select>
          <span className="text-slate-500 text-center hidden sm:inline">↔</span>
          <select
            value={effectiveB}
            onChange={(e) => setTableB(e.target.value)}
            className="w-full min-w-0 bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-slate-200"
          >
            {scopedTables.map((t) => (
              <option key={t.fullName} value={t.fullName}>
                {displayName(t.fullName, t.name)}
              </option>
            ))}
          </select>
          <button
            onClick={handleCheckRelation}
            className="w-full sm:w-auto px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white font-medium cursor-pointer shrink-0"
          >
            Buscar FK
          </button>
        </div>

        {relResult && (
          <div className="pt-2 border-t border-slate-800 space-y-2">
            {!relResult.found ? (
              <div className="text-rose-400">
                No existe relación por llave foránea entre estas dos tablas.
              </div>
            ) : relResult.same ? (
              <div className="text-slate-400">Elige dos tablas diferentes.</div>
            ) : (
              <>
                <div className="text-emerald-400 font-medium break-words">
                  ✓ Relación encontrada ({relResult.edges.length} salto
                  {relResult.edges.length > 1 ? 's' : ''}): {relResult.path.join(' → ')}
                </div>
                {relResult.joinSql && (
                  <pre className="p-2 rounded bg-slate-950 border border-slate-800 font-mono text-[11px] text-slate-200 overflow-x-auto">
                    {relResult.joinSql}
                  </pre>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {relResult.joinSql && (
                    <button
                      onClick={() => handleCopyJoin(relResult.joinSql!)}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedJoin ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedJoin ? 'JOIN copiado' : 'Copiar JOIN'}
                    </button>
                  )}
                  <button
                    onClick={() =>
                      onAskInChat(
                        `Crea una consulta uniendo ${relResult.path[0]} con ${relResult.path[relResult.path.length - 1]}`
                      )
                    }
                    className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Consultar en chat
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Search Tables / Columns */}
      <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 focus-within:border-sky-500 rounded-lg px-2.5 py-1.5">
        <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filtrar por nombre de tabla o columna..."
          className="flex-1 bg-transparent text-slate-100 placeholder-slate-500 focus:outline-none min-w-0"
        />
        {search && (
          <button
            onClick={() => setSearch('')}
            className="text-slate-400 hover:text-slate-200 px-1 cursor-pointer"
          >
            ✕
          </button>
        )}
      </div>

      {/* Table Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
        {filteredTables.slice(0, 60).map((t) => {
          const label = displayName(t.fullName, t.name);
          return (
            <div
              key={t.fullName}
              className="p-2.5 sm:p-3 rounded-lg bg-slate-900 border border-slate-800 space-y-2 flex flex-col"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-semibold text-sky-300 truncate">{label}</span>
                <span className="text-slate-400 shrink-0 text-[11px]">
                  {t.rowCount.toLocaleString()} filas
                  {t.sizeMB > 0 ? ` · ${t.sizeMB} MB` : ''}
                </span>
              </div>
              {t.description && <p className="text-slate-400">{t.description}</p>}
              <div className="max-h-40 overflow-y-auto space-y-0.5 pr-1 flex-1">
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
                    <span className="font-mono text-slate-500 shrink-0 text-[11px]">
                      {c.dataType}
                    </span>
                  </div>
                ))}
              </div>
              <button
                onClick={() => onAskInChat(`Muéstrame los primeros 20 registros de ${label}`)}
                className="w-full py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <MessageSquare className="w-3 h-3 text-sky-400" />
                Consultar tabla en chat
              </button>
            </div>
          );
        })}
      </div>

      {filteredTables.length > 60 && (
        <p className="text-slate-500 text-center">
          Mostrando 60 de {filteredTables.length} tablas. Usa el buscador arriba para filtrar.
        </p>
      )}
    </div>
  );
};
