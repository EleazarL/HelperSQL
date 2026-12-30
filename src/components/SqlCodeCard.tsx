import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Info,
  Loader2,
  Lock,
  Play,
  ShieldCheck,
  Sparkles,
  Star,
  Terminal,
  Wrench
} from 'lucide-react';
import { validateSqlAgainstSchema } from '../../electron/services/schemaGrounding';
import {
  checkReadOnlySqlLexical,
  formatResultAsTsv,
  sanitizeCsvCell
} from '../../electron/services/sqlLexicalCheck';
import { analyzeSqlSemantics } from '../../electron/services/sqlSemanticCheck';
import { SORTED_GLOSSARY_KEYS } from '../data/glossary';
import { DatabaseSchema, QueryResult } from '../types';
import { buildLocalSqlBreakdown } from '../utils/sqlLocalExplainer';

interface SqlCodeCardProps {
  connectionId: string;
  title: string;
  sql: string;
  database: string;
  schema?: DatabaseSchema | null;
  schemaVerified?: boolean;
  unverifiedRefs?: string[];
  semanticWarnings?: string[];
  assumptions?: string[];
  sourceMode?: 'local' | 'ai' | 'command';
  aiActive?: boolean;
  fontSize?: number;
  isFavorite: boolean;
  initialExplanation?: string[];
  autoExecute?: boolean;
  hasApiKey?: boolean;
  onOpenKeyword: (kw: string) => void;
  onToggleFavorite: (title: string, sql: string) => void;
  onLoadInConsole?: (sql: string) => void;
  onFixWithAi?: (failedSql: string, sqlError: string) => void;
}

const KEYWORD_REGEX = new RegExp(
  `\\b(${SORTED_GLOSSARY_KEYS.map((k) => k.replace(/\s+/g, '\\s+')).join('|')})\\b`,
  'gi'
);

