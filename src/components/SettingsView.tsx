import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  MessageSquare,
  Settings,
  ShieldCheck,
  Sparkles,
  Type
} from 'lucide-react';
import { AiProvider, AppSettings } from '../types';

export type SettingsTab = 'ai' | 'chat' | 'general';

interface SettingsViewProps {
  initialTab?: SettingsTab;
  settings: AppSettings;
  appVersion: string;
  onSaveSettings: (next: AppSettings) => Promise<void>;
}

const FONT_PRESETS: Array<{ label: string; size: number; desc: string }> = [
  { label: 'Compacta', size: 12, desc: 'Ideal en esquina mini' },
  { label: 'Normal', size: 14, desc: 'Equilibrada' },
  { label: 'Grande', size: 16, desc: 'Lectura cómoda' },
  { label: 'Muy grande', size: 18, desc: 'Monitores amplios' }
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  initialTab = 'ai',
  settings,
  appVersion,
  onSaveSettings
}) => {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [showApiKey, setShowApiKey] = useState(false);
  const [testingAi, setTestingAi] = useState(false);
  const [aiTestMsg, setAiTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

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

  const handleSaveAll = async () => {
    setSaving(true);
    try {
      await onSaveSettings(draft);
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 1800);
    } finally {
      setSaving(false);
    }
  };

  const handleSetChatFontSize = async (size: number) => {
    const clamped = Math.max(12, Math.min(20, Math.round(size)));
    const next = { ...draft, chatFontSize: clamped };
    setDraft(next);
    await onSaveSettings(next);
  };

  const defaultModels: Record<AiProvider, string[]> = {
    openai: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1'],
    gemini: ['gemini-2.0-flash', 'gemini-2.5-flash', 'gemini-2.5-pro'],
    azure: ['gpt-4o-mini', 'gpt-4o']
  };

  const chatFontSize = draft.chatFontSize || 13;

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-slate-950 text-xs">
      {/* Header */}
      <div className="px-3 sm:px-4 py-2.5 bg-slate-900/70 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Settings className="w-4 h-4 text-sky-400 shrink-0" />
          <div className="min-w-0">
            <h2 className="font-semibold text-sm text-slate-100 truncate">Configuración</h2>
            <p className="text-[11px] text-slate-400 truncate">
              Ajustes globales de IA, chat y comportamiento en Windows (v{appVersion})
            </p>
          </div>
        </div>
        <button
          onClick={handleSaveAll}
          disabled={saving}
          className="px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 shadow-sm shadow-sky-500/20"
        >
          {saving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : savedBanner ? (
            <Check className="w-3.5 h-3.5 text-emerald-300" />
          ) : null}
          {savedBanner ? 'Guardado' : 'Guardar cambios'}
        </button>
      </div>

      {/* Global Settings Sub-Tabs (IA + Chat + General) */}
      <div className="px-3 sm:px-4 pt-1 bg-slate-900/40 border-b border-slate-800 flex gap-1 overflow-x-auto whitespace-nowrap shrink-0">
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
          onClick={() => setTab('chat')}
          className={`px-3 py-2 border-b-2 font-medium inline-flex items-center gap-1.5 cursor-pointer ${
            tab === 'chat'
              ? 'border-sky-400 text-sky-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" />
          Chat
        </button>
        <button
          onClick={() => setTab('general')}
          className={`px-3 py-2 border-b-2 font-medium inline-flex items-center gap-1.5 cursor-pointer ${
            tab === 'general'
              ? 'border-sky-400 text-sky-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          General
        </button>
      </div>

      {/* Full-Width Responsive Body */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-4 lg:p-5">
        {tab === 'ai' && (
          <div className="w-full grid grid-cols-1 lg:grid-cols-[1.5fr_1fr] gap-4 items-start">
            <div className="space-y-3.5 p-4 rounded-xl bg-slate-900 border border-slate-800">
              <div>
                <h3 className="font-semibold text-sm text-slate-100">Proveedor y credenciales</h3>
                <p className="text-slate-400 leading-relaxed mt-0.5">
                  Esta configuración de IA aplica para todas tus sesiones.
                </p>
              </div>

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
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-100"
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
                    value={
                      draft.ai.provider === 'azure' ? draft.ai.azureDeployment || '' : draft.ai.model
                    }
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        ai:
                          draft.ai.provider === 'azure'
                            ? { ...draft.ai, azureDeployment: e.target.value, model: e.target.value }
                            : { ...draft.ai, model: e.target.value }
                      })
                    }
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-100"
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
                      className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-100"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-400">API Version</span>
                    <input
                      value={draft.ai.azureApiVersion || '2024-06-01'}
                      onChange={(e) =>
                        setDraft({ ...draft, ai: { ...draft.ai, azureApiVersion: e.target.value } })
                      }
                      className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-100"
                    />
                  </label>
                </div>
              )}

              <label className="block space-y-1">
                <span className="text-slate-400">API Key (cifrada con Windows DPAPI)</span>
                <div className="flex items-center bg-slate-950 border border-slate-700 rounded-lg">
                  <input
                    type={showApiKey ? 'text' : 'password'}
                    value={draft.ai.apiKey}
                    onChange={(e) =>
                      setDraft({ ...draft, ai: { ...draft.ai, apiKey: e.target.value } })
                    }
                    placeholder="Pega tu API Key aquí..."
                    className="flex-1 px-2.5 py-2 bg-transparent text-slate-100 focus:outline-none min-w-0"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey((v) => !v)}
                    className="px-2.5 text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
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
                className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                {testingAi && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Probar conexión con IA
              </button>
            </div>

            {/* Side Privacy Card (stacks cleanly below on narrow screens) */}
            <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 space-y-3">
              <div className="flex items-center gap-2 font-semibold text-sm text-slate-100">
                <Lock className="w-4 h-4 text-emerald-400 shrink-0" />
                Privacidad y seguridad
              </div>
              <ul className="space-y-2 text-slate-400 leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="text-sky-400">•</span>
                  <span>
                    HelperSQL <strong className="text-slate-200">nunca envía filas ni datos</strong>{' '}
                    de tus tablas al proveedor de IA; solo nombres de tablas, columnas y llaves FK.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-sky-400">•</span>
                  <span>
                    Tu API Key se almacena cifrada localmente mediante{' '}
                    <strong className="text-slate-200">Windows DPAPI</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-sky-400">•</span>
                  <span>
                    Cualquier consulta generada pasa primero por el validador estricto de solo
                    lectura antes de ejecutarse.
                  </span>
                </li>
              </ul>
            </div>
          </div>
        )}

        {tab === 'chat' && (
          <div className="w-full grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            {/* Font Size Controls Card */}
            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Type className="w-4 h-4 text-sky-400 shrink-0" />
                  <div>
                    <h3 className="font-semibold text-sm text-slate-100">Tamaño de letra del chat</h3>
                    <p className="text-slate-400">
                      Ajusta la legibilidad de mensajes, código SQL y caja de escritura.
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-500/40 text-sky-300 font-mono font-semibold shrink-0">
                  {chatFontSize} px
                </span>
              </div>

              {/* Quick Presets */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {FONT_PRESETS.map((preset) => {
                  const active = chatFontSize === preset.size;
                  return (
                    <button
                      key={preset.size}
                      type="button"
                      onClick={() => handleSetChatFontSize(preset.size)}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        active
                          ? 'bg-sky-600/20 border-sky-400 text-sky-200 shadow-sm shadow-sky-500/20'
                          : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <div className="font-semibold">{preset.label}</div>
                      <div className="text-[11px] text-slate-400 font-mono">{preset.size}px</div>
                    </button>
                  );
                })}
              </div>

              {/* Fine Slider */}
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-slate-400">
                  <span>Ajuste fino</span>
                  <span className="font-mono text-slate-300">12px — 20px</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-slate-400 font-semibold">A</span>
                  <input
                    type="range"
                    min={12}
                    max={20}
                    step={1}
                    value={chatFontSize}
                    onChange={(e) => handleSetChatFontSize(Number(e.target.value))}
                    className="flex-1 accent-sky-500 cursor-pointer"
                  />
                  <span className="text-lg text-slate-200 font-semibold">A</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Se aplica automáticamente y queda guardado para todas tus sesiones.
                </p>
              </div>
            </div>

            {/* Live Chat Typography Preview */}
            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
              <div className="font-semibold text-sm text-slate-100">Vista previa en vivo</div>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                <div className="flex justify-end">
                  <div
                    className="max-w-[88%] px-3 py-2 rounded-2xl rounded-tr-sm bg-sky-600 text-white leading-relaxed"
                    style={{ fontSize: `${chatFontSize}px` }}
                  >
                    Muéstrame los 10 productos más vendidos del mes
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <div className="w-6 h-6 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0 mt-0.5 text-sky-400">
                    <Sparkles className="w-3 h-3" />
                  </div>
                  <div className="flex-1 min-w-0 bg-slate-900 border border-slate-800 rounded-2xl rounded-tl-sm p-2.5 space-y-2">
                    <div
                      className="text-slate-100 leading-relaxed"
                      style={{ fontSize: `${chatFontSize}px` }}
                    >
                      Aquí tienes la consulta en solo lectura agrupada por producto:
                    </div>
                    <pre
                      className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 font-mono text-sky-200 overflow-x-auto leading-relaxed"
                      style={{ fontSize: `${Math.max(11, chatFontSize - 1)}px` }}
                    >
                      {`SELECT TOP 10 ProductName, COUNT(*) AS Ventas\nFROM Orders o\nJOIN Products p ON p.ProductID = o.ProductID\nGROUP BY ProductName\nORDER BY Ventas DESC;`}
                    </pre>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'general' && (
          <div className="w-full space-y-4">
            {/* Read-only Security Banner */}
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
              <div>
                <strong>Solo lectura estricta siempre activa</strong> — bloquea escritura y DDL tanto
                en SQL Server como en SQLite.
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
              {/* Performance & Shortcut Card */}
              <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
                <h3 className="font-semibold text-sm text-slate-100">Consultas y atajo global</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-slate-400">Atajo global de Windows</span>
                    <input
                      value={draft.globalShortcut}
                      onChange={(e) => setDraft({ ...draft, globalShortcut: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-100 font-mono"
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
                      className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-100"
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
                      className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-100"
                    />
                  </label>
                </div>
              </div>

              {/* Windows Behavior Card */}
              <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
                <h3 className="font-semibold text-sm text-slate-100">Comportamiento en Windows</h3>
                <div className="space-y-3">
                  <label className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-slate-950 border border-slate-800 cursor-pointer">
                    <div>
                      <div className="font-medium text-slate-200">Abrir al iniciar Windows</div>
                      <div className="text-[11px] text-slate-400">
                        Opcional: inicia HelperSQL automáticamente cuando enciendas tu equipo.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(draft.launchOnStartup)}
                      onChange={(e) => setDraft({ ...draft, launchOnStartup: e.target.checked })}
                      className="w-4 h-4 accent-sky-500 cursor-pointer shrink-0"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-slate-950 border border-slate-800 cursor-pointer">
                    <div>
                      <div className="font-medium text-slate-200">Ventana siempre encima</div>
                      <div className="text-[11px] text-slate-400">
                        Mantiene HelperSQL visible por encima de SSMS y otras ventanas.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={draft.alwaysOnTop}
                      onChange={(e) => setDraft({ ...draft, alwaysOnTop: e.target.checked })}
                      className="w-4 h-4 accent-sky-500 cursor-pointer shrink-0"
                    />
                  </label>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
