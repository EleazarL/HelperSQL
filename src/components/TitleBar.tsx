import React, { useState } from 'react';
import {
  ArrowDownCircle,
  ChevronDown,
  Maximize2,
  Minus,
  Pin,
  PinOff,
  RotateCcw,
  ShieldCheck,
  X
} from 'lucide-react';
import { AppSettings, ChatSession, DatabaseSchema, UpdateCheckResult } from '../types';
import { BrandMark } from './BrandMark';

interface TitleBarProps {
  settings: AppSettings;
  appVersion: string;
  activeSession: ChatSession | null;
  schema: DatabaseSchema | null;
  connecting: boolean;
  updateInfo: UpdateCheckResult | null;
  updateLocked?: boolean;
  onOpenUpdates: () => void;
  onOpenNewSession: () => void;
  onToggleAlwaysOnTop: () => void;
  onOpacityChange: (value: number) => void;
  onResetAction: (mode: 'chat' | 'context' | 'schema') => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  settings,
  appVersion,
  activeSession,
  schema,
  connecting,
  updateInfo,
  updateLocked = false,
  onOpenUpdates,
  onOpenNewSession,
  onToggleAlwaysOnTop,
  onOpacityChange,
  onResetAction
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [opacity, setOpacity] = useState(1);

  const engineLabel = schema
    ? schema.engine === 'postgres'
      ? 'PG'
      : schema.engine === 'mysql'
      ? 'MySQL'
      : 'MSSQL'
    : null;
  const engineFullName = schema
    ? schema.engine === 'postgres'
      ? 'PostgreSQL'
      : schema.engine === 'mysql'
      ? 'MySQL'
      : 'SQL Server'
    : '';
  const isBetaBuild = /beta|preview/i.test(appVersion);