export const SqlCodeCard: React.FC<SqlCodeCardProps> = ({
  connectionId,
  title,
  sql,
  database,
  schema,
  schemaVerified,
  unverifiedRefs,
  semanticWarnings,
  assumptions,
  sourceMode,
  aiActive = false,
  fontSize = 13,
  isFavorite,
  initialExplanation,
  autoExecute = false,
  hasApiKey = false,
  onOpenKeyword,
  onToggleFavorite,
  onLoadInConsole,
  onFixWithAi
}) => {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<QueryResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedTable, setCopiedTable] = useState(false);
  const [aiExplain, setAiExplain] = useState<string | null>(null);
  const [localExplain, setLocalExplain] = useState<string[] | null>(null);
  const [explaining, setExplaining] = useState(false);
  const [showSteps, setShowSteps] = useState(false);
  const didAutoRunRef = useRef(false);

  const lineCount = useMemo(() => Math.max(1, sql.split(/\r?\n/).length), [sql]);
  const readOnlyCheck = useMemo(() => checkReadOnlySqlLexical(sql), [sql]);
  const isExecutableReadOnly = readOnlyCheck.allowed;

  const effectiveGrounding = useMemo(() => {
    if (typeof schemaVerified === 'boolean') {
      return {
        verified: schemaVerified,
        refs: unverifiedRefs || []
      };
    }
    if (!schema) return null;
    const res = validateSqlAgainstSchema(sql, schema);
    return {
      verified: res.verified,
      refs: res.unverifiedRefs
    };
  }, [schemaVerified, unverifiedRefs, schema, sql]);

  const liveSemantics = useMemo(() => analyzeSqlSemantics(sql, schema), [sql, schema]);

  const mergedSemanticWarnings = useMemo(() => {
    const combined = [
      ...(semanticWarnings || []),
      ...liveSemantics.issues.map((i) => i.summary)
    ];
    return Array.from(new Set(combined));
  }, [semanticWarnings, liveSemantics]);

  const mergedAssumptions = useMemo(() => {
    const combined = [...(assumptions || []), ...liveSemantics.assumptions];
    return Array.from(new Set(combined));
  }, [assumptions, liveSemantics]);

  const useAiForExplain = Boolean(
    sourceMode === 'ai'
      ? (initialExplanation && initialExplanation.length > 0) || (aiActive && hasApiKey)
      : false
  );

  const renderedTokens = useMemo(() => {
    const parts: React.ReactNode[] = [];
    let lastIdx = 0;
    const regex = new RegExp(KEYWORD_REGEX.source, 'gi');
    let match: RegExpExecArray | null;
    let keyIdx = 0;

    while ((match = regex.exec(sql)) !== null) {
      if (match.index > lastIdx) {
        parts.push(sql.slice(lastIdx, match.index));
      }
      const matchedText = match[0];
      const canonical = matchedText.replace(/\s+/g, ' ').toUpperCase();
      parts.push(
        <button
          key={`kw-${keyIdx++}`}
          type="button"
          onClick={() => onOpenKeyword(canonical)}
          title={`Clic para ver qué hace ${canonical}`}
          className="inline-flex items-center gap-0.5 text-copper-400 font-semibold hover:bg-copper-500/15 rounded px-0.5 cursor-pointer align-baseline transition-colors"
        >
          <span>{matchedText}</span>
          <span className="inline-flex items-center justify-center w-3.5 h-3.5 rounded text-[9px] border border-copper-500/45 bg-copper-500/10 text-copper-300 leading-none">
            ?
          </span>
        </button>
      );
      lastIdx = regex.lastIndex;
    }

    if (lastIdx < sql.length) {
      parts.push(sql.slice(lastIdx));
    }
    return parts;
  }, [sql, onOpenKeyword]);

  const handleRun = async () => {
    if (!isExecutableReadOnly) return;
    setRunning(true);
    setError(null);
    try {
      const res = await window.helperSql.executeQuery(connectionId, sql);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setResult(null);
    } finally {
      setRunning(false);
    }
  };

  useEffect(() => {
    if (autoExecute && isExecutableReadOnly && !didAutoRunRef.current) {
      didAutoRunRef.current = true;
      handleRun();
    }
  }, [autoExecute, isExecutableReadOnly]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(sql);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  const handleExplain = async () => {
    if (showSteps) {
      setShowSteps(false);
      return;
    }

    if (useAiForExplain) {
      if (aiExplain || (initialExplanation && initialExplanation.length > 0)) {
        setShowSteps(true);
        return;
      }
      if (aiActive && hasApiKey) {
        setExplaining(true);
        try {
          const text = await window.helperSql.explainSql(sql, 'intermedio');
          setAiExplain(text);
          setShowSteps(true);
        } catch {
          setLocalExplain(buildLocalSqlBreakdown(sql, schema));
          setShowSteps(true);
        } finally {
          setExplaining(false);
        }
        return;
      }
    }

    // Deterministic local breakdown (instant, concise, no external call)
    setLocalExplain(buildLocalSqlBreakdown(sql, schema));
    setShowSteps(true);
  };

  const handleExportCsv = async () => {
    if (!result || result.columns.length === 0) return;
    const header = result.columns
      .map((c) => `"${sanitizeCsvCell(c).replace(/"/g, '""')}"`)
      .join(',');
    const body = result.rows
      .map((row) =>
        result.columns
          .map((c) => {
            const safeStr = sanitizeCsvCell(row[c]);
            return `"${safeStr.replace(/"/g, '""')}"`;
          })
          .join(',')
      )
      .join('\n');
    const safeName = `${title.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40) || 'consulta'}.csv`;
    await window.helperSql.saveFile(safeName, `\uFEFF${header}\n${body}`, 'Archivo CSV', 'csv');
  };

  const handleCopyTable = async () => {
    if (!result || result.columns.length === 0) return;
    try {
      const tsv = formatResultAsTsv(result.columns, result.rows);
      await navigator.clipboard.writeText(tsv);
      setCopiedTable(true);
      setTimeout(() => setCopiedTable(false), 1800);
    } catch {
      // ignore
    }
  };

  const codeFontSize = Math.max(11, fontSize - 1);
  const showingAiSummary = Boolean(
    useAiForExplain && (aiExplain || (initialExplanation && initialExplanation.length > 0))
  );

  return (
    <div className="rounded-lg bg-code border border-line-subtle overflow-hidden text-xs">
      {/* Editor Header */}
      <div className="px-3 py-1.5 bg-rail border-b border-line-subtle flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Terminal className="w-3.5 h-3.5 text-copper-400 shrink-0" />
          <span className="font-medium text-ink-primary truncate">{title}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {effectiveGrounding && (
            effectiveGrounding.verified ? (
              <span
                title="Validación sintáctica de nombres: las tablas y columnas citadas existen en el esquema cargado (no garantiza la lógica de filtros)."
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-jade-500/10 border border-jade-500/25 text-jade-300 font-mono text-[10px] tracking-tight shrink-0"
              >
                <CheckCircle2 className="w-3 h-3" />
                <span className="hidden sm:inline">Tablas/cols OK</span>
                <span className="sm:hidden">Cols OK</span>
              </span>
            ) : (
              <span
                title={`Referencias no encontradas en el esquema cargado: ${effectiveGrounding.refs.join(', ')}`}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-copper-500/15 border border-copper-500/45 text-copper-300 font-mono text-[10px] tracking-tight shrink-0"
              >
                <AlertTriangle className="w-3 h-3" />
                Tabla/col ausente
              </span>
            )
          )}
          {isExecutableReadOnly && mergedSemanticWarnings.length > 0 && (
            <span
              title={mergedSemanticWarnings.join(' | ')}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/45 text-rose-300 font-mono text-[10px] tracking-tight shrink-0"
            >
              <AlertTriangle className="w-3 h-3" />
              Alerta lógica
            </span>
          )}
          {isExecutableReadOnly && mergedSemanticWarnings.length === 0 && liveSemantics.hasJoinsOrAggregations && (
            <span
              title="Validación semántica de JOIN y agregaciones: sin filtros en LEFT JOIN que distorsionen SUM/COUNT ni WHERE que anulen filas sin coincidencias."
              className="hidden md:inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-elevated border border-line-subtle text-ink-secondary font-mono text-[10px] tracking-tight shrink-0"
            >
              <CheckCircle2 className="w-3 h-3 text-jade-400" />
              JOIN/SUM OK
            </span>
          )}
          {isExecutableReadOnly ? (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-jade-500/10 border border-jade-500/25 text-jade-400 font-mono text-[10px] uppercase tracking-wider shrink-0">
              <ShieldCheck className="w-3 h-3" />
              Solo lectura
            </span>
          ) : (
            <span
              title={readOnlyCheck.reason || 'Script de referencia no ejecutable dentro de HelperSQL'}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-copper-500/15 border border-copper-500/45 text-copper-300 font-mono text-[10px] uppercase tracking-wider shrink-0"
            >
              <Lock className="w-3 h-3" />
              Solo copiar · No ejecutable
            </span>
          )}
        </div>
      </div>

      {/* SQL Code Viewport with Line Number Gutter */}
      <div className="flex overflow-x-auto bg-code">
        <div
          aria-hidden="true"
          style={{ fontSize: `${codeFontSize}px` }}
          className="select-none py-3 pl-2.5 pr-2.5 bg-rail/50 border-r border-line-subtle/60 text-right font-mono text-ink-muted/70 leading-relaxed tabular-nums shrink-0"
        >
          {Array.from({ length: lineCount }, (_, idx) => (
            <div key={idx}>{idx + 1}</div>
          ))}
        </div>
        <pre
          style={{ fontSize: `${codeFontSize}px` }}
          className="flex-1 p-3 font-mono text-ink-primary leading-relaxed whitespace-pre min-w-0"
        >
          {renderedTokens}
        </pre>
      </div>

      {/* Workbench Action Toolbar */}
      <div className="px-2.5 py-2 bg-panel border-t border-line-subtle flex flex-wrap items-center gap-1.5">
        {isExecutableReadOnly ? (
          <button
            onClick={handleRun}
            disabled={running}
            className="px-2.5 py-1 rounded-md bg-copper-500 hover:bg-copper-400 disabled:opacity-50 text-canvas font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            Ejecutar SELECT
          </button>
        ) : (
          <span
            title={readOnlyCheck.reason}
            className="px-2.5 py-1 rounded-md bg-elevated/60 border border-line-subtle text-ink-muted inline-flex items-center gap-1.5 select-none cursor-not-allowed"
          >
            <Lock className="w-3.5 h-3.5 text-copper-400 shrink-0" />
            Ejecución bloqueada
          </span>
        )}
        <button
          onClick={handleCopy}
          className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1 cursor-pointer transition-colors ${
            isExecutableReadOnly
              ? 'bg-elevated hover:bg-hover border border-line-subtle text-ink-primary'
              : 'bg-copper-500 hover:bg-copper-400 text-canvas font-semibold'
          }`}
        >
          {copied ? (
            <Check className={`w-3.5 h-3.5 ${isExecutableReadOnly ? 'text-jade-400' : 'text-canvas'}`} />
          ) : (
            <Copy className={`w-3.5 h-3.5 ${isExecutableReadOnly ? 'text-ink-secondary' : 'text-canvas'}`} />
          )}
          {copied
            ? 'Copiado'
            : isExecutableReadOnly
            ? 'Copiar SQL'
            : 'Copiar para tu consola / SSMS'}
        </button>
        {onLoadInConsole && isExecutableReadOnly && (
          <button
            onClick={() => onLoadInConsole(sql)}
            title="Cargar esta consulta en la consola inferior para ajustarla con autocompletado"
            className="px-2.5 py-1 rounded-md bg-elevated hover:bg-hover border border-line-subtle text-ink-primary inline-flex items-center gap-1 cursor-pointer transition-colors"
          >
            <ArrowDownToLine className="w-3.5 h-3.5 text-jade-400" />
            A consola
          </button>
        )}
        <button
          onClick={handleExplain}
          disabled={explaining}
          title={useAiForExplain ? 'Ver resumen breve generado por IA' : 'Ver desglose local rápido de esta consulta'}
          className={`px-2.5 py-1 rounded-md border inline-flex items-center gap-1 cursor-pointer transition-colors ${
            showSteps
              ? 'bg-copper-500/15 border-copper-500/45 text-copper-200'
              : 'bg-elevated hover:bg-hover border-line-subtle text-ink-primary'
          }`}
        >
          {explaining ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-copper-400" />
          ) : (
            <BookOpen className="w-3.5 h-3.5 text-copper-400" />
          )}
          Explicar
        </button>
        <button
          onClick={() => onToggleFavorite(title, sql)}
          title={isFavorite ? 'Quitar del Recetario (Mis favoritos)' : 'Guardar como receta en Mis favoritos'}
          className={`px-2 py-1 rounded-md border inline-flex items-center gap-1 cursor-pointer ml-auto transition-colors ${
            isFavorite
              ? 'bg-copper-500/15 border-copper-500/45 text-copper-300'
              : 'bg-elevated border-line-subtle text-ink-secondary hover:bg-hover hover:text-ink-primary'
          }`}
        >
          <Star className={`w-3.5 h-3.5 ${isFavorite ? 'fill-copper-400 text-copper-400' : ''}`} />
          {isFavorite ? 'En Recetario' : 'A Recetario'}
        </button>
      </div>

      {!isExecutableReadOnly && (
        <div className="px-3 py-1.5 bg-copper-500/10 border-t border-copper-500/25 text-copper-300 text-[11px] flex items-center gap-1.5">
          <Lock className="w-3 h-3 shrink-0" />
          <span>
            Modo solo lectura: este script es solo de referencia para copiar y pegar directamente en tu consola o SSMS.
          </span>
        </div>
      )}

      {effectiveGrounding && !effectiveGrounding.verified && effectiveGrounding.refs.length > 0 && (
        <div className="px-3 py-1.5 bg-copper-500/10 border-t border-copper-500/30 text-copper-300 text-[11px] flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>
            Tabla o columna fuera del esquema cargado:{' '}
            <span className="font-mono text-ink-primary">{effectiveGrounding.refs.join(', ')}</span>. Si agregaste
            objetos recientes, ejecuta <span className="font-mono">/recargar</span>.
          </span>
        </div>
      )}

      {isExecutableReadOnly && mergedSemanticWarnings.length > 0 && (
        <div className="px-3 py-1.5 bg-rose-950/35 border-t border-rose-500/35 text-rose-200 text-[11px] space-y-1">
          {mergedSemanticWarnings.map((warn, idx) => (
            <div key={idx} className="flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
              <span className="leading-snug">{warn}</span>
            </div>
          ))}
        </div>
      )}

      {isExecutableReadOnly && mergedSemanticWarnings.length === 0 && mergedAssumptions.length > 0 && (
        <div className="px-3 py-1.5 bg-rail/60 border-t border-line-subtle text-ink-secondary text-[11px] flex items-start gap-1.5">
          <Info className="w-3.5 h-3.5 text-copper-400 shrink-0 mt-0.5" />
          <span className="leading-snug">
            <strong className="font-mono text-[10px] uppercase tracking-wider text-ink-primary mr-1">
              Supuestos:
            </strong>
            {mergedAssumptions.join(' · ')}
          </span>
        </div>
      )}

      {/* Explanation Panel — Clearly Labeled as Resumen IA vs Desglose local */}
      {showSteps && (aiExplain || (initialExplanation && initialExplanation.length > 0) || (localExplain && localExplain.length > 0)) && (
        <div
          style={{ fontSize: `${Math.max(12, fontSize - 1)}px` }}
          className="px-3.5 py-2.5 border-t border-line-subtle bg-rail/70 space-y-1.5 text-ink-secondary"
        >
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider">
            {showingAiSummary ? (
              <span className="inline-flex items-center gap-1 text-copper-300">
                <Sparkles className="w-3 h-3" />
                Resumen IA
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-jade-300">
                <Terminal className="w-3 h-3" />
                Desglose local
              </span>
            )}
          </div>
          {showingAiSummary && aiExplain ? (
            <div className="whitespace-pre-wrap leading-relaxed text-ink-primary">{aiExplain}</div>
          ) : showingAiSummary && initialExplanation ? (
            <ul className="list-disc pl-4 space-y-1 text-ink-primary">
              {initialExplanation.map((step, i) => (
                <li key={i} className="leading-relaxed">
                  {step}
                </li>
              ))}
            </ul>
          ) : localExplain ? (
            <ul className="list-disc pl-4 space-y-1 text-ink-primary">
              {localExplain.map((step, i) => (
                <li key={i} className="leading-relaxed">
                  {step}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}

      {/* Error Panel + Auto-Fix */}
      {error && (
        <div className="p-3 border-t border-rose-500/35 bg-rose-950/30 space-y-2">
          <div className="flex items-start gap-2 text-rose-200">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
            <span className="leading-relaxed break-words font-mono text-[11px]">{error}</span>
          </div>
          {onFixWithAi && !error.includes('Modo solo lectura estricto') && (
            <button
              onClick={() => onFixWithAi(sql, error)}
              className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Wrench className="w-3.5 h-3.5" />
              Corregir error con IA
            </button>
          )}
        </div>
      )}

      {/* Live Tabular Data Grid */}
      {result && (
        <div className="border-t border-line-strong bg-code">
          {result.rows.length === 0 ? (
            <div className="p-3 font-mono text-[11px] text-ink-secondary">
              0 filas devueltas en <span className="text-ink-primary">{database}</span> · {result.elapsedMs} ms.
            </div>
          ) : (
            <>
              <div className="max-h-64 overflow-auto">
                <table
                  style={{ fontSize: `${Math.max(12, fontSize - 1)}px` }}
                  className="w-full border-collapse"
                >
                  <thead className="sticky top-0 bg-panel z-10">
                    <tr>
                      <th className="w-9 text-right px-2 py-1.5 font-mono text-[10px] font-medium text-ink-muted border-b border-r border-line-subtle select-none">
                        #
                      </th>
                      {result.columns.map((col) => (
                        <th
                          key={col}
                          className="text-left px-2.5 py-1.5 font-mono text-[11px] font-semibold text-ink-primary border-b border-line-strong whitespace-nowrap"
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {result.rows.map((row, idx) => (
                      <tr
                        key={idx}
                        className="border-b border-line-subtle/50 even:bg-panel/35 hover:bg-hover/40 transition-colors"
                      >
                        <td className="px-2 py-1.5 text-right font-mono text-[10px] text-ink-muted border-r border-line-subtle/60 tabular-nums select-none">
                          {idx + 1}
                        </td>
                        {result.columns.map((col) => {
                          const val = row[col];
                          const isNumeric = typeof val === 'number';
                          return (
                            <td
                              key={col}
                              className={`px-2.5 py-1.5 whitespace-nowrap text-ink-primary max-w-[260px] truncate select-text ${
                                isNumeric ? 'font-mono tabular-nums text-right text-copper-300/95' : ''
                              }`}
                              title={val === null || val === undefined ? 'NULL' : String(val)}
                            >
                              {val === null || val === undefined ? (
                                <span className="px-1 py-px rounded bg-elevated text-ink-muted font-mono text-[10px]">
                                  NULL
                                </span>
                              ) : (
                                String(val)
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="px-3 py-1.5 bg-panel border-t border-line-subtle flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-ink-secondary tabular-nums">
                <span>
                  <strong className="text-ink-primary">{result.rowCount}</strong> fila(s) ·{' '}
                  <span className="text-jade-400">{result.elapsedMs} ms</span>
                  {result.truncated ? ' · límite aplicado' : ''}
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleCopyTable}
                    title="Copiar resultados en formato tabular (listo para pegar en Excel o Google Sheets)"
                    className="inline-flex items-center gap-1 text-jade-400 hover:text-jade-300 font-medium cursor-pointer transition-colors"
                  >
                    {copiedTable ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedTable ? 'Tabla copiada' : 'Copiar tabla'}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1 text-copper-400 hover:text-copper-300 font-medium cursor-pointer transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Exportar CSV
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
