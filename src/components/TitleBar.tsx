import React, { useState } from 'react';
import {
  ArrowDownCircle,
  ChevronDown,
  Lock,
  Maximize2,
  Minus,
  Pin,
  PinOff,
  RotateCcw,
  Sparkles,
  X
} from 'lucide-react';
import { AppSettings, ChatSession, DatabaseSchema, UpdateCheckResult } from '../types';

interface TitleBarProps {
  settings: AppSettings;
  activeSession: ChatSession | null;
  schema: DatabaseSchema | null;
  connecting: boolean;
  updateInfo: UpdateCheckResult | null;
  onOpenUpdates: () => void;
  onOpenNewSession: () => void;
  onToggleAlwaysOnTop: () => void;
  onOpacityChange: (value: number) => void;
  onResetAction: (mode: 'chat' | 'context' | 'schema') => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  settings,
  activeSession,
  schema,
  connecting,
  updateInfo,
  onOpenUpdates,
  onOpenNewSession,
  onToggleAlwaysOnTop,
  onOpacityChange,
  onResetAction
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [opacity, setOpacity] = useState(1);

  return (
    <header className="app-drag h-10 bg-slate-900 border-b border-slate-800 px-2 flex items-center justify-between gap-1.5 select-none shrink-0">
      {/* Left: Brand + Compact Session Pill */}
      <div className="flex items-center gap-1.5 min-w-0">
        <div className="flex items-center gap-1 shrink-0">
          <Sparkles className="w-3.5 h-3.5 text-sky-400" />
          <span className="font-semibold text-xs sm:text-sm text-slate-100 tracking-tight whitespace-nowrap">
            HelperSQL
          </span>
        </div>

        <button
          onClick={onOpenNewSession}
          title={
            activeSession
              ? `Sesión activa: ${activeSession.title}${schema ? ` (${schema.engine === 'sqlite' ? 'SQLite' : 'SQL Server'})` : ''}`
              : 'Abrir nueva sesión de BD'
          }
          className="app-no-drag inline-flex items-center gap-1.5 bg-slate-950 border border-slate-700 hover:border-sky-500 rounded-full px-2 py-0.5 text-[11px] text-slate-200 max-w-[140px] sm:max-w-[210px] whitespace-nowrap cursor-pointer"
        >
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              connecting ? 'bg-amber-400 animate-pulse' : schema ? 'bg-emerald-400' : 'bg-slate-500'
            }`}
          />
          <span className="truncate">
            {activeSession ? activeSession.title : '+ Nueva sesión'}
          </span>
        </button>
      </div>

      {/* Right: Auto Update Badge, Read-only badge, Pin, Reset session, Window Controls */}
      <div className="app-no-drag flex items-center gap-0.5 shrink-0">
        {updateInfo?.hasUpdate && (
          <button
            onClick={onOpenUpdates}
            title={`Nueva actualización disponible: v${updateInfo.latestVersion} — Clic para instalar`}
            className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/60 text-emerald-300 text-[11px] font-medium inline-flex items-center gap-1 hover:bg-emerald-500/30 cursor-pointer whitespace-nowrap mr-0.5 animate-pulse"
          >
            <ArrowDownCircle className="w-3 h-3 shrink-0" />
            <span className="hidden sm:inline">Actualizar v{updateInfo.latestVersion}</span>
            <span className="sm:hidden">v{updateInfo.latestVersion}</span>
          </button>
        )}

        <span
          title="Modo solo lectura estricto activo siempre"
          className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-[11px] font-medium mr-0.5"
        >
          <Lock className="w-3 h-3" />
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
          className="hidden lg:block w-12 accent-sky-400 cursor-pointer mr-1"
        />

        <button
          onClick={onToggleAlwaysOnTop}
          title={settings.alwaysOnTop ? 'Fija encima (clic para soltar)' : 'Fijar siempre encima'}
          className={`p-1 rounded-md cursor-pointer transition-colors ${
            settings.alwaysOnTop
              ? 'bg-sky-500/20 text-sky-300'
              : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
          }`}
        >
          {settings.alwaysOnTop ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
        </button>

        {activeSession && (
          <div className="relative">
            <button
              onClick={() => setMenuOpen((v) => !v)}
              title="Reiniciar sesión actual"
              className="p-1 rounded-md text-slate-400 hover:bg-slate-800 hover:text-slate-200 flex items-center cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <ChevronDown className="w-2.5 h-2.5" />
            </button>
            {menuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                <div className="absolute right-0 top-8 w-52 bg-slate-900 border border-slate-700 rounded-lg shadow-2xl py-1 z-50 text-xs">
                  <div className="px-3 py-1 text-[10px] uppercase tracking-wider text-slate-500 font-semibold truncate">
                    Sesión: {activeSession.title}
                  </div>
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      onResetAction('chat');
                    }}
                    className="w-full text-left px-3 py-1.5 hover:bg-slate-800 text-slate-200 cursor-pointer"
                  >
                    Limpiar conversación
                  </button>
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      onResetAction('context');
                    }}
                    className="w-full text-left px-3 py-1.5 hover:bg-slate-800 text-slate-200 cursor-pointer"
                  >
                    Reiniciar contexto IA
                  </button>
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      onResetAction('schema');
                    }}
                    className="w-full text-left px-3 py-1.5 hover:bg-slate-800 text-slate-200 cursor-pointer"
                  >
                    Recargar esquema SQL
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        <div className="w-px h-3.5 bg-slate-800 mx-0.5" />

        <button
          onClick={() => window.helperSql.windowMinimize()}
          title="Minimizar"
          className="p-1 rounded-md text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => window.helperSql.windowToggleMaximize()}
          title="Maximizar / Restaurar"
          className="p-1 rounded-md text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
        >
          <Maximize2 className="w-3 h-3" />
        </button>
        <button
          onClick={() => window.helperSql.windowHideToTray()}
          title="Ocultar a bandeja (Ctrl+Shift+Espacio)"
          className="p-1 rounded-md text-slate-400 hover:bg-rose-600 hover:text-white cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
};
