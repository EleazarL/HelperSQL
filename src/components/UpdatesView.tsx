import React, { useEffect, useState } from 'react';
import {
  ArrowDownCircle,
  Bell,
  CheckCircle2,
  FileText,
  FlaskConical,
  Loader2,
  RefreshCw,
  RotateCcw,
  Tag
} from 'lucide-react';
import { ReleaseNoteEntry, UpdateCheckResult, UpdateProgressState } from '../types';

interface UpdatesViewProps {
  appVersion: string;
  updateInfo: UpdateCheckResult | null;
  updateState?: UpdateProgressState;
  autoUpdate: boolean;
  includeBetaUpdates: boolean;
  onToggleAutoUpdate: (enabled: boolean) => Promise<void>;
  onToggleIncludeBetaUpdates: (enabled: boolean) => Promise<void>;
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
    return <p className="text-ink-muted italic">Sin notas detalladas en esta versión.</p>;
  }
  const lines = body.split(/\r?\n/);
  return (
    <div className="space-y-1 text-ink-secondary leading-relaxed">
      {lines.map((raw, idx) => {
        const line = raw.trim();
        if (!line || line === '---') {
          return line === '---' ? (
            <hr key={idx} className="border-line-subtle my-1.5" />
          ) : null;
        }
        if (line.startsWith('### ')) {
          return (
            <div key={idx} className="font-semibold text-copper-300 pt-1">
              {line.slice(4)}
            </div>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <div key={idx} className="font-semibold text-ink-primary pt-0.5">
              {line.slice(3)}
            </div>
          );
        }
        if (line.startsWith('- ') || line.startsWith('* ')) {
          const content = line.slice(2).replace(/\*\*(.+?)\*\*/g, '$1').replace(/`(.+?)`/g, '$1');
          return (
            <div key={idx} className="flex items-start gap-1.5 pl-1">
              <span className="text-copper-400 font-mono mt-0.5 shrink-0">›</span>
              <span className="break-words text-ink-primary/90">{content}</span>
            </div>
          );
        }
        if (line.startsWith('> ')) {
          const content = line
            .slice(2)
            .replace(/\*\*(.+?)\*\*/g, '$1')
            .replace(/\[(.+?)\]\(.+?\)/g, '$1');
          return (
            <div
              key={idx}
              className="text-[11px] text-ink-muted border-l-2 border-line-strong pl-2 my-1 break-words"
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

export const UpdatesView: React.FC<UpdatesViewProps> = ({
  appVersion,
  updateInfo,
  updateState,
  autoUpdate,
  includeBetaUpdates,
  onToggleAutoUpdate,
  onToggleIncludeBetaUpdates,
  onCheckForUpdates
}) => {
  const [checkingUpd, setCheckingUpd] = useState(false);
  const [togglingBeta, setTogglingBeta] = useState(false);
  const [downloadingUpd, setDownloadingUpd] = useState(false);
  const [downloadPct, setDownloadPct] = useState(0);
  const [updStatusMsg, setUpdStatusMsg] = useState<string | null>(null);
  const [releases, setReleases] = useState<ReleaseNoteEntry[]>([]);
  const [loadingReleases, setLoadingReleases] = useState(false);
  const [releasesError, setReleasesError] = useState<string | null>(null);

  const isGlobalUpdating = Boolean(updateState?.active);
  const effectiveDownloading = downloadingUpd || isGlobalUpdating;
  const effectivePct = isGlobalUpdating ? updateState?.percent ?? downloadPct : downloadPct;

  useEffect(() => {
    const unsub = window.helperSql.onUpdateProgress((pct) => {
      setDownloadPct(pct);
      if (pct > 0 && pct < 100) {
        setDownloadingUpd(true);
      }
    });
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
    loadReleaseNotes();
  }, [includeBetaUpdates]);

  const handleCheckUpdateClick = async () => {
    if (effectiveDownloading) return;
    setCheckingUpd(true);
    setUpdStatusMsg(null);
    try {
      const [res] = await Promise.all([onCheckForUpdates(), loadReleaseNotes()]);
      if (res.error) {
        setUpdStatusMsg(`No se pudo comprobar: ${res.error}`);
      } else if (res.hasUpdate) {
        setUpdStatusMsg(
          `¡Nueva versión ${res.isBeta ? 'Beta ' : ''}disponible: v${res.latestVersion}!`
        );
      } else if (res.isDowngradeToStable) {
        setUpdStatusMsg(
          `Canal Estable seleccionado. Puedes volver a v${res.latestVersion} con un clic.`
        );
      } else {
        setUpdStatusMsg(`Tienes la versión más reciente (v${res.currentVersion}).`);
      }
    } finally {
      setCheckingUpd(false);
    }
  };

  const handleToggleBetaClick = async () => {
    if (effectiveDownloading) return;
    setTogglingBeta(true);
    setUpdStatusMsg(null);
    try {
      const next = !includeBetaUpdates;
      await onToggleIncludeBetaUpdates(next);
      await loadReleaseNotes();
    } finally {
      setTogglingBeta(false);
    }
  };

  const handleInstallUpdateClick = async () => {
    if (effectiveDownloading || !updateInfo?.downloadUrl || !updateInfo.assetName) return;
    setDownloadingUpd(true);
    setDownloadPct(0);
    setUpdStatusMsg(
      updateInfo.isDowngradeToStable
        ? `Descargando y verificando versión Estable v${updateInfo.latestVersion} desde GitHub...`
        : `Descargando y verificando v${updateInfo.latestVersion} desde GitHub...`
    );
    try {
      const res = await window.helperSql.downloadAndInstallUpdate(
        updateInfo.downloadUrl,
        updateInfo.assetName,
        updateInfo.isPortable,
        {
          checksumUrl: updateInfo.checksumUrl,
          expectedSize: updateInfo.expectedSize,
          targetVersion: updateInfo.latestVersion
        }
      );
      if (res.ok) setUpdStatusMsg(res.message || 'Actualización verificada y lista.');
      else setUpdStatusMsg(`Error: ${res.error}`);
    } finally {
      setDownloadingUpd(false);
    }
  };

  const isRunningBeta = /beta|preview/i.test(appVersion);
  const canDowngradeToStable = Boolean(
    updateInfo?.isDowngradeToStable && updateInfo.downloadUrl && updateInfo.assetName
  );

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-canvas text-xs">
      {/* Compact Header */}
      <div className="px-3 sm:px-4 py-2.5 bg-rail/80 border-b border-line-subtle flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Bell className="w-4 h-4 text-copper-400 shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="font-semibold text-sm text-ink-primary truncate">
                Actualizaciones y Notas Release
              </h2>
              {isRunningBeta && (
                <span className="px-1.5 py-0.5 rounded bg-copper-500/15 border border-copper-500/45 text-copper-300 font-mono text-[10px] font-semibold uppercase">
                  Beta
                </span>
              )}
            </div>
            <p className="text-[11px] font-mono text-ink-secondary truncate">
              Canal {includeBetaUpdates ? 'Beta + Estable' : 'Estable'} · instalada v{appVersion}
            </p>
          </div>
        </div>
      </div>

      {/* Full-Width Responsive Body */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-4 lg:p-5 space-y-5">
        {/* Hero Update Banner (100% fluid width) */}
        <div
          className={`w-full rounded-lg border p-4 sm:p-5 space-y-4 transition-colors ${
            updateInfo?.hasUpdate
              ? 'bg-panel border-jade-500/50 border-l-4 border-l-jade-500'
              : 'bg-panel border-line-subtle border-l-4 border-l-copper-500'
          }`}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className={`w-10 h-10 rounded-md flex items-center justify-center shrink-0 border ${
                  updateInfo?.hasUpdate
                    ? 'bg-jade-500/15 border-jade-500/40 text-jade-400'
                    : 'bg-copper-500/15 border-copper-500/35 text-copper-400'
                }`}
              >
                {updateInfo?.hasUpdate ? (
                  <ArrowDownCircle className="w-5 h-5" />
                ) : canDowngradeToStable ? (
                  <RotateCcw className="w-5 h-5" />
                ) : (
                  <CheckCircle2 className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0 space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-semibold text-sm sm:text-base text-ink-primary">
                    {updateInfo?.hasUpdate
                      ? `Nueva versión ${updateInfo.isBeta ? 'Beta ' : ''}v${updateInfo.latestVersion} disponible`
                      : canDowngradeToStable
                      ? `Canal Estable activo (v${updateInfo?.latestVersion})`
                      : isRunningBeta
                      ? 'HelperSQL Beta está actualizado'
                      : 'HelperSQL está actualizado'}
                  </h3>
                  {updateInfo?.hasUpdate && (
                    <span className="px-2 py-0.5 rounded bg-jade-500/15 border border-jade-500/45 text-jade-300 font-mono text-[10px] font-semibold uppercase">
                      {updateInfo.isBeta ? 'Beta lista' : 'Lista para instalar'}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-ink-secondary">
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-code border border-line-subtle">
                    Instalada: <strong className="font-mono text-copper-400">v{appVersion}</strong>
                  </span>
                  {updateInfo && !updateInfo.error && (
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-code border border-line-subtle">
                      {updateInfo.isBeta ? 'Última Beta en GitHub:' : 'Estable en GitHub:'}{' '}
                      <strong className="font-mono text-ink-primary">
                        v{updateInfo.latestVersion}
                      </strong>
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* High-Contrast Prominent Primary CTA Buttons */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
              <button
                onClick={handleCheckUpdateClick}
                disabled={checkingUpd || effectiveDownloading || togglingBeta}
                className="px-4 py-2.5 rounded-md bg-copper-500 hover:bg-copper-400 disabled:opacity-50 text-canvas font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-lg shadow-copper-500/20 transition-all cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${checkingUpd ? 'animate-spin' : ''}`} />
                {checkingUpd ? 'Buscando actualizaciones...' : 'Buscar actualizaciones'}
              </button>

              {updateInfo?.hasUpdate && updateInfo.downloadUrl && (
                <button
                  onClick={handleInstallUpdateClick}
                  disabled={effectiveDownloading}
                  className="px-4 py-2.5 rounded-md bg-jade-500 hover:bg-jade-400 disabled:opacity-50 text-canvas font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-lg shadow-jade-500/20 transition-all cursor-pointer"
                >
                  {effectiveDownloading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ArrowDownCircle className="w-4 h-4" />
                  )}
                  {effectiveDownloading
                    ? `Actualizando... (${effectivePct}%)`
                    : `Actualizar y reiniciar a v${updateInfo.latestVersion}`}
                </button>
              )}

              {canDowngradeToStable && updateInfo && (
                <button
                  onClick={handleInstallUpdateClick}
                  disabled={effectiveDownloading}
                  className="px-4 py-2.5 rounded-md bg-elevated hover:bg-hover border border-jade-500/50 text-jade-300 disabled:opacity-50 font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  {effectiveDownloading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <RotateCcw className="w-4 h-4" />
                  )}
                  {effectiveDownloading
                    ? `Actualizando... (${effectivePct}%)`
                    : `Volver a versión Estable v${updateInfo.latestVersion}`}
                </button>
              )}
            </div>
          </div>

          {updStatusMsg && (
            <div className="px-3 py-2 rounded-md bg-code border border-line-subtle text-copper-300 font-mono text-[11px]">
              {updStatusMsg}
            </div>
          )}

          {effectiveDownloading && (
            <div className="space-y-1">
              <div className="w-full h-2 rounded bg-code border border-line-subtle overflow-hidden">
                <div
                  className="h-full bg-jade-500 transition-all"
                  style={{ width: `${effectivePct}%` }}
                />
              </div>
              <div className="text-right text-ink-primary font-mono tabular-nums">{effectivePct}%</div>
            </div>
          )}

          {/* Auto-Update Switch Row */}
          <div className="pt-3 border-t border-line-subtle flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="font-medium text-ink-primary">Mantener actualizado automáticamente</div>
              <p className="text-[11px] text-ink-secondary leading-relaxed mt-0.5">
                Si está activo, HelperSQL descargará, verificará (SHA-256) e instalará nuevas
                versiones de tu canal activo de forma protegida y se reiniciará solo. Si está
                apagado, únicamente te avisará en la campanita.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoUpdate}
              disabled={effectiveDownloading}
              onClick={() => onToggleAutoUpdate(!autoUpdate)}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                autoUpdate ? 'bg-jade-500' : 'bg-line-strong'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-ink-primary shadow transition-transform ${
                  autoUpdate ? 'translate-x-[22px]' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Opt-in Beta / Preview Channel Switch Row */}
          <div className="pt-3 border-t border-line-subtle flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <FlaskConical className="w-3.5 h-3.5 text-copper-400 shrink-0" />
                <span className="font-medium text-ink-primary">
                  Recibir versiones Beta / Pruebas
                </span>
                {includeBetaUpdates && (
                  <span className="px-1.5 py-px rounded bg-copper-500/15 border border-copper-500/45 text-copper-300 font-mono text-[9px] font-semibold uppercase">
                    Activo
                  </span>
                )}
              </div>
              <p className="text-[11px] text-ink-secondary leading-relaxed mt-0.5">
                Actívalo para probar novedades antes de su lanzamiento oficial (usa el icono y la
                insignia <strong>BETA</strong>). Al desactivarlo, solo recibirás versiones Estables
                y al volver o actualizar a una Estable se quitará el logo de Beta.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={includeBetaUpdates}
              disabled={togglingBeta || effectiveDownloading}
              onClick={handleToggleBetaClick}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
                includeBetaUpdates ? 'bg-copper-500' : 'bg-line-strong'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-ink-primary shadow transition-transform ${
                  includeBetaUpdates ? 'translate-x-[22px]' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Dedicated Release Notes Section (Full-Width Responsive Multi-Column Grid) */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-sm text-ink-primary">
              <FileText className="w-4 h-4 text-copper-400" />
              Notas de Release <span className="font-mono text-ink-muted">({releases.length})</span>
            </div>
            <button
              onClick={loadReleaseNotes}
              disabled={loadingReleases}
              className="px-2.5 py-1 rounded-md bg-elevated border border-line-subtle hover:border-copper-500/50 text-ink-secondary hover:text-ink-primary inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RefreshCw className={`w-3 h-3 ${loadingReleases ? 'animate-spin' : ''}`} />
              Recargar notas
            </button>
          </div>

          {loadingReleases && releases.length === 0 && (
            <div className="p-6 rounded-lg bg-panel border border-line-subtle flex items-center justify-center gap-2 text-ink-secondary">
              <Loader2 className="w-4 h-4 animate-spin text-copper-400" />
              Cargando notas de versiones desde GitHub...
            </div>
          )}

          {releasesError && (
            <div className="p-3.5 rounded-lg bg-rose-950/30 border border-rose-500/35 text-rose-300 font-mono text-[11px]">
              No se pudieron cargar las notas de Release: {releasesError}
            </div>
          )}

          {!loadingReleases && !releasesError && releases.length === 0 && (
            <div className="p-6 rounded-lg bg-panel border border-line-subtle text-ink-secondary text-center">
              No hay notas de Release publicadas todavía.
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-3 items-start">
            {releases.map((rel) => {
              const isInstalled = rel.version === appVersion;
              const isBetaRel = Boolean(rel.prerelease) || /beta|preview/i.test(rel.tagName);
              return (
                <article
                  key={rel.tagName}
                  className={`p-4 rounded-lg bg-panel border space-y-2.5 h-full flex flex-col ${
                    isBetaRel
                      ? 'border-copper-500/50'
                      : rel.isLatest
                      ? 'border-jade-500/45'
                      : 'border-line-subtle'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-line-subtle">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-code border border-line-strong text-copper-400 font-mono font-semibold text-[11px]">
                        <Tag className="w-3 h-3" />
                        {rel.tagName}
                      </span>
                      {isBetaRel ? (
                        <span className="px-1.5 py-0.5 rounded bg-copper-500/15 border border-copper-500/45 text-copper-300 font-mono text-[10px] font-semibold uppercase">
                          Beta
                        </span>
                      ) : rel.isLatest ? (
                        <span className="px-1.5 py-0.5 rounded bg-jade-500/15 border border-jade-500/40 text-jade-300 font-mono text-[10px] font-semibold uppercase">
                          Estable
                        </span>
                      ) : null}
                      {isInstalled && (
                        <span className="px-1.5 py-0.5 rounded bg-elevated border border-line-subtle text-ink-primary font-mono text-[10px] font-medium">
                          Instalada
                        </span>
                      )}
                    </div>
                    {rel.publishedAt && (
                      <span className="text-[11px] font-mono text-ink-muted shrink-0">
                        {formatReleaseDate(rel.publishedAt)}
                      </span>
                    )}
                  </div>

                  <div className="font-semibold text-ink-primary text-xs sm:text-sm leading-snug">
                    {rel.title}
                  </div>
                  <div className="text-[11px] sm:text-xs flex-1">{renderReleaseLines(rel.body)}</div>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
