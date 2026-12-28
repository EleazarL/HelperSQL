import React, { useEffect, useState } from 'react';
import { AlertTriangle, Download, Loader2, RefreshCw } from 'lucide-react';
import { DatabaseSchema, DbaPlugin, QueryResult } from '../types';

interface DbaViewProps {
  connectionId: string | null;
  schema: DatabaseSchema | null;
  activeTab: DbaPlugin;
  onChangeTab: (tab: DbaPlugin) => void;
}

const TABS: Array<{ id: DbaPlugin; label: string; desc: string }> = [
  { id: 'salud', label: '/salud', desc: 'Sesiones activas, bloqueos y esperas (SQL Server)' },
  { id: 'indices', label: '/indices', desc: 'Índices y fragmentación' },
  { id: 'jobs', label: '/jobs', desc: 'Estado y último resultado de SQL Server Agent Jobs' },
  { id: 'backups', label: '/backups', desc: 'Últimos respaldos FULL / DIFF / LOG' },
  { id: 'espacio', label: '/espacio', desc: 'Tablas ordenadas por tamaño / filas' }
];

export const DbaView: React.FC<DbaViewProps> = ({ connectionId, schema, activeTab, onChangeTab }) => {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<QueryResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadPlugin = async (plugin: DbaPlugin) => {
    if (!schema || !connectionId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await window.helperSql.runDbaPlugin(connectionId, plugin);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (schema && connectionId) {
      loadPlugin(activeTab);
    }
  }, [connectionId, schema?.database, activeTab]);

  const handleExportCsv = async () => {
    if (!result || result.columns.length === 0) return;
    const header = result.columns.map((c) => `"${c.replace(/"/g, '""')}"`).join(',');
    const body = result.rows
      .map((r) =>
        result.columns
          .map((c) => `"${String(r[c] ?? '').replace(/"/g, '""')}"`)
          .join(',')
      )
      .join('\n');
    await window.helperSql.saveFile(
      `dba_${activeTab}_${schema?.database || 'sql'}.csv`,
      `\uFEFF${header}\n${body}`,
      'Archivo CSV',
      'csv'
    );
  };

  if (!schema) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 text-xs text-slate-400">
        Conéctate a SQL Server en Ajustes para ejecutar los plugins de monitoreo DBA.
      </div>
    );
  }

  const currentTabInfo = TABS.find((t) => t.id === activeTab)!;

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 p-3 space-y-3 text-xs bg-slate-950">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800 shrink-0">
        <div>
          <h2 className="font-semibold text-sm text-slate-100">Plugins DBA — {schema.server}</h2>
          <p className="text-slate-400">{currentTabInfo.desc}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => loadPlugin(activeTab)}
            disabled={loading}
            className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
          {result && result.rows.length > 0 && (
            <button
              onClick={handleExportCsv}
              className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-white font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
          )}
        </div>
      </div>

      {/* Plugin Tabs */}
      <div className="flex flex-wrap gap-1.5 shrink-0">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => onChangeTab(t.id)}
            className={`px-3 py-1.5 rounded-md font-mono font-medium cursor-pointer ${
              activeTab === t.id
                ? 'bg-sky-600 text-white'
                : 'bg-slate-900 border border-slate-800 text-slate-300 hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1 min-h-0 overflow-auto rounded-lg border border-slate-800 bg-slate-900/40">
        {loading && (
          <div className="p-6 flex items-center justify-center gap-2 text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
            Consultando SQL Server...
          </div>
        )}

        {!loading && error && (
          <div className="p-4 space-y-2 text-rose-300">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="w-4 h-4" />
              No se pudo ejecutar /{activeTab}
            </div>
            <p className="text-slate-300 leading-relaxed">{error}</p>
            <p className="text-slate-500">
              Nota: /salud y /indices requieren permiso <code>VIEW SERVER STATE</code> / <code>VIEW DATABASE STATE</code>;
              /jobs y /backups requieren acceso de lectura en <code>msdb</code>.
            </p>
          </div>
        )}

        {!loading && !error && result && result.rows.length === 0 && (
          <div className="p-6 text-center text-slate-400">
            Sin registros activos para /{activeTab} ({result.elapsedMs} ms).
          </div>
        )}

        {!loading && !error && result && result.rows.length > 0 && (
          <table className="w-full text-xs border-collapse">
            <thead className="sticky top-0 bg-slate-900">
              <tr>
                {result.columns.map((c) => (
                  <th
                    key={c}
                    className="text-left px-3 py-2 font-semibold text-slate-300 border-b border-slate-800 whitespace-nowrap"
                  >
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row, idx) => (
                <tr key={idx} className="border-b border-slate-800/60 hover:bg-slate-900">
                  {result.columns.map((c) => {
                    const val = row[c];
                    const str = val === null || val === undefined ? '—' : String(val);
                    const highlight =
                      str.includes('Fallido') || str.includes('REBUILD') || str.includes('Sin respaldo')
                        ? 'text-rose-400 font-semibold'
                        : str.includes('REORGANIZE') || str.includes('Alerta')
                        ? 'text-amber-400 font-semibold'
                        : str === 'Exito' || str === 'Al dia' || str === 'Saludable'
                        ? 'text-emerald-400 font-medium'
                        : 'text-slate-200';
                    return (
                      <td
                        key={c}
                        className={`px-3 py-2 whitespace-nowrap max-w-[280px] truncate ${highlight}`}
                        title={str}
                      >
                        {str}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
