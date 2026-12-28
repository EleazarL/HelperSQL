import React, { useEffect, useState } from 'react';
import {
  ArrowDownCircle,
  Bell,
  CheckCircle2,
  FileText,
  Loader2,
  RefreshCw,
  Sparkles,
  Tag
} from 'lucide-react';
import { ReleaseNoteEntry, UpdateCheckResult } from '../types';

interface UpdatesViewProps {
  appVersion: string;
  updateInfo: UpdateCheckResult | null;
  autoUpdate: boolean;
  onToggleAutoUpdate: (enabled: boolean) => Promise<void>;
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
              <span className="text-sky-400 mt-0.5 shrink-0">•</span>
              <span className="break-words">{content}</span>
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
              className="text-[11px] text-slate-400 border-l-2 border-slate-700 pl-2 my-1 break-words"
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
  autoUpdate,
  onToggleAutoUpdate,
  onCheckForUpdates
}) => {
  const [checkingUpd, setCheckingUpd] = useState(false);
  const [downloadingUpd, setDownloadingUpd] = useState(false);
  const [downloadPct, setDownloadPct] = useState(0);
  const [updStatusMsg, setUpdStatusMsg] = useState<string | null>(null);
  const [releases, setReleases] = useState<ReleaseNoteEntry[]>([]);
  const [loadingReleases, setLoadingReleases] = useState(false);
  const [releasesError, setReleasesError] = useState<string | null>(null);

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
  }, []);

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

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-slate-950 text-xs">
      {/* Compact Header */}
      <div className="px-3 sm:px-4 py-2.5 bg-slate-900/70 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Bell className="w-4 h-4 text-sky-400 shrink-0" />
          <div className="min-w-0">
            <h2 className="font-semibold text-sm text-slate-100 truncate">
              Actualizaciones y Notas Release
            </h2>
            <p className="text-[11px] text-slate-400 truncate">
              Notificaciones en segundo plano cada 10 min · versión instalada v{appVersion}
            </p>
          </div>
        </div>
      </div>

      {/* Full-Width Responsive Body */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-4 lg:p-5 space-y-5">
        {/* Hero Update Banner (100% fluid width) */}
        <div
          className={`w-full rounded-2xl border p-4 sm:p-5 space-y-4 transition-colors ${
            updateInfo?.hasUpdate
              ? 'bg-gradient-to-br from-emerald-950/50 via-slate-900 to-slate-900 border-emerald-500/50'
              : 'bg-gradient-to-br from-sky-950/35 via-slate-900 to-slate-900 border-slate-800'
          }`}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                  updateInfo?.hasUpdate
                    ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300'
                    : 'bg-sky-500/15 border-sky-400/30 text-sky-300'
                }`}
              >
                {updateInfo?.hasUpdate ? (
                  <Sparkles className="w-5 h-5" />
                ) : (
                  <CheckCircle2 className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-semibold text-sm sm:text-base text-slate-100">
                    {updateInfo?.hasUpdate
                      ? `¡Nueva versión v${updateInfo.latestVersion} disponible!`
                      : 'HelperSQL está actualizado'}
                  </h3>
                  {updateInfo?.hasUpdate && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-[11px] font-semibold">
                      Lista para instalar
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-slate-400">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-950/80 border border-slate-800">
                    Instalada: <strong className="font-mono text-sky-400">v{appVersion}</strong>
                  </span>
                  {updateInfo && !updateInfo.error && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-950/80 border border-slate-800">
                      Última en GitHub:{' '}
                      <strong className="font-mono text-slate-100">
                        v{updateInfo.latestVersion}
                      </strong>
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Prominent Primary CTA Buttons */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
              <button
                onClick={handleCheckUpdateClick}
                disabled={checkingUpd || downloadingUpd}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-sky-500 to-cyan-500 hover:from-sky-400 hover:to-cyan-400 disabled:opacity-50 text-white font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-lg shadow-sky-500/25 transition-all cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${checkingUpd ? 'animate-spin' : ''}`} />
                {checkingUpd ? 'Buscando actualizaciones...' : 'Buscar actualizaciones'}
              </button>

              {updateInfo?.hasUpdate && updateInfo.downloadUrl && (
                <button
                  onClick={handleInstallUpdateClick}
                  disabled={downloadingUpd}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-50 text-white font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/25 transition-all cursor-pointer"
                >
                  {downloadingUpd ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ArrowDownCircle className="w-4 h-4" />
                  )}
                  {downloadingUpd
                    ? `Descargando... (${downloadPct}%)`
                    : `Actualizar y reiniciar a v${updateInfo.latestVersion}`}
                </button>
              )}
            </div>
          </div>

          {updStatusMsg && (
            <div className="px-3 py-2 rounded-lg bg-slate-950/90 border border-slate-800 text-sky-300 font-medium">
              {updStatusMsg}
            </div>
          )}

          {downloadingUpd && (
            <div className="space-y-1">
              <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all"
                  style={{ width: `${downloadPct}%` }}
                />
              </div>
              <div className="text-right text-slate-300 font-mono">{downloadPct}%</div>
            </div>
          )}

          {/* Auto-Update Switch Row */}
          <div className="pt-3 border-t border-slate-800/90 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="font-medium text-slate-100">Mantener actualizado automáticamente</div>
              <p className="text-[11px] text-slate-400 leading-relaxed mt-0.5">
                Si está activo, HelperSQL descargará e instalará nuevas versiones silenciosamente en
                segundo plano y se reiniciará solo. Si está apagado, únicamente te avisará en la
                campanita.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoUpdate}
              onClick={() => onToggleAutoUpdate(!autoUpdate)}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                autoUpdate ? 'bg-emerald-500' : 'bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                  autoUpdate ? 'translate-x-[22px]' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Dedicated Release Notes Section (Full-Width Responsive Multi-Column Grid) */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-sm text-slate-100">
              <FileText className="w-4 h-4 text-sky-400" />
              Notas de Release ({releases.length})
            </div>
            <button
              onClick={loadReleaseNotes}
              disabled={loadingReleases}
              className="px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 hover:border-sky-500/50 text-slate-300 hover:text-sky-300 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${loadingReleases ? 'animate-spin' : ''}`} />
              Recargar notas
            </button>
          </div>

          {loadingReleases && releases.length === 0 && (
            <div className="p-6 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-center gap-2 text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
              Cargando notas de versiones desde GitHub...
            </div>
          )}

          {releasesError && (
            <div className="p-3.5 rounded-xl bg-rose-950/30 border border-rose-500/30 text-rose-300">
              No se pudieron cargar las notas de Release: {releasesError}
            </div>
          )}

          {!loadingReleases && !releasesError && releases.length === 0 && (
            <div className="p-6 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 text-center">
              No hay notas de Release publicadas todavía.
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-3 items-start">
            {releases.map((rel) => {
              const isInstalled = rel.version === appVersion;
              return (
                <article
                  key={rel.tagName}
                  className={`p-3.5 sm:p-4 rounded-xl bg-slate-900 border space-y-2.5 h-full flex flex-col ${
                    rel.isLatest
                      ? 'border-sky-500/50 shadow-md shadow-sky-950/40'
                      : 'border-slate-800'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/40 text-sky-300 font-mono font-semibold text-[11px]">
                        <Tag className="w-3 h-3" />
                        {rel.tagName}
                      </span>
                      {rel.isLatest && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-semibold">
                          Más reciente
                        </span>
                      )}
                      {isInstalled && (
                        <span className="px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-200 text-[10px] font-medium">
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

                  <div className="font-semibold text-slate-100 text-xs sm:text-sm leading-snug">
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
