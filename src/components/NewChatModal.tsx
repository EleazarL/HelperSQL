import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  ChevronRight,
  Database,
  Eye,
  EyeOff,
  Link2,
  Loader2,
  Pencil,
  Server,
  ShieldCheck,
  Trash2,
  X
} from 'lucide-react';
import {
  getDefaultPort,
  getEngineDisplay,
  parseConnectionUri
} from '../../electron/services/connectionUri';
import { DatabaseSchema, DbEngine, SqlConnectionConfig } from '../types';

export type NewSessionModalTab = 'new' | 'saved' | DbEngine;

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
}

function emptyConnection(engine: DbEngine = 'postgres'): SqlConnectionConfig {
  return {
    id: `conn-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    name: '',
    engine,
    server: engine === 'sqlserver' ? 'localhost' : '',
    port: getDefaultPort(engine),
    instanceName: '',
    database: engine === 'postgres' ? 'postgres' : '',
    authMode: 'sql',
    username: '',
    password: '',
    domain: '',
    encrypt: true,
    trustServerCertificate: true
  };
}

const ENGINE_OPTIONS: Array<{ id: DbEngine; label: string; sub: string }> = [
  { id: 'postgres', label: 'PostgreSQL', sub: 'Supabase · Neon' },
  { id: 'sqlserver', label: 'SQL Server', sub: 'Local · Azure SQL' },
  { id: 'mysql', label: 'MySQL', sub: 'MySQL · MariaDB' }
];

export const NewChatModal: React.FC<NewChatModalProps> = ({
  open,
  initialTab,
  connections,
  schemasByConn,
  onClose,
  onSaveConnectionAndOpenSession,
  onCreateChatFromConnection,
  onDeleteConnection
}) => {
  const [tab, setTab] = useState<'new' | 'saved'>('new');

  // Connection form state
  const [form, setForm] = useState<SqlConnectionConfig>(emptyConnection('postgres'));
  const [uriInput, setUriInput] = useState('');
  const [schemaFilter, setSchemaFilter] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [testing, setTesting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  // Saved connections tab state
  const [selectedConnId, setSelectedConnId] = useState<string>('');
  const [savedSchemaFilter, setSavedSchemaFilter] = useState<string>('');
  const [savedCustomTitle, setSavedCustomTitle] = useState<string>('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      const requestedEngine: DbEngine | null =
        initialTab === 'sqlserver' || initialTab === 'postgres' || initialTab === 'mysql'
          ? initialTab
          : null;

      const resolvedTab: 'new' | 'saved' =
        initialTab === 'saved'
          ? 'saved'
          : requestedEngine || initialTab === 'new' || connections.length === 0
          ? 'new'
          : 'saved';

      setTab(resolvedTab);
      setForm(emptyConnection(requestedEngine || 'postgres'));
      setUriInput('');
      setSchemaFilter('');
      setStatusMsg(null);
      setShowPass(false);
      setShowAdvanced(false);

      setSelectedConnId(connections[0]?.id || '');
      setSavedSchemaFilter('');
      setSavedCustomTitle('');
      setError(null);
    }
  }, [open, initialTab, connections.length]);

  if (!open) return null;

  const selectedConn = connections.find((c) => c.id === selectedConnId);
  const loadedSchema = selectedConnId ? schemasByConn[selectedConnId] : undefined;
  const engineMeta = getEngineDisplay(form.engine);

  const handleSelectEngine = (nextEngine: DbEngine) => {
    setForm((prev) => {
      const prevDefaultPort = getDefaultPort(prev.engine);
      const keepCustomPort = prev.port && prev.port !== prevDefaultPort;
      const nextDb =
        nextEngine === 'postgres' && (!prev.database || prev.database === 'postgres')
          ? 'postgres'
          : prev.database === 'postgres' && nextEngine !== 'postgres'
          ? ''
          : prev.database;
      const nextServer =
        nextEngine === 'sqlserver' && !prev.server
          ? 'localhost'
          : nextEngine !== 'sqlserver' && prev.server === 'localhost'
          ? ''
          : prev.server;
      return {
        ...prev,
        engine: nextEngine,
        server: nextServer,
        database: nextDb,
        port: keepCustomPort ? prev.port : getDefaultPort(nextEngine),
        authMode: nextEngine === 'sqlserver' ? prev.authMode : 'sql'
      };
    });
    if (nextEngine === 'mysql') setSchemaFilter('');
    setStatusMsg(null);
  };

  const applyUriString = (raw: string) => {
    const res = parseConnectionUri(raw);
    if (!res.ok || !res.engine) {
      setStatusMsg({ ok: false, text: res.error || 'No se pudo leer la cadena de conexión.' });
      return;
    }

    setForm((prev) => ({
      ...prev,
      engine: res.engine!,
      server: res.server || prev.server,
      port: res.port || getDefaultPort(res.engine!),
      instanceName: res.instanceName || '',
      database: res.database || prev.database,
      username: res.username || prev.username,
      password: res.password !== undefined && res.password !== '' ? res.password : prev.password,
      encrypt: res.encrypt ?? true,
      trustServerCertificate: true,
      authMode: 'sql',
      name:
        prev.name ||
        (res.isSupabase ? 'Supabase' : res.database || res.server || '')
    }));

    // Clear raw URI immediately so credentials don't remain visible in plain text
    setUriInput('');

    if (res.passwordPlaceholderDetected) {
      setStatusMsg({
        ok: true,
        text: res.isSupabase
          ? 'Datos de Supabase completados. Escribe tu contraseña real abajo y pulsa Probar conexión.'
          : 'Datos completados desde la URI. Escribe tu contraseña real abajo para conectar.'
      });
      setTimeout(() => passwordInputRef.current?.focus(), 40);
    } else {
      setStatusMsg({
        ok: true,
        text: `Datos cargados (${getEngineDisplay(res.engine).fullLabel} · puerto ${res.port}). Pulsa Probar conexión.`
      });
    }
  };

  const handleTestConnection = async () => {
    if (!form.server.trim() || !form.database.trim()) {
      setStatusMsg({ ok: false, text: 'Indica al menos Servidor y Base de datos.' });
      return;
    }
    setTesting(true);
    setStatusMsg(null);
    try {
      const res = await window.helperSql.testConnection(form);
      if (res.ok) {
        setStatusMsg({
          ok: true,
          text: `Conexión exitosa: ${res.version || `${engineMeta.fullLabel} listo`}`
        });
      } else {
        setStatusMsg({ ok: false, text: res.error || 'No se pudo conectar.' });
      }
    } catch (err) {
      setStatusMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setTesting(false);
    }
  };

  const handleSaveAndOpen = async () => {
    if (!form.server.trim() || !form.database.trim()) {
      setStatusMsg({ ok: false, text: 'Indica al menos Servidor y Base de datos.' });
      return;
    }
    setBusy(true);
    setStatusMsg(null);
    setError(null);
    try {
      const cleanSchema = form.engine === 'mysql' ? '' : schemaFilter.trim();
      const normalized: SqlConnectionConfig = {
        ...form,
        name: form.name.trim() || form.database.trim()
      };
      await onSaveConnectionAndOpenSession(
        normalized,
        cleanSchema || undefined,
        cleanSchema ? `${normalized.name} (${cleanSchema})` : normalized.name
      );
      onClose();
    } catch (err) {
      setStatusMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleOpenExisting = async () => {
    if (!selectedConnId) return;
    setBusy(true);
    setError(null);
    try {
      const cleanSchema = selectedConn?.engine === 'mysql' ? undefined : savedSchemaFilter || undefined;
      await onCreateChatFromConnection(
        selectedConnId,
        cleanSchema,
        savedCustomTitle.trim() || undefined
      );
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

        {/* Clean 2-Tab Navigation */}
        <div className="px-3 pt-1 bg-rail/60 border-b border-line-subtle flex gap-1 overflow-x-auto whitespace-nowrap shrink-0">
          <button
            onClick={() => {
              setTab('new');
              setError(null);
            }}
            className={`px-3 py-2 border-b-2 font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'new'
                ? 'border-copper-500 text-copper-300'
                : 'border-transparent text-ink-secondary hover:text-ink-primary'
            }`}
          >
            <Server className="w-3.5 h-3.5" />
            Nueva conexión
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
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {tab === 'new' && (
            <div className="space-y-3.5">
              {/* Step 1: 3-Engine Selector */}
              <div className="grid grid-cols-3 gap-2">
                {ENGINE_OPTIONS.map((opt) => {
                  const active = form.engine === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectEngine(opt.id)}
                      className={`px-2.5 py-2 rounded-md border text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-copper-500/15 border-copper-500/70 text-ink-primary'
                          : 'bg-code border-line-subtle text-ink-secondary hover:border-line-strong hover:text-ink-primary'
                      }`}
                    >
                      <div className="font-semibold text-xs truncate">{opt.label}</div>
                      <div className="text-[10px] font-mono text-ink-muted truncate mt-0.5">
                        {opt.sub}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Quick Smart URI Paste Bar */}
              <div className="p-2.5 rounded-md bg-code border border-line-subtle space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1.5 text-ink-secondary font-medium">
                    <Link2 className="w-3.5 h-3.5 text-copper-400 shrink-0" />
                    Pegar Connection String / URI (opcional)
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-mono text-jade-400 shrink-0">
                    <ShieldCheck className="w-3 h-3" />
                    Solo lectura
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    value={uriInput}
                    onChange={(e) => setUriInput(e.target.value)}
                    onPaste={(e) => {
                      const pasted = e.clipboardData.getData('text');
                      if (pasted && (pasted.includes('://') || /server\s*=/i.test(pasted))) {
                        e.preventDefault();
                        applyUriString(pasted);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && uriInput.trim()) {
                        e.preventDefault();
                        applyUriString(uriInput);
                      }
                    }}
                    placeholder={
                      form.engine === 'postgres'
                        ? 'postgresql://postgres.ref:[PASSWORD]@aws-....pooler.supabase.com:5432/postgres'
                        : form.engine === 'mysql'
                        ? 'mysql://usuario:clave@servidor:3306/base_datos'
                        : 'mssql://usuario:clave@servidor:1433/VentasDB'
                    }
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded bg-canvas border border-line-strong focus:border-copper-500 text-ink-primary placeholder-ink-muted font-mono text-[11px] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => applyUriString(uriInput)}
                    disabled={!uriInput.trim()}
                    className="px-2.5 py-1.5 rounded bg-elevated hover:bg-hover disabled:opacity-40 border border-line-subtle text-ink-primary font-medium cursor-pointer shrink-0 transition-colors"
                  >
                    Llenar
                  </button>
                </div>
              </div>

              {/* Essential 4 Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span className="text-ink-secondary">Servidor / Host *</span>
                  <input
                    value={form.server}
                    onChange={(e) => setForm({ ...form, server: e.target.value })}
                    placeholder={engineMeta.placeholderHost}
                    className="w-full px-2.5 py-1.5 rounded-md bg-code border border-line-strong focus:border-copper-500 text-ink-primary placeholder-ink-muted font-mono focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ink-secondary">Base de datos *</span>
                  <input
                    value={form.database}
                    onChange={(e) => setForm({ ...form, database: e.target.value })}
                    placeholder={engineMeta.placeholderDb}
                    className="w-full px-2.5 py-1.5 rounded-md bg-code border border-line-strong focus:border-copper-500 text-ink-primary placeholder-ink-muted font-mono focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ink-secondary">Usuario *</span>
                  <input
                    value={form.username}
                    onChange={(e) => setForm({ ...form, username: e.target.value })}
                    placeholder={engineMeta.placeholderUser}
                    className="w-full px-2.5 py-1.5 rounded-md bg-code border border-line-strong focus:border-copper-500 text-ink-primary placeholder-ink-muted font-mono focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-ink-secondary">Contraseña (cifrada DPAPI)</span>
                  <div className="flex items-center bg-code border border-line-strong focus-within:border-copper-500 rounded-md">
                    <input
                      ref={passwordInputRef}
                      type={showPass ? 'text' : 'password'}
                      value={form.password || ''}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      placeholder="••••••••"
                      className="flex-1 px-2.5 py-1.5 bg-transparent text-ink-primary placeholder-ink-muted focus:outline-none min-w-0"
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

              {/* Collapsible Advanced Options (keeps default form ultra-clean) */}
              <div className="rounded-md border border-line-subtle bg-code/50 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="w-full px-3 py-2 flex items-center justify-between gap-2 text-ink-secondary hover:text-ink-primary hover:bg-hover/40 cursor-pointer transition-colors"
                >
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    {showAdvanced ? (
                      <ChevronDown className="w-3.5 h-3.5 text-copper-400" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-ink-muted" />
                    )}
                    Opciones avanzadas
                  </span>
                  <span className="font-mono text-[10px] text-ink-muted truncate">
                    Puerto {form.port} · {form.encrypt ? 'SSL activo' : 'Sin SSL'}
                    {schemaFilter.trim() ? ` · [${schemaFilter.trim()}]` : ''}
                  </span>
                </button>

                {showAdvanced && (
                  <div className="px-3 pb-3 pt-2 border-t border-line-subtle space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="space-y-1">
                        <span className="text-ink-secondary">Nombre de la sesión (opcional)</span>
                        <input
                          value={form.name}
                          onChange={(e) => setForm({ ...form, name: e.target.value })}
                          placeholder={form.database || 'Ej. Producción'}
                          className="w-full px-2.5 py-1.5 rounded-md bg-code border border-line-strong focus:border-copper-500 text-ink-primary placeholder-ink-muted focus:outline-none"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-ink-secondary">Puerto</span>
                        <input
                          type="number"
                          min={1}
                          max={65535}
                          value={form.port}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              port: Number(e.target.value) || getDefaultPort(form.engine)
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-md bg-code border border-line-strong focus:border-copper-500 text-ink-primary font-mono focus:outline-none"
                        />
                      </label>

                      {form.engine !== 'mysql' && (
                        <label className="space-y-1">
                          <span className="text-ink-secondary">Esquema específico (opcional)</span>
                          <input
                            value={schemaFilter}
                            onChange={(e) => setSchemaFilter(e.target.value)}
                            placeholder={engineMeta.placeholderSchema}
                            className="w-full px-2.5 py-1.5 rounded-md bg-code border border-line-strong focus:border-copper-500 text-ink-primary placeholder-ink-muted font-mono focus:outline-none"
                          />
                        </label>
                      )}

                      {form.engine === 'sqlserver' && (
                        <label className="space-y-1">
                          <span className="text-ink-secondary">Autenticación</span>
                          <select
                            value={form.authMode}
                            onChange={(e) =>
                              setForm({ ...form, authMode: e.target.value as 'sql' | 'ntlm' })
                            }
                            className="w-full px-2.5 py-1.5 rounded-md bg-code border border-line-strong focus:border-copper-500 text-ink-primary focus:outline-none"
                          >
                            <option value="sql">Usuario y contraseña SQL</option>
                            <option value="ntlm">Windows / Dominio (NTLM)</option>
                          </select>
                        </label>
                      )}

                      {form.engine === 'sqlserver' && form.authMode === 'ntlm' && (
                        <label className="space-y-1 sm:col-span-2">
                          <span className="text-ink-secondary">Dominio Windows</span>
                          <input
                            value={form.domain || ''}
                            onChange={(e) => setForm({ ...form, domain: e.target.value })}
                            placeholder="EMPRESA"
                            className="w-full px-2.5 py-1.5 rounded-md bg-code border border-line-strong focus:border-copper-500 text-ink-primary font-mono focus:outline-none"
                          />
                        </label>
                      )}
                    </div>

                    <label className="inline-flex items-center gap-2 text-ink-secondary cursor-pointer pt-0.5">
                      <input
                        type="checkbox"
                        checked={form.encrypt}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            encrypt: e.target.checked,
                            trustServerCertificate: e.target.checked
                          })
                        }
                        className="accent-copper-500"
                      />
                      Conexión cifrada SSL / TLS (recomendado para Supabase, Azure y servidores remotos)
                    </label>
                  </div>
                )}
              </div>

              {statusMsg && (
                <div
                  className={`p-2.5 rounded-md border leading-relaxed break-words ${
                    statusMsg.ok
                      ? 'bg-jade-500/10 border-jade-500/40 text-jade-300'
                      : 'bg-rose-500/10 border-rose-500/40 text-rose-300'
                  }`}
                >
                  {statusMsg.text}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  onClick={handleTestConnection}
                  disabled={testing || busy}
                  className="px-3 py-2 rounded-md bg-elevated hover:bg-hover border border-line-subtle text-ink-primary font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  {testing && <Loader2 className="w-3.5 h-3.5 animate-spin text-copper-400" />}
                  Probar conexión
                </button>
                <button
                  onClick={handleSaveAndOpen}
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

          {tab === 'saved' && (
            <div className="space-y-3">
              {connections.length === 0 ? (
                <div className="p-5 rounded-lg bg-code border border-line-subtle text-center space-y-2">
                  <p className="text-ink-primary font-medium">Aún no tienes bases de datos guardadas.</p>
                  <p className="text-ink-secondary">
                    Configura tu servidor en{' '}
                    <strong className="text-ink-primary">Nueva conexión</strong> (PostgreSQL /
                    Supabase, SQL Server o MySQL) y quedará listo para abrir sesiones en 1 clic.
                  </p>
                </div>
              ) : (
                <>
                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                    {connections.map((c) => {
                      const selected = c.id === selectedConnId;
                      const meta = getEngineDisplay(c.engine);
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
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`inline-block w-2 h-2 rounded-full shrink-0 ${
                                  c.engine === 'postgres'
                                    ? 'bg-jade-500'
                                    : c.engine === 'mysql'
                                    ? 'bg-copper-300'
                                    : 'bg-copper-500'
                                }`}
                              />
                              <span className="font-medium truncate">{c.name}</span>
                              <span className="px-1 py-px rounded bg-elevated border border-line-subtle text-[9px] font-mono uppercase text-ink-secondary shrink-0">
                                {meta.shortLabel}
                              </span>
                            </div>
                            <div className="text-[10px] font-mono text-ink-muted truncate pl-3.5 mt-0.5">
                              {`${c.server}:${c.port} · ${c.database}`}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setForm(c);
                                setStatusMsg(null);
                                setShowAdvanced(false);
                                setTab('new');
                              }}
                              title="Editar conexión"
                              className="p-1 rounded text-ink-muted hover:text-copper-300 hover:bg-hover cursor-pointer transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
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

                  {selectedConn && selectedConn.engine !== 'mysql' && (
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
                          placeholder={getEngineDisplay(selectedConn.engine).placeholderSchema}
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
