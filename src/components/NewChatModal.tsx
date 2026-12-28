import React, { useEffect, useState } from 'react';
import { Database, FileCode2, FolderOpen, Loader2, Plus, X } from 'lucide-react';
import { DatabaseSchema, SqlConnectionConfig } from '../types';

interface NewChatModalProps {
  open: boolean;
  connections: SqlConnectionConfig[];
  schemasByConn: Record<string, DatabaseSchema>;
  onClose: () => void;
  onCreateChatFromConnection: (connectionId: string, schemaFilter?: string, title?: string) => Promise<void>;
  onAddSqliteFiles: (files: Array<{ name: string; filePath: string }>) => Promise<void>;
  onOpenSqlSettings: () => void;
}

export const NewChatModal: React.FC<NewChatModalProps> = ({
  open,
  connections,
  schemasByConn,
  onClose,
  onCreateChatFromConnection,
  onAddSqliteFiles,
  onOpenSqlSettings
}) => {
  const [selectedConnId, setSelectedConnId] = useState<string>('');
  const [schemaFilter, setSchemaFilter] = useState<string>('');
  const [customTitle, setCustomTitle] = useState<string>('');
  const [folderFiles, setFolderFiles] = useState<Array<{ name: string; filePath: string }>>([]);
  const [selectedFolderPaths, setSelectedFolderPaths] = useState<Set<string>>(new Set());
  const [folderPath, setFolderPath] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setSelectedConnId(connections[0]?.id || '');
      setSchemaFilter('');
      setCustomTitle('');
      setFolderFiles([]);
      setFolderPath(null);
      setSelectedFolderPaths(new Set());
      setError(null);
    }
  }, [open, connections]);

  if (!open) return null;

  const selectedConn = connections.find((c) => c.id === selectedConnId);
  const loadedSchema = selectedConnId ? schemasByConn[selectedConnId] : undefined;

  const handleOpenExisting = async () => {
    if (!selectedConnId) return;
    setBusy(true);
    setError(null);
    try {
      await onCreateChatFromConnection(
        selectedConnId,
        schemaFilter || undefined,
        customTitle.trim() || undefined
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePickFile = async () => {
    setError(null);
    const res = await window.helperSql.pickSqliteFile();
    if (res.canceled || res.files.length === 0) return;
    setBusy(true);
    try {
      await onAddSqliteFiles(res.files);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePickFolder = async () => {
    setError(null);
    const res = await window.helperSql.pickSqliteFolder();
    if (res.canceled) return;
    setFolderPath(res.folderPath || null);
    setFolderFiles(res.files);
    setSelectedFolderPaths(new Set(res.files.slice(0, 5).map((f) => f.filePath)));
    if (res.files.length === 0) {
      setError('No se encontraron archivos .db, .sqlite o .sqlite3 en esa carpeta.');
    }
  };

  const handleOpenFolderSelection = async () => {
    const picked = folderFiles.filter((f) => selectedFolderPaths.has(f.filePath));
    if (picked.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      await onAddSqliteFiles(picked);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[88vh] bg-slate-900 border border-slate-700 rounded-xl shadow-2xl flex flex-col overflow-hidden text-xs"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-3.5 py-2.5 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
          <span className="font-semibold text-sm text-slate-100">Nueva Sesión (por BD o esquema)</span>
          <button
            onClick={onClose}
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
          {/* Quick SQLite Actions */}
          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              SQLite local (solo lectura)
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={handlePickFile}
                disabled={busy}
                className="p-2.5 rounded-lg bg-slate-950 border border-slate-700 hover:border-sky-500 text-left space-y-1 cursor-pointer"
              >
                <div className="flex items-center gap-1.5 text-sky-400 font-medium">
                  <FileCode2 className="w-4 h-4" />
                  Abrir archivo
                </div>
                <div className="text-[11px] text-slate-400">.db / .sqlite / .sqlite3</div>
              </button>
              <button
                onClick={handlePickFolder}
                disabled={busy}
                className="p-2.5 rounded-lg bg-slate-950 border border-slate-700 hover:border-sky-500 text-left space-y-1 cursor-pointer"
              >
                <div className="flex items-center gap-1.5 text-emerald-400 font-medium">
                  <FolderOpen className="w-4 h-4" />
                  Abrir carpeta
                </div>
                <div className="text-[11px] text-slate-400">Escanear BDs SQLite</div>
              </button>
            </div>

            {folderFiles.length > 0 && (
              <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 space-y-2">
                <div className="text-slate-300 font-medium truncate" title={folderPath || ''}>
                  Carpeta: {folderPath} ({folderFiles.length} encontradas)
                </div>
                <div className="max-h-32 overflow-y-auto space-y-1">
                  {folderFiles.map((f) => {
                    const checked = selectedFolderPaths.has(f.filePath);
                    return (
                      <label
                        key={f.filePath}
                        className="flex items-center gap-2 py-0.5 text-slate-200 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = new Set(selectedFolderPaths);
                            if (e.target.checked) next.add(f.filePath);
                            else next.delete(f.filePath);
                            setSelectedFolderPaths(next);
                          }}
                          className="accent-sky-500"
                        />
                        <span className="truncate font-mono">{f.name}</span>
                      </label>
                    );
                  })}
                </div>
                <button
                  onClick={handleOpenFolderSelection}
                  disabled={busy || selectedFolderPaths.size === 0}
                  className="w-full py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-medium cursor-pointer"
                >
                  Crear {selectedFolderPaths.size} sesión(es) SQLite
                </button>
              </div>
            )}
          </div>

          {/* Saved Connections (SQL Server / SQLite) */}
          <div className="pt-2 border-t border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Conexiones guardadas
              </span>
              <button
                onClick={() => {
                  onClose();
                  onOpenSqlSettings();
                }}
                className="text-sky-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Agregar SQL Server
              </button>
            </div>

            {connections.length === 0 ? (
              <p className="text-slate-400">
                Aún no tienes conexiones SQL Server guardadas. Haz clic en <strong>+ Agregar SQL Server</strong>.
              </p>
            ) : (
              <>
                <label className="block space-y-1">
                  <span className="text-slate-400">Base de datos</span>
                  <select
                    value={selectedConnId}
                    onChange={(e) => {
                      setSelectedConnId(e.target.value);
                      setSchemaFilter('');
                    }}
                    className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100"
                  >
                    {connections.map((c) => (
                      <option key={c.id} value={c.id}>
                        [{c.engine === 'sqlite' ? 'SQLite' : 'SQL Server'}] {c.name} ({c.database})
                      </option>
                    ))}
                  </select>
                </label>

                {selectedConn?.engine === 'sqlserver' && (
                  <label className="block space-y-1">
                    <span className="text-slate-400">Esquema específico (opcional — 1 sesión por esquema)</span>
                    {loadedSchema && loadedSchema.schemas.length > 0 ? (
                      <select
                        value={schemaFilter}
                        onChange={(e) => setSchemaFilter(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100"
                      >
                        <option value="">Todos los esquemas ({loadedSchema.schemas.length})</option>
                        {loadedSchema.schemas.map((s) => (
                          <option key={s} value={s}>
                            Solo esquema [{s}]
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        value={schemaFilter}
                        onChange={(e) => setSchemaFilter(e.target.value)}
                        placeholder="Ej. dbo, ventas, rrhh (vacío = todos)"
                        className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100"
                      />
                    )}
                  </label>
                )}

                <label className="block space-y-1">
                  <span className="text-slate-400">Nombre de la sesión (opcional)</span>
                  <input
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder={
                      selectedConn
                        ? schemaFilter
                          ? `${selectedConn.database} [${schemaFilter}]`
                          : selectedConn.name
                        : 'Ej. Ventas Prod'
                    }
                    className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100"
                  />
                </label>

                <button
                  onClick={handleOpenExisting}
                  disabled={busy || !selectedConnId}
                  className="w-full py-2 rounded-md bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Database className="w-3.5 h-3.5" />}
                  Abrir sesión con esta BD
                </button>
              </>
            )}
          </div>

          {error && (
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/40 text-rose-300">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
