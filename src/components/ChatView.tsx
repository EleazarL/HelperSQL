import React, { useEffect, useRef, useState } from 'react';
import {
  Database,
  FileCode2,
  FolderOpen,
  Loader2,
  Mic,
  MicOff,
  Plus,
  Send,
  Settings,
  Sparkles,
  X
} from 'lucide-react';
import {
  AppSettings,
  AppView,
  ChatMessage,
  ChatSession,
  ChatTurn,
  DatabaseSchema,
  DbaPlugin,
  SkillLevel
} from '../types';
import { SqlCodeCard } from './SqlCodeCard';

interface ChatViewProps {
  settings: AppSettings;
  chats: ChatSession[];
  activeChat: ChatSession | null;
  schema: DatabaseSchema | null;
  onSelectChat: (chatId: string) => void;
  onCloseChat: (chatId: string) => void;
  onOpenNewChat: () => void;
  onQuickSqliteFile: () => void;
  onUpdateActiveChat: (updater: (chat: ChatSession) => ChatSession) => void;
  onOpenKeyword: (kw: string) => void;
  onToggleFavorite: (title: string, sql: string) => void;
  onChangeSkillLevel: (level: SkillLevel) => void;
  onOpenSettings: (tab?: 'sql' | 'ai' | 'window') => void;
  onSwitchView: (view: AppView, dbaTab?: DbaPlugin) => void;
  onResetChat: () => void;
  pendingCommand?: string | null;
  onConsumePendingCommand?: () => void;
}

const SLASH_COMMANDS = [
  { cmd: '/esquema', hint: 'Tabla', desc: 'Ver columnas, tipos, PK, FK e índices de una tabla' },
  { cmd: '/relaciones', hint: 'TablaA TablaB', desc: 'Ver si dos tablas se relacionan y el JOIN exacto' },
  { cmd: '/diagrama', hint: '', desc: 'Abrir diagrama ER interactivo de esta BD' },
  { cmd: '/buscar', hint: 'texto', desc: 'Buscar columnas, tablas o vistas en esta BD' },
  { cmd: '/sp', hint: 'dbo.NombreSP', desc: 'Leer y explicar un procedimiento o vista' },
  { cmd: '/salud', hint: '', desc: 'Sesiones activas y bloqueos (SQL Server)' },
  { cmd: '/indices', hint: '', desc: 'Índices y fragmentación' },
  { cmd: '/jobs', hint: '', desc: 'Estado de SQL Server Agent Jobs' },
  { cmd: '/backups', hint: '', desc: 'Último respaldo por base de datos' },
  { cmd: '/espacio', hint: '', desc: 'Tablas más grandes en filas / MB' },
  { cmd: '/reset', hint: '', desc: 'Limpiar conversación de este chat' }
];