  return (
    <header className="app-drag h-10 bg-rail border-b border-line-subtle pl-2.5 pr-0 flex items-center justify-between gap-2 select-none shrink-0">
      {/* Left: Brand Identity + Technical Session Breadcrumb */}
      <div className="flex-1 flex items-center gap-1.5 sm:gap-2 min-w-0 overflow-hidden">
        <div className="flex items-center gap-1.5 shrink-0">
          <BrandMark className="w-5 h-5 shrink-0" />
          <span className="font-semibold text-xs sm:text-[13px] text-ink-primary tracking-tight whitespace-nowrap">
            HelperSQL
          </span>
          {isBetaBuild && (
            <span
              title={`Versión Beta (${appVersion})`}
              className="px-1.5 py-px rounded bg-copper-500/15 border border-copper-500/50 text-copper-300 font-mono text-[9px] font-semibold uppercase tracking-wider leading-tight shrink-0"
            >
              Beta
            </span>
          )}
        </div>

        <span className="hidden sm:block h-3.5 w-px bg-line-subtle shrink-0" />

        <button
          onClick={onOpenNewSession}
          title={
            activeSession
              ? `Sesión activa: ${activeSession.title}${schema ? ` (${engineFullName})` : ''}`
              : 'Abrir nueva sesión de BD'
          }
          className="app-no-drag inline-flex items-center gap-1.5 bg-code border border-line-subtle hover:border-copper-500/70 rounded-md px-2 py-0.5 text-[11px] text-ink-primary min-w-0 max-w-full sm:max-w-[240px] whitespace-nowrap cursor-pointer transition-colors overflow-hidden"
        >
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              connecting
                ? 'bg-copper-400 animate-pulse'
                : schema
                ? 'bg-jade-500'
                : 'bg-ink-muted'
            }`}
          />
          <span className="truncate font-mono text-[11px]">
            {activeSession ? activeSession.title : '+ Nueva sesión'}
          </span>
          {engineLabel && (
            <span className="hidden sm:inline-block px-1 py-px rounded bg-elevated border border-line-subtle text-[9px] font-mono uppercase tracking-wider text-ink-secondary shrink-0">
              {engineLabel}
            </span>
          )}
        </button>
      </div>

      {/* Right: Update Indicator, Security Seal, Utility Controls & Windows 11 Caption Buttons */}
      <div className="app-no-drag flex items-center gap-1 shrink-0 h-full">
        {updateInfo?.hasUpdate && (
          <button
            onClick={onOpenUpdates}
            title={`Nueva actualización disponible: v${updateInfo.latestVersion} — Clic para instalar`}
            className="px-2 py-0.5 rounded-md bg-jade-500/15 border border-jade-500/45 text-jade-300 text-[11px] font-mono font-medium inline-flex items-center gap-1 hover:bg-jade-500/25 cursor-pointer whitespace-nowrap transition-colors"
          >
            <ArrowDownCircle className="w-3 h-3 shrink-0" />
            <span className="hidden sm:inline">v{updateInfo.latestVersion}</span>
            <span className="sm:hidden">Upd</span>
          </button>
        )}

        <span
          title="Modo solo lectura estricto activo siempre"
          className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-jade-500/10 border border-jade-500/30 text-jade-300 text-[10px] font-mono uppercase tracking-wider"
        >
          <ShieldCheck className="w-3 h-3 shrink-0" />
          Solo lectura
        </span>

        <input
          type="range"
          min={0.65}
          max={1}
          step={0.05}
          value={opacity}
          onChange={(e) => {
            const val = Number(e.target.value);
            setOpacity(val);
            onOpacityChange(val);
          }}
          title={`Opacidad: ${Math.round(opacity * 100)}%`}
          className="hidden lg:block w-12 accent-copper-500 cursor-pointer mx-1"
        />

        <button
          onClick={onToggleAlwaysOnTop}
          title={settings.alwaysOnTop ? 'Fija encima (clic para soltar)' : 'Fijar siempre encima'}
          className={`w-7 h-7 rounded-md flex items-center justify-center cursor-pointer transition-colors border ${
            settings.alwaysOnTop
              ? 'bg-copper-500/15 border-copper-500/40 text-copper-300'
              : 'border-transparent text-ink-secondary hover:bg-hover hover:text-ink-primary'
          }`}
        >
          {settings.alwaysOnTop ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
        </button>

        {activeSession && (
          <div className="relative">
            <button
              onClick={() => setMenuOpen((v) => !v)}
              title="Reiniciar sesión actual"
              className="h-7 px-1.5 rounded-md text-ink-secondary hover:bg-hover hover:text-ink-primary flex items-center gap-0.5 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <ChevronDown className="w-2.5 h-2.5" />
            </button>
            {menuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                <div className="absolute right-0 top-8 w-56 bg-panel border border-line-strong rounded-lg shadow-workbench py-1 z-50 text-xs">
                  <div className="px-3 py-1.5 border-b border-line-subtle text-[10px] font-mono uppercase tracking-wider text-ink-muted truncate">
                    Sesión · {activeSession.title}
                  </div>
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      onResetAction('chat');
                    }}
                    className="w-full text-left px-3 py-1.5 hover:bg-hover text-ink-primary cursor-pointer transition-colors"
                  >
                    Limpiar conversación
                  </button>
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      onResetAction('context');
                    }}
                    className="w-full text-left px-3 py-1.5 hover:bg-hover text-ink-primary cursor-pointer transition-colors"
                  >
                    Reiniciar contexto IA
                  </button>
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      onResetAction('schema');
                    }}
                    className="w-full text-left px-3 py-1.5 hover:bg-hover text-ink-primary cursor-pointer transition-colors"
                  >
                    Recargar esquema SQL
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        <div className="w-px h-4 bg-line-subtle mx-0.5" />

        {/* Windows 11 Native-Proportion Caption Controls */}
        <div className="flex items-stretch h-full">
          <button
            disabled={updateLocked}
            onClick={() => {
              if (!updateLocked) window.helperSql.windowMinimize();
            }}
            title={updateLocked ? 'Bloqueado durante actualización' : 'Minimizar'}
            className="w-7 sm:w-9 h-full flex items-center justify-center text-ink-secondary hover:bg-hover hover:text-ink-primary disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => window.helperSql.windowToggleMaximize()}
            title="Maximizar / Restaurar"
            className="w-7 sm:w-9 h-full flex items-center justify-center text-ink-secondary hover:bg-hover hover:text-ink-primary cursor-pointer transition-colors"
          >
            <Maximize2 className="w-3 h-3" />
          </button>
          <button
            disabled={updateLocked}
            onClick={() => {
              if (!updateLocked) window.helperSql.windowHideToTray();
            }}
            title={
              updateLocked
                ? 'Cierre bloqueado durante actualización'
                : 'Ocultar a bandeja (Ctrl+Shift+Espacio)'
            }
            className="w-7 sm:w-9 h-full flex items-center justify-center text-ink-secondary hover:bg-rose-600 hover:text-white disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
};
