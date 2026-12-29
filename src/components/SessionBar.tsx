import React, { useState } from 'react';
import { ChevronDown, Database, Layers, Plus, Trash2, X } from 'lucide-react';
import { ChatSession, SqlConnectionConfig } from '../types';

interface SessionBarProps {
  sessions: ChatSession[];
  connections: SqlConnectionConfig[];
  activeSessionId: string | null;
  onSelectSession: (sessionId: string) => void;
  onHideSessionTab: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => void;
  onOpenNewSession: () => void;
}

export const SessionBar: React.FC<SessionBarProps> = ({
  sessions,
  connections,
  activeSessionId,
  onSelectSession,
  onHideSessionTab,
  onDeleteSession,
  onOpenNewSession
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const openSessions = sessions.filter((s) => s.isOpen !== false);
  const hiddenCount = sessions.length - openSessions.length;

  return (
    <div className="h-9 border-b border-line-subtle bg-panel flex items-stretch shrink-0 relative select-none">
      {/* All Saved Sessions Manager */}
      <div className="relative shrink-0 flex items-stretch border-r border-line-subtle">
        <button
          onClick={() => {
            setDrawerOpen((v) => !v);
            setConfirmDeleteId(null);
          }}
          title="Administrar todas tus sesiones guardadas"
          className={`inline-flex items-center gap-1.5 px-2.5 text-[11px] font-medium cursor-pointer transition-colors ${
            drawerOpen
              ? 'bg-elevated text-copper-300'
              : 'text-ink-secondary hover:bg-hover/60 hover:text-ink-primary'
          }`}
        >
          <Layers className="w-3.5 h-3.5 text-copper-400 shrink-0" />
          <span className="hidden sm:inline">Sesiones</span>
          <span className="px-1.5 py-px rounded bg-code border border-line-subtle text-ink-secondary font-mono text-[10px] tabular-nums">
            {sessions.length}
          </span>
          {hiddenCount > 0 && (
            <span
              className="w-1.5 h-1.5 rounded-full bg-copper-400"
              title={`${hiddenCount} sesión(es) oculta(s) pero guardada(s)`}
            />
          )}
          <ChevronDown className="w-3 h-3 text-ink-muted shrink-0" />
        </button>

        {drawerOpen && (
          <>
            <div
              className="fixed inset-0 z-40"
              onClick={() => {
                setDrawerOpen(false);
                setConfirmDeleteId(null);
              }}
            />
            <div className="absolute left-1 top-9 w-72 max-w-[calc(100vw-3.5rem)] bg-panel border border-line-strong rounded-lg shadow-workbench z-50 overflow-hidden text-xs">
              <div className="px-3 py-2 bg-code border-b border-line-subtle flex items-center justify-between">
                <span className="font-semibold text-ink-primary">
                  Sesiones guardadas{' '}
                  <span className="font-mono text-ink-muted">({sessions.length})</span>
                </span>
                <button
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenNewSession();
                  }}
                  className="text-copper-400 hover:text-copper-300 inline-flex items-center gap-1 font-medium cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Nueva
                </button>
              </div>

              {sessions.length === 0 ? (
                <div className="p-4 text-center text-ink-secondary">
                  Aún no tienes sesiones. Conecta PostgreSQL / Supabase, SQL Server o MySQL.
                </div>
              ) : (
                <div className="max-h-64 overflow-y-auto divide-y divide-line-subtle/70">
                  {sessions.map((s) => {
                    const conn = connections.find((c) => c.id === s.connectionId);
                    const engine = conn?.engine || 'sqlserver';
                    const engineLabel =
                      engine === 'postgres'
                        ? 'PostgreSQL'
                        : engine === 'mysql'
                        ? 'MySQL'
                        : 'SQL Server';
                    const dotColor =
                      engine === 'postgres'
                        ? 'bg-jade-500'
                        : engine === 'mysql'
                        ? 'bg-copper-300'
                        : 'bg-copper-500';
                    const isActive = s.id === activeSessionId;
                    const isOpen = s.isOpen !== false;
                    const confirming = confirmDeleteId === s.id;

                    return (
                      <div
                        key={s.id}
                        className={`px-3 py-2 flex items-center justify-between gap-2 transition-colors ${
                          isActive ? 'bg-copper-500/10' : 'hover:bg-hover/60'
                        }`}
                      >
                        <button
                          onClick={() => {
                            onSelectSession(s.id);
                            setDrawerOpen(false);
                            setConfirmDeleteId(null);
                          }}
                          className="flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />
                            <span className="font-medium text-ink-primary truncate">{s.title}</span>
                            {!isOpen && (
                              <span className="text-[10px] font-mono px-1 rounded bg-elevated border border-line-subtle text-copper-300 shrink-0">
                                Oculta
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] font-mono text-ink-muted truncate mt-0.5 pl-3.5">
                            {engineLabel}
                            {s.schemaFilter ? ` · [${s.schemaFilter}]` : ''}
                            {` · ${s.messages.length} msg`}
                          </div>
                        </button>

                        {confirming ? (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              onClick={() => {
                                onDeleteSession(s.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-1.5 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-medium cursor-pointer"
                            >
                              Borrar
                            </button>
                            <button
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-1.5 py-0.5 rounded bg-elevated hover:bg-hover text-ink-secondary text-[10px] cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setConfirmDeleteId(s.id)}
                            title="Eliminar sesión permanentemente de la app"
                            className="p-1 rounded text-ink-muted hover:text-rose-400 hover:bg-elevated cursor-pointer shrink-0 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="px-3 py-1.5 bg-code border-t border-line-subtle text-[10px] text-ink-muted">
                Cerrar una pestaña (×) solo la oculta; se elimina únicamente con el icono de papelera.
              </div>
            </div>
          </>
        )}
      </div>

      {/* Scrollable Workbench Tabs */}
      <div className="flex-1 flex items-stretch overflow-x-auto whitespace-nowrap min-w-0">
        {openSessions.map((s) => {
          const isActive = s.id === activeSessionId;
          const conn = connections.find((x) => x.id === s.connectionId);
          const engine = conn?.engine || 'sqlserver';
          const dotColor =
            engine === 'postgres'
              ? 'bg-jade-500'
              : engine === 'mysql'
              ? 'bg-copper-300'
              : 'bg-copper-500';
          return (
            <div
              key={s.id}
              onClick={() => onSelectSession(s.id)}
              title={`${s.title}${s.schemaFilter ? ` · esquema [${s.schemaFilter}]` : ''}`}
              className={`group inline-flex items-center gap-1.5 px-3 text-[11px] cursor-pointer transition-colors shrink-0 max-w-[190px] border-r border-line-subtle border-t-2 ${
                isActive
                  ? 'bg-canvas border-t-copper-500 text-ink-primary font-medium'
                  : 'bg-panel border-t-transparent text-ink-secondary hover:bg-elevated/70 hover:text-ink-primary'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotColor}`} />
              <span className="truncate font-mono text-[11px]">{s.title}</span>
              {s.schemaFilter && (
                <span className="text-[10px] font-mono px-1 rounded bg-elevated border border-line-subtle text-ink-secondary shrink-0">
                  {s.schemaFilter}
                </span>
              )}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onHideSessionTab(s.id);
                }}
                className="text-ink-muted hover:text-copper-300 hover:bg-hover rounded p-0.5 ml-0.5 cursor-pointer shrink-0 transition-colors"
                title="Ocultar pestaña (la sesión sigue guardada en Sesiones)"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          );
        })}

        {openSessions.length === 0 && sessions.length > 0 && (
          <div className="flex items-center px-2">
            <button
              onClick={() => setDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-code border border-dashed border-line-strong text-ink-secondary hover:text-ink-primary hover:border-copper-500/60 text-[11px] cursor-pointer transition-colors"
            >
              <Database className="w-3 h-3 text-copper-400" />
              Reabrir sesión guardada ({sessions.length})
            </button>
          </div>
        )}
      </div>

      {/* Add Session Action */}
      <button
        onClick={onOpenNewSession}
        title="Nueva sesión (PostgreSQL / Supabase, SQL Server o MySQL)"
        className="inline-flex items-center gap-1 px-2.5 border-l border-line-subtle bg-panel hover:bg-elevated text-ink-secondary hover:text-copper-300 text-[11px] font-medium cursor-pointer shrink-0 transition-colors"
      >
        <Plus className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Nueva</span>
      </button>
    </div>
  );
};
