import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  GitBranch,
  RefreshCw,
  Search,
  Table2,
  TerminalSquare
} from 'lucide-react';
import { DatabaseSchema, RelationPathResult } from '../types';
import { buildSelectPreviewSql } from '../utils/sqlIntelliSense';

interface SchemaViewProps {
  sessionId: string | null;
  sessionTitle?: string;
  connectionId: string | null;
  schema: DatabaseSchema | null;
  schemaFilter?: string;
  onReloadSchema: () => void;
  onAskInChat: (prompt: string, directSql?: string) => void;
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
      <div className="flex-1 flex items-center justify-center p-6 text-xs text-ink-secondary text-center bg-canvas">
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
    schema.engine === 'mysql' ? name : fullName;

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-3 text-xs bg-canvas">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-line-subtle">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Table2 className="w-4 h-4 text-copper-400 shrink-0" />
            <h2 className="font-semibold text-sm text-ink-primary truncate">
              Esquema real — {sessionTitle || schema.database}
            </h2>
            {schemaFilter && (
              <span className="px-1.5 py-0.5 rounded bg-copper-500/15 border border-copper-500/35 text-copper-300 font-mono text-[10px]">
                [{schemaFilter}]
              </span>
            )}
          </div>
          <p className="text-ink-secondary font-mono text-[11px] truncate mt-0.5 tabular-nums">
            {schema.database} · <span className="text-ink-primary">{scopedTables.length}</span> tablas ·{' '}
            <span className="text-ink-primary">{scopedFks.length}</span> FKs ·{' '}
            <span className="text-ink-primary">{schema.routines.length}</span> vistas/SPs
          </p>
        </div>
        <button
          onClick={onReloadSchema}
          className="px-2.5 py-1.5 rounded-md bg-elevated hover:bg-hover border border-line-subtle text-ink-primary inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5 text-copper-400" />
          Recargar esquema
        </button>
      </div>

