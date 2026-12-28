import React, { useState } from 'react';
import {
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import { AiProvider, AppSettings, SqlConnectionConfig } from '../types';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  onClose: () => void;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onConnectNow: (connId: string) => Promise<void>;
}

function emptyConnection(): SqlConnectionConfig {
  return {
    id: `conn-${Date.now()}`,
    name: 'Mi SQL Server',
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

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  onClose,
  onSaveSettings,
  onConnectNow
}) => {
  const [tab, setTab] = useState<'sql' | 'ai' | 'window'>('sql');
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [editingConn, setEditingConn] = useState<SqlConnectionConfig>(
    settings.connections[0] || emptyConnection()
  );
  const [showSqlPass, setShowSqlPass] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [testingSql, setTestingSql] = useState(false);
  const [sqlTestMsg, setSqlTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [testingAi, setTestingAi] = useState(false);
  const [aiTestMsg, setAiTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  if (!open) return null;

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
      const res = await window.sqlCopilot.testConnection(editingConn);
      if (res.ok) {
        setSqlTestMsg({ ok: true, text: `Conexión exitosa: ${res.version || 'SQL Server'}` });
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
    if (!editingConn.server.trim() || !editingConn.database.trim()) {
      setSqlTestMsg({ ok: false, text: 'Indica al menos Servidor y Base de datos.' });
      return;
    }
    setSaving(true);
    setSqlTestMsg(null);
    try {
      const updated = upsertConnection(editingConn);
      setDraft(updated);
      await onSaveSettings(updated);
      await onConnectNow(editingConn.id);
      setSqlTestMsg({ ok: true, text: 'Guardado y conectado correctamente.' });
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
    setEditingConn(nextConns[0] || emptyConnection());
    await onSaveSettings(updated);
  };

  const handleTestAi = async () => {
    setTestingAi(true);
    setAiTestMsg(null);
    try {
      const res = await window.sqlCopilot.testAi(draft.ai);
      if (res.ok) {
        setAiTestMsg({ ok: true, text: `IA verificada: ${res.reply}` });
      } else {
        setAiTestMsg({ ok: false, text: res.error || 'Error al probar API de IA.' });
      }
    } catch (err) {
      setAiTestMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setTestingAi(false);
    }
  };

  const handleSaveAll = async () => {
    setSaving(true);
    try {
      let next = draft;
      if (editingConn.server.trim() && editingConn.database.trim()) {
        next = upsertConnection(editingConn);
      }
      await onSaveSettings(next);
      onClose();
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
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl max-h-[90vh] bg-slate-900 border border-slate-700 rounded-xl shadow-2xl flex flex-col overflow-hidden text-xs">
        {/* Header */}
        <div className="px-4 py-3 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
          <span className="font-semibold text-sm text-slate-100">Ajustes de SQL Copilot</span>
          <button
            onClick={onClose}
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-4 pt-2 bg-slate-950/60 border-b border-slate-800 flex gap-2">
          <button
            onClick={() => setTab('sql')}
            className={`px-3 py-2 border-b-2 font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'sql'
                ? 'border-sky-400 text-sky-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            Conexiones SQL Server
          </button>
          <button
            onClick={() => setTab('ai')}
            className={`px-3 py-2 border-b-2 font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'ai'
                ? 'border-sky-400 text-sky-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            IA en la nube
          </button>
          <button
            onClick={() => setTab('window')}
            className={`px-3 py-2 border-b-2 font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'window'
                ? 'border-sky-400 text-sky-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Ventana y Seguridad
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {tab === 'sql' && (
            <div className="space-y-4">
              {/* Saved Connections List */}
              <div className="flex flex-wrap items-center gap-1.5">
                {draft.connections.map((c) => (
                  <div
                    key={c.id}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border ${
                      editingConn.id === c.id
                        ? 'bg-sky-500/20 border-sky-500 text-sky-200'
                        : 'bg-slate-950 border-slate-800 text-slate-300'
                    }`}
                  >
                    <button
                      onClick={() => {
                        setEditingConn(c);
                        setSqlTestMsg(null);
                      }}
                      className="cursor-pointer"
                    >
                      {c.name} ({c.database})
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
                    setEditingConn(emptyConnection());
                    setSqlTestMsg(null);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Nueva conexión
                </button>
              </div>

              {/* Connection Form */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-slate-400">Nombre amigable</span>
                  <input
                    value={editingConn.name}
                    onChange={(e) => setEditingConn({ ...editingConn, name: e.target.value })}
                    placeholder="Ej. Producción Ventas"
                    className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-slate-400">Base de datos</span>
                  <input
                    value={editingConn.database}
                    onChange={(e) => setEditingConn({ ...editingConn, database: e.target.value })}
                    placeholder="Ej. VentasDB"
                    className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-slate-400">Servidor (o HOST\INSTANCIA)</span>
                  <input
                    value={editingConn.server}
                    onChange={(e) => setEditingConn({ ...editingConn, server: e.target.value })}
                    placeholder="Ej. SRV-SQL01 o 192.168.1.10"
                    className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-slate-400">Puerto (si no usas instancia nombrada)</span>
                  <input
                    type="number"
                    value={editingConn.port}
                    onChange={(e) => setEditingConn({ ...editingConn, port: Number(e.target.value) || 1433 })}
                    className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-slate-400">Tipo de autenticación</span>
                  <select
                    value={editingConn.authMode}
                    onChange={(e) =>
                      setEditingConn({ ...editingConn, authMode: e.target.value as 'sql' | 'ntlm' })
                    }
                    className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100 focus:border-sky-500 focus:outline-none"
                  >
                    <option value="sql">Autenticación de SQL Server</option>
                    <option value="ntlm">Autenticación de Windows / Dominio (NTLM)</option>
                  </select>
                </label>

                {editingConn.authMode === 'ntlm' && (
                  <label className="space-y-1">
                    <span className="text-slate-400">Dominio Windows</span>
                    <input
                      value={editingConn.domain || ''}
                      onChange={(e) => setEditingConn({ ...editingConn, domain: e.target.value })}
                      placeholder="Ej. EMPRESA"
                      className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100 focus:border-sky-500 focus:outline-none"
                    />
                  </label>
                )}

                <label className="space-y-1">
                  <span className="text-slate-400">Usuario (recomendado: solo lectura)</span>
                  <input
                    value={editingConn.username}
                    onChange={(e) => setEditingConn({ ...editingConn, username: e.target.value })}
                    placeholder="Ej. sql_reader"
                    className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-slate-400">Contraseña (cifrada con Windows DPAPI)</span>
                  <div className="flex items-center bg-slate-950 border border-slate-700 rounded focus-within:border-sky-500">
                    <input
                      type={showSqlPass ? 'text' : 'password'}
                      value={editingConn.password || ''}
                      onChange={(e) => setEditingConn({ ...editingConn, password: e.target.value })}
                      className="flex-1 px-2.5 py-1.5 bg-transparent text-slate-100 focus:outline-none"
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

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingConn.encrypt}
                    onChange={(e) => setEditingConn({ ...editingConn, encrypt: e.target.checked })}
                    className="accent-sky-500"
                  />
                  Cifrar conexión (TLS/Encrypt)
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
                  Confiar en certificado del servidor (red interna)
                </label>
              </div>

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
                  Guardar y conectar ahora
                </button>
              </div>
            </div>
          )}

          {tab === 'ai' && (
            <div className="space-y-3">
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
                    {draft.ai.provider === 'azure' ? 'Nombre del Deployment' : 'Modelo'}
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
                <span className="text-slate-400">API Key (se cifra localmente con Windows DPAPI)</span>
                <div className="flex items-center bg-slate-950 border border-slate-700 rounded focus-within:border-sky-500">
                  <input
                    type={showApiKey ? 'text' : 'password'}
                    value={draft.ai.apiKey}
                    onChange={(e) => setDraft({ ...draft, ai: { ...draft.ai, apiKey: e.target.value } })}
                    placeholder="Pega tu API Key aquí..."
                    className="flex-1 px-2.5 py-1.5 bg-transparent text-slate-100 focus:outline-none"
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

              <p className="text-slate-400 leading-relaxed">
                Privacidad: SQL Copilot envía únicamente los nombres de tablas, columnas y llaves foráneas relevantes
                para tu pregunta. <strong>Nunca</strong> envía los datos de tus tablas a la IA.
              </p>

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

          {tab === 'window' && (
            <div className="space-y-3">
              <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                <div>
                  <strong className="block">Solo lectura estricta siempre activa</strong>
                  El motor bloquea cualquier <code>INSERT</code>, <code>UPDATE</code>, <code>DELETE</code>,{' '}
                  <code>DROP</code>, <code>TRUNCATE</code>, <code>ALTER</code>, <code>EXEC</code> y{' '}
                  <code>SELECT INTO</code> antes de tocar SQL Server.
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-slate-400">Atajo global de Windows</span>
                  <input
                    value={draft.globalShortcut}
                    onChange={(e) => setDraft({ ...draft, globalShortcut: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100 font-mono"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-slate-400">Límite máximo de filas por consulta</span>
                  <input
                    type="number"
                    min={10}
                    max={2000}
                    value={draft.maxRows}
                    onChange={(e) => setDraft({ ...draft, maxRows: Number(e.target.value) || 300 })}
                    className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-slate-400">Timeout de consulta (segundos)</span>
                  <input
                    type="number"
                    min={5}
                    max={120}
                    value={draft.queryTimeoutSec}
                    onChange={(e) => setDraft({ ...draft, queryTimeoutSec: Number(e.target.value) || 30 })}
                    className="w-full px-2.5 py-1.5 rounded bg-slate-950 border border-slate-700 text-slate-100"
                  />
                </label>

                <label className="flex items-center gap-2 text-slate-200 pt-5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.alwaysOnTop}
                    onChange={(e) => setDraft({ ...draft, alwaysOnTop: e.target.checked })}
                    className="accent-sky-500"
                  />
                  Mantener ventana siempre encima de SSMS
                </label>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 bg-slate-950 border-t border-slate-800 flex items-center justify-end gap-2">
          <button
            onClick={onClose}
            className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            onClick={handleSaveAll}
            disabled={saving}
            className="px-4 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white font-medium cursor-pointer"
          >
            Guardar ajustes
          </button>
        </div>
      </div>
    </div>
  );
};
