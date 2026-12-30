import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Code2,
  Columns3,
  Link2,
  Mic,
  MicOff,
  Play,
  Send,
  Sigma,
  Slash,
  Sparkles,
  Table2,
  Terminal,
  Zap
} from 'lucide-react';
import { DatabaseSchema } from '../types';
import {
  getSqlSuggestions,
  SqlSuggestion,
  SuggestionKind
} from '../utils/sqlIntelliSense';

interface SqlConsoleInputProps {
  value: string;
  onChange: (next: string) => void;
  onSubmit: (text?: string) => void;
  schema: DatabaseSchema | null;
  schemaFilter?: string;
  recentTables?: string[];
  commandHistory?: string[];
  mode: 'local' | 'ai';
  disabled: boolean;
  busy: boolean;
  fontSize: number;
  listening?: boolean;
  onToggleVoice?: () => void;
}

const KIND_META: Record<
  SuggestionKind,
  { icon: React.ComponentType<{ className?: string }>; badge: string; color: string }
> = {
  command: { icon: Slash, badge: 'CMD', color: 'text-copper-400' },
  snippet: { icon: Zap, badge: 'FAST', color: 'text-copper-300' },
  join: { icon: Link2, badge: 'FK JOIN', color: 'text-jade-400' },
  table: { icon: Table2, badge: 'TABLA', color: 'text-copper-400' },
  column: { icon: Columns3, badge: 'COL', color: 'text-jade-300' },
  function: { icon: Sigma, badge: 'FN', color: 'text-sky-400' },
  keyword: { icon: Code2, badge: 'SQL', color: 'text-ink-secondary' }
};

