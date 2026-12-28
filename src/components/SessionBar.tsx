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
    <div className="px-2 py-1.5 border-b border-slate-800 bg-slate-900/90 flex items-center gap-1 shrink-0 relative">
      {/* All Saved Sessions Dropdown */}
      <div className="relative shrink-0">
        <button
          onClick={() => {
            setDrawerOpen((v) => !v);
            setConfirmDeleteId(null);
          }}
          title="Administrar todas tus sesiones guardadas"
          className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer border transition-colors ${
            drawerOpen
              ? 'bg-sky-600/20 border-sky-500/60 text-sky-200'
              : 'bg-slate-950 border-slate-700 text-slate-300 hover:border-slate-500'
          }`}
        >
          <Layers className="w-3 h-3 text-sky-400 shrink-0" />
          <span className="hidden sm:inline">Sesiones</span>
          <span className="px-1 rounded bg-slate-800 text-slate-200 text-[10px]">
            {sessions.length}
          </span>
          {hiddenCount > 0 && (
            <span
              className="w-1.5 h-1.5 rounded-full bg-amber-400"
              title={`${hiddenCount} sesión(es) oculta(s) pero guardada(s)`}
            />
          )}
          <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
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
            <div className="absolute left-0 top-8 w-72 max-w-[calc(100vw-3.5rem)] bg-slate-900 border border-slate-700 rounded-xl shadow-2xl z-50 overflow-hidden text-xs">
              <div className="px-3 py-2 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
                <span className="font-semibold text-slate-200">
                  Sesiones guardadas ({sessions.length})
                </span>
                <button
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenNewSession();
                  }}
                  className="text-sky-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Nueva
                </button>
              </div>

              {sessions.length === 0 ? (
                <div className="p-4 text-center text-slate-400">
                  Aún no tienes sesiones. Crea una nueva para conectar SQL Server o SQLite.
                </div>
              ) : (
                <div className="max-h-64 overflow-y-auto divide-y divide-slate-800/70">
                  {sessions.map((s) => {
                    const conn = connections.find((c) => c.id === s.connectionId);
                    const isSqlite = conn?.engine === 'sqlite';
                    const isActive = s.id === activeSessionId;
                    const isOpen = s.isOpen !== false;
                    const confirming = confirmDeleteId === s.id;

                    return (
                      <div
                        key={s.id}
                        className={`px-3 py-2 flex items-center justify-between gap-2 ${
                          isActive ? 'bg-sky-600/15' : 'hover:bg-slate-800/60'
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
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                isSqlite ? 'bg-emerald-400' : 'bg-sky-400'
                              }`}
                            />
                            <span className="font-medium text-slate-100 truncate">{s.title}</span>
                            {!isOpen && (
                              <span className="text-[10px] px-1 rounded bg-slate-800 text-amber-300 shrink-0">
                                Oculta
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate mt-0.5 pl-3.5">
                            {isSqlite ? 'SQLite' : 'SQL Server'}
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
                              className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setConfirmDeleteId(s.id)}
                            title="Eliminar sesión permanentemente de la app"
                            className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-slate-800 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="px-3 py-1.5 bg-slate-950/70 border-t border-slate-800 text-[10px] text-slate-500">
                Cerrar una pestaña (✕) solo la oculta; solo se elimina con 🗑️.
              </div>
            </div>
          </>
        )}
      </div>

      {/* Scrollable Open Session Tabs */}
      <div className="flex-1 flex items-center gap-1 overflow-x-auto whitespace-nowrap min-w-0">
        {openSessions.map((s) => {
          const isActive = s.id === activeSessionId;
          const conn = connections.find((x) => x.id === s.connectionId);
          const isSqlite = conn?.engine === 'sqlite';
          return (
            <div
              key={s.id}
              onClick={() => onSelectSession(s.id)}
              title={`${s.title}${s.schemaFilter ? ` · esquema [${s.schemaFilter}]` : ''}`}
              className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] cursor-pointer transition-colors shrink-0 max-w-[165px] ${
                isActive
                  ? 'bg-sky-600/20 border border-sky-500/50 text-sky-200 font-medium'
                  : 'bg-slate-950/70 border border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  isSqlite ? 'bg-emerald-400' : 'bg-sky-400'
                }`}
              />
              <span className="truncate">{s.title}</span>
              {s.schemaFilter && (
                <span className="text-[10px] px-1 rounded bg-slate-800 text-slate-300 shrink-0">
                  {s.schemaFilter}
                </span>
              )}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onHideSessionTab(s.id);
                }}
                className="text-slate-500 hover:text-amber-300 ml-0.5 cursor-pointer shrink-0"
                title="Ocultar pestaña (la sesión sigue guardada en Sesiones)"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          );
        })}

        {openSessions.length === 0 && sessions.length > 0 && (
          <button
            onClick={() => setDrawerOpen(true)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-950 border border-dashed border-slate-700 text-slate-400 hover:text-slate-200 text-[11px] cursor-pointer"
          >
            <Database className="w-3 h-3 text-sky-400" />
            Reabrir sesión guardada ({sessions.length})
          </button>
        )}
      </div>

      {/* Add Session Button */}
      <button
        onClick={onOpenNewSession}
        title="Nueva sesión (SQL Server, esquema o SQLite)"
        className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium cursor-pointer shrink-0"
      >
        <Plus className="w-3 h-3" />
        <span className="hidden sm:inline">Nueva</span>
      </button>
    </div>
  );
};
