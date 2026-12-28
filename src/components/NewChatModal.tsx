import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  Database,
  Eye,
  EyeOff,
  FileCode2,
  FolderOpen,
  Loader2,
  Pencil,
  Server,
  Trash2,
  X
} from 'lucide-react';
import { DatabaseSchema, SqlConnectionConfig } from '../types';

export type NewSessionModalTab = 'sqlserver' | 'sqlite' | 'saved';

interface NewChatModalProps {
  open: boolean;
  initialTab?: NewSessionModalTab;
  connections: SqlConnectionConfig[];
  schemasByConn: Record<string, DatabaseSchema>;
  onClose: () => void;
  onSaveConnectionAndOpenSession: (
    conn: SqlConnectionConfig,
    schemaFilter?: string,
    title?: string
  ) => Promise<void>;
  onCreateChatFromConnection: (
    connectionId: string,
    schemaFilter?: string,
    title?: string
  ) => Promise<void>;
  onDeleteConnection: (connectionId: string) => Promise<void>;
  onAddSqliteFiles: (files: Array<{ name: string; filePath: string }>) => Promise<void>;
}

function emptySqlServerConnection(): SqlConnectionConfig {
  return {
    id: `conn-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    name: '',
    engine: 'sqlserver',
    server: 'localhost',
    port: 1433,
    instanceName: '',
    database: '',
    authMode: 'sql',
    username: '',
    password: '',
    domain: '',
    encrypt: true,
    trustServerCertificate: true
  };
}

export const NewChatModal: React.FC<NewChatModalProps> = ({
  open,
  initialTab,
  connections,
  schemasByConn,
  onClose,
  onSaveConnectionAndOpenSession,
  onCreateChatFromConnection,
  onDeleteConnection,
  onAddSqliteFiles
}) => {
  const [tab, setTab] = useState<NewSessionModalTab>('sqlserver');

  // SQL Server emergent form state
  const [sqlForm, setSqlForm] = useState<SqlConnectionConfig>(emptySqlServerConnection());
  const [sqlSchemaFilter, setSqlSchemaFilter] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [testingSql, setTestingSql] = useState(false);
  const [sqlMsg, setSqlMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Saved connections tab state
  const [selectedConnId, setSelectedConnId] = useState<string>('');
  const [savedSchemaFilter, setSavedSchemaFilter] = useState<string>('');
  const [savedCustomTitle, setSavedCustomTitle] = useState<string>('');

  // SQLite folder scan state
  const [folderFiles, setFolderFiles] = useState<Array<{ name: string; filePath: string }>>([]);
  const [selectedFolderPaths, setSelectedFolderPaths] = useState<Set<string>>(new Set());
  const [folderPath, setFolderPath] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      const resolvedTab: NewSessionModalTab =
        initialTab || (connections.length > 0 ? 'saved' : 'sqlserver');
      setTab(resolvedTab);
      setSqlForm(emptySqlServerConnection());
      setSqlSchemaFilter('');
      setSqlMsg(null);
      setShowPass(false);

      setSelectedConnId(connections[0]?.id || '');
      setSavedSchemaFilter('');
      setSavedCustomTitle('');

      setFolderFiles([]);
      setFolderPath(null);
      setSelectedFolderPaths(new Set());
      setError(null);
    }
  }, [open, initialTab, connections.length]);

  if (!open) return null;

  const selectedConn = connections.find((c) => c.id === selectedConnId);
  const loadedSchema = selectedConnId ? schemasByConn[selectedConnId] : undefined;

  const handleTestSqlServer = async () => {
    if (!sqlForm.server.trim() || !sqlForm.database.trim()) {
      setSqlMsg({ ok: false, text: 'Indica al menos Servidor y Base de datos.' });
      return;
    }
    setTestingSql(true);
    setSqlMsg(null);
    try {
      const res = await window.helperSql.testConnection(sqlForm);
      if (res.ok) {
        setSqlMsg({ ok: true, text: `Conexión exitosa: ${res.version || 'SQL Server listo'}` });
      } else {
        setSqlMsg({ ok: false, text: res.error || 'No se pudo conectar.' });
      }
    } catch (err) {
      setSqlMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setTestingSql(false);
    }
  };

  const handleSaveAndOpenSqlServer = async () => {
    if (!sqlForm.server.trim() || !sqlForm.database.trim()) {
      setSqlMsg({ ok: false, text: 'Indica al menos Servidor y Base de datos.' });
      return;
    }
    setBusy(true);
    setSqlMsg(null);
    setError(null);
    try {
      const normalized: SqlConnectionConfig = {
        ...sqlForm,
        name: sqlForm.name.trim() || sqlForm.database.trim()
      };
      await onSaveConnectionAndOpenSession(
        normalized,
        sqlSchemaFilter.trim() || undefined,
        sqlSchemaFilter.trim()
          ? `${normalized.name} (${sqlSchemaFilter.trim()})`
          : normalized.name
      );
      onClose();
    } catch (err) {
      setSqlMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleOpenExisting = async () => {
    if (!selectedConnId) return;
    setBusy(true);
    setError(null);
    try {
      await onCreateChatFromConnection(
        selectedConnId,
        savedSchemaFilter || undefined,
        savedCustomTitle.trim() || undefined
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
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] bg-panel border border-line-strong rounded-lg shadow-workbench flex flex-col overflow-hidden text-xs"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 bg-rail border-b border-line-subtle flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Database className="w-4 h-4 text-copper-400 shrink-0" />
            <span className="font-semibold text-sm text-ink-primary truncate">
              Nueva Sesión de Base de Datos
            </span>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded hover:bg-hover text-ink-muted hover:text-ink-primary cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Emergent Tabs */}
        <div className="px-3 pt-1 bg-rail/60 border-b border-line-subtle flex gap-1 overflow-x-auto whitespace-nowrap shrink-0">
          <button
            onClick={() => {
              setTab('sqlserver');
              setError(null);
            }}
            className={`px-3 py-2 border-b-2 font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'sqlserver'
                ? 'border-copper-500 text-copper-300'
                : 'border-transparent text-ink-secondary hover:text-ink-primary'
            }`}
          >
            <Server className="w-3.5 h-3.5" />
            SQL Server
          </button>
          <button
            onClick={() => {
              setTab('sqlite');
              setError(null);
            }}
            className={`px-3 py-2 border-b-2 font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'sqlite'
                ? 'border-jade-500 text-jade-300'
                : 'border-transparent text-ink-secondary hover:text-ink-primary'
            }`}
          >
            <FileCode2 className="w-3.5 h-3.5" />
            SQLite
          </button>
          <button
            onClick={() => {
              setTab('saved');
              setError(null);
            }}
            className={`px-3 py-2 border-b-2 font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'saved'
                ? 'border-copper-500 text-copper-300'
                : 'border-transparent text-ink-secondary hover:text-ink-primary'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            Guardadas <span className="font-mono text-[10px] opacity-80">({connections.length})</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {tab === 'sqlserver' && (
            <div className="space-y-3">
              <p className="text-ink-secondary leading-relaxed">
                Configura tu servidor SQL Server una sola vez; quedará guardado y listo en tus sesiones
                en modo <span className="font-mono text-jade-400">SOLO LECTURA</span>.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span className="text-ink-secondary">Nombre de la sesión</span>
                  <input
                    value={sqlForm.name}
                    onChange={(e) => setSqlForm({ ...sqlForm, name: e.target.value })}
                    placeholder="Ej. Producción Ventas"
                    className="w-full px-2.5 py-1.5 rounded-md bg-code border border-line-strong focus:border-copper-500 text-ink-primary placeholder-ink-muted focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ink-secondary">Base de datos *</span>
                  <input
                    value={sqlForm.database}
                    onChange={(e) => setSqlForm({ ...sqlForm, database: e.target.value })}
                    placeholder="Ej. VentasDB"
                    className="w-full px-2.5 py-1.5 rounded-md bg-code border border-line-strong focus:border-copper-500 text-ink-primary placeholder-ink-muted font-mono focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ink-secondary">Servidor (o HOST\INSTANCIA) *</span>
                  <input
                    value={sqlForm.server}
                    onChange={(e) => setSqlForm({ ...sqlForm, server: e.target.value })}
                    placeholder="SRV-SQL01 o 192.168.1.10"
                    className="w-full px-2.5 py-1.5 rounded-md bg-code border border-line-strong focus:border-copper-500 text-ink-primary placeholder-ink-muted font-mono focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ink-secondary">Puerto</span>
                  <input
                    type="number"
                    value={sqlForm.port}
                    onChange={(e) =>
                      setSqlForm({ ...sqlForm, port: Number(e.target.value) || 1433 })
                    }
                    className="w-full px-2.5 py-1.5 rounded-md bg-code border border-line-strong focus:border-copper-500 text-ink-primary font-mono focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ink-secondary">Autenticación</span>
                  <select
                    value={sqlForm.authMode}
                    onChange={(e) =>
                      setSqlForm({ ...sqlForm, authMode: e.target.value as 'sql' | 'ntlm' })
                    }
                    className="w-full px-2.5 py-1.5 rounded-md bg-code border border-line-strong focus:border-copper-500 text-ink-primary focus:outline-none"
                  >
                    <option value="sql">SQL Server</option>
                    <option value="ntlm">Windows / Dominio (NTLM)</option>
                  </select>
                </label>
                {sqlForm.authMode === 'ntlm' ? (
                  <label className="space-y-1">
                    <span className="text-ink-secondary">Dominio Windows</span>
                    <input
                      value={sqlForm.domain || ''}
                      onChange={(e) => setSqlForm({ ...sqlForm, domain: e.target.value })}
                      placeholder="EMPRESA"
                      className="w-full px-2.5 py-1.5 rounded-md bg-code border border-line-strong focus:border-copper-500 text-ink-primary font-mono focus:outline-none"
                    />
                  </label>
                ) : (
                  <label className="space-y-1">
                    <span className="text-ink-secondary">Esquema específico (opcional)</span>
                    <input
                      value={sqlSchemaFilter}
                      onChange={(e) => setSqlSchemaFilter(e.target.value)}
                      placeholder="Ej. dbo, ventas (vacío = todos)"
                      className="w-full px-2.5 py-1.5 rounded-md bg-code border border-line-strong focus:border-copper-500 text-ink-primary font-mono focus:outline-none"
                    />
                  </label>
                )}
                <label className="space-y-1">
                  <span className="text-ink-secondary">Usuario</span>
                  <input
                    value={sqlForm.username}
                    onChange={(e) => setSqlForm({ ...sqlForm, username: e.target.value })}
                    placeholder="helpersql_reader"
                    className="w-full px-2.5 py-1.5 rounded-md bg-code border border-line-strong focus:border-copper-500 text-ink-primary font-mono focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ink-secondary">Contraseña (Windows DPAPI)</span>
                  <div className="flex items-center bg-code border border-line-strong focus-within:border-copper-500 rounded-md">
                    <input
                      type={showPass ? 'text' : 'password'}
                      value={sqlForm.password || ''}
                      onChange={(e) => setSqlForm({ ...sqlForm, password: e.target.value })}
                      className="flex-1 px-2.5 py-1.5 bg-transparent text-ink-primary focus:outline-none min-w-0"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="px-2 text-ink-muted hover:text-ink-primary cursor-pointer"
                    >
                      {showPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </label>
              </div>

              <div className="flex flex-wrap gap-3">
                <label className="inline-flex items-center gap-2 text-ink-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sqlForm.encrypt}
                    onChange={(e) => setSqlForm({ ...sqlForm, encrypt: e.target.checked })}
                    className="accent-copper-500"
                  />
                  Cifrar TLS
                </label>
                <label className="inline-flex items-center gap-2 text-ink-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sqlForm.trustServerCertificate}
                    onChange={(e) =>
                      setSqlForm({ ...sqlForm, trustServerCertificate: e.target.checked })
                    }
                    className="accent-copper-500"
                  />
                  Confiar en certificado interno
                </label>
              </div>

              {sqlMsg && (
                <div
                  className={`p-2.5 rounded-md border ${
                    sqlMsg.ok
                      ? 'bg-jade-500/10 border-jade-500/40 text-jade-300'
                      : 'bg-rose-500/10 border-rose-500/40 text-rose-300'
                  }`}
                >
                  {sqlMsg.text}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  onClick={handleTestSqlServer}
                  disabled={testingSql || busy}
                  className="px-3 py-2 rounded-md bg-elevated hover:bg-hover border border-line-subtle text-ink-primary font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  {testingSql && <Loader2 className="w-3.5 h-3.5 animate-spin text-copper-400" />}
                  Probar conexión
                </button>
                <button
                  onClick={handleSaveAndOpenSqlServer}
                  disabled={busy}
                  className="flex-1 py-2 px-3 rounded-md bg-copper-500 hover:bg-copper-400 disabled:opacity-50 text-canvas font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  {busy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Database className="w-3.5 h-3.5" />
                  )}
                  Guardar y abrir sesión
                </button>
              </div>
            </div>
          )}

          {tab === 'sqlite' && (
            <div className="space-y-3">
              <p className="text-ink-secondary leading-relaxed">
                Abre uno o varios archivos SQLite en memoria (solo lectura, sin modificar tus archivos
                locales) para crear sesiones permanentes.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  onClick={handlePickFile}
                  disabled={busy}
                  className="p-3.5 rounded-lg bg-code border border-line-strong hover:border-copper-500/70 text-left space-y-1 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-1.5 text-copper-400 font-semibold">
                    <FileCode2 className="w-4 h-4" />
                    Abrir archivo SQLite
                  </div>
                  <div className="text-[11px] font-mono text-ink-muted">.db / .sqlite / .sqlite3</div>
                </button>
                <button
                  onClick={handlePickFolder}
                  disabled={busy}
                  className="p-3.5 rounded-lg bg-code border border-line-strong hover:border-jade-500/70 text-left space-y-1 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-1.5 text-jade-400 font-semibold">
                    <FolderOpen className="w-4 h-4" />
                    Abrir carpeta
                  </div>
                  <div className="text-[11px] text-ink-muted">Escanear varias BDs SQLite</div>
                </button>
              </div>

              {folderFiles.length > 0 && (
                <div className="p-3 rounded-lg bg-code border border-line-subtle space-y-2">
                  <div className="text-ink-primary font-mono text-[11px] truncate" title={folderPath || ''}>
                    Carpeta: {folderPath} ({folderFiles.length} encontradas)
                  </div>
                  <div className="max-h-36 overflow-y-auto space-y-1">
                    {folderFiles.map((f) => {
                      const checked = selectedFolderPaths.has(f.filePath);
                      return (
                        <label
                          key={f.filePath}
                          className="flex items-center gap-2 py-0.5 text-ink-primary cursor-pointer"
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
                            className="accent-jade-500"
                          />
                          <span className="truncate font-mono">{f.name}</span>
                        </label>
                      );
                    })}
                  </div>
                  <button
                    onClick={handleOpenFolderSelection}
                    disabled={busy || selectedFolderPaths.size === 0}
                    className="w-full py-2 rounded-md bg-jade-500 hover:bg-jade-400 disabled:opacity-40 text-canvas font-semibold cursor-pointer transition-colors"
                  >
                    Crear {selectedFolderPaths.size} sesión(es) SQLite
                  </button>
                </div>
              )}
            </div>
          )}

          {tab === 'saved' && (
            <div className="space-y-3">
              {connections.length === 0 ? (
                <div className="p-5 rounded-lg bg-code border border-line-subtle text-center space-y-2">
                  <p className="text-ink-primary font-medium">Aún no tienes bases de datos guardadas.</p>
                  <p className="text-ink-secondary">
                    Conecta tu servidor en la pestaña <strong className="text-ink-primary">SQL Server</strong> o abre un archivo en{' '}
                    <strong className="text-ink-primary">SQLite</strong>; se guardará automáticamente para futuros usos.
                  </p>
                </div>
              ) : (
                <>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                    {connections.map((c) => {
                      const selected = c.id === selectedConnId;
                      return (
                        <div
                          key={c.id}
                          onClick={() => {
                            setSelectedConnId(c.id);
                            setSavedSchemaFilter('');
                          }}
                          className={`px-3 py-2 rounded-md border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            selected
                              ? 'bg-copper-500/10 border-copper-500/55 text-ink-primary'
                              : 'bg-code border-line-subtle text-ink-secondary hover:border-line-strong hover:text-ink-primary'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-medium truncate">
                              <span
                                className={`inline-block w-2 h-2 rounded-full mr-1.5 ${
                                  c.engine === 'sqlite' ? 'bg-jade-500' : 'bg-copper-500'
                                }`}
                              />
                              {c.name}
                            </div>
                            <div className="text-[10px] font-mono text-ink-muted truncate pl-3.5 mt-0.5">
                              {c.engine === 'sqlite'
                                ? c.filePath || c.database
                                : `${c.server} · ${c.database}`}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {c.engine === 'sqlserver' && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSqlForm(c);
                                  setSqlMsg(null);
                                  setTab('sqlserver');
                                }}
                                title="Editar conexión"
                                className="p-1 rounded text-ink-muted hover:text-copper-300 hover:bg-hover cursor-pointer transition-colors"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              onClick={async (e) => {
                                e.stopPropagation();
                                await onDeleteConnection(c.id);
                                if (selectedConnId === c.id) {
                                  const next = connections.find((x) => x.id !== c.id);
                                  setSelectedConnId(next?.id || '');
                                }
                              }}
                              title="Eliminar conexión guardada"
                              className="p-1 rounded text-ink-muted hover:text-rose-400 hover:bg-hover cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {selectedConn?.engine === 'sqlserver' && (
                    <label className="block space-y-1">
                      <span className="text-ink-secondary">
                        Esquema específico (opcional — 1 sesión por esquema)
                      </span>
                      {loadedSchema && loadedSchema.schemas.length > 0 ? (
                        <select
                          value={savedSchemaFilter}
                          onChange={(e) => setSavedSchemaFilter(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-md bg-code border border-line-strong focus:border-copper-500 text-ink-primary font-mono focus:outline-none"
                        >
                          <option value="">
                            Todos los esquemas ({loadedSchema.schemas.length})
                          </option>
                          {loadedSchema.schemas.map((s) => (
                            <option key={s} value={s}>
                              Solo esquema [{s}]
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          value={savedSchemaFilter}
                          onChange={(e) => setSavedSchemaFilter(e.target.value)}
                          placeholder="Ej. dbo, ventas, rrhh (vacío = todos)"
                          className="w-full px-2.5 py-1.5 rounded-md bg-code border border-line-strong focus:border-copper-500 text-ink-primary font-mono focus:outline-none"
                        />
                      )}
                    </label>
                  )}

                  <label className="block space-y-1">
                    <span className="text-ink-secondary">Nombre de la sesión (opcional)</span>
                    <input
                      value={savedCustomTitle}
                      onChange={(e) => setSavedCustomTitle(e.target.value)}
                      placeholder={
                        selectedConn
                          ? savedSchemaFilter
                            ? `${selectedConn.name} [${savedSchemaFilter}]`
                            : selectedConn.name
                          : 'Ej. Ventas Prod'
                      }
                      className="w-full px-2.5 py-1.5 rounded-md bg-code border border-line-strong focus:border-copper-500 text-ink-primary placeholder-ink-muted focus:outline-none"
                    />
                  </label>

                  <button
                    onClick={handleOpenExisting}
                    disabled={busy || !selectedConnId}
                    className="w-full py-2 rounded-md bg-copper-500 hover:bg-copper-400 disabled:opacity-50 text-canvas font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    {busy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Database className="w-3.5 h-3.5" />
                    )}
                    Abrir sesión con esta BD
                  </button>
                </>
              )}
            </div>
          )}

          {error && (
            <div className="p-2.5 rounded-md bg-rose-500/10 border border-rose-500/40 text-rose-300 font-mono text-[11px]">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
