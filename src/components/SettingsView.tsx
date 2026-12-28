import React, { useEffect, useState } from 'react';
import {
  ArrowDownCircle,
  Check,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  FileCode2,
  FolderOpen,
  Loader2,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2
} from 'lucide-react';
import {
  AiProvider,
  AppSettings,
  DbEngine,
  SqlConnectionConfig,
  UpdateCheckResult
} from '../types';

export type SettingsTab = 'sql' | 'ai' | 'updates';

interface SettingsViewProps {
  initialTab?: SettingsTab;
  settings: AppSettings;
  appVersion: string;
  updateInfo: UpdateCheckResult | null;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onConnectAndOpenSession: (connId: string) => Promise<void>;
  onAddSqliteFiles: (files: Array<{ name: string; filePath: string }>) => Promise<void>;
  onCheckForUpdates: () => Promise<UpdateCheckResult>;
}

function emptyConnection(engine: DbEngine = 'sqlserver'): SqlConnectionConfig {
  return {
    id: `conn-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    name: engine === 'sqlite' ? 'Mi SQLite' : 'Mi SQL Server',
    engine,
    server: 'localhost',
    port: 1433,
    instanceName: '',
    database: '',
    authMode: 'sql',
    username: '',
    password: '',
    domain: '',
    encrypt: true,
    trustServerCertificate: true,
    filePath: ''
  };
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  initialTab = 'sql',
  settings,
  appVersion,
  updateInfo,
  onSaveSettings,
  onConnectAndOpenSession,
  onAddSqliteFiles,
  onCheckForUpdates
}) => {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [editingConn, setEditingConn] = useState<SqlConnectionConfig>(
    settings.connections[0] || emptyConnection('sqlserver')
  );
  const [showSqlPass, setShowSqlPass] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [testingSql, setTestingSql] = useState(false);
  const [sqlTestMsg, setSqlTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [testingAi, setTestingAi] = useState(false);
  const [aiTestMsg, setAiTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  // Updater state
  const [checkingUpd, setCheckingUpd] = useState(false);
  const [downloadingUpd, setDownloadingUpd] = useState(false);
  const [downloadPct, setDownloadPct] = useState(0);
  const [updStatusMsg, setUpdStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  useEffect(() => {
    const unsub = window.helperSql.onUpdateProgress((pct) => setDownloadPct(pct));
    return unsub;
  }, []);

  const upsertConnection = (conn: SqlConnectionConfig): AppSettings => {
    const exists = draft.connections.some((c) => c.id === conn.id);
    const nextConns = exists
      ? draft.connections.map((c) => (c.id === conn.id ? conn : c))
      : [...draft.connections, conn];
    return { ...draft, connections: nextConns };
  };

  const handleTestSql = async () => {
    setTestingSql(true);
    setSqlTestMsg(null);
    try {
      const res = await window.helperSql.testConnection(editingConn);
      if (res.ok) {
        setSqlTestMsg({ ok: true, text: `Conexión exitosa: ${res.version || 'BD lista'}` });
      } else {
        setSqlTestMsg({ ok: false, text: res.error || 'No se pudo conectar.' });
      }
    } catch (err) {
      setSqlTestMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setTestingSql(false);
    }
  };

  const handleSaveAndConnect = async () => {
    if (editingConn.engine === 'sqlite') {
      if (!editingConn.filePath?.trim()) {
        setSqlTestMsg({ ok: false, text: 'Selecciona primero un archivo SQLite (.db / .sqlite).' });
        return;
      }
    } else if (!editingConn.server.trim() || !editingConn.database.trim()) {
      setSqlTestMsg({ ok: false, text: 'Indica al menos Servidor y Base de datos.' });
      return;
    }

    setSaving(true);
    setSqlTestMsg(null);
    try {
      const normalized: SqlConnectionConfig =
        editingConn.engine === 'sqlite'
          ? {
              ...editingConn,
              database:
                editingConn.database.trim() ||
                editingConn.filePath?.split(/[\\/]/).pop() ||
                'sqlite.db'
            }
          : editingConn;
      const updated = upsertConnection(normalized);
      setDraft(updated);
      await onSaveSettings(updated);
      await onConnectAndOpenSession(normalized.id);
      setSqlTestMsg({ ok: true, text: 'Conexión guardada y sesión abierta.' });
    } catch (err) {
      setSqlTestMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setSaving(false);
    }
  };

  const handlePickSingleSqlite = async () => {
    const res = await window.helperSql.pickSqliteFile();
    if (res.canceled || res.files.length === 0) return;
    const f = res.files[0];
    setEditingConn({
      ...emptyConnection('sqlite'),
      id: editingConn.engine === 'sqlite' ? editingConn.id : `conn-${Date.now()}`,
      name: f.name.replace(/\.(db|sqlite|sqlite3|db3)$/i, ''),
      database: f.name,
      filePath: f.filePath
    });
  };

  const handlePickSqliteFolder = async () => {
    const res = await window.helperSql.pickSqliteFolder();
    if (res.canceled) return;
    if (res.files.length === 0) {
      setSqlTestMsg({ ok: false, text: 'No se encontraron archivos .db / .sqlite en esa carpeta.' });
      return;
    }
    setSaving(true);
    try {
      await onAddSqliteFiles(res.files);
    } catch (err) {
      setSqlTestMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteConn = async (id: string) => {
    const nextConns = draft.connections.filter((c) => c.id !== id);
    const updated: AppSettings = {
      ...draft,
      connections: nextConns,
      activeConnectionId: draft.activeConnectionId === id ? null : draft.activeConnectionId
    };
    setDraft(updated);
    setEditingConn(nextConns[0] || emptyConnection('sqlserver'));
    await onSaveSettings(updated);
  };

  const handleTestAi = async () => {
    setTestingAi(true);
    setAiTestMsg(null);
    try {
      const res = await window.helperSql.testAi(draft.ai);
      if (res.ok) setAiTestMsg({ ok: true, text: `IA verificada: ${res.reply}` });
      else setAiTestMsg({ ok: false, text: res.error || 'Error al probar API de IA.' });
    } catch (err) {
      setAiTestMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setTestingAi(false);
    }
  };

  const handleCheckUpdateClick = async () => {
    setCheckingUpd(true);
    setUpdStatusMsg(null);
    try {
      const res = await onCheckForUpdates();
      if (res.error) setUpdStatusMsg(`No se pudo comprobar: ${res.error}`);
      else if (res.hasUpdate) setUpdStatusMsg(`¡Nueva versión disponible: v${res.latestVersion}!`);
      else setUpdStatusMsg(`Tienes la versión más reciente (v${res.currentVersion}).`);
    } finally {
      setCheckingUpd(false);
    }
  };

  const handleInstallUpdateClick = async () => {
    if (!updateInfo?.downloadUrl || !updateInfo.assetName) return;
    setDownloadingUpd(true);
    setDownloadPct(0);
    setUpdStatusMsg('Descargando actualización desde GitHub...');
    try {
      const res = await window.helperSql.downloadAndInstallUpdate(
        updateInfo.downloadUrl,
        updateInfo.assetName,
        updateInfo.isPortable
      );
      if (res.ok) setUpdStatusMsg(res.message || 'Actualización lista.');
      else setUpdStatusMsg(`Error: ${res.error}`);
    } finally {
      setDownloadingUpd(false);
    }
  };

  const handleSaveAll = async () => {
    setSaving(true);
    try {
      let next = draft;
      if (
        (editingConn.engine === 'sqlserver' && editingConn.server.trim() && editingConn.database.trim()) ||
        (editingConn.engine === 'sqlite' && editingConn.filePath?.trim())
      ) {
        next = upsertConnection(editingConn);
      }
      await onSaveSettings(next);
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 1800);
    } finally {
      setSaving(false);
    }
  };

  const defaultModels: Record<AiProvider, string[]> = {
    openai: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1'],
    gemini: ['gemini-2.0-flash', 'gemini-2.5-flash', 'gemini-2.5-pro'],
    azure: ['gpt-4o-mini', 'gpt-4o']
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-slate-950 text-xs">
      {/* Header */}
      <div className="px-3 py-2.5 bg-slate-900/70 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Settings className="w-4 h-4 text-sky-400 shrink-0" />
          <div className="min-w-0">
            <h2 className="font-semibold text-sm text-slate-100 truncate">Configuración</h2>
            <p className="text-[11px] text-slate-400 truncate">
              Conexiones, IA en la nube y actualizaciones (v{appVersion})
            </p>
          </div>
        </div>
        <button
          onClick={handleSaveAll}
          disabled={saving}
          className="px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          {saving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : savedBanner ? (
            <Check className="w-3.5 h-3.5 text-emerald-300" />
          ) : null}
          {savedBanner ? 'Guardado' : 'Guardar cambios'}
        </button>
      </div>

      {/* Sub-Tabs */}
      <div className="px-3 pt-1 bg-slate-900/40 border-b border-slate-800 flex gap-1 overflow-x-auto whitespace-nowrap shrink-0">
        <button
          onClick={() => setTab('sql')}
          className={`px-2.5 py-2 border-b-2 font-medium inline-flex items-center gap-1.5 cursor-pointer ${
            tab === 'sql'
              ? 'border-sky-400 text-sky-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Database className="w-3.5 h-3.5" />
          Bases de datos
        </button>
        <button
          onClick={() => setTab('ai')}
          className={`px-2.5 py-2 border-b-2 font-medium inline-flex items-center gap-1.5 cursor-pointer ${
            tab === 'ai'
              ? 'border-sky-400 text-sky-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          IA en la nube
        </button>
        <button
          onClick={() => setTab('updates')}
          className={`px-2.5 py-2 border-b-2 font-medium inline-flex items-center gap-1.5 cursor-pointer ${
            tab === 'updates'
              ? 'border-sky-400 text-sky-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          General y Actualizaciones
          {updateInfo?.hasUpdate && (
            <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
          )}
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-4">
        <div className="max-w-2xl space-y-4">
          {tab === 'sql' && (
            <div className="space-y-3.5">
              {/* Saved Connections Pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                {draft.connections.map((c) => (
                  <div
                    key={c.id}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border ${
                      editingConn.id === c.id
                        ? 'bg-sky-500/20 border-sky-500 text-sky-200'
                        : 'bg-slate-900 border-slate-800 text-slate-300'
                    }`}
                  >
                    <button
                      onClick={() => {
                        setEditingConn(c);
                        setSqlTestMsg(null);
                      }}
                      className="cursor-pointer"
                    >
                      [{c.engine === 'sqlite' ? 'SQLite' : 'MSSQL'}] {c.name}
                    </button>
                    <button
                      onClick={() => handleDeleteConn(c.id)}
                      className="text-slate-500 hover:text-rose-400 cursor-pointer"
                      title="Eliminar conexión"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
                <button
                  onClick={() => {
                    setEditingConn(emptyConnection('sqlserver'));
                    setSqlTestMsg(null);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Nuevo SQL Server
                </button>
                <button
                  onClick={handlePickSingleSqlite}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-600/20 border border-emerald-500/40 hover:bg-emerald-600/30 text-emerald-300 cursor-pointer"
                >
                  <FileCode2 className="w-3 h-3" />
                  Archivo SQLite
                </button>
                <button
                  onClick={handlePickSqliteFolder}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-600/20 border border-emerald-500/40 hover:bg-emerald-600/30 text-emerald-300 cursor-pointer"
                >
                  <FolderOpen className="w-3 h-3" />
                  Carpeta SQLite
                </button>
              </div>

              {editingConn.engine === 'sqlite' ? (
                <div className="space-y-3 p-3 rounded-lg bg-slate-900 border border-slate-800">
                  <div className="font-semibold text-emerald-400">
                    Conexión SQLite (solo lectura en memoria)
                  </div>
                  <label className="block space-y-1">
                    <span className="text-slate-400">Nombre amigable</span>
                    <input
                      value={editingConn.name}
                      onChange={(e) => setEditingConn({ ...editingConn, name: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-slate-400">Ruta del archivo (.db / .sqlite / .sqlite3)</span>
                    <div className="flex gap-1.5">
                      <input
                        value={editingConn.filePath || ''}
                        onChange={(e) =>
                          setEditingConn({
                            ...editingConn,
                            filePath: e.target.value,
                            database: e.target.value.split(/[\\/]/).pop() || ''
                          })
                        }
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100 font-mono"
                      />
                      <button
                        type="button"
                        onClick={handlePickSingleSqlite}
                        className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer shrink-0"
                      >
                        Examinar
                      </button>
                    </div>
                  </label>
                </div>
              ) : (
                <div className="space-y-3 p-3 rounded-lg bg-slate-900 border border-slate-800">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="space-y-1">
                      <span className="text-slate-400">Nombre amigable</span>
                      <input
                        value={editingConn.name}
                        onChange={(e) => setEditingConn({ ...editingConn, name: e.target.value })}
                        placeholder="Ej. Producción Ventas"
                        className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-400">Base de datos</span>
                      <input
                        value={editingConn.database}
                        onChange={(e) => setEditingConn({ ...editingConn, database: e.target.value })}
                        placeholder="Ej. VentasDB"
                        className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-400">Servidor (o HOST\INSTANCIA)</span>
                      <input
                        value={editingConn.server}
                        onChange={(e) => setEditingConn({ ...editingConn, server: e.target.value })}
                        placeholder="SRV-SQL01 o 192.168.1.10"
                        className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-400">Puerto</span>
                      <input
                        type="number"
                        value={editingConn.port}
                        onChange={(e) =>
                          setEditingConn({ ...editingConn, port: Number(e.target.value) || 1433 })
                        }
                        className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-400">Autenticación</span>
                      <select
                        value={editingConn.authMode}
                        onChange={(e) =>
                          setEditingConn({ ...editingConn, authMode: e.target.value as 'sql' | 'ntlm' })
                        }
                        className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100"
                      >
                        <option value="sql">SQL Server</option>
                        <option value="ntlm">Windows / Dominio (NTLM)</option>
                      </select>
                    </label>
                    {editingConn.authMode === 'ntlm' && (
                      <label className="space-y-1">
                        <span className="text-slate-400">Dominio Windows</span>
                        <input
                          value={editingConn.domain || ''}
                          onChange={(e) => setEditingConn({ ...editingConn, domain: e.target.value })}
                          placeholder="EMPRESA"
                          className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100"
                        />
                      </label>
                    )}
                    <label className="space-y-1">
                      <span className="text-slate-400">Usuario</span>
                      <input
                        value={editingConn.username}
                        onChange={(e) => setEditingConn({ ...editingConn, username: e.target.value })}
                        placeholder="helpersql_reader"
                        className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-400">Contraseña (Windows DPAPI)</span>
                      <div className="flex items-center bg-slate-950 border border-slate-700 rounded">
                        <input
                          type={showSqlPass ? 'text' : 'password'}
                          value={editingConn.password || ''}
                          onChange={(e) => setEditingConn({ ...editingConn, password: e.target.value })}
                          className="flex-1 px-2.5 py-1.5 bg-transparent text-slate-100 focus:outline-none min-w-0"
                        />
                        <button
                          type="button"
                          onClick={() => setShowSqlPass((v) => !v)}
                          className="px-2 text-slate-400 hover:text-slate-200 cursor-pointer"
                        >
                          {showSqlPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </label>
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingConn.encrypt}
                        onChange={(e) => setEditingConn({ ...editingConn, encrypt: e.target.checked })}
                        className="accent-sky-500"
                      />
                      Cifrar TLS
                    </label>
                    <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingConn.trustServerCertificate}
                        onChange={(e) =>
                          setEditingConn({ ...editingConn, trustServerCertificate: e.target.checked })
                        }
                        className="accent-sky-500"
                      />
                      Confiar en certificado interno
                    </label>
                  </div>
                </div>
              )}

              {sqlTestMsg && (
                <div
                  className={`p-2.5 rounded-lg border ${
                    sqlTestMsg.ok
                      ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                      : 'bg-rose-500/10 border-rose-500/40 text-rose-300'
                  }`}
                >
                  {sqlTestMsg.text}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  onClick={handleTestSql}
                  disabled={testingSql}
                  className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {testingSql && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Probar conexión
                </button>
                <button
                  onClick={handleSaveAndConnect}
                  disabled={saving}
                  className="px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Guardar y abrir sesión
                </button>
              </div>
            </div>
          )}

          {tab === 'ai' && (
            <div className="space-y-3 p-3 rounded-lg bg-slate-900 border border-slate-800">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-slate-400">Proveedor de IA en la nube</span>
                  <select
                    value={draft.ai.provider}
                    onChange={(e) => {
                      const provider = e.target.value as AiProvider;
                      setDraft({
                        ...draft,
                        ai: { ...draft.ai, provider, model: defaultModels[provider][0] }
                      });
                    }}
                    className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100"
                  >
                    <option value="openai">OpenAI (ChatGPT API)</option>
                    <option value="gemini">Google Gemini API</option>
                    <option value="azure">Azure OpenAI (corporativo)</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-slate-400">
                    {draft.ai.provider === 'azure' ? 'Deployment' : 'Modelo'}
                  </span>
                  <input
                    list="ai-model-suggestions"
                    value={draft.ai.provider === 'azure' ? draft.ai.azureDeployment || '' : draft.ai.model}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        ai:
                          draft.ai.provider === 'azure'
                            ? { ...draft.ai, azureDeployment: e.target.value, model: e.target.value }
                            : { ...draft.ai, model: e.target.value }
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100"
                  />
                  <datalist id="ai-model-suggestions">
                    {defaultModels[draft.ai.provider].map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                </label>
              </div>

              {draft.ai.provider === 'azure' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="text-slate-400">Azure Endpoint</span>
                    <input
                      value={draft.ai.azureEndpoint || ''}
                      onChange={(e) =>
                        setDraft({ ...draft, ai: { ...draft.ai, azureEndpoint: e.target.value } })
                      }
                      placeholder="https://mi-recurso.openai.azure.com"
                      className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">API Version</span>
                    <input
                      value={draft.ai.azureApiVersion || '2024-06-01'}
                      onChange={(e) =>
                        setDraft({ ...draft, ai: { ...draft.ai, azureApiVersion: e.target.value } })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100"
                    />
                  </label>
                </div>
              )}

              <label className="block space-y-1">
                <span className="text-slate-400">API Key (cifrada con Windows DPAPI)</span>
                <div className="flex items-center bg-slate-950 border border-slate-700 rounded">
                  <input
                    type={showApiKey ? 'text' : 'password'}
                    value={draft.ai.apiKey}
                    onChange={(e) => setDraft({ ...draft, ai: { ...draft.ai, apiKey: e.target.value } })}
                    placeholder="Pega tu API Key aquí..."
                    className="flex-1 px-2.5 py-1.5 bg-transparent text-slate-100 focus:outline-none min-w-0"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey((v) => !v)}
                    className="px-2 text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    {showApiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </label>

              {aiTestMsg && (
                <div
                  className={`p-2.5 rounded-lg border ${
                    aiTestMsg.ok
                      ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                      : 'bg-rose-500/10 border-rose-500/40 text-rose-300'
                  }`}
                >
                  {aiTestMsg.text}
                </div>
              )}

              <button
                onClick={handleTestAi}
                disabled={testingAi}
                className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                {testingAi && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Probar conexión con IA
              </button>
            </div>
          )}

          {tab === 'updates' && (
            <div className="space-y-4">
              {/* Auto-Updater Card */}
              <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-100 text-sm">
                      Actualizaciones de HelperSQL
                    </div>
                    <div className="text-slate-400 mt-0.5">
                      Instalada: <strong className="font-mono text-sky-400">v{appVersion}</strong>
                      {updateInfo && !updateInfo.error && (
                        <>
                          {' · '}Disponible en GitHub:{' '}
                          <strong className="font-mono text-slate-200">
                            v{updateInfo.latestVersion}
                          </strong>
                        </>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={handleCheckUpdateClick}
                    disabled={checkingUpd || downloadingUpd}
                    className="px-3 py-1.5 rounded-md bg-sky-600/20 border border-sky-500/40 hover:bg-sky-600/30 text-sky-200 font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${checkingUpd ? 'animate-spin' : ''}`} />
                    Verificar actualizaciones
                  </button>
                </div>

                {updStatusMsg && (
                  <div className="p-2 rounded-lg bg-slate-950 border border-slate-800 text-sky-300">
                    {updStatusMsg}
                  </div>
                )}

                {downloadingUpd && (
                  <div className="space-y-1">
                    <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 transition-all"
                        style={{ width: `${downloadPct}%` }}
                      />
                    </div>
                    <div className="text-right text-slate-400 font-mono">{downloadPct}%</div>
                  </div>
                )}

                {updateInfo?.hasUpdate && updateInfo.downloadUrl && (
                  <div className="space-y-2 pt-1">
                    {updateInfo.releaseNotes && (
                      <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-300 max-h-28 overflow-y-auto whitespace-pre-wrap text-[11px]">
                        {updateInfo.releaseNotes}
                      </div>
                    )}
                    <button
                      onClick={handleInstallUpdateClick}
                      disabled={downloadingUpd}
                      className="w-full py-2 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {downloadingUpd ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <ArrowDownCircle className="w-4 h-4" />
                      )}
                      {downloadingUpd
                        ? `Descargando v${updateInfo.latestVersion}... (${downloadPct}%)`
                        : `Actualizar y reiniciar a v${updateInfo.latestVersion}`}
                    </button>
                  </div>
                )}
              </div>

              {/* Read-only Security Banner */}
              <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                <div>
                  <strong>Solo lectura estricta siempre activa</strong> — bloquea escritura y DDL tanto en
                  SQL Server como en SQLite.
                </div>
              </div>

              {/* Preferences */}
              <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-slate-400">Atajo global de Windows</span>
                  <input
                    value={draft.globalShortcut}
                    onChange={(e) => setDraft({ ...draft, globalShortcut: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100 font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Máximo de filas</span>
                  <input
                    type="number"
                    min={10}
                    max={2000}
                    value={draft.maxRows}
                    onChange={(e) =>
                      setDraft({ ...draft, maxRows: Number(e.target.value) || 300 })
                    }
                    className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Timeout SQL (segundos)</span>
                  <input
                    type="number"
                    min={5}
                    max={120}
                    value={draft.queryTimeoutSec}
                    onChange={(e) =>
                      setDraft({ ...draft, queryTimeoutSec: Number(e.target.value) || 30 })
                    }
                    className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100"
                  />
                </label>
                <label className="flex items-center gap-2 text-slate-200 pt-2 sm:pt-4 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.alwaysOnTop}
                    onChange={(e) => setDraft({ ...draft, alwaysOnTop: e.target.checked })}
                    className="accent-sky-500"
                  />
                  Ventana siempre encima
                </label>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
