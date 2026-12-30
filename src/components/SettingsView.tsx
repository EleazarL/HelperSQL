import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Cpu,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  TerminalSquare,
  Trash2,
  Type,
  X
} from 'lucide-react';
import {
  AiModelOption,
  AiProvider,
  AppSettings,
  SAVED_API_KEY_SENTINEL
} from '../types';
import {
  AI_PROVIDER_OPTIONS,
  AiProviderLogo,
  getAiProviderMeta
} from './AiProviderLogo';
import { BrandMark } from './BrandMark';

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
  const [providerMenuOpen, setProviderMenuOpen] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [modelFilter, setModelFilter] = useState('');
  const [availableModels, setAvailableModels] = useState<AiModelOption[]>([]);
  const [allowAzureManual, setAllowAzureManual] = useState(false);
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [loadedSignature, setLoadedSignature] = useState('');
  const [testingAi, setTestingAi] = useState(false);
  const [aiTestMsg, setAiTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const fetchSeqRef = useRef(0);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const currentProviderMeta = getAiProviderMeta(draft.ai.provider);
  const trimmedKey = (draft.ai.apiKey || '').trim();
  const isTokenSealed = trimmedKey === SAVED_API_KEY_SENTINEL;
  const hasSavedTokenForProvider =
    settings.ai.apiKey === SAVED_API_KEY_SENTINEL && settings.ai.provider === draft.ai.provider;
  const trimmedAzureEndpoint = (draft.ai.azureEndpoint || '').trim();
  const tokenSignature = `${draft.ai.provider}::${trimmedKey}::${
    draft.ai.provider === 'azure' ? trimmedAzureEndpoint : ''
  }`;

  const canQueryToken =
    (isTokenSealed || trimmedKey.length >= 10) &&
    (draft.ai.provider !== 'azure' || /^https:\/\//i.test(trimmedAzureEndpoint));

  const fetchModelsForDraft = async (aiCfg = draft.ai, sig = tokenSignature) => {
    const seq = ++fetchSeqRef.current;
    setLoadingModels(true);
    setModelsError(null);
    setAiTestMsg(null);
    try {
      const res = await window.helperSql.listAiModels(aiCfg);
      if (seq !== fetchSeqRef.current) return;

      if (!res.ok) {
        setAvailableModels([]);
        setAllowAzureManual(false);
        setLoadedSignature('');
        setModelsError(res.error || 'No se pudieron obtener los modelos de este token.');
        setDraft((prev) => ({
          ...prev,
          ai: { ...prev.ai, model: '', azureDeployment: '' }
        }));
        return;
      }

      setAvailableModels(res.models || []);
      setAllowAzureManual(Boolean(res.allowManualDeployment));
      setLoadedSignature(sig);
      setModelsError(null);

      // Keep saved model only if it exists in the models returned by this token; otherwise keep empty until chosen
      if ((res.models || []).length > 0) {
        setDraft((prev) => {
          const curModel =
            prev.ai.provider === 'azure'
              ? prev.ai.azureDeployment || prev.ai.model
              : prev.ai.model;
          const stillValid = res.models.some((m) => m.id === curModel);
          if (stillValid) return prev;
          return {
            ...prev,
            ai:
              prev.ai.provider === 'azure'
                ? { ...prev.ai, model: '', azureDeployment: '' }
                : { ...prev.ai, model: '' }
          };
        });
      }
    } catch (err) {
      if (seq !== fetchSeqRef.current) return;
      setAvailableModels([]);
      setAllowAzureManual(false);
      setLoadedSignature('');
      setModelsError(err instanceof Error ? err.message : String(err));
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoadingModels(false);
      }
    }
  };

  // Automatically query available models whenever a valid-looking token is entered/changed or sealed
  useEffect(() => {
    if (!canQueryToken) {
      fetchSeqRef.current += 1;
      setLoadingModels(false);
      setAvailableModels([]);
      setAllowAzureManual(false);
      setLoadedSignature('');
      setModelsError(null);
      setModelMenuOpen(false);
      return;
    }
    if (loadedSignature === tokenSignature) return;

    const delayMs = isTokenSealed ? 80 : 650;
    const timer = setTimeout(() => {
      fetchModelsForDraft(draft.ai, tokenSignature);
    }, delayMs);
    return () => clearTimeout(timer);
  }, [canQueryToken, tokenSignature, loadedSignature, isTokenSealed]);

  const handleSelectProvider = (provider: AiProvider) => {
    setProviderMenuOpen(false);
    setModelMenuOpen(false);
    setModelFilter('');
    if (provider === draft.ai.provider) return;
    fetchSeqRef.current += 1;
    setAvailableModels([]);
    setAllowAzureManual(false);
    setLoadedSignature('');
    setModelsError(null);
    setAiTestMsg(null);

    const restoringSavedProvider =
      settings.ai.apiKey === SAVED_API_KEY_SENTINEL && settings.ai.provider === provider;

    setDraft((prev) => ({
      ...prev,
      ai: restoringSavedProvider
        ? { ...settings.ai }
        : {
            ...prev.ai,
            provider,
            apiKey: '',
            model: '',
            azureDeployment: ''
          }
    }));
  };

  const handleStartReplaceToken = () => {
    fetchSeqRef.current += 1;
    setAvailableModels([]);
    setAllowAzureManual(false);
    setLoadedSignature('');
    setModelsError(null);
    setAiTestMsg(null);
    setModelMenuOpen(false);
    setDraft((prev) => ({
      ...prev,
      ai: {
        ...prev.ai,
        apiKey: '',
        model: '',
        azureDeployment: ''
      }
    }));
  };

  const handleCancelReplaceToken = () => {
    if (!hasSavedTokenForProvider) return;
    fetchSeqRef.current += 1;
    setLoadedSignature('');
    setModelsError(null);
    setAiTestMsg(null);
    setModelMenuOpen(false);
    setDraft((prev) => ({
      ...prev,
      ai: { ...settings.ai }
    }));
  };

  const handleRemoveSavedToken = async () => {
    fetchSeqRef.current += 1;
    setAvailableModels([]);
    setAllowAzureManual(false);
    setLoadedSignature('');
    setModelsError(null);
    setAiTestMsg(null);
    setModelMenuOpen(false);
    const cleared: AppSettings = {
      ...draft,
      ai: {
        ...draft.ai,
        apiKey: '',
        model: '',
        azureDeployment: ''
      }
    };
    setDraft(cleared);
    await onSaveSettings(cleared);
  };

  const handleApiKeyChange = (nextKey: string) => {
    setAiTestMsg(null);
    setModelsError(null);
    setModelMenuOpen(false);
    const cleaned = nextKey.trim();
    if (!cleaned) {
      setAvailableModels([]);
      setAllowAzureManual(false);
      setLoadedSignature('');
    }
    setDraft((prev) => ({
      ...prev,
      ai: {
        ...prev.ai,
        apiKey: nextKey,
        ...(cleaned ? {} : { model: '', azureDeployment: '' })
      }
    }));
  };

  const handleTestAi = async () => {
    const activeModel =
      draft.ai.provider === 'azure'
        ? (draft.ai.azureDeployment || draft.ai.model || '').trim()
        : (draft.ai.model || '').trim();
    if (!trimmedKey) {
      setAiTestMsg({ ok: false, text: 'Ingresa tu API Key primero.' });
      return;
    }
    if (!activeModel) {
      setAiTestMsg({
        ok: false,
        text: 'Primero carga y selecciona un modelo disponible de tu token.'
      });
      return;
    }
    setTestingAi(true);
    setAiTestMsg(null);
    try {
      const res = await window.helperSql.testAi(draft.ai);
      if (res.ok) setAiTestMsg({ ok: true, text: `IA verificada (${activeModel}): ${res.reply}` });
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

  const filteredModels = useMemo(() => {
    const q = modelFilter.trim().toLowerCase();
    if (!q) return availableModels;
    return availableModels.filter(
      (m) => m.id.toLowerCase().includes(q) || m.label.toLowerCase().includes(q)
    );
  }, [availableModels, modelFilter]);

  const isModelUnlocked =
    loadedSignature === tokenSignature &&
    (availableModels.length > 0 || (draft.ai.provider === 'azure' && allowAzureManual));

  const selectedModelValue =
    draft.ai.provider === 'azure'
      ? draft.ai.azureDeployment || draft.ai.model || ''
      : draft.ai.model || '';

  const chatFontSize = draft.chatFontSize || 13;

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-canvas text-xs">
      {/* Header */}
      <div className="px-3 sm:px-4 py-2.5 bg-rail/80 border-b border-line-subtle flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Settings className="w-4 h-4 text-copper-400 shrink-0" />
          <div className="min-w-0">
            <h2 className="font-semibold text-sm text-ink-primary truncate">Configuración</h2>
            <p className="text-[11px] font-mono text-ink-secondary truncate">
              Ajustes globales de IA, consola y Windows · v{appVersion}
            </p>
          </div>
        </div>
        <button
          onClick={handleSaveAll}
          disabled={saving}
          className="px-3.5 py-1.5 rounded-md bg-copper-500 hover:bg-copper-400 disabled:opacity-50 text-canvas font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
        >
          {saving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : savedBanner ? (
            <Check className="w-3.5 h-3.5" />
          ) : null}
          {savedBanner ? 'Guardado' : 'Guardar cambios'}
        </button>
      </div>

      {/* Global Settings Sub-Tabs (IA + Chat + General) */}
      <div className="px-3 sm:px-4 pt-1 bg-panel/70 border-b border-line-subtle flex gap-1 overflow-x-auto whitespace-nowrap shrink-0">
        <button
          onClick={() => setTab('ai')}
          className={`px-3 py-2 border-b-2 font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
            tab === 'ai'
              ? 'border-copper-500 text-copper-300'
              : 'border-transparent text-ink-secondary hover:text-ink-primary'
          }`}
        >
          <Cpu className="w-3.5 h-3.5" />
          IA en la nube
        </button>
        <button
          onClick={() => setTab('chat')}
          className={`px-3 py-2 border-b-2 font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
            tab === 'chat'
              ? 'border-copper-500 text-copper-300'
              : 'border-transparent text-ink-secondary hover:text-ink-primary'
          }`}
        >
          <TerminalSquare className="w-3.5 h-3.5" />
          Chat
        </button>
        <button
          onClick={() => setTab('general')}
          className={`px-3 py-2 border-b-2 font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
            tab === 'general'
              ? 'border-copper-500 text-copper-300'
              : 'border-transparent text-ink-secondary hover:text-ink-primary'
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
            <div className="space-y-3.5 p-4 rounded-lg bg-panel border border-line-subtle">
              <div>
                <h3 className="font-semibold text-sm text-ink-primary">Proveedor y credenciales</h3>
                <p className="text-ink-secondary leading-relaxed mt-0.5">
                  Elige tu proveedor e ingresa tu API Key: los modelos disponibles se cargarán
                  automáticamente desde tu token.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Custom Provider Dropdown with Vector Brand Logos */}
                <div className="space-y-1 relative">
                  <span className="block text-ink-secondary">Proveedor de IA en la nube</span>
                  <button
                    type="button"
                    onClick={() => {
                      setProviderMenuOpen((v) => !v);
                      setModelMenuOpen(false);
                    }}
                    className={`w-full px-2.5 py-2 rounded-md bg-code border text-ink-primary flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      providerMenuOpen
                        ? 'border-copper-500'
                        : 'border-line-strong hover:border-copper-500/70'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <AiProviderLogo provider={draft.ai.provider} className="w-4 h-4 shrink-0" />
                      <span className="truncate font-medium">{currentProviderMeta.name}</span>
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-ink-muted shrink-0 transition-transform ${
                        providerMenuOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {providerMenuOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-30"
                        onClick={() => setProviderMenuOpen(false)}
                      />
                      <div
                        role="listbox"
                        aria-label="Seleccionar proveedor de IA"
                        className="absolute left-0 right-0 top-full mt-1 z-40 rounded-lg bg-panel border border-line-strong shadow-workbench py-1 overflow-hidden"
                      >
                        {AI_PROVIDER_OPTIONS.map((opt) => {
                          const active = opt.id === draft.ai.provider;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="option"
                              aria-selected={active}
                              onClick={() => handleSelectProvider(opt.id)}
                              className={`w-full px-2.5 py-2 text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                                active
                                  ? 'bg-copper-500/15 text-ink-primary'
                                  : 'text-ink-secondary hover:bg-hover hover:text-ink-primary'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <AiProviderLogo provider={opt.id} className="w-4 h-4 shrink-0" />
                                <div className="min-w-0">
                                  <div className="font-medium text-xs text-ink-primary truncate">
                                    {opt.name}
                                  </div>
                                  <div className="text-[10px] font-mono text-ink-muted truncate">
                                    {opt.hostHint}
                                  </div>
                                </div>
                              </div>
                              {active && <Check className="w-3.5 h-3.5 text-copper-400 shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>

                {/* Token-Driven Model Selector (Empty & Locked until token returns models) */}
                <div className="space-y-1 relative">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-ink-secondary">
                      {draft.ai.provider === 'azure' ? 'Deployment / Modelo' : 'Modelo'}
                    </span>
                    {loadingModels ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono text-copper-300">
                        <Loader2 className="w-2.5 h-2.5 animate-spin" />
                        Consultando...
                      </span>
                    ) : isModelUnlocked && availableModels.length > 0 ? (
                      <span className="text-[10px] font-mono text-jade-400 tabular-nums">
                        {availableModels.length} disponible{availableModels.length === 1 ? '' : 's'}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono text-ink-muted">
                        <Lock className="w-2.5 h-2.5" />
                        Bloqueado
                      </span>
                    )}
                  </div>

                  {draft.ai.provider === 'azure' && allowAzureManual && availableModels.length === 0 ? (
                    <input
                      value={draft.ai.azureDeployment || ''}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          ai: {
                            ...draft.ai,
                            azureDeployment: e.target.value,
                            model: e.target.value
                          }
                        })
                      }
                      placeholder="Nombre del Deployment en Azure..."
                      className="w-full px-2.5 py-2 rounded-md bg-code border border-line-strong focus:border-copper-500 text-ink-primary font-mono focus:outline-none"
                    />
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={!isModelUnlocked || loadingModels}
                        onClick={() => {
                          if (!isModelUnlocked) return;
                          setModelMenuOpen((v) => !v);
                          setProviderMenuOpen(false);
                          setModelFilter('');
                        }}
                        title={
                          isModelUnlocked
                            ? 'Selecciona un modelo habilitado en tu token'
                            : 'Ingresa una API Key válida para desbloquear los modelos disponibles'
                        }
                        className={`w-full px-2.5 py-2 rounded-md bg-code border flex items-center justify-between gap-2 transition-colors ${
                          !isModelUnlocked || loadingModels
                            ? 'border-line-subtle text-ink-muted opacity-65 cursor-not-allowed'
                            : modelMenuOpen
                            ? 'border-copper-500 text-ink-primary cursor-pointer'
                            : 'border-line-strong hover:border-copper-500/70 text-ink-primary cursor-pointer'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          {loadingModels ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-copper-400 shrink-0" />
                          ) : isModelUnlocked ? (
                            <AiProviderLogo
                              provider={draft.ai.provider}
                              className="w-3.5 h-3.5 shrink-0"
                            />
                          ) : (
                            <Lock className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                          )}
                          <span className="truncate font-mono text-[11px]">
                            {loadingModels
                              ? 'Cargando modelos del token...'
                              : !isModelUnlocked
                              ? draft.ai.provider === 'azure' && !/^https:\/\//i.test(trimmedAzureEndpoint)
                                ? 'Ingresa Endpoint HTTPS y API Key'
                                : 'Ingresa tu API Key para cargar modelos'
                              : selectedModelValue || 'Selecciona un modelo...'}
                          </span>
                        </span>
                        <ChevronDown
                          className={`w-3.5 h-3.5 text-ink-muted shrink-0 transition-transform ${
                            modelMenuOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>

                      {modelMenuOpen && isModelUnlocked && (
                        <>
                          <div
                            className="fixed inset-0 z-30"
                            onClick={() => setModelMenuOpen(false)}
                          />
                          <div
                            role="listbox"
                            aria-label="Seleccionar modelo"
                            className="absolute left-0 right-0 top-full mt-1 z-40 rounded-lg bg-panel border border-line-strong shadow-workbench overflow-hidden"
                          >
                            {availableModels.length > 6 && (
                              <div className="p-1.5 border-b border-line-subtle bg-rail/80 flex items-center gap-1.5">
                                <Search className="w-3 h-3 text-ink-muted shrink-0 ml-1" />
                                <input
                                  type="text"
                                  value={modelFilter}
                                  onChange={(e) => setModelFilter(e.target.value)}
                                  placeholder="Filtrar modelos..."
                                  autoFocus
                                  className="flex-1 bg-transparent text-ink-primary placeholder-ink-muted font-mono text-[11px] focus:outline-none min-w-0"
                                />
                              </div>
                            )}
                            <div className="max-h-52 overflow-y-auto py-1">
                              {filteredModels.length === 0 ? (
                                <div className="px-3 py-2 text-[11px] text-ink-muted font-mono">
                                  Sin coincidencias para &quot;{modelFilter}&quot;
                                </div>
                              ) : (
                                filteredModels.map((m) => {
                                  const active = m.id === selectedModelValue;
                                  return (
                                    <button
                                      key={m.id}
                                      type="button"
                                      role="option"
                                      aria-selected={active}
                                      onClick={() => {
                                        setModelMenuOpen(false);
                                        setDraft((prev) => ({
                                          ...prev,
                                          ai:
                                            prev.ai.provider === 'azure'
                                              ? {
                                                  ...prev.ai,
                                                  model: m.id,
                                                  azureDeployment: m.id
                                                }
                                              : { ...prev.ai, model: m.id }
                                        }));
                                      }}
                                      className={`w-full px-2.5 py-1.5 text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                                        active
                                          ? 'bg-copper-500/15 text-ink-primary'
                                          : 'text-ink-secondary hover:bg-hover hover:text-ink-primary'
                                      }`}
                                    >
                                      <span className="flex items-center gap-2 min-w-0">
                                        <AiProviderLogo
                                          provider={draft.ai.provider}
                                          className="w-3.5 h-3.5 shrink-0"
                                        />
                                        <span className="font-mono text-[11px] truncate">
                                          {m.label}
                                        </span>
                                      </span>
                                      {active && (
                                        <Check className="w-3.5 h-3.5 text-copper-400 shrink-0" />
                                      )}
                                    </button>
                                  );
                                })
                              )}
                            </div>
                          </div>
                        </>
                      )}
                    </>
                  )}
                </div>
              </div>

              {draft.ai.provider === 'azure' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="text-ink-secondary">Azure Endpoint (HTTPS)</span>
                    <input
                      value={draft.ai.azureEndpoint || ''}
                      onChange={(e) => {
                        setLoadedSignature('');
                        setDraft({ ...draft, ai: { ...draft.ai, azureEndpoint: e.target.value } });
                      }}
                      placeholder="https://mi-recurso.openai.azure.com"
                      className="w-full px-2.5 py-2 rounded-md bg-code border border-line-strong focus:border-copper-500 text-ink-primary font-mono focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-ink-secondary">API Version</span>
                    <input
                      value={draft.ai.azureApiVersion || '2024-06-01'}
                      onChange={(e) =>
                        setDraft({ ...draft, ai: { ...draft.ai, azureApiVersion: e.target.value } })
                      }
                      className="w-full px-2.5 py-2 rounded-md bg-code border border-line-strong focus:border-copper-500 text-ink-primary font-mono focus:outline-none"
                    />
                  </label>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="block text-ink-secondary">
                    Token / API Key de {currentProviderMeta.shortName} (cifrada con Windows DPAPI)
                  </span>
                  {isTokenSealed && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono text-jade-400">
                      <ShieldCheck className="w-3 h-3" />
                      Sellado y oculto
                    </span>
                  )}
                </div>

                {isTokenSealed ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <div
                      title="Por seguridad, un token guardado ya no puede verse ni editarse. Usa 'Agregar otro token' para reemplazarlo."
                      className="flex-1 min-w-[200px] px-2.5 py-2 rounded-md bg-code/80 border border-jade-500/35 flex items-center justify-between gap-2 select-none cursor-default"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Lock className="w-3.5 h-3.5 text-jade-400 shrink-0" />
                        <span className="font-mono text-ink-primary tracking-widest text-[11px] truncate">
                          ••••••••••••••••••••••••••••
                        </span>
                      </span>
                      <span className="text-[10px] font-mono text-ink-muted shrink-0 hidden sm:inline">
                        Solo escritura
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={handleStartReplaceToken}
                      className="px-3 py-2 rounded-md bg-copper-500/15 hover:bg-copper-500/25 border border-copper-500/45 text-copper-300 font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      Agregar otro token
                    </button>

                    <button
                      type="button"
                      disabled={!canQueryToken || loadingModels}
                      onClick={() => fetchModelsForDraft(draft.ai, tokenSignature)}
                      title="Recargar modelos disponibles usando tu token guardado"
                      className="px-2.5 py-2 rounded-md bg-elevated hover:bg-hover disabled:opacity-45 border border-line-subtle text-ink-primary inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed shrink-0 transition-colors"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 text-copper-400 ${loadingModels ? 'animate-spin' : ''}`}
                      />
                      <span className="hidden sm:inline">Cargar modelos</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleRemoveSavedToken}
                      title="Eliminar token guardado"
                      className="p-2 rounded-md bg-elevated hover:bg-rose-500/15 border border-line-subtle hover:border-rose-500/40 text-ink-muted hover:text-rose-300 cursor-pointer shrink-0 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap sm:flex-nowrap items-stretch gap-2">
                      <div className="flex-1 flex items-center bg-code border border-line-strong focus-within:border-copper-500 rounded-md min-w-0">
                        <Lock className="w-3.5 h-3.5 text-ink-muted ml-2.5 shrink-0" />
                        <input
                          type="password"
                          value={draft.ai.apiKey}
                          onChange={(e) => handleApiKeyChange(e.target.value)}
                          placeholder={`Pega tu nuevo token (${currentProviderMeta.keyPlaceholder})`}
                          autoComplete="off"
                          spellCheck={false}
                          className="flex-1 px-2.5 py-2 bg-transparent text-ink-primary placeholder-ink-muted font-mono focus:outline-none min-w-0"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={!canQueryToken || loadingModels}
                        onClick={() => fetchModelsForDraft(draft.ai, tokenSignature)}
                        title="Consultar los modelos disponibles con este token"
                        className="px-3 py-2 rounded-md bg-elevated hover:bg-hover disabled:opacity-45 border border-line-subtle text-ink-primary font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed shrink-0 transition-colors"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 text-copper-400 ${loadingModels ? 'animate-spin' : ''}`}
                        />
                        Cargar modelos
                      </button>
                      {hasSavedTokenForProvider && (
                        <button
                          type="button"
                          onClick={handleCancelReplaceToken}
                          title="Cancelar y conservar el token guardado"
                          className="px-2.5 py-2 rounded-md bg-elevated hover:bg-hover border border-line-subtle text-ink-secondary hover:text-ink-primary inline-flex items-center justify-center gap-1 cursor-pointer shrink-0 transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                          Cancelar
                        </button>
                      )}
                    </div>
                    <p className="text-[10px] text-ink-muted leading-relaxed">
                      Al pulsar <strong className="text-ink-secondary">Guardar cambios</strong>, el
                      token se cifrará con Windows DPAPI y quedará sellado (ya no podrá verse ni
                      editarse; solo reemplazarse por otro).
                    </p>
                  </div>
                )}
              </div>

              {modelsError && (
                <div className="p-2.5 rounded-md border bg-rose-500/10 border-rose-500/40 text-rose-300 font-mono text-[11px] break-words">
                  {modelsError}
                </div>
              )}

              {aiTestMsg && (
                <div
                  className={`p-2.5 rounded-md border ${
                    aiTestMsg.ok
                      ? 'bg-jade-500/10 border-jade-500/40 text-jade-300'
                      : 'bg-rose-500/10 border-rose-500/40 text-rose-300'
                  }`}
                >
                  {aiTestMsg.text}
                </div>
              )}

              <button
                onClick={handleTestAi}
                disabled={testingAi || !trimmedKey || !selectedModelValue}
                className="px-3.5 py-2 rounded-md bg-elevated hover:bg-hover disabled:opacity-45 border border-line-subtle text-ink-primary font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed transition-colors"
              >
                {testingAi && <Loader2 className="w-3.5 h-3.5 animate-spin text-copper-400" />}
                Probar conexión con IA
              </button>
            </div>

            {/* Side Privacy Card */}
            <div className="p-4 rounded-lg bg-panel border border-line-subtle space-y-3">
              <div className="flex items-center gap-2 font-semibold text-sm text-ink-primary">
                <Lock className="w-4 h-4 text-jade-400 shrink-0" />
                Privacidad y seguridad
              </div>
              <ul className="space-y-2.5 text-ink-secondary leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="text-copper-400 font-mono">›</span>
                  <span>
                    HelperSQL <strong className="text-ink-primary">nunca envía filas ni datos</strong>{' '}
                    de tus tablas al proveedor de IA; solo nombres de tablas, columnas y llaves FK.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-copper-400 font-mono">›</span>
                  <span>
                    Tu API Key se almacena cifrada localmente mediante{' '}
                    <strong className="text-ink-primary">Windows DPAPI</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-copper-400 font-mono">›</span>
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
            <div className="p-4 rounded-lg bg-panel border border-line-subtle space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Type className="w-4 h-4 text-copper-400 shrink-0" />
                  <div>
                    <h3 className="font-semibold text-sm text-ink-primary">Tamaño de letra de la consola</h3>
                    <p className="text-ink-secondary">
                      Ajusta la legibilidad de consultas, código SQL y caja de escritura.
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-md bg-copper-500/15 border border-copper-500/40 text-copper-300 font-mono font-semibold shrink-0 tabular-nums">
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
                      className={`p-2.5 rounded-md border text-left transition-all cursor-pointer ${
                        active
                          ? 'bg-copper-500/15 border-copper-500 text-copper-300'
                          : 'bg-code border-line-subtle text-ink-secondary hover:border-line-strong hover:text-ink-primary'
                      }`}
                    >
                      <div className="font-semibold">{preset.label}</div>
                      <div className="text-[11px] text-ink-muted font-mono">{preset.size}px</div>
                    </button>
                  );
                })}
              </div>

              {/* Fine Slider */}
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-ink-secondary">
                  <span>Ajuste fino</span>
                  <span className="font-mono text-ink-primary">12px — 20px</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-ink-muted font-semibold">A</span>
                  <input
                    type="range"
                    min={12}
                    max={20}
                    step={1}
                    value={chatFontSize}
                    onChange={(e) => handleSetChatFontSize(Number(e.target.value))}
                    className="flex-1 accent-copper-500 cursor-pointer"
                  />
                  <span className="text-lg text-ink-primary font-semibold">A</span>
                </div>
                <p className="text-[11px] text-ink-muted">
                  Se aplica automáticamente y queda guardado para todas tus sesiones.
                </p>
              </div>
            </div>

            {/* Live Workbench Typography Preview */}
            <div className="p-4 rounded-lg bg-panel border border-line-subtle space-y-3">
              <div className="font-semibold text-sm text-ink-primary">Vista previa en vivo</div>
              <div className="p-3 rounded-lg bg-canvas border border-line-subtle space-y-2.5">
                <div className="rounded-md bg-elevated/80 border border-line-subtle border-l-2 border-l-copper-500 px-3 py-2 space-y-0.5">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-copper-400">
                    Consulta
                  </div>
                  <div
                    className="text-ink-primary font-medium leading-relaxed"
                    style={{ fontSize: `${chatFontSize}px` }}
                  >
                    Muéstrame los 10 productos más vendidos del mes
                  </div>
                </div>
                <div className="rounded-md bg-panel border border-line-subtle p-3 space-y-2">
                  <div className="flex items-center gap-1.5 pb-1 border-b border-line-subtle/70">
                    <BrandMark className="w-3.5 h-3.5 shrink-0" />
                    <span className="text-[10px] font-mono uppercase tracking-wider text-ink-muted">
                      Análisis SQL
                    </span>
                  </div>
                  <div
                    className="text-ink-primary leading-relaxed"
                    style={{ fontSize: `${chatFontSize}px` }}
                  >
                    Aquí tienes la consulta en solo lectura agrupada por producto:
                  </div>
                  <pre
                    className="p-2.5 rounded-md bg-code border border-line-subtle font-mono text-copper-300 overflow-x-auto leading-relaxed"
                    style={{ fontSize: `${Math.max(11, chatFontSize - 1)}px` }}
                  >
                    {`SELECT TOP 10 ProductName, COUNT(*) AS Ventas\nFROM Orders o\nJOIN Products p ON p.ProductID = o.ProductID\nGROUP BY ProductName\nORDER BY Ventas DESC;`}
                  </pre>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'general' && (
          <div className="w-full space-y-4">
            {/* Read-only Security Banner */}
            <div className="p-3 rounded-lg bg-jade-500/10 border border-jade-500/35 text-jade-300 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-jade-400" />
              <div>
                <strong className="text-ink-primary">Solo lectura estricta siempre activa</strong> —
                bloquea escritura y DDL en SQL Server, PostgreSQL / Supabase y MySQL / MariaDB.
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
              {/* Performance & Shortcut Card */}
              <div className="p-4 rounded-lg bg-panel border border-line-subtle space-y-3">
                <h3 className="font-semibold text-sm text-ink-primary">Consultas y atajo global</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-ink-secondary">Atajo global de Windows</span>
                    <input
                      value={draft.globalShortcut}
                      onChange={(e) => setDraft({ ...draft, globalShortcut: e.target.value })}
                      className="w-full px-2.5 py-2 rounded-md bg-code border border-line-strong focus:border-copper-500 text-ink-primary font-mono focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-ink-secondary">Máximo de filas</span>
                    <input
                      type="number"
                      min={10}
                      max={2000}
                      value={draft.maxRows}
                      onChange={(e) =>
                        setDraft({ ...draft, maxRows: Number(e.target.value) || 300 })
                      }
                      className="w-full px-2.5 py-2 rounded-md bg-code border border-line-strong focus:border-copper-500 text-ink-primary font-mono focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-ink-secondary">Timeout SQL (segundos)</span>
                    <input
                      type="number"
                      min={5}
                      max={120}
                      value={draft.queryTimeoutSec}
                      onChange={(e) =>
                        setDraft({ ...draft, queryTimeoutSec: Number(e.target.value) || 30 })
                      }
                      className="w-full px-2.5 py-2 rounded-md bg-code border border-line-strong focus:border-copper-500 text-ink-primary font-mono focus:outline-none"
                    />
                  </label>
                </div>
              </div>

              {/* Windows Behavior Card */}
              <div className="p-4 rounded-lg bg-panel border border-line-subtle space-y-3">
                <h3 className="font-semibold text-sm text-ink-primary">Comportamiento en Windows</h3>
                <div className="space-y-3">
                  <label className="flex items-center justify-between gap-3 p-3 rounded-md bg-code border border-line-subtle cursor-pointer hover:border-line-strong transition-colors">
                    <div>
                      <div className="font-medium text-ink-primary">Abrir al iniciar Windows</div>
                      <div className="text-[11px] text-ink-secondary mt-0.5">
                        Opcional: inicia HelperSQL automáticamente cuando enciendas tu equipo.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={Boolean(draft.launchOnStartup)}
                      onChange={(e) => setDraft({ ...draft, launchOnStartup: e.target.checked })}
                      className="w-4 h-4 accent-copper-500 cursor-pointer shrink-0"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 p-3 rounded-md bg-code border border-line-subtle cursor-pointer hover:border-line-strong transition-colors">
                    <div>
                      <div className="font-medium text-ink-primary">Ventana siempre encima</div>
                      <div className="text-[11px] text-ink-secondary mt-0.5">
                        Mantiene HelperSQL visible por encima de SSMS y otras ventanas.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={draft.alwaysOnTop}
                      onChange={(e) => setDraft({ ...draft, alwaysOnTop: e.target.checked })}
                      className="w-4 h-4 accent-copper-500 cursor-pointer shrink-0"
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
