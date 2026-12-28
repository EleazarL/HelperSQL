import React, { useEffect, useState } from 'react';
import {
  ArrowDownCircle,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  Tag
} from 'lucide-react';
import {
  AiProvider,
  AppSettings,
  ReleaseNoteEntry,
  UpdateCheckResult
} from '../types';

export type SettingsTab = 'ai' | 'general' | 'updates';

interface SettingsViewProps {
  initialTab?: SettingsTab;
  settings: AppSettings;
  appVersion: string;
  updateInfo: UpdateCheckResult | null;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onCheckForUpdates: () => Promise<UpdateCheckResult>;
}

function formatReleaseDate(iso: string): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('es-MX', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  } catch {
    return iso.slice(0, 10);
  }
}

function renderReleaseLines(body: string): React.ReactNode {
  if (!body.trim()) {
    return <p className="text-slate-500 italic">Sin notas detalladas en esta versión.</p>;
  }
  const lines = body.split(/\r?\n/);
  return (
    <div className="space-y-1 text-slate-300 leading-relaxed">
      {lines.map((raw, idx) => {
        const line = raw.trim();
        if (!line || line === '---') {
          return line === '---' ? (
            <hr key={idx} className="border-slate-800 my-1.5" />
          ) : null;
        }
        if (line.startsWith('### ')) {
          return (
            <div key={idx} className="font-semibold text-sky-300 pt-1">
              {line.slice(4)}
            </div>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <div key={idx} className="font-semibold text-slate-100 pt-0.5">
              {line.slice(3)}
            </div>
          );
        }
        if (line.startsWith('- ') || line.startsWith('* ')) {
          const content = line.slice(2).replace(/\*\*(.+?)\*\*/g, '$1').replace(/`(.+?)`/g, '$1');
          return (
            <div key={idx} className="flex items-start gap-1.5 pl-1">
              <span className="text-sky-400 mt-0.5">•</span>
              <span className="break-words">{content}</span>
            </div>
          );
        }
        if (line.startsWith('> ')) {
          const content = line.slice(2).replace(/\*\*(.+?)\*\*/g, '$1').replace(/\[(.+?)\]\(.+?\)/g, '$1');
          return (
            <div
              key={idx}
              className="text-[11px] text-slate-400 border-l-2 border-slate-700 pl-2 my-1"
            >
              {content}
            </div>
          );
        }
        const cleaned = line.replace(/\*\*(.+?)\*\*/g, '$1').replace(/`(.+?)`/g, '$1');
        return (
          <p key={idx} className="break-words">
            {cleaned}
          </p>
        );
      })}
    </div>
  );
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  initialTab = 'ai',
  settings,
  appVersion,
  updateInfo,
  onSaveSettings,
  onCheckForUpdates
}) => {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [showApiKey, setShowApiKey] = useState(false);
  const [testingAi, setTestingAi] = useState(false);
  const [aiTestMsg, setAiTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  // Updater + Release Notes state
  const [checkingUpd, setCheckingUpd] = useState(false);
  const [downloadingUpd, setDownloadingUpd] = useState(false);
  const [downloadPct, setDownloadPct] = useState(0);
  const [updStatusMsg, setUpdStatusMsg] = useState<string | null>(null);
  const [releases, setReleases] = useState<ReleaseNoteEntry[]>([]);
  const [loadingReleases, setLoadingReleases] = useState(false);
  const [releasesError, setReleasesError] = useState<string | null>(null);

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

  const loadReleaseNotes = async () => {
    setLoadingReleases(true);
    setReleasesError(null);
    try {
      const res = await window.helperSql.getReleaseNotes();
      if (res.error) setReleasesError(res.error);
      setReleases(res.releases || []);
    } catch (err) {
      setReleasesError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingReleases(false);
    }
  };

  useEffect(() => {
    if (tab === 'updates' && releases.length === 0 && !loadingReleases) {
      loadReleaseNotes();
    }
  }, [tab]);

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
      const [res] = await Promise.all([onCheckForUpdates(), loadReleaseNotes()]);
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
      await onSaveSettings(draft);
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
              Ajustes globales de IA, app y actualizaciones (v{appVersion})
            </p>
          </div>
        </div>
        {tab !== 'updates' && (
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
        )}
      </div>

      {/* Global Settings Sub-Tabs (No DB tab here — DBs are per session) */}
      <div className="px-3 pt-1 bg-slate-900/40 border-b border-slate-800 flex gap-1 overflow-x-auto whitespace-nowrap shrink-0">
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
          onClick={() => setTab('general')}
          className={`px-2.5 py-2 border-b-2 font-medium inline-flex items-center gap-1.5 cursor-pointer ${
            tab === 'general'
              ? 'border-sky-400 text-sky-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          General
        </button>
        <button
          onClick={() => setTab('updates')}
          className={`px-2.5 py-2 border-b-2 font-medium inline-flex items-center gap-1.5 cursor-pointer ${
            tab === 'updates'
              ? 'border-sky-400 text-sky-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <ArrowDownCircle className="w-3.5 h-3.5" />
          Actualizaciones y Notas Release
          {updateInfo?.hasUpdate && (
            <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0 animate-pulse" />
          )}
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-4">
        <div className="max-w-2xl space-y-4">
          {tab === 'ai' && (
            <div className="space-y-3 p-3.5 rounded-xl bg-slate-900 border border-slate-800">
              <p className="text-slate-400 leading-relaxed">
                Esta configuración de IA aplica para todas tus sesiones. HelperSQL solo envía los
                metadatos del esquema de la sesión activa (nunca los registros de tus tablas).
              </p>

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
                    onChange={(e) =>
                      setDraft({ ...draft, ai: { ...draft.ai, apiKey: e.target.value } })
                    }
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

          {tab === 'general' && (
            <div className="space-y-4">
              {/* Read-only Security Banner */}
              <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                <div>
                  <strong>Solo lectura estricta siempre activa</strong> — bloquea escritura y DDL
                  tanto en SQL Server como en SQLite.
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
                          {' · '}Última en GitHub:{' '}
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
                )}
              </div>

              {/* Dedicated Release Notes Section */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-sm text-slate-100">
                    <FileText className="w-4 h-4 text-sky-400" />
                    Notas de Release
                  </div>
                  <button
                    onClick={loadReleaseNotes}
                    disabled={loadingReleases}
                    className="text-slate-400 hover:text-sky-300 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingReleases ? 'animate-spin' : ''}`} />
                    Recargar notas
                  </button>
                </div>

                {loadingReleases && releases.length === 0 && (
                  <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center gap-2 text-slate-400">
                    <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
                    Cargando notas de versiones desde GitHub...
                  </div>
                )}

                {releasesError && (
                  <div className="p-3 rounded-xl bg-rose-950/30 border border-rose-500/30 text-rose-300">
                    No se pudieron cargar las notas de Release: {releasesError}
                  </div>
                )}

                {!loadingReleases && !releasesError && releases.length === 0 && (
                  <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 text-center">
                    No hay notas de Release publicadas todavía.
                  </div>
                )}

                <div className="space-y-2.5">
                  {releases.map((rel) => {
                    const isInstalled = rel.version === appVersion;
                    return (
                      <div
                        key={rel.tagName}
                        className={`p-3.5 rounded-xl bg-slate-900 border space-y-2 ${
                          rel.isLatest ? 'border-sky-500/40' : 'border-slate-800'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
                          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/40 text-sky-300 font-mono font-semibold text-[11px]">
                              <Tag className="w-3 h-3" />
                              {rel.tagName}
                            </span>
                            {rel.isLatest && (
                              <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-medium">
                                Más reciente
                              </span>
                            )}
                            {isInstalled && (
                              <span className="px-1.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-200 text-[10px] font-medium">
                                Instalada
                              </span>
                            )}
                          </div>
                          {rel.publishedAt && (
                            <span className="text-[11px] text-slate-500 shrink-0">
                              {formatReleaseDate(rel.publishedAt)}
                            </span>
                          )}
                        </div>

                        <div className="font-semibold text-slate-100 text-xs">{rel.title}</div>
                        <div className="text-[11px]">{renderReleaseLines(rel.body)}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
