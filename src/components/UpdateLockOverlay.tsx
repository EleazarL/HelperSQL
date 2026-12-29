import React, { useEffect } from 'react';
import {
  CheckCircle2,
  Download,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck
} from 'lucide-react';
import { UpdateProgressState } from '../types';
import { BrandMark } from './BrandMark';

interface UpdateLockOverlayProps {
  state: UpdateProgressState;
}

function formatMB(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0.0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const UpdateLockOverlay: React.FC<UpdateLockOverlayProps> = ({ state }) => {
  const locked =
    state.active &&
    (state.phase === 'downloading' ||
      state.phase === 'verifying' ||
      state.phase === 'installing');

  useEffect(() => {
    if (!locked) return;
    const blockKeys = (ev: KeyboardEvent) => {
      ev.preventDefault();
      ev.stopPropagation();
    };
    window.addEventListener('keydown', blockKeys, true);
    return () => window.removeEventListener('keydown', blockKeys, true);
  }, [locked]);

  if (!locked) return null;

  const stepIndex =
    state.phase === 'downloading' ? 0 : state.phase === 'verifying' ? 1 : 2;

  const steps = [
    {
      title: 'Descargando paquete oficial desde GitHub',
      detail:
        state.totalBytes && state.totalBytes > 0
          ? `${formatMB(state.receivedBytes)} / ${formatMB(state.totalBytes)} (${state.percent}%)`
          : `${state.percent}%`,
      icon: Download
    },
    {
      title: 'Verificando integridad del ejecutable (PE + SHA-256)',
      detail:
        stepIndex > 1
          ? state.verifiedSha256
            ? 'SHA-256 y binario verificados'
            : 'Integridad de tamaño y ejecutable verificada'
          : 'Comprobando que el archivo no esté corrupto',
      icon: ShieldCheck
    },
    {
      title: state.isPortable
        ? 'Preparando archivo portable'
        : 'Aplicando actualización y reiniciando automáticamente',
      detail: state.isPortable
        ? 'Guardando paquete en Descargas'
        : 'El instalador silencioso reemplazará los archivos y reabrirá HelperSQL',
      icon: RefreshCw
    }
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Actualización en progreso"
      className="fixed inset-0 z-[100] bg-canvas/95 backdrop-blur-md flex flex-col select-none"
    >
      {/* Draggable locked header strip — no close, hide, or navigation buttons */}
      <div className="app-drag h-10 bg-rail border-b border-line-subtle px-3 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <BrandMark className="w-5 h-5 shrink-0" />
          <span className="font-semibold text-xs text-ink-primary truncate">
            HelperSQL · Actualización protegida
          </span>
        </div>
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-copper-500/15 border border-copper-500/40 text-copper-300 font-mono text-[10px] uppercase tracking-wider shrink-0">
          <Lock className="w-3 h-3" />
          <span className="hidden sm:inline">Bloqueo activo</span>
        </span>
      </div>

      {/* Centered responsive status card */}
      <div className="flex-1 flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
        <div className="w-full max-w-md rounded-xl bg-panel border border-line-strong shadow-workbench p-5 sm:p-6 space-y-5">
          {/* Header */}
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-copper-500/15 border border-copper-500/40 text-copper-400 flex items-center justify-center shrink-0">
              <Loader2 className="w-5 h-5 animate-spin" />
            </div>
            <div className="min-w-0">
              <h2 className="font-semibold text-sm sm:text-base text-ink-primary leading-snug">
                {state.targetVersion
                  ? `Actualizando a HelperSQL v${state.targetVersion}`
                  : 'Actualizando HelperSQL'}
              </h2>
              <p className="text-[11px] sm:text-xs text-ink-secondary mt-0.5">
                {state.message || 'Aplicando actualización de forma segura...'}
              </p>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono">
              <span className="text-ink-secondary truncate">
                {state.assetName || 'Paquete oficial (.exe)'}
              </span>
              <span className="text-copper-400 font-semibold tabular-nums shrink-0 ml-2">
                {state.phase === 'downloading'
                  ? `${state.percent}%`
                  : state.phase === 'verifying'
                  ? 'Verificando...'
                  : 'Instalando...'}
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-code border border-line-subtle overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  state.phase === 'downloading'
                    ? 'bg-jade-500'
                    : 'bg-copper-500 animate-pulse'
                }`}
                style={{
                  width:
                    state.phase === 'downloading'
                      ? `${Math.max(4, state.percent)}%`
                      : '100%'
                }}
              />
            </div>
          </div>

          {/* 3-Step Checklist */}
          <div className="space-y-2.5 pt-1">
            {steps.map((step, idx) => {
              const isDone = idx < stepIndex;
              const isCurrent = idx === stepIndex;
              const Icon = step.icon;
              return (
                <div
                  key={step.title}
                  className={`flex items-start gap-2.5 p-2.5 rounded-lg border transition-colors ${
                    isCurrent
                      ? 'bg-code border-copper-500/45'
                      : isDone
                      ? 'bg-jade-500/5 border-jade-500/30'
                      : 'bg-code/40 border-line-subtle opacity-60'
                  }`}
                >
                  <div className="mt-0.5 shrink-0">
                    {isDone ? (
                      <CheckCircle2 className="w-4 h-4 text-jade-400" />
                    ) : isCurrent ? (
                      <Loader2 className="w-4 h-4 text-copper-400 animate-spin" />
                    ) : (
                      <Icon className="w-4 h-4 text-ink-muted" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div
                      className={`text-xs font-medium leading-snug ${
                        isDone
                          ? 'text-jade-300'
                          : isCurrent
                          ? 'text-ink-primary'
                          : 'text-ink-secondary'
                      }`}
                    >
                      {step.title}
                    </div>
                    <div className="text-[11px] font-mono text-ink-muted mt-0.5 break-words">
                      {step.detail}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Safety notice */}
          <div className="px-3 py-2.5 rounded-lg bg-copper-500/10 border border-copper-500/35 text-[11px] text-copper-200 leading-relaxed flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-copper-400 shrink-0 mt-0.5" />
            <span>
              <strong>No cierres HelperSQL ni apagues el equipo.</strong> Las pestañas y el cierre
              están protegidos temporalmente para evitar archivos corruptos. Tus conexiones y
              sesiones se conservan intactas.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