export const SqlConsoleInput: React.FC<SqlConsoleInputProps> = ({
  value,
  onChange,
  onSubmit,
  schema,
  schemaFilter,
  recentTables = [],
  commandHistory = [],
  mode,
  disabled,
  busy,
  fontSize,
  listening = false,
  onToggleVoice
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [cursor, setCursor] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [historyIdx, setHistoryIdx] = useState<number | null>(null);
  const [manualTrigger, setManualTrigger] = useState(false);

  const suggestions = useMemo(() => {
    if (disabled || !schema) return [];
    if (!value && !manualTrigger) return [];
    return getSqlSuggestions(value, cursor, schema, {
      schemaFilter,
      recentTables,
      mode
    });
  }, [value, cursor, schema, schemaFilter, recentTables, mode, disabled, manualTrigger]);

  useEffect(() => {
    if (suggestions.length > 0 && (value.length > 0 || manualTrigger)) {
      setMenuOpen(true);
      setSelectedIdx(0);
    } else {
      setMenuOpen(false);
      setSelectedIdx(0);
    }
  }, [suggestions, value, manualTrigger]);

  // Auto-resize textarea cleanly between 1 and 6 lines
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const maxH = Math.max(120, fontSize * 1.55 * 6);
    el.style.height = `${Math.min(maxH, Math.max(36, el.scrollHeight))}px`;
  }, [value, fontSize]);

  const activeSuggestion = menuOpen ? suggestions[selectedIdx] || suggestions[0] : null;
  const ghostText =
    activeSuggestion?.ghostSuffix && !value.includes('\n') && cursor === value.length
      ? activeSuggestion.ghostSuffix
      : '';

  const applySuggestion = (sug: SqlSuggestion) => {
    const nextVal =
      value.slice(0, sug.replaceStart) + sug.insertText + value.slice(sug.replaceEnd);
    const nextCursor = sug.replaceStart + sug.insertText.length;
    onChange(nextVal);
    setCursor(nextCursor);
    setManualTrigger(false);
    setMenuOpen(false);

    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextCursor, nextCursor);
      }
    });

    if (sug.executeOnPick && nextVal.trim().startsWith('/')) {
      onSubmit(nextVal.trim());
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Ctrl+Enter / Cmd+Enter executes immediately
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      setMenuOpen(false);
      setManualTrigger(false);
      if (value.trim() && !disabled && !busy) {
        onSubmit();
      }
      return;
    }

    // Ctrl+Space opens IntelliSense manually (VS Code shortcut)
    if (e.ctrlKey && e.code === 'Space') {
      e.preventDefault();
      setManualTrigger(true);
      setMenuOpen(true);
      return;
    }

    // Tab accepts active IntelliSense suggestion
    if (e.key === 'Tab' && menuOpen && activeSuggestion) {
      e.preventDefault();
      applySuggestion(activeSuggestion);
      return;
    }

    // ArrowRight at end of line accepts ghost text when present
    if (e.key === 'ArrowRight' && ghostText && activeSuggestion && cursor === value.length) {
      e.preventDefault();
      applySuggestion(activeSuggestion);
      return;
    }

    // Navigate IntelliSense menu with Up/Down
    if (menuOpen && suggestions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIdx((i) => (i + 1) % suggestions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIdx((i) => (i - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setMenuOpen(false);
        setManualTrigger(false);
        return;
      }
    }

    // Command history recall with Alt+Up / Alt+Down
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && commandHistory.length > 0) {
      e.preventDefault();
      const nextIdx =
        e.key === 'ArrowUp'
          ? historyIdx === null
            ? commandHistory.length - 1
            : Math.max(0, historyIdx - 1)
          : historyIdx === null
          ? null
          : historyIdx + 1 >= commandHistory.length
          ? null
          : historyIdx + 1;
      setHistoryIdx(nextIdx);
      const nextText = nextIdx === null ? '' : commandHistory[nextIdx];
      onChange(nextText);
      setCursor(nextText.length);
      return;
    }

    // Enter inserts a newline naturally (user explicitly requested Enter = newline!)
  };

  const placeholder = disabled
    ? 'Abre o conecta una sesión de BD para usar la consola...'
    : mode === 'local'
    ? 'Modo SQL Local: escribe SELECT... o /tablas, /buscar, /top (Tab autocompleta, Enter salto de línea)'
    : listening
    ? 'Escuchando...'
    : 'Escribe en español, un SELECT directo o un comando / (Enter salto de línea, Ctrl+Enter enviar)';

  return (
    <div className="relative p-2.5 border-t border-line-subtle bg-rail shrink-0 space-y-1.5">
      {/* Floating VS Code-style IntelliSense Popover */}
      {menuOpen && suggestions.length > 0 && (
        <div
          role="listbox"
          aria-label="Sugerencias SQL"
          className="absolute left-2.5 right-2.5 bottom-full mb-1.5 z-40 rounded-lg bg-panel border border-line-strong shadow-workbench overflow-hidden max-w-2xl"
        >
          <div className="px-2.5 py-1 bg-rail border-b border-line-subtle flex items-center justify-between gap-2 text-[10px] font-mono text-ink-muted">
            <span className="inline-flex items-center gap-1.5 text-copper-300">
              <Zap className="w-3 h-3" />
              IntelliSense SQL ({suggestions.length})
            </span>
            <span className="hidden sm:inline">Tab aceptar · ↑↓ navegar · Esc cerrar</span>
          </div>
          <div className="max-h-56 overflow-y-auto divide-y divide-line-subtle/40">
            {suggestions.map((sug, idx) => {
              const meta = KIND_META[sug.kind];
              const Icon = meta.icon;
              const isSelected = idx === selectedIdx;
              return (
                <button
                  key={sug.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onMouseDown={(ev) => {
                    ev.preventDefault();
                    applySuggestion(sug);
                  }}
                  className={`w-full px-2.5 py-1.5 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-copper-500/15 text-ink-primary'
                      : 'text-ink-secondary hover:bg-hover/60'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Icon className={`w-3.5 h-3.5 shrink-0 ${meta.color}`} />
                    <span className="font-mono text-xs text-ink-primary truncate font-medium">
                      {sug.label}
                    </span>
                    <span className="hidden sm:inline-block px-1 py-px rounded bg-code border border-line-subtle font-mono text-[9px] uppercase text-ink-muted shrink-0">
                      {meta.badge}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-ink-muted truncate max-w-[45%] shrink-0">
                    {sug.detail}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Editor Container */}
      <div
        className={`rounded-md bg-code border transition-colors ${
          disabled
            ? 'border-line-subtle opacity-70'
            : mode === 'local'
            ? 'border-line-strong focus-within:border-jade-500/80'
            : 'border-line-strong focus-within:border-copper-500'
        }`}
      >
        <div className="relative flex items-start gap-2 px-2.5 pt-2 pb-1.5">
          <div className="mt-1 shrink-0">
            {mode === 'local' ? (
              <Terminal className="w-4 h-4 text-jade-400" />
            ) : (
              <Sparkles className="w-4 h-4 text-copper-400" />
            )}
          </div>

          <div className="relative flex-1 min-w-0">
            {/* Subtle inline ghost completion for single-line predictions */}
            {ghostText && (
              <div
                aria-hidden="true"
                style={{ fontSize: `${fontSize}px` }}
                className="pointer-events-none absolute inset-0 font-mono whitespace-pre overflow-hidden text-transparent leading-relaxed"
              >
                <span>{value}</span>
                <span className="text-ink-muted/55">{ghostText}</span>
              </div>
            )}
            <textarea
              ref={textareaRef}
              rows={1}
              value={value}
              disabled={disabled || busy}
              onChange={(e) => {
                onChange(e.target.value);
                setCursor(e.target.selectionStart || 0);
                setHistoryIdx(null);
              }}
              onClick={(e) => setCursor((e.target as HTMLTextAreaElement).selectionStart || 0)}
              onKeyUp={(e) => setCursor((e.target as HTMLTextAreaElement).selectionStart || 0)}
              onKeyDown={handleKeyDown}
              style={{ fontSize: `${fontSize}px` }}
              placeholder={placeholder}
              spellCheck={false}
              className={`w-full resize-none bg-transparent text-ink-primary placeholder-ink-muted focus:outline-none leading-relaxed min-w-0 disabled:cursor-not-allowed ${
                mode === 'local' || value.trimStart().startsWith('/') ? 'font-mono' : ''
              }`}
            />
          </div>
        </div>

        {/* Bottom Action & Shortcut Strip */}
        <div className="px-2.5 py-1.5 border-t border-line-subtle/60 bg-rail/40 flex flex-wrap items-center justify-between gap-2 text-[10px]">
          <div className="flex items-center gap-1.5 text-ink-muted font-mono flex-wrap min-w-0">
            <button
              type="button"
              disabled={disabled || busy}
              onClick={() => {
                onChange('/');
                setCursor(1);
                setManualTrigger(true);
                textareaRef.current?.focus();
              }}
              title="Ver comandos rápidos locales (/tablas, /buscar, /ver, /top, /join)"
              className="px-1.5 py-0.5 rounded bg-elevated hover:bg-hover border border-line-subtle text-copper-300 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 transition-colors"
            >
              <Slash className="w-2.5 h-2.5" />
              Comandos
            </button>
            <span className="hidden sm:inline">
              <kbd className="kbd-key">Tab</kbd> completar
            </span>
            <span className="hidden md:inline">
              <kbd className="kbd-key">Enter</kbd> nueva línea
            </span>
            <span className="hidden sm:inline">
              <kbd className="kbd-key">Ctrl+Enter</kbd> ejecutar
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 ml-auto">
            {mode === 'ai' && onToggleVoice && (
              <button
                type="button"
                onClick={onToggleVoice}
                disabled={disabled || busy}
                title={listening ? 'Detener dictado' : 'Dictar por voz'}
                className={`p-1.5 rounded-md shrink-0 disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${
                  listening
                    ? 'bg-rose-600 text-white animate-pulse cursor-pointer'
                    : 'text-ink-secondary hover:bg-hover hover:text-copper-400 cursor-pointer'
                }`}
              >
                {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setManualTrigger(false);
                onSubmit();
              }}
              disabled={disabled || busy || !value.trim()}
              title="Ejecutar (Ctrl+Enter)"
              className={`px-3 py-1 rounded-md disabled:opacity-35 text-canvas text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed shrink-0 transition-colors ${
                mode === 'local'
                  ? 'bg-jade-500 hover:bg-jade-400'
                  : 'bg-copper-500 hover:bg-copper-400'
              }`}
            >
              {mode === 'local' ? (
                <>
                  <Play className="w-3 h-3 fill-current" />
                  Ejecutar
                </>
              ) : (
                <>
                  <Send className="w-3 h-3" />
                  Enviar
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
