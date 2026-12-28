import React, { useEffect, useRef, useState } from 'react';
import {
  Database,
  FileCode2,
  FolderOpen,
  KeyRound,
  Loader2,
  Lock,
  Mic,
  MicOff,
  Send,
  Server,
  Sparkles
} from 'lucide-react';
import {
  AppSettings,
  ChatMessage,
  ChatSession,
  ChatTurn,
  DatabaseSchema
} from '../types';
import { NewSessionModalTab } from './NewChatModal';
import { SqlCodeCard } from './SqlCodeCard';

interface ChatViewProps {
  settings: AppSettings;
  activeSession: ChatSession | null;
  schema: DatabaseSchema | null;
  onOpenNewSession: (tab?: NewSessionModalTab) => void;
  onOpenAiSettings: () => void;
  onQuickSqliteFile: () => void;
  onUpdateActiveSession: (updater: (session: ChatSession) => ChatSession) => void;
  onOpenKeyword: (kw: string) => void;
  onToggleFavorite: (title: string, sql: string) => void;
  pendingPrompt?: string | null;
  onConsumePendingPrompt?: () => void;
}

export const ChatView: React.FC<ChatViewProps> = ({
  settings,
  activeSession,
  schema,
  onOpenNewSession,
  onOpenAiSettings,
  onQuickSqliteFile,
  onUpdateActiveSession,
  onOpenKeyword,
  onToggleFavorite,
  pendingPrompt,
  onConsumePendingPrompt
}) => {
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const hasApiKey = Boolean(settings.ai.apiKey?.trim());
  const canChat = Boolean(activeSession && schema && hasApiKey);

  const messages = activeSession?.messages || [];
  const aiHistory = activeSession?.aiHistory || [];
  const scopedTables = schema
    ? activeSession?.schemaFilter
      ? schema.tables.filter(
          (t) => t.schema.toLowerCase() === activeSession.schemaFilter?.toLowerCase()
        )
      : schema.tables
    : [];
  const scopedTableSet = new Set(scopedTables.map((t) => t.fullName));
  const scopedFkCount = schema
    ? schema.foreignKeys.filter(
        (fk) => scopedTableSet.has(fk.fromFullName) && scopedTableSet.has(fk.toFullName)
      ).length
    : 0;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, busy, activeSession?.id]);

  useEffect(() => {
    if (pendingPrompt) {
      const prompt = pendingPrompt;
      onConsumePendingPrompt?.();
      if (canChat) {
        setInput(prompt);
      }
    }
  }, [pendingPrompt, canChat]);

  const pushMsg = (msg: Omit<ChatMessage, 'id'>) => {
    if (!activeSession) return;
    const item: ChatMessage = {
      ...msg,
      id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    };
    onUpdateActiveSession((session) => ({
      ...session,
      messages: [...session.messages, item]
    }));
  };

  const handleSend = async (rawText?: string) => {
    const text = (rawText ?? input).trim();
    if (!text || busy || !activeSession || !schema || !hasApiKey) return;
    setInput('');

    pushMsg({ role: 'user', text });

    setBusy(true);
    try {
      const reply = await window.helperSql.askAi(
        activeSession.connectionId,
        aiHistory,
        text,
        'intermedio',
        activeSession.schemaFilter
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
      onUpdateActiveSession((session) => ({
        ...session,
        messages: [...session.messages, aiMsg],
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
    if (!activeSession || !hasApiKey) return;
    setBusy(true);
    try {
      const fixed = await window.helperSql.fixSqlError(
        activeSession.connectionId,
        failedSql,
        sqlError,
        activeSession.schemaFilter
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
    if (!canChat) return;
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

  const chatFontSize = settings.chatFontSize || 13;

  const firstTable = scopedTables[0]?.name || 'Clientes';
  const secondTable = scopedTables[1]?.name || 'Pedidos';
  const naturalSuggestions = [
    `Muéstrame los primeros 20 registros de ${firstTable}`,
    `¿Cuántos registros tiene cada tabla de esta base de datos?`,
    `Haz un resumen relacionando ${firstTable} con ${secondTable}`
  ];

  const inputPlaceholder = !activeSession
    ? 'Abre o crea una sesión para usar el chat...'
    : !hasApiKey
    ? 'Configura tu API Key de IA para activar el chat...'
    : !schema
    ? 'Conectando base de datos de esta sesión...'
    : listening
    ? 'Escuchando...'
    : 'Escribe tu consulta en español...';

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-slate-950">
      {/* Minimal Session Context Bar (No skill level selector) */}
      <div className="px-2.5 py-1 border-b border-slate-800/80 bg-slate-900/40 flex items-center justify-between gap-2 text-[11px] shrink-0">
        <div className="text-slate-400 truncate">
          {schema ? (
            <span>
              <strong className="text-slate-200">{scopedTables.length}</strong> tablas
              {activeSession?.schemaFilter ? ` (${activeSession.schemaFilter})` : ''} ·{' '}
              <strong className="text-slate-200">{scopedFkCount}</strong> FKs
            </span>
          ) : (
            <span>Sin sesión activa</span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {!hasApiKey && (
            <button
              onClick={onOpenAiSettings}
              className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 hover:bg-amber-500/25 inline-flex items-center gap-1 cursor-pointer"
            >
              <KeyRound className="w-2.5 h-2.5" />
              IA sin configurar
            </button>
          )}
          {schema && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-400">
              {schema.engine === 'sqlite' ? 'SQLite' : 'SQL Server'}
            </span>
          )}
        </div>
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto p-2.5 sm:p-4 space-y-3">
        {!activeSession && (
          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3 text-xs">
            <div className="flex items-center gap-2 text-sky-400 font-semibold text-sm">
              <Database className="w-4 h-4 shrink-0" />
              Inicia una sesión con tu base de datos
            </div>
            <p className="text-slate-300 leading-relaxed">
              Tus sesiones quedan guardadas en la app (SQL Server o archivos/carpetas SQLite) hasta que
              tú decidas eliminarlas.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                onClick={() => onOpenNewSession('sqlserver')}
                className="px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Server className="w-3.5 h-3.5" />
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
                onClick={() => onOpenNewSession('sqlite')}
                className="sm:col-span-2 px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 hover:border-emerald-500 text-slate-200 font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5 text-emerald-400" />
                Abrir carpeta SQLite o elegir conexión guardada
              </button>
            </div>
          </div>
        )}

        {/* API Key Required Lock Card */}
        {activeSession && !hasApiKey && (
          <div className="p-4 rounded-xl bg-amber-950/25 border border-amber-500/40 space-y-3">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 flex items-center justify-center shrink-0 mt-0.5">
                <KeyRound className="w-4 h-4" />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="font-semibold text-sm text-amber-200">
                  Configura tu API Key de IA para activar el chat
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  El chat permanecerá bloqueado hasta que agregues una API Key válida (OpenAI,
                  Google Gemini o Azure OpenAI). Mientras tanto ya puedes usar{' '}
                  <strong className="text-slate-100">Esquema Real</strong>,{' '}
                  <strong className="text-slate-100">Diagrama ER</strong> y el{' '}
                  <strong className="text-slate-100">Recetario SQL</strong> sin necesidad de IA.
                </p>
              </div>
            </div>
            <button
              onClick={onOpenAiSettings}
              className="px-3.5 py-2 rounded-lg bg-gradient-to-r from-sky-500 to-cyan-500 hover:from-sky-400 hover:to-cyan-400 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-md shadow-sky-500/20 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Configurar IA en la nube
            </button>
          </div>
        )}

        {activeSession && hasApiKey && messages.length === 0 && (
          <div className="p-3.5 sm:p-4 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2.5">
            <div
              className="font-semibold text-slate-100 flex items-center gap-1.5"
              style={{ fontSize: `${Math.min(20, chatFontSize + 1)}px` }}
            >
              <Sparkles className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="truncate">
                Sesión: {activeSession.title}
                {activeSession.schemaFilter ? ` · [${activeSession.schemaFilter}]` : ''}
              </span>
            </div>
            <p
              className="text-slate-400 leading-relaxed"
              style={{ fontSize: `${chatFontSize}px` }}
            >
              Escribe tu consulta en español normal. HelperSQL usa el esquema real de esta sesión y
              genera consultas únicamente de lectura.
            </p>
            {schema && (
              <div className="flex flex-col gap-1.5 pt-0.5">
                {naturalSuggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    onClick={() => setInput(suggestion)}
                    style={{ fontSize: `${chatFontSize}px` }}
                    className="text-left px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 hover:border-sky-500/60 text-slate-300 hover:text-sky-200 cursor-pointer transition-colors"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {messages.map((m) =>
          m.role === 'user' ? (
            <div key={m.id} className="flex justify-end">
              <div
                style={{ fontSize: `${chatFontSize}px` }}
                className="max-w-[88%] px-3.5 py-2 rounded-2xl rounded-tr-sm bg-sky-600 text-white leading-relaxed break-words"
              >
                {m.text}
              </div>
            </div>
          ) : (
            <div key={m.id} className="flex items-start gap-2">
              <div className="w-6 h-6 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0 mt-0.5 text-sky-400">
                <Sparkles className="w-3 h-3" />
              </div>
              <div className="flex-1 min-w-0 bg-slate-900 border border-slate-800 rounded-2xl rounded-tl-sm p-2.5 sm:p-3.5 space-y-2.5">
                <div
                  style={{ fontSize: `${chatFontSize}px` }}
                  className="text-slate-100 leading-relaxed whitespace-pre-wrap break-words"
                >
                  {m.text}
                </div>

                {m.candidateTables && m.candidateTables.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {m.candidateTables.map((tbl) => (
                      <button
                        key={tbl}
                        disabled={!canChat || busy}
                        onClick={() => handleSend(`Sí, usa la tabla ${tbl}`)}
                        style={{ fontSize: `${Math.max(12, chatFontSize - 1)}px` }}
                        className="px-2 py-1 rounded-md bg-sky-600/20 border border-sky-500/40 hover:bg-sky-600/35 disabled:opacity-40 text-sky-200 font-mono cursor-pointer disabled:cursor-not-allowed"
                      >
                        ✓ {tbl}
                      </button>
                    ))}
                  </div>
                )}

                {m.sql && activeSession && (
                  <SqlCodeCard
                    connectionId={activeSession.connectionId}
                    title={m.sqlTitle || 'Consulta SQL'}
                    sql={m.sql}
                    database={schema?.database || ''}
                    fontSize={chatFontSize}
                    isFavorite={settings.favorites.some((f) => f.sql.trim() === m.sql?.trim())}
                    initialExplanation={m.explanation}
                    onOpenKeyword={onOpenKeyword}
                    onToggleFavorite={onToggleFavorite}
                    onFixWithAi={hasApiKey ? handleFixWithAi : undefined}
                  />
                )}
              </div>
            </div>
          )
        )}

        {busy && (
          <div
            style={{ fontSize: `${chatFontSize}px` }}
            className="flex items-center gap-2 text-slate-400 px-2"
          >
            <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
            Consultando...
          </div>
        )}
        <div ref={endRef} />
      </div>

      {voiceNote && (
        <div className="mx-2.5 mb-1 px-2.5 py-1 rounded bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs">
          {voiceNote}
        </div>
      )}

      {/* Clean Plain-Text Input Footer (Locked cleanly until session + API Key are ready) */}
      <div className="p-2 border-t border-slate-800 bg-slate-900 shrink-0">
        <div
          className={`flex items-center gap-1.5 bg-slate-950 border rounded-lg px-2.5 py-1.5 transition-colors ${
            canChat
              ? 'border-slate-700 focus-within:border-sky-500'
              : 'border-slate-800 opacity-75'
          }`}
        >
          {!canChat && <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />}
          <input
            type="text"
            value={input}
            disabled={!canChat || busy}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSend();
            }}
            style={{ fontSize: `${chatFontSize}px` }}
            placeholder={inputPlaceholder}
            className="flex-1 bg-transparent text-slate-100 placeholder-slate-500 focus:outline-none min-w-0 disabled:cursor-not-allowed"
          />
          {!hasApiKey ? (
            <button
              onClick={onOpenAiSettings}
              className="px-2.5 py-1 rounded-md bg-amber-500/20 border border-amber-500/40 hover:bg-amber-500/30 text-amber-200 text-xs font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <KeyRound className="w-3 h-3" />
              Configurar IA
            </button>
          ) : (
            <>
              <button
                onClick={toggleVoice}
                disabled={!canChat || busy}
                title={listening ? 'Detener dictado' : 'Dictar por voz'}
                className={`p-1 rounded-md shrink-0 disabled:opacity-40 disabled:cursor-not-allowed ${
                  listening
                    ? 'bg-rose-600 text-white animate-pulse cursor-pointer'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-sky-400 cursor-pointer'
                }`}
              >
                {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              </button>
              <button
                onClick={() => handleSend()}
                disabled={!canChat || busy || !input.trim()}
                className="px-2.5 py-1 rounded-md bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-xs font-medium inline-flex items-center cursor-pointer disabled:cursor-not-allowed shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