export const ChatView: React.FC<ChatViewProps> = ({
  settings,
  chats,
  activeChat,
  schema,
  onSelectChat,
  onCloseChat,
  onOpenNewChat,
  onQuickSqliteFile,
  onUpdateActiveChat,
  onOpenKeyword,
  onToggleFavorite,
  onChangeSkillLevel,
  onOpenSettings,
  onSwitchView,
  onResetChat,
  pendingCommand,
  onConsumePendingCommand
}) => {
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [showSlash, setShowSlash] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const messages = activeChat?.messages || [];
  const aiHistory = activeChat?.aiHistory || [];
  const scopedTables = schema
    ? activeChat?.schemaFilter
      ? schema.tables.filter((t) => t.schema.toLowerCase() === activeChat.schemaFilter?.toLowerCase())
      : schema.tables
    : [];

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, busy, activeChat?.id]);

  useEffect(() => {
    if (pendingCommand) {
      const cmd = pendingCommand;
      onConsumePendingCommand?.();
      handleSend(cmd);
    }
  }, [pendingCommand]);

  const pushMsg = (msg: Omit<ChatMessage, 'id'>) => {
    if (!activeChat) return;
    const item: ChatMessage = {
      ...msg,
      id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    };
    onUpdateActiveChat((chat) => ({
      ...chat,
      messages: [...chat.messages, item]
    }));
  };

  const handleSend = async (rawText?: string) => {
    const text = (rawText ?? input).trim();
    if (!text || busy) return;
    setInput('');
    setShowSlash(false);

    if (!activeChat) {
      onOpenNewChat();
      return;
    }

    pushMsg({ role: 'user', text });
    const lower = text.toLowerCase();

    if (lower === '/reset') {
      onResetChat();
      return;
    }

    if (lower.startsWith('/diagrama')) {
      pushMsg({
        role: 'assistant',
        text: schema
          ? `Diagrama ER listo con ${scopedTables.length} tabla(s) y ${schema.foreignKeys.length} FK(s) de ${schema.database}.`
          : 'Conecta una base de datos primero para generar el diagrama ER.',
        openViewAction: schema ? { label: 'Abrir Diagrama ER', view: 'diagram' } : undefined
      });
      return;
    }

    const dbaMatch = lower.match(/^\/(salud|indices|jobs|backups|espacio)\b/);
    if (dbaMatch) {
      const plugin = dbaMatch[1] as DbaPlugin;
      pushMsg({
        role: 'assistant',
        text: `Abriendo /${plugin} en ${schema?.database || 'la BD activa'}...`,
        openViewAction: { label: `Ver /${plugin}`, view: 'dba', dbaTab: plugin }
      });
      onSwitchView('dba', plugin);
      return;
    }

    if (lower.startsWith('/esquema')) {
      if (!schema) {
        pushMsg({ role: 'assistant', text: 'Primero conecta la BD de este chat.' });
        return;
      }
      const arg = text.slice(8).trim().toLowerCase();
      if (!arg) {
        pushMsg({
          role: 'assistant',
          text: `Indica la tabla, ej.: /esquema ${scopedTables[0]?.name || 'MiTabla'}.`,
          openViewAction: { label: 'Abrir explorador', view: 'schema' }
        });
        return;
      }
      const found =
        scopedTables.find((t) => t.fullName.toLowerCase() === arg) ||
        scopedTables.find((t) => t.name.toLowerCase() === arg) ||
        scopedTables.find((t) => t.fullName.toLowerCase().includes(arg));
      if (!found) {
        pushMsg({ role: 'assistant', text: `No encontré ninguna tabla que coincida con "${arg}".` });
        return;
      }
      pushMsg({
        role: 'assistant',
        text: `Esquema real de ${schema.engine === 'sqlite' ? found.name : found.fullName}:`,
        schemaTable: found
      });
      return;
    }

    if (lower.startsWith('/relaciones')) {
      if (!schema) {
        pushMsg({ role: 'assistant', text: 'Primero conecta la BD de este chat.' });
        return;
      }
      const args = text.slice(11).trim().split(/\s+/).filter(Boolean);
      if (args.length < 2) {
        pushMsg({
          role: 'assistant',
          text: 'Indica dos tablas separadas por espacio. Ej.: /relaciones Clientes Ventas',
          openViewAction: { label: 'Buscador visual de relaciones', view: 'schema' }
        });
        return;
      }
      setBusy(true);
      try {
        const res = await window.helperSql.findRelations(activeChat.connectionId, args[0], args[1]);
        if (!res.found) {
          pushMsg({
            role: 'assistant',
            text: `No encontré llaves foráneas que conecten "${args[0]}" con "${args[1]}".`
          });
        } else if (res.same) {
          pushMsg({ role: 'assistant', text: `Ambas referencias apuntan a ${res.path[0]}.` });
        } else {
          pushMsg({
            role: 'assistant',
            text:
              res.edges.length === 1
                ? 'Sí, tienen una relación directa por llave foránea:'
                : `Sí, se relacionan en ${res.edges.length} saltos por llaves foráneas:`,
            relationChain: res.path,
            sql: res.joinSql,
            sqlTitle: `JOIN: ${res.path[0]} ↔ ${res.path[res.path.length - 1]}`
          });
        }
      } catch (err) {
        pushMsg({ role: 'assistant', text: `Error: ${err instanceof Error ? err.message : String(err)}` });
      } finally {
        setBusy(false);
      }
      return;
    }

    if (lower.startsWith('/buscar')) {
      if (!schema) {
        pushMsg({ role: 'assistant', text: 'Primero conecta la BD de este chat.' });
        return;
      }
      const q = text.slice(7).trim().toLowerCase();
      if (!q) {
        pushMsg({ role: 'assistant', text: 'Escribe qué deseas buscar, ej.: /buscar email' });
        return;
      }
      const hits: Array<{ kind: string; location: string; info: string }> = [];
      for (const t of scopedTables) {
        const tLabel = schema.engine === 'sqlite' ? t.name : t.fullName;
        if (tLabel.toLowerCase().includes(q) || (t.description || '').toLowerCase().includes(q)) {
          hits.push({ kind: 'Tabla', location: tLabel, info: `${t.rowCount.toLocaleString()} filas` });
        }
        for (const c of t.columns) {
          if (c.name.toLowerCase().includes(q) || (c.description || '').toLowerCase().includes(q)) {
            hits.push({ kind: 'Columna', location: `${tLabel}.${c.name}`, info: c.dataType });
          }
        }
      }
      for (const r of schema.routines) {
        if (r.fullName.toLowerCase().includes(q)) {
          hits.push({ kind: r.type, location: r.fullName, info: 'Objeto SQL' });
        }
      }
      pushMsg({
        role: 'assistant',
        text:
          hits.length > 0
            ? `Encontré ${hits.length} coincidencia(s) para "${q}":`
            : `No encontré coincidencias para "${q}".`,
        searchHits: hits.slice(0, 30)
      });
      return;
    }

    if (lower.startsWith('/sp')) {
      if (!schema) {
        pushMsg({ role: 'assistant', text: 'Primero conecta la BD de este chat.' });
        return;
      }
      const objName = text.slice(3).trim();
      if (!objName) {
        pushMsg({ role: 'assistant', text: 'Indica el procedimiento o vista, ej.: /sp dbo.MiVista' });
        return;
      }
      setBusy(true);
      try {
        const def = await window.helperSql.getObjectDefinition(activeChat.connectionId, objName);
        if (!def) {
          pushMsg({
            role: 'assistant',
            text: `No se encontró definición para "${objName}".`
          });
        } else {
          const explanation = await window.helperSql.explainSql(def, settings.skillLevel, objName);
          pushMsg({ role: 'assistant', text: explanation });
        }
      } catch (err) {
        pushMsg({ role: 'assistant', text: `Error: ${err instanceof Error ? err.message : String(err)}` });
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!schema) {
      pushMsg({
        role: 'assistant',
        text: 'Esta sesión no tiene la base de datos conectada. Revisa la conexión o crea un nuevo chat.'
      });
      return;
    }
    if (!settings.ai.apiKey) {
      pushMsg({
        role: 'assistant',
        text: 'Falta tu API Key de IA en Ajustes (OpenAI, Azure OpenAI o Gemini) para consultas en lenguaje natural.'
      });
      return;
    }

    setBusy(true);
    try {
      const reply = await window.helperSql.askAi(
        activeChat.connectionId,
        aiHistory,
        text,
        settings.skillLevel,
        activeChat.schemaFilter
      );
      const nextHistory: ChatTurn[] = [
        ...aiHistory.slice(-10),
        { role: 'user', content: text },
        { role: 'assistant', content: reply.sql ? `${reply.message}\n${reply.sql}` : reply.message }
      ];
      const aiMsg: ChatMessage = {
        id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'assistant',
        text: reply.message,
        sql: reply.sql,
        sqlTitle: reply.title || 'Consulta SQL',
        explanation: reply.explanation,
        candidateTables: reply.needsClarification ? reply.candidateTables : undefined
      };
      onUpdateActiveChat((chat) => ({
        ...chat,
        messages: [...chat.messages, aiMsg],
        aiHistory: nextHistory
      }));
    } catch (err) {
      pushMsg({
        role: 'assistant',
        text: `Error al consultar la IA: ${err instanceof Error ? err.message : String(err)}`
      });
    } finally {
      setBusy(false);
    }
  };

  const handleFixWithAi = async (failedSql: string, sqlError: string) => {
    if (!activeChat) return;
    setBusy(true);
    try {
      const fixed = await window.helperSql.fixSqlError(
        activeChat.connectionId,
        failedSql,
        sqlError,
        activeChat.schemaFilter
      );
      pushMsg({
        role: 'assistant',
        text: fixed.message,
        sql: fixed.sql,
        sqlTitle: fixed.title || 'Consulta corregida',
        explanation: fixed.explanation
      });
    } catch (err) {
      pushMsg({
        role: 'assistant',
        text: `No se pudo corregir con IA: ${err instanceof Error ? err.message : String(err)}`
      });
    } finally {
      setBusy(false);
    }
  };

  const toggleVoice = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;
    if (!SpeechRec) {
      setVoiceNote('El dictado por voz no está disponible en este sistema.');
      setTimeout(() => setVoiceNote(null), 3000);
      return;
    }
    try {
      const rec = new SpeechRec() as {
        lang: string;
        interimResults: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      rec.lang = 'es-MX';
      rec.interimResults = false;
      rec.onresult = (ev) => {
        const transcript = ev.results[0]?.[0]?.transcript || '';
        setListening(false);
        if (transcript) setInput(transcript);
      };
      rec.onerror = () => {
        setListening(false);
        setVoiceNote('No se pudo capturar audio del micrófono.');
        setTimeout(() => setVoiceNote(null), 3000);
      };
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const filteredSlash = SLASH_COMMANDS.filter((c) => {
    const q = input.toLowerCase();
    return !q.startsWith('/') || c.cmd.includes(q) || c.desc.toLowerCase().includes(q.slice(1));
  });

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-slate-950">
      {/* Multi-Chat Tabs Bar (1 chat per BD / Schema) */}
      <div className="px-2 py-1.5 border-b border-slate-800 bg-slate-900/90 flex items-center gap-1 overflow-x-auto whitespace-nowrap shrink-0">
        {chats.map((c) => {
          const isActive = c.id === activeChat?.id;
          const conn = settings.connections.find((x) => x.id === c.connectionId);
          const isSqlite = conn?.engine === 'sqlite';
          return (
            <div
              key={c.id}
              onClick={() => onSelectChat(c.id)}
              title={`${c.title}${c.schemaFilter ? ` · esquema [${c.schemaFilter}]` : ''}`}
              className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] cursor-pointer transition-colors shrink-0 max-w-[170px] ${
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
              <span className="truncate">{c.title}</span>
              {c.schemaFilter && (
                <span className="text-[10px] px-1 rounded bg-slate-800 text-slate-300 shrink-0">
                  {c.schemaFilter}
                </span>
              )}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseChat(c.id);
                }}
                className="text-slate-500 hover:text-rose-400 ml-0.5 cursor-pointer shrink-0"
                title="Cerrar chat"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          );
        })}

        <button
          onClick={onOpenNewChat}
          title="Nuevo chat (SQL Server, esquema o SQLite)"
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium cursor-pointer shrink-0"
        >
          <Plus className="w-3 h-3" />
          <span className="hidden sm:inline">Nuevo chat</span>
        </button>
      </div>

      {/* Compact Context Bar */}
      <div className="px-2.5 py-1 border-b border-slate-800/80 bg-slate-900/40 flex items-center justify-between gap-2 text-[11px] shrink-0">
        <div className="text-slate-400 truncate">
          {schema ? (
            <span>
              <strong className="text-slate-200">{scopedTables.length}</strong> tablas
              {activeChat?.schemaFilter ? ` (${activeChat.schemaFilter})` : ''} ·{' '}
              <strong className="text-slate-200">{schema.foreignKeys.length}</strong> FKs
            </span>
          ) : (
            <span>Sin BD conectada</span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <span className="text-slate-500">Nivel:</span>
          <select
            value={settings.skillLevel}
            onChange={(e) => onChangeSkillLevel(e.target.value as SkillLevel)}
            className="bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-[11px] text-slate-200 focus:outline-none cursor-pointer"
          >
            <option value="principiante">Principiante</option>
            <option value="intermedio">Intermedio</option>
            <option value="experto">Experto</option>
          </select>
        </div>
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto p-2.5 sm:p-3 space-y-2.5">
        {!activeChat && (
          <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 space-y-3 text-xs">
            <div className="flex items-center gap-2 text-sky-400 font-semibold text-sm">
              <Database className="w-4 h-4 shrink-0" />
              Inicia un chat con tu base de datos
            </div>
            <p className="text-slate-300 leading-relaxed">
              Crea un chat por cada base de datos o esquema que manejes (SQL Server o archivos/carpetas SQLite).
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                onClick={() => onOpenSettings('sql')}
                className="px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
                Conectar SQL Server
              </button>
              <button
                onClick={onQuickSqliteFile}
                className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FileCode2 className="w-3.5 h-3.5 text-emerald-400" />
                Abrir archivo SQLite
              </button>
              <button
                onClick={onOpenNewChat}
                className="sm:col-span-2 px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 hover:border-emerald-500 text-slate-200 font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5 text-emerald-400" />
                Abrir carpeta SQLite o elegir esquema
              </button>
            </div>
          </div>
        )}

        {activeChat && messages.length === 0 && (
          <div className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2 text-xs">
            <div className="font-semibold text-slate-100 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="truncate">
                {activeChat.title}
                {activeChat.schemaFilter ? ` · [${activeChat.schemaFilter}]` : ''}
              </span>
            </div>
            <p className="text-slate-400 leading-relaxed">
              Pregunta en español o escribe <code className="text-sky-300">/</code> para explorar tablas, relaciones o
              el diagrama ER.
            </p>
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {(schema?.engine === 'sqlite'
                ? ['/diagrama', '/espacio', '/indices']
                : ['/diagrama', '/salud', '/indices', '/backups', '/espacio']
              ).map((cmd) => (
                <button
                  key={cmd}
                  onClick={() => handleSend(cmd)}
                  className="px-2 py-0.5 rounded-full bg-slate-950 border border-slate-700 hover:border-sky-500 text-slate-300 cursor-pointer"
                >
                  {cmd}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) =>
          m.role === 'user' ? (
            <div key={m.id} className="flex justify-end">
              <div className="max-w-[88%] px-3 py-2 rounded-2xl rounded-tr-sm bg-sky-600 text-white text-xs leading-relaxed break-words">
                {m.text}
              </div>
            </div>
          ) : (
            <div key={m.id} className="flex items-start gap-2">
              <div className="w-6 h-6 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0 mt-0.5 text-sky-400">
                <Sparkles className="w-3 h-3" />
              </div>
              <div className="flex-1 min-w-0 bg-slate-900 border border-slate-800 rounded-2xl rounded-tl-sm p-2.5 sm:p-3 text-xs space-y-2">
                <div className="text-slate-100 leading-relaxed whitespace-pre-wrap break-words">{m.text}</div>

                {m.candidateTables && m.candidateTables.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {m.candidateTables.map((tbl) => (
                      <button
                        key={tbl}
                        onClick={() => handleSend(`Sí, usa la tabla ${tbl}`)}
                        className="px-2 py-1 rounded-md bg-sky-600/20 border border-sky-500/40 hover:bg-sky-600/35 text-sky-200 font-mono cursor-pointer"
                      >
                        ✓ {tbl}
                      </button>
                    ))}
                  </div>
                )}

                {m.relationChain && m.relationChain.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1">
                    {m.relationChain.map((t, i) => (
                      <React.Fragment key={t}>
                        <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 font-mono text-sky-300">
                          {t}
                        </span>
                        {i < m.relationChain!.length - 1 && <span className="text-slate-500 font-bold">→</span>}
                      </React.Fragment>
                    ))}
                  </div>
                )}

                {m.schemaTable && (
                  <div className="rounded-lg border border-slate-800 bg-slate-950 overflow-hidden">
                    <div className="px-2.5 py-1.5 bg-slate-900 border-b border-slate-800 flex justify-between gap-2 text-slate-300">
                      <span className="font-mono font-semibold truncate">{m.schemaTable.fullName}</span>
                      <span className="text-slate-400 shrink-0">{m.schemaTable.rowCount.toLocaleString()} filas</span>
                    </div>
                    <div className="max-h-52 overflow-auto">
                      <table className="w-full text-xs border-collapse">
                        <tbody>
                          {m.schemaTable.columns.map((c) => (
                            <tr key={c.name} className="border-b border-slate-900">
                              <td className="px-2 py-1 font-mono text-slate-200 whitespace-nowrap">
                                {c.name}{' '}
                                {c.isPrimaryKey && <span className="px-1 rounded bg-sky-500/20 text-sky-300">PK</span>}
                                {c.isForeignKey && (
                                  <span className="px-1 rounded bg-amber-500/20 text-amber-300">FK</span>
                                )}
                              </td>
                              <td className="px-2 py-1 font-mono text-slate-400 whitespace-nowrap">{c.dataType}</td>
                              <td className="px-2 py-1 text-slate-400 whitespace-nowrap">
                                {c.fkTarget ? `→ ${c.fkTarget}` : c.nullable ? 'NULL' : 'NOT NULL'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {m.searchHits && m.searchHits.length > 0 && (
                  <div className="space-y-1 max-h-52 overflow-y-auto">
                    {m.searchHits.map((h, i) => (
                      <div
                        key={i}
                        className="px-2 py-1 rounded bg-slate-950 border border-slate-800 flex items-center justify-between gap-2"
                      >
                        <span className="font-mono text-slate-200 truncate">
                          <span className="text-sky-400 mr-1">[{h.kind}]</span>
                          {h.location}
                        </span>
                        <span className="text-slate-400 shrink-0">{h.info}</span>
                      </div>
                    ))}
                  </div>
                )}

                {m.sql && activeChat && (
                  <SqlCodeCard
                    connectionId={activeChat.connectionId}
                    title={m.sqlTitle || 'Consulta SQL'}
                    sql={m.sql}
                    database={schema?.database || ''}
                    skillLevel={settings.skillLevel}
                    isFavorite={settings.favorites.some((f) => f.sql.trim() === m.sql?.trim())}
                    initialExplanation={m.explanation}
                    onOpenKeyword={onOpenKeyword}
                    onToggleFavorite={onToggleFavorite}
                    onFixWithAi={handleFixWithAi}
                  />
                )}

                {m.openViewAction && (
                  <button
                    onClick={() => onSwitchView(m.openViewAction!.view, m.openViewAction!.dbaTab)}
                    className="px-2.5 py-1 rounded-md bg-sky-600 hover:bg-sky-500 text-white font-medium cursor-pointer"
                  >
                    {m.openViewAction.label}
                  </button>
                )}
              </div>
            </div>
          )
        )}

        {busy && (
          <div className="flex items-center gap-2 text-xs text-slate-400 px-2">
            <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
            Consultando...
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Slash Command Popup */}
      {showSlash && filteredSlash.length > 0 && (
        <div className="mx-2.5 mb-1 bg-slate-900 border border-slate-700 rounded-lg shadow-2xl max-h-44 overflow-y-auto text-xs">
          {filteredSlash.map((item) => (
            <button
              key={item.cmd}
              onClick={() => {
                if (item.hint) {
                  setInput(`${item.cmd} `);
                  setShowSlash(false);
                } else {
                  handleSend(item.cmd);
                }
              }}
              className="w-full text-left px-2.5 py-1.5 hover:bg-slate-800 flex items-center justify-between gap-2 border-b border-slate-800/60 cursor-pointer"
            >
              <span className="font-mono font-semibold text-sky-400 shrink-0">
                {item.cmd} <span className="text-slate-500 font-normal">{item.hint}</span>
              </span>
              <span className="text-slate-400 truncate">{item.desc}</span>
            </button>
          ))}
        </div>
      )}

      {voiceNote && (
        <div className="mx-2.5 mb-1 px-2.5 py-1 rounded bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs">
          {voiceNote}
        </div>
      )}

      {/* Clean Input Footer (no extra cluttered text underneath) */}
      <div className="p-2 border-t border-slate-800 bg-slate-900 shrink-0">
        <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-700 focus-within:border-sky-500 rounded-lg px-2 py-1.5">
          <button
            onClick={() => setShowSlash((v) => !v)}
            title="Plugins (/)"
            className="px-1.5 py-0.5 rounded bg-slate-800 text-sky-400 font-mono font-bold text-xs hover:bg-slate-700 cursor-pointer shrink-0"
          >
            /
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => {
              const val = e.target.value;
              setInput(val);
              setShowSlash(val.startsWith('/'));
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSend();
              if (e.key === 'Escape') setShowSlash(false);
            }}
            placeholder={listening ? 'Escuchando...' : 'Pregunta o escribe /...'}
            className="flex-1 bg-transparent text-xs text-slate-100 placeholder-slate-500 focus:outline-none min-w-0"
          />
          <button
            onClick={toggleVoice}
            title={listening ? 'Detener dictado' : 'Dictar por voz'}
            className={`p-1 rounded-md cursor-pointer shrink-0 ${
              listening
                ? 'bg-rose-600 text-white animate-pulse'
                : 'text-slate-400 hover:bg-slate-800 hover:text-sky-400'
            }`}
          >
            {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
          </button>
          <button
            onClick={() => handleSend()}
            disabled={busy || !input.trim()}
            className="px-2.5 py-1 rounded-md bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-xs font-medium inline-flex items-center cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
