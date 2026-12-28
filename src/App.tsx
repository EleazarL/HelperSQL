import React, { useEffect, useState } from 'react';
import {
  Activity,
  BookOpen,
  MessageSquare,
  Network,
  Star,
  Table2
} from 'lucide-react';
import { ChatView } from './components/ChatView';
import { DbaView } from './components/DbaView';
import { ErDiagramView } from './components/ErDiagramView';
import { FavoritesView } from './components/FavoritesView';
import { KeywordModal } from './components/KeywordModal';
import { LearnView } from './components/LearnView';
import { NewChatModal } from './components/NewChatModal';
import { SchemaView } from './components/SchemaView';
import { SettingsModal } from './components/SettingsModal';
import { TitleBar } from './components/TitleBar';
import {
  AppSettings,
  AppView,
  ChatSession,
  DatabaseSchema,
  DbaPlugin,
  SkillLevel,
  SqlConnectionConfig,
  UpdateCheckResult,
  WindowSnapPreset
} from './types';

export const App: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [schemasByConn, setSchemasByConn] = useState<Record<string, DatabaseSchema>>({});
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<AppView>('chat');
  const [dbaTab, setDbaTab] = useState<DbaPlugin>('salud');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'sql' | 'ai' | 'window'>('sql');
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [activeKeyword, setActiveKeyword] = useState<string | null>(null);
  const [pendingCommand, setPendingCommand] = useState<string | null>(null);
  const [appVersion, setAppVersion] = useState('1.1.0');
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);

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

      // Migrate legacy single connection into an initial chat if no chats exist yet
      let next = loaded;
      if (next.chats.length === 0 && next.activeConnectionId) {
        const conn = next.connections.find((c) => c.id === next.activeConnectionId);
        if (conn) {
          const initialChat: ChatSession = {
            id: `chat-${Date.now()}`,
            title: conn.name || conn.database,
            connectionId: conn.id,
            messages: [],
            aiHistory: [],
            createdAt: new Date().toISOString()
          };
          next = { ...next, chats: [initialChat], activeChatId: initialChat.id };
          await window.helperSql.saveSettings(next);
        }
      }

      setSettings(next);

      // Connect the active chat's DB if present
      const currentChat =
        next.chats.find((c) => c.id === next.activeChatId) || next.chats[0] || null;
      if (currentChat) {
        ensureConnection(currentChat.connectionId).catch(() => {});
      }

      // Quietly check GitHub Releases for updates
      checkForUpdates().catch(() => {});
    };
    boot();
  }, []);

  if (!settings) {
    return (
      <div className="h-screen w-screen bg-slate-950 text-slate-300 flex items-center justify-center text-xs">
        Cargando HelperSQL...
      </div>
    );
  }

  const activeChat =
    settings.chats.find((c) => c.id === settings.activeChatId) || settings.chats[0] || null;
  const activeSchema = activeChat ? schemasByConn[activeChat.connectionId] || null : null;

  const handleCreateChatFromConnection = async (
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
    const newChat: ChatSession = {
      id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      title,
      connectionId,
      ...(schemaFilter ? { schemaFilter } : {}),
      messages: [],
      aiHistory: [],
      createdAt: new Date().toISOString()
    };
    const next: AppSettings = {
      ...settings,
      activeConnectionId: connectionId,
      chats: [...settings.chats, newChat],
      activeChatId: newChat.id
    };
    await persistSettings(next);
    setActiveView('chat');
  };

  const handleAddSqliteFiles = async (files: Array<{ name: string; filePath: string }>) => {
    let nextConns = [...settings.connections];
    let nextChats = [...settings.chats];
    let lastChatId = settings.activeChatId;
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

      // Save settings first so main process can find the connection ID
      const intermediate: AppSettings = {
        ...settings,
        connections: nextConns,
        chats: nextChats,
        activeChatId: lastChatId,
        activeConnectionId: existing.id
      };
      await window.helperSql.saveSettings(intermediate);

      const schema = await window.helperSql.connect(existing.id);
      setSchemasByConn((prev) => ({ ...prev, [existing!.id]: schema }));

      const existingChat = nextChats.find((c) => c.connectionId === existing!.id);
      if (existingChat) {
        lastChatId = existingChat.id;
      } else {
        const chat: ChatSession = {
          id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          title: existing.name,
          connectionId: existing.id,
          messages: [],
          aiHistory: [],
          createdAt: new Date().toISOString()
        };
        nextChats.push(chat);
        lastChatId = chat.id;
      }
      lastConnId = existing.id;
    }

    await persistSettings({
      ...settings,
      connections: nextConns,
      chats: nextChats,
      activeChatId: lastChatId,
      activeConnectionId: lastConnId
    });
    setActiveView('chat');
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

  const handleSelectChat = async (chatId: string) => {
    const target = settings.chats.find((c) => c.id === chatId);
    if (!target) return;
    await persistSettings({
      ...settings,
      activeChatId: chatId,
      activeConnectionId: target.connectionId
    });
    ensureConnection(target.connectionId).catch(() => {});
  };

  const handleCloseChat = async (chatId: string) => {
    const remaining = settings.chats.filter((c) => c.id !== chatId);
    const nextActive =
      settings.activeChatId === chatId ? remaining[remaining.length - 1]?.id || null : settings.activeChatId;
    const nextConn = remaining.find((c) => c.id === nextActive)?.connectionId || null;
    await persistSettings({
      ...settings,
      chats: remaining,
      activeChatId: nextActive,
      activeConnectionId: nextConn
    });
    if (nextConn) ensureConnection(nextConn).catch(() => {});
  };

  const handleUpdateActiveChat = (updater: (chat: ChatSession) => ChatSession) => {
    if (!activeChat) return;
    const updatedChats = settings.chats.map((c) => (c.id === activeChat.id ? updater(c) : c));
    const next = { ...settings, chats: updatedChats };
    setSettings(next);
    window.helperSql.saveSettings(next);
  };

  const handleReloadSchema = async () => {
    if (!activeChat) return;
    setConnecting(true);
    setConnectError(null);
    try {
      const fresh = await window.helperSql.reloadSchema(activeChat.connectionId);
      setSchemasByConn((prev) => ({ ...prev, [activeChat.connectionId]: fresh }));
    } catch (err) {
      setConnectError(err instanceof Error ? err.message : String(err));
    } finally {
      setConnecting(false);
    }
  };

  const handleResetAction = async (mode: 'chat' | 'context' | 'schema') => {
    if (mode === 'chat') {
      handleUpdateActiveChat((c) => ({ ...c, messages: [], aiHistory: [] }));
    } else if (mode === 'context') {
      handleUpdateActiveChat((c) => ({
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

  const handleOpenSettings = (tab: 'sql' | 'ai' | 'window' = 'sql') => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  };

  const handleSnapWindow = async (preset: WindowSnapPreset) => {
    await window.helperSql.windowSnap(preset);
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

  const handleChangeSkillLevel = async (level: SkillLevel) => {
    const saved = await window.helperSql.saveSettings({ ...settings, skillLevel: level });
    setSettings(saved);
  };

  const handleSendCommandToChat = (cmd: string) => {
    setActiveView('chat');
    setPendingCommand(cmd);
  };

  const navItems: Array<{ id: AppView; label: string; icon: React.ReactNode }> = [
    { id: 'chat', label: 'Chats SQL', icon: <MessageSquare className="w-4 h-4" /> },
    { id: 'schema', label: 'Esquema y Relaciones', icon: <Table2 className="w-4 h-4" /> },
    { id: 'diagram', label: 'Diagrama ER', icon: <Network className="w-4 h-4" /> },
    { id: 'dba', label: 'Plugins DBA', icon: <Activity className="w-4 h-4" /> },
    { id: 'learn', label: 'Recetario SQL', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'favs', label: 'Favoritos y Auditoría', icon: <Star className="w-4 h-4" /> }
  ];

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-950 text-slate-100 border border-slate-800 overflow-hidden">
      <TitleBar
        settings={settings}
        schema={activeSchema}
        connecting={connecting}
        updateInfo={updateInfo}
        onOpenSettings={handleOpenSettings}
        onOpenNewChat={() => setNewChatOpen(true)}
        onToggleAlwaysOnTop={handleToggleAlwaysOnTop}
        onOpacityChange={(val) => window.helperSql.windowSetOpacity(val)}
        onResetAction={handleResetAction}
        onSnapWindow={handleSnapWindow}
      />

      {connectError && (
        <div className="px-2.5 py-1 bg-rose-950/70 border-b border-rose-500/40 text-rose-200 text-[11px] flex items-center justify-between gap-2 shrink-0">
          <span className="truncate">{connectError}</span>
          <button
            onClick={() => handleOpenSettings('sql')}
            className="underline font-medium shrink-0 cursor-pointer"
          >
            Ajustes
          </button>
        </div>
      )}

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Compact Responsive Rail */}
        <nav className="w-10 sm:w-12 bg-slate-900 border-r border-slate-800 flex flex-col items-center py-2 gap-1.5 shrink-0">
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveView(item.id)}
                title={item.label}
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                  active
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
                }`}
              >
                {item.icon}
              </button>
            );
          })}
        </nav>

        {activeView === 'chat' && (
          <ChatView
            settings={settings}
            chats={settings.chats}
            activeChat={activeChat}
            schema={activeSchema}
            onSelectChat={handleSelectChat}
            onCloseChat={handleCloseChat}
            onOpenNewChat={() => setNewChatOpen(true)}
            onQuickSqliteFile={handleQuickSqliteFile}
            onUpdateActiveChat={handleUpdateActiveChat}
            onOpenKeyword={handleOpenKeyword}
            onToggleFavorite={handleToggleFavorite}
            onChangeSkillLevel={handleChangeSkillLevel}
            onOpenSettings={handleOpenSettings}
            onSwitchView={(view, nextDbaTab) => {
              if (nextDbaTab) setDbaTab(nextDbaTab);
              setActiveView(view);
            }}
            onResetChat={() => handleResetAction('chat')}
            pendingCommand={pendingCommand}
            onConsumePendingCommand={() => setPendingCommand(null)}
          />
        )}

        {activeView === 'schema' && (
          <SchemaView
            connectionId={activeChat?.connectionId || null}
            schema={activeSchema}
            schemaFilter={activeChat?.schemaFilter}
            onReloadSchema={handleReloadSchema}
            onSendCommandToChat={handleSendCommandToChat}
          />
        )}

        {activeView === 'diagram' && (
          <ErDiagramView
            schema={activeSchema}
            schemaFilter={activeChat?.schemaFilter}
            onSendCommandToChat={handleSendCommandToChat}
          />
        )}

        {activeView === 'dba' && (
          <DbaView
            connectionId={activeChat?.connectionId || null}
            schema={activeSchema}
            activeTab={dbaTab}
            onChangeTab={setDbaTab}
          />
        )}

        {activeView === 'learn' && (
          <LearnView
            settings={settings}
            onOpenKeyword={handleOpenKeyword}
            onChangeSkillLevel={handleChangeSkillLevel}
          />
        )}

        {activeView === 'favs' && (
          <FavoritesView settings={settings} onToggleFavorite={handleToggleFavorite} />
        )}
      </div>

      <KeywordModal
        keyword={activeKeyword}
        skillLevel={settings.skillLevel}
        onChangeLevel={handleChangeSkillLevel}
        onClose={() => setActiveKeyword(null)}
      />

      <NewChatModal
        open={newChatOpen}
        connections={settings.connections}
        schemasByConn={schemasByConn}
        onClose={() => setNewChatOpen(false)}
        onCreateChatFromConnection={handleCreateChatFromConnection}
        onAddSqliteFiles={handleAddSqliteFiles}
        onOpenSqlSettings={() => handleOpenSettings('sql')}
      />

      <SettingsModal
        open={settingsOpen}
        initialTab={settingsTab}
        settings={settings}
        appVersion={appVersion}
        updateInfo={updateInfo}
        onClose={() => setSettingsOpen(false)}
        onSaveSettings={persistSettings}
        onConnectAndOpenChat={async (connId) => {
          await handleCreateChatFromConnection(connId);
        }}
        onAddSqliteFiles={handleAddSqliteFiles}
        onCheckForUpdates={checkForUpdates}
      />
    </div>
  );
};
