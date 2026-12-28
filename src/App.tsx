import React, { useEffect, useState } from 'react';
import {
  Activity,
  BookOpen,
  MessageSquare,
  Network,
  Star,
  Table2
} from 'lucide-react';
import { ChatMessage, ChatView } from './components/ChatView';
import { DbaView } from './components/DbaView';
import { ErDiagramView } from './components/ErDiagramView';
import { FavoritesView } from './components/FavoritesView';
import { KeywordModal } from './components/KeywordModal';
import { LearnView } from './components/LearnView';
import { SchemaView } from './components/SchemaView';
import { SettingsModal } from './components/SettingsModal';
import { TitleBar } from './components/TitleBar';
import {
  AppSettings,
  AppView,
  ChatTurn,
  DatabaseSchema,
  DbaPlugin,
  SkillLevel
} from './types';

export const App: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [schema, setSchema] = useState<DatabaseSchema | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<AppView>('chat');
  const [dbaTab, setDbaTab] = useState<DbaPlugin>('salud');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeKeyword, setActiveKeyword] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [aiHistory, setAiHistory] = useState<ChatTurn[]>([]);
  const [pendingCommand, setPendingCommand] = useState<string | null>(null);

  useEffect(() => {
    const boot = async () => {
      const loaded = await window.sqlCopilot.getSettings();
      setSettings(loaded);
      if (loaded.activeConnectionId) {
        handleConnect(loaded.activeConnectionId);
      }
    };
    boot();
  }, []);

  const handleConnect = async (connectionId: string) => {
    setConnecting(true);
    setConnectError(null);
    try {
      const s = await window.sqlCopilot.connect(connectionId);
      setSchema(s);
      const refreshed = await window.sqlCopilot.getSettings();
      setSettings(refreshed);
    } catch (err) {
      setConnectError(err instanceof Error ? err.message : String(err));
      setSchema(null);
    } finally {
      setConnecting(false);
    }
  };

  const handleSaveSettings = async (next: AppSettings) => {
    const saved = await window.sqlCopilot.saveSettings(next);
    setSettings(saved);
  };

  const handleToggleAlwaysOnTop = async () => {
    if (!settings) return;
    const flag = !settings.alwaysOnTop;
    await window.sqlCopilot.windowSetAlwaysOnTop(flag);
    setSettings({ ...settings, alwaysOnTop: flag });
  };

  const handleOpenKeyword = async (kw: string) => {
    setActiveKeyword(kw);
    const updated = await window.sqlCopilot.markKeywordLearned(kw);
    setSettings(updated);
  };

  const handleToggleFavorite = async (title: string, sql: string) => {
    const updated = await window.sqlCopilot.toggleFavorite({
      title,
      sql,
      database: schema?.database || 'SQL Server'
    });
    setSettings(updated);
  };

  const handleChangeSkillLevel = async (level: SkillLevel) => {
    if (!settings) return;
    const saved = await window.sqlCopilot.saveSettings({ ...settings, skillLevel: level });
    setSettings(saved);
  };

  const handleReloadSchema = async () => {
    if (!schema) return;
    setConnecting(true);
    try {
      const fresh = await window.sqlCopilot.reloadSchema();
      setSchema(fresh);
    } catch (err) {
      setConnectError(err instanceof Error ? err.message : String(err));
    } finally {
      setConnecting(false);
    }
  };

  const handleResetAction = async (mode: 'chat' | 'context' | 'schema' | 'bounds') => {
    if (mode === 'chat') {
      setMessages([]);
      setAiHistory([]);
    } else if (mode === 'context') {
      setAiHistory([]);
      setMessages((prev) => [
        ...prev,
        {
          id: `sys-${Date.now()}`,
          role: 'assistant',
          text: 'Contexto de conversación reiniciado. El esquema SQL Server sigue cargado.'
        }
      ]);
    } else if (mode === 'schema') {
      await handleReloadSchema();
    } else if (mode === 'bounds') {
      await window.sqlCopilot.windowCenter();
    }
  };

  const handleSendCommandToChat = (cmd: string) => {
    setActiveView('chat');
    setPendingCommand(cmd);
  };

  if (!settings) {
    return (
      <div className="h-screen w-screen bg-slate-950 text-slate-300 flex items-center justify-center text-xs">
        Cargando SQL Copilot...
      </div>
    );
  }

  const navItems: Array<{ id: AppView; label: string; icon: React.ReactNode }> = [
    { id: 'chat', label: 'Chat SQL', icon: <MessageSquare className="w-4 h-4" /> },
    { id: 'schema', label: 'Esquema y Relaciones', icon: <Table2 className="w-4 h-4" /> },
    { id: 'diagram', label: 'Diagrama ER', icon: <Network className="w-4 h-4" /> },
    { id: 'dba', label: 'Plugins DBA', icon: <Activity className="w-4 h-4" /> },
    { id: 'learn', label: 'Aprender T-SQL', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'favs', label: 'Favoritos y Auditoría', icon: <Star className="w-4 h-4" /> }
  ];

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-950 text-slate-100 border border-slate-800 overflow-hidden">
      <TitleBar
        settings={settings}
        schema={schema}
        connecting={connecting}
        onSelectConnection={handleConnect}
        onOpenSettings={() => setSettingsOpen(true)}
        onToggleAlwaysOnTop={handleToggleAlwaysOnTop}
        onOpacityChange={(val) => window.sqlCopilot.windowSetOpacity(val)}
        onResetAction={handleResetAction}
      />

      {connectError && (
        <div className="px-3 py-1.5 bg-rose-950/70 border-b border-rose-500/40 text-rose-200 text-xs flex items-center justify-between gap-2 shrink-0">
          <span className="truncate">Error de conexión SQL Server: {connectError}</span>
          <button
            onClick={() => setSettingsOpen(true)}
            className="underline font-medium shrink-0 cursor-pointer"
          >
            Revisar ajustes
          </button>
        </div>
      )}

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Sidebar */}
        <nav className="w-12 bg-slate-900 border-r border-slate-800 flex flex-col items-center py-2.5 gap-2 shrink-0">
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveView(item.id)}
                title={item.label}
                className={`relative w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                  active
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
                }`}
              >
                {item.icon}
                {item.id === 'learn' && settings.learnedKeywords.length > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-emerald-500 text-slate-950 text-[10px] font-bold flex items-center justify-center">
                    {settings.learnedKeywords.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Active View */}
        {activeView === 'chat' && (
          <ChatView
            settings={settings}
            schema={schema}
            messages={messages}
            setMessages={setMessages}
            aiHistory={aiHistory}
            setAiHistory={setAiHistory}
            onOpenKeyword={handleOpenKeyword}
            onToggleFavorite={handleToggleFavorite}
            onChangeSkillLevel={handleChangeSkillLevel}
            onOpenSettings={() => setSettingsOpen(true)}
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
            schema={schema}
            onReloadSchema={handleReloadSchema}
            onSendCommandToChat={handleSendCommandToChat}
          />
        )}

        {activeView === 'diagram' && (
          <ErDiagramView schema={schema} onSendCommandToChat={handleSendCommandToChat} />
        )}

        {activeView === 'dba' && (
          <DbaView schema={schema} activeTab={dbaTab} onChangeTab={setDbaTab} />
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

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSaveSettings={handleSaveSettings}
        onConnectNow={handleConnect}
      />
    </div>
  );
};