      {/* FK Relation Pathfinder (Responsive 320px -> 1920px) */}
      <div className="p-3 rounded-lg bg-panel border border-line-subtle space-y-2.5">
        <div className="font-semibold text-ink-primary flex items-center gap-1.5">
          <GitBranch className="w-3.5 h-3.5 text-copper-400 shrink-0" />
          Buscador de relaciones FK entre tablas
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr_auto] items-center gap-2">
          <select
            value={effectiveA}
            onChange={(e) => setTableA(e.target.value)}
            className="w-full min-w-0 bg-code border border-line-strong focus:border-copper-500 rounded-md px-2.5 py-1.5 text-ink-primary font-mono text-[11px] focus:outline-none"
          >
            {scopedTables.map((t) => (
              <option key={t.fullName} value={t.fullName}>
                {displayName(t.fullName, t.name)}
              </option>
            ))}
          </select>
          <span className="text-ink-muted font-mono text-center hidden sm:inline">↔</span>
          <select
            value={effectiveB}
            onChange={(e) => setTableB(e.target.value)}
            className="w-full min-w-0 bg-code border border-line-strong focus:border-copper-500 rounded-md px-2.5 py-1.5 text-ink-primary font-mono text-[11px] focus:outline-none"
          >
            {scopedTables.map((t) => (
              <option key={t.fullName} value={t.fullName}>
                {displayName(t.fullName, t.name)}
              </option>
            ))}
          </select>
          <button
            onClick={handleCheckRelation}
            className="w-full sm:w-auto px-3 py-1.5 rounded-md bg-copper-500 hover:bg-copper-400 text-canvas font-semibold cursor-pointer shrink-0 transition-colors"
          >
            Buscar FK
          </button>
        </div>

        {relResult && (
          <div className="pt-2.5 border-t border-line-subtle space-y-2">
            {!relResult.found ? (
              <div className="text-rose-400 font-mono text-[11px]">
                No existe relación por llave foránea entre estas dos tablas.
              </div>
            ) : relResult.same ? (
              <div className="text-ink-secondary">Elige dos tablas diferentes.</div>
            ) : (
              <>
                <div className="text-jade-400 font-medium break-words">
                  ✓ Relación encontrada ({relResult.edges.length} salto
                  {relResult.edges.length > 1 ? 's' : ''}):{' '}
                  <span className="font-mono text-ink-primary">{relResult.path.join(' → ')}</span>
                </div>
                {relResult.joinSql && (
                  <pre className="p-2.5 rounded-md bg-code border border-line-subtle font-mono text-[11px] text-ink-primary overflow-x-auto leading-relaxed">
                    {relResult.joinSql}
                  </pre>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {relResult.joinSql && (
                    <button
                      onClick={() => handleCopyJoin(relResult.joinSql!)}
                      className="px-2.5 py-1 rounded-md bg-elevated hover:bg-hover border border-line-subtle text-ink-primary inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      {copiedJoin ? (
                        <Check className="w-3.5 h-3.5 text-jade-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-ink-secondary" />
                      )}
                      {copiedJoin ? 'JOIN copiado' : 'Copiar JOIN'}
                    </button>
                  )}
                  <button
                    onClick={() =>
                      onAskInChat(
                        `Crea una consulta uniendo ${relResult.path[0]} con ${relResult.path[relResult.path.length - 1]}`,
                        relResult.joinSql
                      )
                    }
                    className="px-2.5 py-1 rounded-md bg-copper-500 hover:bg-copper-400 text-canvas font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <TerminalSquare className="w-3.5 h-3.5" />
                    Consultar en consola
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Filter Bar */}
      <div className="flex items-center gap-2 bg-code border border-line-strong focus-within:border-copper-500 rounded-md px-3 py-1.5 transition-colors">
        <Search className="w-3.5 h-3.5 text-ink-muted shrink-0" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filtrar por nombre de tabla o columna (ej. cliente_id)..."
          className="flex-1 bg-transparent text-ink-primary placeholder-ink-muted focus:outline-none min-w-0"
        />
        {search && (
          <button
            onClick={() => setSearch('')}
            className="text-ink-muted hover:text-ink-primary px-1 cursor-pointer"
          >
            ✕
          </button>
        )}
      </div>

      {/* TablePlus-Style Technical Table Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {filteredTables.slice(0, 60).map((t) => {
          const label = displayName(t.fullName, t.name);
          return (
            <div
              key={t.fullName}
              className="rounded-lg bg-panel border border-line-subtle hover:border-line-strong transition-colors overflow-hidden flex flex-col"
            >
              {/* Card Header */}
              <div className="px-3 py-2 bg-rail/80 border-b border-line-subtle flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono font-semibold text-ink-primary truncate text-xs">
                    {label}
                  </div>
                  <div className="text-ink-muted font-mono text-[10px] tabular-nums mt-0.5">
                    {t.columns.length} cols · {t.rowCount.toLocaleString()} filas
                    {t.sizeMB > 0 ? ` · ${t.sizeMB} MB` : ''}
                  </div>
                </div>
                <button
                  onClick={() =>
                    onAskInChat(
                      `Muéstrame los primeros 20 registros de ${label}`,
                      buildSelectPreviewSql(t, schema.engine, 50)
                    )
                  }
                  title={`Consultar ${label} en consola`}
                  className="px-2 py-1 rounded bg-elevated hover:bg-copper-500 border border-line-subtle hover:border-copper-500 text-ink-primary hover:text-canvas font-medium inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors text-[11px]"
                >
                  <TerminalSquare className="w-3 h-3" />
                  Consultar
                </button>
              </div>

              {t.description && (
                <p className="px-3 pt-2 text-[11px] text-ink-secondary">{t.description}</p>
              )}

              {/* Structured Column Rows */}
              <div className="max-h-48 overflow-y-auto px-3 py-1.5 divide-y divide-line-subtle/50 flex-1">
                {t.columns.map((c) => (
                  <div
                    key={c.name}
                    className="flex items-center justify-between gap-2 py-1 text-[11px]"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono text-ink-primary truncate">{c.name}</span>
                      {c.isPrimaryKey && (
                        <span className="px-1 py-px rounded bg-copper-500/15 border border-copper-500/40 text-copper-300 font-mono text-[9px] font-semibold shrink-0">
                          PK
                        </span>
                      )}
                      {c.isForeignKey && (
                        <span className="px-1 py-px rounded bg-jade-500/15 border border-jade-500/40 text-jade-300 font-mono text-[9px] font-semibold shrink-0">
                          FK
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-ink-muted shrink-0 text-[10px] uppercase">
                      {c.dataType}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {filteredTables.length > 60 && (
        <p className="text-ink-muted text-center font-mono text-[11px]">
          Mostrando 60 de {filteredTables.length} tablas. Usa el buscador arriba para filtrar.
        </p>
      )}
    </div>
  );
};
