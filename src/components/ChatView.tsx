import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronRight,
  Database,
  KeyRound,
  Loader2,
  Lock,
  Mic,
  MicOff,
  Send,
  Server
} from 'lucide-react';
import {
  AppSettings,
  ChatMessage,
  ChatSession,
  ChatTurn,
  DatabaseSchema
} from '../types';
import { BrandMark } from './BrandMark';
import { NewSessionModalTab } from './NewChatModal';
import { SqlCodeCard } from './SqlCodeCard';

interface ChatViewProps {
  settings: AppSettings;
  activeSession: ChatSession | null;
  schema: DatabaseSchema | null;
  onOpenNewSession: (tab?: NewSessionModalTab) => void;
  onOpenAiSettings: () => void;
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
    <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-canvas">
      {/* Compact Session Telemetry Strip */}
      <div className="px-3 py-1.5 border-b border-line-subtle bg-rail/70 flex items-center justify-between gap-2 text-[11px] shrink-0">
        <div className="text-ink-secondary truncate font-mono text-[11px] tabular-nums">
          {schema ? (
            <span>
              <strong className="text-ink-primary">{scopedTables.length}</strong> tablas
              {activeSession?.schemaFilter ? ` [${activeSession.schemaFilter}]` : ''} ·{' '}
              <strong className="text-ink-primary">{scopedFkCount}</strong> FKs
            </span>
          ) : (
            <span>Sin sesión activa</span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {!hasApiKey && (
            <button
              onClick={onOpenAiSettings}
              className="text-[10px] font-mono px-2 py-0.5 rounded bg-copper-500/15 border border-copper-500/40 text-copper-300 hover:bg-copper-500/25 inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <KeyRound className="w-2.5 h-2.5" />
              IA sin configurar
            </button>
          )}
          {schema && (
            <span className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-elevated border border-line-subtle text-ink-secondary">
              {schema.engine === 'postgres'
                ? 'PostgreSQL'
                : schema.engine === 'mysql'
                ? 'MySQL'
                : 'SQL Server'}
            </span>
          )}
        </div>
      </div>

      {/* Workbench Query Log Feed */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3">
        {!activeSession && (
          <div className="max-w-2xl mx-auto p-4 sm:p-5 rounded-lg bg-panel border border-line-subtle space-y-3.5 text-xs">
            <div className="flex items-center gap-2 text-ink-primary font-semibold text-sm">
              <Database className="w-4 h-4 text-copper-400 shrink-0" />
              Inicia una sesión de trabajo con tu base de datos
            </div>
            <p className="text-ink-secondary leading-relaxed">
              Conecta servidores remotos de <strong className="text-ink-primary">PostgreSQL / Supabase</strong>,{' '}
              <strong className="text-ink-primary">SQL Server</strong> o{' '}
              <strong className="text-ink-primary">MySQL / MariaDB</strong>. Todas las consultas se ejecutan en modo{' '}
              <span className="text-jade-400 font-mono">SOLO LECTURA</span>.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                onClick={() => onOpenNewSession('postgres')}
                className="px-3 py-2 rounded-md bg-copper-500 hover:bg-copper-400 text-canvas font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Server className="w-3.5 h-3.5" />
                PostgreSQL / Supabase
              </button>
              <button
                onClick={() => onOpenNewSession('sqlserver')}
                className="px-3 py-2 rounded-md bg-elevated hover:bg-hover border border-line-subtle text-ink-primary font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Server className="w-3.5 h-3.5 text-copper-400" />
                SQL Server
              </button>
              <button
                onClick={() => onOpenNewSession('mysql')}
                className="px-3 py-2 rounded-md bg-elevated hover:bg-hover border border-line-subtle text-ink-primary font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Server className="w-3.5 h-3.5 text-jade-400" />
                MySQL / MariaDB
              </button>
              {settings.connections.length > 0 && (
                <button
                  onClick={() => onOpenNewSession('saved')}
                  className="sm:col-span-3 px-3 py-2 rounded-md bg-code border border-line-subtle hover:border-copper-500/60 text-ink-secondary hover:text-ink-primary font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Bookmark className="w-3.5 h-3.5 text-copper-400" />
                  Abrir conexión guardada ({settings.connections.length})
                </button>
              )}
            </div>
          </div>
        )}

        {/* API Key Required Security Lock Card */}
        {activeSession && !hasApiKey && (
          <div className="max-w-2xl mx-auto p-4 rounded-lg bg-panel border border-line-strong border-l-2 border-l-copper-500 space-y-3">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-md bg-copper-500/15 border border-copper-500/40 text-copper-400 flex items-center justify-center shrink-0 mt-0.5">
                <KeyRound className="w-4 h-4" />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="font-semibold text-sm text-ink-primary">
                  Configura tu API Key de IA para habilitar la consola
                </div>
                <p className="text-xs text-ink-secondary leading-relaxed">
                  La consola permanecerá bloqueada hasta que agregues una API Key válida (OpenAI,
                  Google Gemini o Azure OpenAI). Mientras tanto ya puedes usar{' '}
                  <strong className="text-ink-primary">Esquema Real</strong>,{' '}
                  <strong className="text-ink-primary">Diagrama ER</strong> y el{' '}
                  <strong className="text-ink-primary">Recetario SQL</strong> sin necesidad de IA.
                </p>
              </div>
            </div>
            <button
              onClick={onOpenAiSettings}
              className="px-3.5 py-2 rounded-md bg-copper-500 hover:bg-copper-400 text-canvas text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Configurar IA en la nube
            </button>
          </div>
        )}

        {/* Ready Empty Session Panel */}
        {activeSession && hasApiKey && messages.length === 0 && (
          <div className="p-4 rounded-lg bg-panel border border-line-subtle space-y-3">
            <div className="flex items-center gap-2 min-w-0">
              <BrandMark className="w-4 h-4 shrink-0" />
              <span
                className="font-semibold text-ink-primary truncate font-mono"
                style={{ fontSize: `${Math.min(18, chatFontSize)}px` }}
              >
                {activeSession.title}
                {activeSession.schemaFilter ? ` · [${activeSession.schemaFilter}]` : ''}
              </span>
            </div>
            <p
              className="text-ink-secondary leading-relaxed"
              style={{ fontSize: `${chatFontSize}px` }}
            >
              Escribe tu consulta en español normal. HelperSQL analiza el esquema real de esta
              sesión y genera consultas <span className="font-mono text-jade-400">SELECT</span>{' '}
              verificadas en solo lectura.
            </p>
            {schema && (
              <div className="space-y-1.5 pt-1">
                <div className="text-[10px] font-mono uppercase tracking-wider text-ink-muted">
                  Consultas sugeridas sobre tu esquema
                </div>
                <div className="flex flex-col gap-1.5">
                  {naturalSuggestions.map((suggestion) => (
                    <button
                      key={suggestion}
                      onClick={() => setInput(suggestion)}
                      style={{ fontSize: `${chatFontSize}px` }}
                      className="group text-left px-3 py-2 rounded-md bg-code border border-line-subtle hover:border-copper-500/60 hover:bg-elevated/80 text-ink-secondary hover:text-ink-primary flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      <ChevronRight className="w-3.5 h-3.5 text-copper-500 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                      <span className="min-w-0 break-words">{suggestion}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Structured Workbench Entries (Replaces Chat Bubbles) */}
        {messages.map((m) =>
          m.role === 'user' ? (
            <div
              key={m.id}
              className="rounded-lg bg-elevated/80 border border-line-subtle border-l-2 border-l-copper-500 px-3.5 py-2.5 space-y-1"
            >
              <div className="text-[10px] font-mono uppercase tracking-wider text-copper-400">
                Consulta
              </div>
              <div
                style={{ fontSize: `${chatFontSize}px` }}
                className="text-ink-primary font-medium leading-relaxed break-words"
              >
                {m.text}
              </div>
            </div>
          ) : (
            <div
              key={m.id}
              className="rounded-lg bg-panel border border-line-subtle p-3 sm:p-3.5 space-y-3"
            >
              <div className="flex items-center gap-2 pb-1.5 border-b border-line-subtle/70">
                <BrandMark className="w-4 h-4 shrink-0" />
                <span className="text-[10px] font-mono uppercase tracking-wider text-ink-muted">
                  Análisis SQL
                </span>
              </div>

              <div
                style={{ fontSize: `${chatFontSize}px` }}
                className="text-ink-primary leading-relaxed whitespace-pre-wrap break-words"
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
                      className="px-2 py-1 rounded bg-code border border-copper-500/45 hover:bg-copper-500/15 hover:border-copper-400 disabled:opacity-40 text-copper-300 font-mono cursor-pointer disabled:cursor-not-allowed transition-colors"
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
          )
        )}

        {busy && (
          <div
            style={{ fontSize: `${chatFontSize}px` }}
            className="flex items-center gap-2 text-ink-secondary px-2 font-mono text-xs"
          >
            <Loader2 className="w-4 h-4 animate-spin text-copper-400" />
            Analizando esquema y generando consulta...
          </div>
        )}
        <div ref={endRef} />
      </div>

      {voiceNote && (
        <div className="mx-3 mb-1.5 px-2.5 py-1 rounded bg-copper-500/15 border border-copper-500/40 text-copper-300 text-xs">
          {voiceNote}
        </div>
      )}

      {/* IDE Command Input Bar */}
      <div className="p-2.5 border-t border-line-subtle bg-rail shrink-0">
        <div
          className={`flex items-center gap-2 bg-code border rounded-md px-2.5 py-1.5 transition-colors ${
            canChat
              ? 'border-line-strong focus-within:border-copper-500'
              : 'border-line-subtle opacity-75'
          }`}
        >
          {canChat ? (
            <ChevronRight className="w-4 h-4 text-copper-500 shrink-0" />
          ) : (
            <Lock className="w-3.5 h-3.5 text-ink-muted shrink-0" />
          )}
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
            className="flex-1 bg-transparent text-ink-primary placeholder-ink-muted focus:outline-none min-w-0 disabled:cursor-not-allowed"
          />
          {!hasApiKey ? (
            <button
              onClick={onOpenAiSettings}
              className="px-2.5 py-1 rounded-md bg-copper-500 hover:bg-copper-400 text-canvas text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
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
                className={`p-1.5 rounded-md shrink-0 disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${
                  listening
                    ? 'bg-rose-600 text-white animate-pulse cursor-pointer'
                    : 'text-ink-secondary hover:bg-hover hover:text-copper-400 cursor-pointer'
                }`}
              >
                {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              </button>
              <kbd className="kbd-key hidden sm:inline-flex shrink-0">Enter</kbd>
              <button
                onClick={() => handleSend()}
                disabled={!canChat || busy || !input.trim()}
                title="Enviar consulta"
                className="px-2.5 py-1.5 rounded-md bg-copper-500 hover:bg-copper-400 disabled:opacity-35 text-canvas text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed shrink-0 transition-colors"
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
