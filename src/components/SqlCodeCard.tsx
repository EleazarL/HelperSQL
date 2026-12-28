import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  Copy,
  Download,
  Loader2,
  Lock,
  Play,
  Star,
  Wrench
} from 'lucide-react';
import { SORTED_GLOSSARY_KEYS } from '../data/glossary';
import { QueryResult } from '../types';

interface SqlCodeCardProps {
  connectionId: string;
  title: string;
  sql: string;
  database: string;
  fontSize?: number;
  isFavorite: boolean;
  initialExplanation?: string[];
  onOpenKeyword: (kw: string) => void;
  onToggleFavorite: (title: string, sql: string) => void;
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
  fontSize = 13,
  isFavorite,
  initialExplanation,
  onOpenKeyword,
  onToggleFavorite,
  onFixWithAi
}) => {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<QueryResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [aiExplain, setAiExplain] = useState<string | null>(null);
  const [explaining, setExplaining] = useState(false);
  const [showSteps, setShowSteps] = useState(false);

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
          className="inline-flex items-center gap-0.5 text-sky-400 font-semibold hover:bg-sky-500/20 rounded px-0.5 cursor-pointer align-baseline"
        >
          <span>{matchedText}</span>
          <span className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full text-[10px] border border-sky-400/60 bg-sky-500/15 text-sky-300 leading-none">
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
    if (aiExplain) {
      setShowSteps((v) => !v);
      return;
    }
    if (initialExplanation && initialExplanation.length > 0 && !showSteps) {
      setShowSteps(true);
      return;
    }
    setExplaining(true);
    try {
      const text = await window.helperSql.explainSql(sql, 'intermedio');
      setAiExplain(text);
      setShowSteps(true);
    } catch (err) {
      setAiExplain(`No se pudo generar explicación: ${err instanceof Error ? err.message : String(err)}`);
      setShowSteps(true);
    } finally {
      setExplaining(false);
    }
  };

  const handleExportCsv = async () => {
    if (!result || result.columns.length === 0) return;
    const header = result.columns.map((c) => `"${c.replace(/"/g, '""')}"`).join(',');
    const body = result.rows
      .map((row) =>
        result.columns
          .map((c) => {
            const val = row[c];
            const str = val === null || val === undefined ? '' : String(val);
            return `"${str.replace(/"/g, '""')}"`;
          })
          .join(',')
      )
      .join('\n');
    const safeName = `${title.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40) || 'consulta'}.csv`;
    await window.helperSql.saveFile(safeName, `\uFEFF${header}\n${body}`, 'Archivo CSV', 'csv');
  };

  return (
    <div className="rounded-lg bg-slate-950 border border-slate-800 overflow-hidden text-xs">
      {/* Header */}
      <div className="px-3 py-1.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2">
        <span className="font-medium text-slate-300 truncate">{title}</span>
        <span className="inline-flex items-center gap-1 text-emerald-400 shrink-0">
          <Lock className="w-3 h-3" />
          Solo lectura
        </span>
      </div>

      {/* SQL Code */}
      <pre
        style={{ fontSize: `${Math.max(11, fontSize - 1)}px` }}
        className="p-3 font-mono text-slate-200 overflow-x-auto leading-relaxed whitespace-pre"
      >
        {renderedTokens}
      </pre>

      {/* Action Buttons */}
      <div className="px-2.5 py-2 bg-slate-900/70 border-t border-slate-800 flex flex-wrap items-center gap-1.5">
        <button
          onClick={handleRun}
          disabled={running}
          className="px-2.5 py-1 rounded-md bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-medium inline-flex items-center gap-1 cursor-pointer"
        >
          {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
          Ejecutar
        </button>
        <button
          onClick={handleCopy}
          className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 inline-flex items-center gap-1 cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          {copied ? 'Copiado' : 'Copiar'}
        </button>
        <button
          onClick={handleExplain}
          disabled={explaining}
          className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 inline-flex items-center gap-1 cursor-pointer"
        >
          {explaining ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <BookOpen className="w-3.5 h-3.5 text-sky-400" />
          )}
          Explicar
        </button>
        <button
          onClick={() => onToggleFavorite(title, sql)}
          title={isFavorite ? 'Quitar del Recetario (Mis favoritos)' : 'Guardar como receta en Mis favoritos'}
          className={`px-2 py-1 rounded-md border inline-flex items-center gap-1 cursor-pointer ml-auto ${
            isFavorite
              ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
              : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
          }`}
        >
          <Star className={`w-3.5 h-3.5 ${isFavorite ? 'fill-amber-400 text-amber-400' : ''}`} />
          {isFavorite ? 'En Recetario' : 'A Recetario'}
        </button>
      </div>

      {/* Explanation Panel */}
      {showSteps && (aiExplain || (initialExplanation && initialExplanation.length > 0)) && (
        <div
          style={{ fontSize: `${Math.max(12, fontSize - 1)}px` }}
          className="px-3 py-2.5 border-t border-slate-800 bg-slate-900/50 space-y-1.5 text-slate-300"
        >
          {aiExplain ? (
            <div className="whitespace-pre-wrap leading-relaxed">{aiExplain}</div>
          ) : (
            <ol className="list-decimal pl-4 space-y-1">
              {initialExplanation?.map((step, i) => (
                <li key={i} className="leading-relaxed">
                  {step}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {/* Error Panel + Auto-Fix */}
      {error && (
        <div className="p-3 border-t border-rose-500/30 bg-rose-950/30 space-y-2">
          <div className="flex items-start gap-2 text-rose-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed break-words">{error}</span>
          </div>
          {onFixWithAi && !error.includes('Modo solo lectura estricto') && (
            <button
              onClick={() => onFixWithAi(sql, error)}
              className="px-2.5 py-1 rounded-md bg-rose-600/80 hover:bg-rose-500 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Wrench className="w-3.5 h-3.5" />
              Corregir error con IA
            </button>
          )}
        </div>
      )}

      {/* Live Results Table */}
      {result && (
        <div className="border-t border-slate-800 bg-slate-950">
          {result.rows.length === 0 ? (
            <div className="p-3 text-slate-400">
              0 filas devueltas en {database} ({result.elapsedMs} ms).
            </div>
          ) : (
            <>
              <div className="max-h-64 overflow-auto">
                <table
                  style={{ fontSize: `${Math.max(12, fontSize - 1)}px` }}
                  className="w-full border-collapse"
                >
                  <thead className="sticky top-0 bg-slate-900">
                    <tr>
                      {result.columns.map((col) => (
                        <th
                          key={col}
                          className="text-left px-2.5 py-1.5 font-semibold text-slate-300 border-b border-slate-800 whitespace-nowrap"
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {result.rows.map((row, idx) => (
                      <tr key={idx} className="border-b border-slate-900 hover:bg-slate-900/60">
                        {result.columns.map((col) => {
                          const val = row[col];
                          return (
                            <td
                              key={col}
                              className="px-2.5 py-1.5 whitespace-nowrap text-slate-200 max-w-[260px] truncate"
                              title={val === null || val === undefined ? 'NULL' : String(val)}
                            >
                              {val === null || val === undefined ? (
                                <span className="text-slate-500 italic">NULL</span>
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
              <div className="px-3 py-1.5 bg-slate-900/80 border-t border-slate-800 flex items-center justify-between text-slate-400">
                <span>
                  {result.rowCount} fila(s) · {result.elapsedMs} ms
                  {result.truncated ? ' (límite aplicado)' : ''}
                </span>
                <button
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300 font-medium cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Exportar CSV
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
