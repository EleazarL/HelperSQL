import React, { useState } from 'react';
import {
  ChevronDown,
  Lock,
  Maximize2,
  Minus,
  Pin,
  PinOff,
  RotateCcw,
  Settings,
  Sparkles,
  X
} from 'lucide-react';
import { AppSettings, DatabaseSchema } from '../types';

interface TitleBarProps {
  settings: AppSettings;
  schema: DatabaseSchema | null;
  connecting: boolean;
  onSelectConnection: (connId: string) => void;
  onOpenSettings: () => void;
  onToggleAlwaysOnTop: () => void;
  onOpacityChange: (value: number) => void;
  onResetAction: (mode: 'chat' | 'context' | 'schema' | 'bounds') => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  settings,
  schema,
  connecting,
  onSelectConnection,
  onOpenSettings,
  onToggleAlwaysOnTop,
  onOpacityChange,
  onResetAction
}) => {
  const [resetOpen, setResetOpen] = useState(false);
  const [opacity, setOpacity] = useState(1);

  return (
    <header className="app-drag h-11 bg-slate-900 border-b border-slate-800 px-3 flex items-center justify-between gap-2 select-none shrink-0">
      {/* Left: Brand + Connection Picker */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="flex items-center gap-1.5 shrink-0">
          <Sparkles className="w-4 h-4 text-sky-400" />
          <span className="font-semibold text-sm text-slate-100 tracking-tight">SQL Copilot</span>
        </div>

        <div className="app-no-drag flex items-center gap-1.5 min-w-0">
          {settings.connections.length > 0 ? (
            <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-700 rounded-full px-2.5 py-0.5 max-w-[230px]">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  connecting
                    ? 'bg-amber-400 animate-pulse'
                    : schema
                    ? 'bg-emerald-400'
                    : 'bg-slate-500'
                }`}
              />
              <select
                value={settings.activeConnectionId || ''}
                onChange={(e) => e.target.value && onSelectConnection(e.target.value)}
                disabled={connecting}
                className="bg-transparent text-xs text-slate-200 focus:outline-none truncate cursor-pointer"
                title="Cambiar conexión SQL Server"
              >
                <option value="" className="bg-slate-900">
                  Seleccionar conexión...
                </option>
                {settings.connections.map((c) => (
                  <option key={c.id} value={c.id} className="bg-slate-900">
                    {c.name} ({c.database})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <button
              onClick={onOpenSettings}
              className="px-2.5 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/40 text-sky-300 text-xs hover:bg-sky-500/25 cursor-pointer"
            >
              + Conectar SQL Server
            </button>
          )}
        </div>
      </div>

      {/* Right: Read-only badge, Pin, Opacity, Reset, Settings, Window Controls */}
      <div className="app-no-drag flex items-center gap-1 shrink-0">
        <span
          title="Modo solo lectura estricto: cualquier INSERT, UPDATE, DELETE, DROP o EXEC está bloqueado siempre."
          className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-medium"
        >
          <Lock className="w-3 h-3" />
          Solo lectura
        </span>

        {/* Transparency slider (compact) */}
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
          title={`Opacidad de la ventana: ${Math.round(opacity * 100)}%`}
          className="hidden md:block w-14 accent-sky-400 cursor-pointer"
        />

        {/* Always on top toggle */}
        <button
          onClick={onToggleAlwaysOnTop}
          title={
            settings.alwaysOnTop
              ? 'Ventana fija siempre encima (clic para soltar)'
              : 'Fijar siempre encima de SSMS'
          }
          className={`p-1.5 rounded-md cursor-pointer transition-colors ${
            settings.alwaysOnTop
              ? 'bg-sky-500/20 text-sky-300'
              : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
          }`}
        >
          {settings.alwaysOnTop ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
        </button>

        {/* Reset Menu */}
        <div className="relative">
          <button
            onClick={() => setResetOpen((v) => !v)}
            title="Opciones de reinicio"
            className="p-1.5 rounded-md text-slate-400 hover:bg-slate-800 hover:text-slate-200 flex items-center gap-0.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <ChevronDown className="w-3 h-3" />
          </button>
          {resetOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setResetOpen(false)} />
              <div className="absolute right-0 top-9 w-52 bg-slate-900 border border-slate-700 rounded-lg shadow-2xl py-1 z-50 text-xs">
                <button
                  onClick={() => {
                    setResetOpen(false);
                    onResetAction('chat');
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-slate-800 text-slate-200"
                >
                  Limpiar conversación
                </button>
                <button
                  onClick={() => {
                    setResetOpen(false);
                    onResetAction('context');
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-slate-800 text-slate-200"
                >
                  Reiniciar contexto IA
                </button>
                <button
                  onClick={() => {
                    setResetOpen(false);
                    onResetAction('schema');
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-slate-800 text-slate-200"
                >
                  Recargar esquema SQL
                </button>
                <div className="my-1 border-t border-slate-800" />
                <button
                  onClick={() => {
                    setResetOpen(false);
                    onResetAction('bounds');
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-slate-800 text-slate-300"
                >
                  Centrar tamaño y posición
                </button>
              </div>
            </>
          )}
        </div>

        {/* Settings */}
        <button
          onClick={onOpenSettings}
          title="Ajustes (SQL Server e IA)"
          className="p-1.5 rounded-md text-slate-400 hover:bg-slate-800 hover:text-slate-200 cursor-pointer"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>

        <div className="w-px h-4 bg-slate-800 mx-0.5" />

        {/* Native Window Controls */}
        <button
          onClick={() => window.sqlCopilot.windowMinimize()}
          title="Minimizar"
          className="p-1.5 rounded-md text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => window.sqlCopilot.windowToggleMaximize()}
          title="Maximizar / Restaurar"
          className="p-1.5 rounded-md text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => window.sqlCopilot.windowHideToTray()}
          title="Ocultar a la bandeja de Windows (Ctrl+Shift+Espacio para volver)"
          className="p-1.5 rounded-md text-slate-400 hover:bg-rose-600 hover:text-white cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
};
