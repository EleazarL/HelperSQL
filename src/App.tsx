import React, { useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  BookOpen,
  Network,
  Settings,
  Table2,
  TerminalSquare
} from 'lucide-react';
import { BrandMark } from './components/BrandMark';
import { ChatView } from './components/ChatView';
import { DbaView } from './components/DbaView';
import { ErDiagramView } from './components/ErDiagramView';
import { KeywordModal } from './components/KeywordModal';
import { LearnView } from './components/LearnView';
import { NewChatModal, NewSessionModalTab } from './components/NewChatModal';
import { SchemaView } from './components/SchemaView';
import { SessionBar } from './components/SessionBar';
import { SettingsTab, SettingsView } from './components/SettingsView';
import { TitleBar } from './components/TitleBar';
import { UpdatesView } from './components/UpdatesView';
import {
  AppSettings,
  AppView,
  ChatSession,
  DatabaseSchema,
  SqlConnectionConfig,
  UpdateCheckResult
} from './types';

export const App: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [schemasByConn, setSchemasByConn] = useState<Record<string, DatabaseSchema>>({});
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<AppView>('chat');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('ai');
  const [newSessionOpen, setNewSessionOpen] = useState(false);
  const [newSessionTab, setNewSessionTab] = useState<NewSessionModalTab | undefined>(undefined);
  const [activeKeyword, setActiveKeyword] = useState<string | null>(null);
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);
  const [appVersion, setAppVersion] = useState('1.2.0');
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);

  const openNewSessionModal = (tab?: NewSessionModalTab) => {
    setNewSessionTab(tab);
    setNewSessionOpen(true);
  };

  const persistSettings = async (next: AppSettings) => {
    setSettings(next);
    await window.helperSql.saveSettings(next);
  };

  const ensureConnection = async (connectionId: string): Promise<DatabaseSchema> => {
    const cached = schemasByConn[connectionId];
    if (cached) return cached;
    setConnecting(true);
    setConnectError(null);
    try {
      const s = await window.helperSql.connect(connectionId);
      setSchemasByConn((prev) => ({ ...prev, [connectionId]: s }));
      return s;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setConnectError(msg);
      throw new Error(msg);
    } finally {
      setConnecting(false);
    }
  };

  const checkForUpdates = async (): Promise<UpdateCheckResult> => {
    const res = await window.helperSql.checkForUpdates();
    setUpdateInfo(res);
    return res;
  };

  useEffect(() => {
    const boot = async () => {
      const [loaded, ver] = await Promise.all([
        window.helperSql.getSettings(),
        window.helperSql.getAppVersion()
      ]);
      setAppVersion(ver);

      let next = loaded;
      if (next.chats.length === 0 && next.activeConnectionId) {
        const conn = next.connections.find((c) => c.id === next.activeConnectionId);
        if (conn) {
          const initialSession: ChatSession = {
            id: `sess-${Date.now()}`,
            title: conn.name || conn.database,
            connectionId: conn.id,
            isOpen: true,
            messages: [],
            aiHistory: [],
            createdAt: new Date().toISOString()
          };
          next = { ...next, chats: [initialSession], activeChatId: initialSession.id };
          await window.helperSql.saveSettings(next);
        }
      }

      setSettings(next);

      const currentSession =
        next.chats.find((c) => c.id === next.activeChatId && c.isOpen !== false) ||
        next.chats.find((c) => c.isOpen !== false) ||
        null;
      if (currentSession) {
        ensureConnection(currentSession.connectionId).catch(() => {});
      }

      // Quietly check GitHub Releases for updates on startup
      checkForUpdates().catch(() => {});
    };
    boot();

    const unsubUpdate = window.helperSql.onUpdateAvailable((info) => {
      setUpdateInfo(info);
    });
    const unsubOpenUpdates = window.helperSql.onOpenUpdatesView(() => {
      setActiveView('updates');
    });
    return () => {
      unsubUpdate();
      unsubOpenUpdates();
    };
  }, []);

  if (!settings) {
    return (
      <div className="h-screen w-screen bg-canvas text-ink-secondary flex flex-col items-center justify-center gap-2.5 text-xs">
        <BrandMark className="w-7 h-7" />
        <span className="font-mono tracking-tight">Cargando HelperSQL...</span>
      </div>
    );
  }

  const activeSession =
    settings.chats.find((c) => c.id === settings.activeChatId && c.isOpen !== false) ||
    settings.chats.find((c) => c.isOpen !== false) ||
    null;
  const activeSchema = activeSession ? schemasByConn[activeSession.connectionId] || null : null;

  const handleSaveConnectionAndOpenSession = async (
    conn: SqlConnectionConfig,
    schemaFilter?: string,
    customTitle?: string
  ) => {
    const exists = settings.connections.some((c) => c.id === conn.id);
    const nextConns = exists
      ? settings.connections.map((c) => (c.id === conn.id ? conn : c))
      : [...settings.connections, conn];

    // Save connection first so main process can find it by ID when connecting
    const savedConnSettings: AppSettings = {
      ...settings,
      connections: nextConns,
      activeConnectionId: conn.id
    };
    await window.helperSql.saveSettings(savedConnSettings);

    const schema = await window.helperSql.connect(conn.id);
    setSchemasByConn((prev) => ({ ...prev, [conn.id]: schema }));
    setConnectError(null);

    const title =
      customTitle ||
      (schemaFilter ? `${conn.name || conn.database} (${schemaFilter})` : conn.name || conn.database);

    const newSession: ChatSession = {
      id: `sess-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      title,
      connectionId: conn.id,
      ...(schemaFilter ? { schemaFilter } : {}),
      isOpen: true,
      messages: [],
      aiHistory: [],
      createdAt: new Date().toISOString()
    };

    await persistSettings({
      ...savedConnSettings,
      chats: [...settings.chats, newSession],
      activeChatId: newSession.id
    });
    if (activeView === 'settings' || activeView === 'learn' || activeView === 'dba') {
      setActiveView('chat');
    }
  };

  const handleDeleteConnection = async (connectionId: string) => {
    await window.helperSql.disconnect(connectionId).catch(() => {});
    setSchemasByConn((prev) => {
      const copy = { ...prev };
      delete copy[connectionId];
      return copy;
    });
    const nextConns = settings.connections.filter((c) => c.id !== connectionId);
    await persistSettings({
      ...settings,
      connections: nextConns,
      activeConnectionId:
        settings.activeConnectionId === connectionId ? null : settings.activeConnectionId
    });
  };

  const handleCreateSessionFromConnection = async (
    connectionId: string,
    schemaFilter?: string,
    customTitle?: string
  ) => {
    const conn = settings.connections.find((c) => c.id === connectionId);
    if (!conn) return;
    await ensureConnection(connectionId);
    const title =
      customTitle ||
      (schemaFilter ? `${conn.database} (${schemaFilter})` : conn.name || conn.database);
    const newSession: ChatSession = {
      id: `sess-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      title,
      connectionId,
      ...(schemaFilter ? { schemaFilter } : {}),
      isOpen: true,
      messages: [],
      aiHistory: [],
      createdAt: new Date().toISOString()
    };
    const next: AppSettings = {
      ...settings,
      activeConnectionId: connectionId,
      chats: [...settings.chats, newSession],
      activeChatId: newSession.id
    };
    await persistSettings(next);
    if (activeView === 'settings' || activeView === 'learn' || activeView === 'dba') {
      setActiveView('chat');
    }
  };

  const handleAddSqliteFiles = async (files: Array<{ name: string; filePath: string }>) => {
    let nextConns = [...settings.connections];
    let nextSessions = [...settings.chats];
    let lastSessionId = settings.activeChatId;
    let lastConnId = settings.activeConnectionId;

    for (const file of files) {
      let existing = nextConns.find(
        (c) => c.engine === 'sqlite' && c.filePath?.toLowerCase() === file.filePath.toLowerCase()
      );
      if (!existing) {
        existing = {
          id: `conn-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          name: file.name.replace(/\.(db|sqlite|sqlite3|db3)$/i, ''),
          engine: 'sqlite',
          server: '',
          port: 0,
          database: file.name,
          authMode: 'sql',
          username: '',
          encrypt: false,
          trustServerCertificate: false,
          filePath: file.filePath
        } as SqlConnectionConfig;
        nextConns.push(existing);
      }

      const intermediate: AppSettings = {
        ...settings,
        connections: nextConns,
        chats: nextSessions,
        activeChatId: lastSessionId,
        activeConnectionId: existing.id
      };
      await window.helperSql.saveSettings(intermediate);

      const schema = await window.helperSql.connect(existing.id);
      setSchemasByConn((prev) => ({ ...prev, [existing!.id]: schema }));

      const existingSession = nextSessions.find((c) => c.connectionId === existing!.id);
      if (existingSession) {
        nextSessions = nextSessions.map((c) =>
          c.id === existingSession.id ? { ...c, isOpen: true } : c
        );
        lastSessionId = existingSession.id;
      } else {
        const session: ChatSession = {
          id: `sess-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          title: existing.name,
          connectionId: existing.id,
          isOpen: true,
          messages: [],
          aiHistory: [],
          createdAt: new Date().toISOString()
        };
        nextSessions.push(session);
        lastSessionId = session.id;
      }
      lastConnId = existing.id;
    }

    await persistSettings({
      ...settings,
      connections: nextConns,
      chats: nextSessions,
      activeChatId: lastSessionId,
      activeConnectionId: lastConnId
    });
    if (activeView === 'settings' || activeView === 'learn' || activeView === 'dba') {
      setActiveView('chat');
    }
  };

  const handleQuickSqliteFile = async () => {
    const res = await window.helperSql.pickSqliteFile();
    if (res.canceled || res.files.length === 0) return;
    try {
      await handleAddSqliteFiles(res.files);
    } catch (err) {
      setConnectError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSelectSession = async (sessionId: string) => {
    const target = settings.chats.find((c) => c.id === sessionId);
    if (!target) return;
    const updatedSessions = settings.chats.map((c) =>
      c.id === sessionId ? { ...c, isOpen: true } : c
    );
    await persistSettings({
      ...settings,
      chats: updatedSessions,
      activeChatId: sessionId,
      activeConnectionId: target.connectionId
    });
    ensureConnection(target.connectionId).catch(() => {});
  };

  // Closing a tab ONLY hides it from the top strip — session remains permanently saved!
  const handleHideSessionTab = async (sessionId: string) => {
    const updatedSessions = settings.chats.map((c) =>
      c.id === sessionId ? { ...c, isOpen: false } : c
    );
    const openOnes = updatedSessions.filter((c) => c.isOpen !== false);
    const nextActive =
      settings.activeChatId === sessionId
        ? openOnes[openOnes.length - 1]?.id || null
        : settings.activeChatId;
    const nextConn = updatedSessions.find((c) => c.id === nextActive)?.connectionId || null;

    await persistSettings({
      ...settings,
      chats: updatedSessions,
      activeChatId: nextActive,
      activeConnectionId: nextConn
    });
    if (nextConn) ensureConnection(nextConn).catch(() => {});
  };

  // Explicit permanent deletion triggered from "Sesiones" drawer with confirmation
  const handleDeleteSession = async (sessionId: string) => {
    const remaining = settings.chats.filter((c) => c.id !== sessionId);
    const openOnes = remaining.filter((c) => c.isOpen !== false);
    const nextActive =
      settings.activeChatId === sessionId
        ? openOnes[openOnes.length - 1]?.id || null
        : settings.activeChatId;
    const nextConn = remaining.find((c) => c.id === nextActive)?.connectionId || null;

    await persistSettings({
      ...settings,
      chats: remaining,
      activeChatId: nextActive,
      activeConnectionId: nextConn
    });
    if (nextConn) ensureConnection(nextConn).catch(() => {});
  };

  const handleUpdateActiveSession = (updater: (session: ChatSession) => ChatSession) => {
    if (!activeSession) return;
    const updated = settings.chats.map((c) => (c.id === activeSession.id ? updater(c) : c));
    const next = { ...settings, chats: updated };
    setSettings(next);
    window.helperSql.saveSettings(next);
  };

  const handleReloadSchema = async () => {
    if (!activeSession) return;
    setConnecting(true);
    setConnectError(null);
    try {
      const fresh = await window.helperSql.reloadSchema(activeSession.connectionId);
      setSchemasByConn((prev) => ({ ...prev, [activeSession.connectionId]: fresh }));
    } catch (err) {
      setConnectError(err instanceof Error ? err.message : String(err));
    } finally {
      setConnecting(false);
    }
  };

  const handleResetAction = async (mode: 'chat' | 'context' | 'schema') => {
    if (mode === 'chat') {
      handleUpdateActiveSession((c) => ({ ...c, messages: [], aiHistory: [] }));
    } else if (mode === 'context') {
      handleUpdateActiveSession((c) => ({
        ...c,
        aiHistory: [],
        messages: [
          ...c.messages,
          {
            id: `sys-${Date.now()}`,
            role: 'assistant',
            text: 'Contexto de conversación reiniciado. El esquema sigue cargado.'
          }
        ]
      }));
    } else if (mode === 'schema') {
      await handleReloadSchema();
    }
  };

  const handleOpenSettings = (tab: SettingsTab = 'ai') => {
    setSettingsTab(tab);
    setActiveView('settings');
  };

  const handleOpenUpdates = () => {
    setActiveView('updates');
    if (settings && settings.lastSeenReleaseVersion !== appVersion) {
      persistSettings({ ...settings, lastSeenReleaseVersion: appVersion }).catch(() => {});
    }
  };

  const handleToggleAutoUpdate = async (enabled: boolean) => {
    if (!settings) return;
    await persistSettings({ ...settings, autoUpdate: enabled });
  };

  const handleToggleIncludeBetaUpdates = async (enabled: boolean) => {
    if (!settings) return;
    await persistSettings({ ...settings, includeBetaUpdates: enabled });
    await checkForUpdates().catch(() => {});
  };

  const handleToggleAlwaysOnTop = async () => {
    const flag = !settings.alwaysOnTop;
    await window.helperSql.windowSetAlwaysOnTop(flag);
    setSettings({ ...settings, alwaysOnTop: flag });
  };

  const handleOpenKeyword = async (kw: string) => {
    setActiveKeyword(kw);
    const updated = await window.helperSql.markKeywordLearned(kw);
    setSettings(updated);
  };

  const handleToggleFavorite = async (title: string, sql: string) => {
    const updated = await window.helperSql.toggleFavorite({
      title,
      sql,
      database: activeSchema?.database || 'SQL'
    });
    setSettings(updated);
  };

  const handleToggleFavoriteRecipe = async (recipeKey: string) => {
    const updated = await window.helperSql.toggleFavoriteRecipe(recipeKey);
    setSettings(updated);
  };

  const handleAskInChat = (prompt: string) => {
    setActiveView('chat');
    setPendingPrompt(prompt);
  };

  const mainNavItems: Array<{ id: AppView; label: string; icon: React.ReactNode; soon?: boolean }> = [
    { id: 'chat', label: 'Consola y Sesiones SQL', icon: <TerminalSquare className="w-4 h-4" /> },
    { id: 'schema', label: 'Esquema Real (por sesión)', icon: <Table2 className="w-4 h-4" /> },
    { id: 'diagram', label: 'Diagrama ER (por sesión)', icon: <Network className="w-4 h-4" /> },
    { id: 'learn', label: 'Recetario SQL / T-SQL (Libre)', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'dba', label: 'Plugins DBA (Próximamente)', icon: <Activity className="w-4 h-4" />, soon: true }
  ];

  const hasUnreadRelease = Boolean(
    appVersion && settings.lastSeenReleaseVersion !== appVersion
  );

  const showSessionBar =
    activeView === 'chat' || activeView === 'schema' || activeView === 'diagram';

  return (
    <div className="h-screen w-screen flex flex-col bg-canvas text-ink-primary border border-line-subtle overflow-hidden">
      <TitleBar
        settings={settings}
        appVersion={appVersion}
        activeSession={activeSession}
        schema={activeSchema}
        connecting={connecting}
        updateInfo={updateInfo}
        onOpenUpdates={handleOpenUpdates}
        onOpenNewSession={() => openNewSessionModal()}
        onToggleAlwaysOnTop={handleToggleAlwaysOnTop}
        onOpacityChange={(val) => window.helperSql.windowSetOpacity(val)}
        onResetAction={handleResetAction}
      />

      {connectError && (
        <div className="px-3 py-1.5 bg-rose-950/60 border-b border-rose-500/40 text-rose-200 text-[11px] flex items-center justify-between gap-2 shrink-0">
          <span className="truncate font-mono">{connectError}</span>
          <button
            onClick={() => openNewSessionModal('saved')}
            className="underline font-medium text-rose-100 hover:text-white shrink-0 cursor-pointer"
          >
            Revisar conexión
          </button>
        </div>
      )}

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Navigation Rail — IDE Workbench Style */}
        <nav className="w-11 sm:w-12 bg-rail border-r border-line-subtle flex flex-col items-center py-2 gap-1 shrink-0 select-none">
          {mainNavItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveView(item.id)}
                title={item.label}
                className={`relative w-full h-9 flex items-center justify-center cursor-pointer transition-colors ${
                  active
                    ? 'text-copper-400'
                    : item.soon
                    ? 'text-ink-muted/70 hover:text-ink-secondary'
                    : 'text-ink-muted hover:text-ink-primary'
                }`}
              >
                {active && (
                  <span className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r bg-copper-500" />
                )}
                <span
                  className={`relative w-8 h-8 rounded-md flex items-center justify-center transition-colors border ${
                    active
                      ? 'bg-elevated border-line-strong text-copper-300'
                      : 'border-transparent hover:bg-hover/70'
                  }`}
                >
                  {item.icon}
                  {item.soon && (
                    <span
                      className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-copper-500/80 border border-rail"
                      title="Próximamente"
                    />
                  )}
                </span>
              </button>
            );
          })}

          <div className="flex-1" />
          <div className="w-6 h-px bg-line-subtle my-1" />

          {/* Notification Bell -> Direct to Updates & Release Notes */}
          <button
            onClick={handleOpenUpdates}
            title={
              updateInfo?.hasUpdate
                ? `¡Nueva actualización v${updateInfo.latestVersion} disponible! — Ver notas`
                : hasUnreadRelease
                ? `Novedades de v${appVersion} — Ver Notas de Release`
                : 'Notificaciones, Actualizaciones y Notas Release'
            }
            className={`relative w-full h-9 flex items-center justify-center cursor-pointer transition-colors ${
              activeView === 'updates'
                ? 'text-copper-400'
                : updateInfo?.hasUpdate
                ? 'text-jade-400'
                : 'text-ink-muted hover:text-ink-primary'
            }`}
          >
            {activeView === 'updates' && (
              <span className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r bg-copper-500" />
            )}
            <span
              className={`relative w-8 h-8 rounded-md flex items-center justify-center transition-colors border ${
                activeView === 'updates'
                  ? 'bg-elevated border-line-strong text-copper-300'
                  : updateInfo?.hasUpdate
                  ? 'bg-jade-500/15 border-jade-500/35 text-jade-300 hover:bg-jade-500/25'
                  : 'border-transparent hover:bg-hover/70'
              }`}
            >
              <Bell className="w-4 h-4" />
              {updateInfo?.hasUpdate ? (
                <span className="absolute -top-1 -right-1 min-w-[14px] h-[14px] px-0.5 rounded-full bg-jade-500 text-canvas font-mono text-[9px] font-bold flex items-center justify-center">
                  1
                </span>
              ) : hasUnreadRelease ? (
                <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-copper-400" />
              ) : null}
            </span>
          </button>

          {/* Settings (IA, Chat & General) */}
          <button
            onClick={() => handleOpenSettings(settingsTab)}
            title="Configuración (IA, Chat y General)"
            className={`relative w-full h-9 flex items-center justify-center cursor-pointer transition-colors ${
              activeView === 'settings'
                ? 'text-copper-400'
                : 'text-ink-muted hover:text-ink-primary'
            }`}
          >
            {activeView === 'settings' && (
              <span className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r bg-copper-500" />
            )}
            <span
              className={`w-8 h-8 rounded-md flex items-center justify-center transition-colors border ${
                activeView === 'settings'
                  ? 'bg-elevated border-line-strong text-copper-300'
                  : 'border-transparent hover:bg-hover/70'
              }`}
            >
              <Settings className="w-4 h-4" />
            </span>
          </button>
        </nav>

        {/* Main Content Column */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          {showSessionBar && (
            <SessionBar
              sessions={settings.chats}
              connections={settings.connections}
              activeSessionId={activeSession?.id || null}
              onSelectSession={handleSelectSession}
              onHideSessionTab={handleHideSessionTab}
              onDeleteSession={handleDeleteSession}
              onOpenNewSession={() => openNewSessionModal()}
            />
          )}

          {activeView === 'chat' && (
            <ChatView
              settings={settings}
              activeSession={activeSession}
              schema={activeSchema}
              onOpenNewSession={openNewSessionModal}
              onOpenAiSettings={() => handleOpenSettings('ai')}
              onQuickSqliteFile={handleQuickSqliteFile}
              onUpdateActiveSession={handleUpdateActiveSession}
              onOpenKeyword={handleOpenKeyword}
              onToggleFavorite={handleToggleFavorite}
              pendingPrompt={pendingPrompt}
              onConsumePendingPrompt={() => setPendingPrompt(null)}
            />
          )}

          {activeView === 'schema' && (
            <SchemaView
              sessionId={activeSession?.id || null}
              sessionTitle={activeSession?.title}
              connectionId={activeSession?.connectionId || null}
              schema={activeSchema}
              schemaFilter={activeSession?.schemaFilter}
              onReloadSchema={handleReloadSchema}
              onAskInChat={handleAskInChat}
            />
          )}

          {activeView === 'diagram' && (
            <ErDiagramView
              sessionId={activeSession?.id || null}
              sessionTitle={activeSession?.title}
              schema={activeSchema}
              schemaFilter={activeSession?.schemaFilter}
              onAskInChat={handleAskInChat}
            />
          )}

          {activeView === 'learn' && (
            <LearnView
              settings={settings}
              onOpenKeyword={handleOpenKeyword}
              onToggleFavoriteRecipe={handleToggleFavoriteRecipe}
              onRemoveCustomFavorite={handleToggleFavorite}
            />
          )}

          {activeView === 'dba' && <DbaView />}

          {activeView === 'updates' && (
            <UpdatesView
              appVersion={appVersion}
              updateInfo={updateInfo}
              autoUpdate={Boolean(settings.autoUpdate)}
              includeBetaUpdates={Boolean(settings.includeBetaUpdates)}
              onToggleAutoUpdate={handleToggleAutoUpdate}
              onToggleIncludeBetaUpdates={handleToggleIncludeBetaUpdates}
              onCheckForUpdates={checkForUpdates}
            />
          )}

          {activeView === 'settings' && (
            <SettingsView
              initialTab={settingsTab}
              settings={settings}
              appVersion={appVersion}
              onSaveSettings={persistSettings}
            />
          )}
        </div>
      </div>

      <KeywordModal
        keyword={activeKeyword}
        isFavorite={Boolean(
          activeKeyword &&
            (settings.favoriteRecipes || []).includes(activeKeyword.toUpperCase())
        )}
        onToggleFavorite={handleToggleFavoriteRecipe}
        onClose={() => setActiveKeyword(null)}
      />

      <NewChatModal
        open={newSessionOpen}
        initialTab={newSessionTab}
        connections={settings.connections}
        schemasByConn={schemasByConn}
        onClose={() => setNewSessionOpen(false)}
        onSaveConnectionAndOpenSession={handleSaveConnectionAndOpenSession}
        onCreateChatFromConnection={handleCreateSessionFromConnection}
        onDeleteConnection={handleDeleteConnection}
        onAddSqliteFiles={handleAddSqliteFiles}
      />
    </div>
  );
};
