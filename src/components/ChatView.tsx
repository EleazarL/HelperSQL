import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronRight,
  Columns3,
  Database,
  Eye,
  KeyRound,
  Link2,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  Slash,
  Sparkles,
  Table2,
  Terminal,
  Trash2
} from 'lucide-react';
import {
  checkReadOnlySqlLexical,
  splitReadOnlySqlStatements
} from '../../electron/services/sqlLexicalCheck';
import {
  AppSettings,
  ChatMessage,
  ChatSession,
  ChatTurn,
  DatabaseSchema
} from '../types';
import {
  buildSelectPreviewSql,
  formatTableRef,
  getScopedTables
} from '../utils/sqlIntelliSense';
import {
  isDirectSqlStatement,
  runLocalSlashCommand
} from '../utils/sqlLocalCommands';
import { BrandMark } from './BrandMark';
import { NewSessionModalTab } from './NewChatModal';
import { SqlCodeCard } from './SqlCodeCard';
import { SqlConsoleInput } from './SqlConsoleInput';

const MAX_AI_MEMORY_TURNS = 8;
const WARN_AI_MEMORY_TURNS = 6;

interface ChatViewProps {
  settings: AppSettings;
  activeSession: ChatSession | null;
  schema: DatabaseSchema | null;
  reloadingSchema?: boolean;
  onReloadSchema: () => Promise<void>;
  onResetContext: () => void;
  onClearChat: () => void;
  onOpenNewSession: (tab?: NewSessionModalTab) => void;
  onOpenAiSettings: () => void;
  onToggleChatAi: (enabled: boolean) => void;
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
  reloadingSchema = false,
  onReloadSchema,
  onResetContext,
  onClearChat,
  onOpenNewSession,
  onOpenAiSettings,
  onToggleChatAi,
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
  const [recentTables, setRecentTables] = useState<string[]>([]);
  const [commandHistory, setCommandHistory] = useState<string[]>([]);
  const endRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const liveAutoExecIdsRef = useRef<Set<string>>(new Set());

  const hasApiKey = Boolean(
    settings.ai.apiKey?.trim() &&
      (settings.ai.provider === 'azure'
        ? settings.ai.azureDeployment?.trim() || settings.ai.model?.trim()
        : settings.ai.model?.trim())
  );
  const aiEnabled = hasApiKey && settings.chatAiEnabled !== false;
  const activeMode: 'local' | 'ai' = aiEnabled ? 'ai' : 'local';
  const canUseConsole = Boolean(activeSession && schema);

  const messages = activeSession?.messages || [];
  const aiHistory = activeSession?.aiHistory || [];
  const aiTurnCount = Math.floor(aiHistory.length / 2);
  const isMemoryHigh = aiTurnCount >= WARN_AI_MEMORY_TURNS;
  const scopedTables = useMemo(
    () => getScopedTables(schema, activeSession?.schemaFilter),
    [schema, activeSession?.schemaFilter]
  );
  const scopedTableSet = useMemo(
    () => new Set(scopedTables.map((t) => t.fullName)),
    [scopedTables]
  );
  const scopedFkCount = useMemo(
    () =>
      schema
        ? schema.foreignKeys.filter(
            (fk) => scopedTableSet.has(fk.fromFullName) && scopedTableSet.has(fk.toFullName)
          ).length
        : 0,
    [schema, scopedTableSet]
  );

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, busy, activeSession?.id]);

  useEffect(() => {
    if (pendingPrompt) {
      const prompt = pendingPrompt;
      onConsumePendingPrompt?.();
      if (canUseConsole) {
        setInput(prompt);
      }
    }
  }, [pendingPrompt, canUseConsole]);

  const rememberUsedTables = (sqlText: string) => {
    if (!scopedTables.length) return;
    const lower = sqlText.toLowerCase();
    const matched = scopedTables
      .filter((t) => lower.includes(t.name.toLowerCase()))
      .map((t) => t.fullName);
    if (matched.length > 0) {
      setRecentTables((prev) => {
        const merged = [...matched, ...prev.filter((x) => !matched.includes(x))];
        return merged.slice(0, 12);
      });
    }
  };

  const pushMsg = (msg: Omit<ChatMessage, 'id'>, autoRunNow = false) => {
    if (!activeSession) return;
    const id = `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    if (autoRunNow) {
      liveAutoExecIdsRef.current.add(id);
    }
    const item: ChatMessage = { ...msg, id };
    onUpdateActiveSession((session) => ({
      ...session,
      messages: [...session.messages, item]
    }));
  };

  const handleSend = async (rawText?: string) => {
    const text = (rawText ?? input).trim();
    if (!text || busy || !activeSession || !schema) return;
    setInput('');
    setCommandHistory((prev) =>
      prev[prev.length - 1] === text ? prev : [...prev.slice(-30), text]
    );

    // 1. Local "/" Slash Commands (instant, works in BOTH modes)
    if (text.startsWith('/')) {
      const outcome = await runLocalSlashCommand(text, schema, {
        schemaFilter: activeSession.schemaFilter,
        findRelations: (a, b) => window.helperSql.findRelations(activeSession.connectionId, a, b)
      });
      if (outcome.clearChat) {
        onClearChat();
        return;
      }
      if (outcome.resetContext) {
        pushMsg({ role: 'user', mode: 'command', text });
        onResetContext();
        return;
      }
      if (outcome.reloadSchema) {
        pushMsg({ role: 'user', mode: 'command', text });
        await onReloadSchema();
        pushMsg({
          role: 'assistant',
          mode: 'command',
          text: `Esquema SQL actualizado en vivo para ${schema.database}.`
        });
        return;
      }
      if (outcome.handled && outcome.reply) {
        pushMsg({ role: 'user', mode: 'command', text });
        if (outcome.reply.sql) rememberUsedTables(outcome.reply.sql);
        pushMsg(outcome.reply, Boolean(outcome.reply.autoExecute));
        return;
      }
    }

    // 2. Direct SQL execution (ALWAYS in SQL Local mode, or when user writes SELECT/WITH directly in AI mode)
    const directSql = isDirectSqlStatement(text);
    const lexicalCheck = checkReadOnlySqlLexical(text);
    const splitDirectSelects = directSql && !lexicalCheck.allowed ? splitReadOnlySqlStatements(text) : [];

    if (activeMode === 'local' || directSql) {
      pushMsg({ role: 'user', mode: 'local', text });

      if (directSql && (lexicalCheck.allowed || splitDirectSelects.length > 1)) {
        rememberUsedTables(text);
        const isMulti = splitDirectSelects.length > 1;
        pushMsg(
          {
            role: 'assistant',
            mode: 'local',
            text: isMulti
              ? `Se detectaron ${splitDirectSelects.length} consultas SELECT en ${schema.database}. Cada una quedó lista para ejecutarse por separado:`
              : `Ejecutando consulta local en ${schema.database} (Solo lectura):`,
            sql: text,
            sqlTitle: 'Consulta SQL Local',
            autoExecute: !isMulti
          },
          !isMulti
        );
        return;
      }

      if (!lexicalCheck.allowed) {
        pushMsg({
          role: 'assistant',
          mode: 'local',
          text:
            `Bloqueado por Modo Solo Lectura: ${lexicalCheck.reason || 'Solo se permiten consultas SELECT / WITH.'}\n\n` +
            `En la consola local de HelperSQL solo puedes ejecutar consultas de lectura (sin INSERT, UPDATE, DELETE ni edición de registros).`
        });
        return;
      }

      // In local mode and user typed plain text (not /command and not SQL)
      pushMsg({
        role: 'assistant',
        mode: 'local',
        text:
          `Estás en Modo SQL Local.\n` +
          `• Escribe una consulta SELECT (usa Tab para autocompletar tablas, columnas y JOINs).\n` +
          `• O usa comandos rápidos como /tablas, /buscar <texto>, /ver <tabla>, /top <tabla>, /recargar o /join <tablaA> <tablaB>.\n` +
          `• Si deseas preguntar en lenguaje natural, activa el botón «IA» en la barra superior.`
      });
      return;
    }

    // 3. Cloud AI Mode (only when user has API Key AND AI switch is ON)
    pushMsg({ role: 'user', mode: 'ai', text });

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
        ...aiHistory.slice(-14),
        { role: 'user', content: text },
        { role: 'assistant', content: reply.sql ? `${reply.message}\n${reply.sql}` : reply.message }
      ];
      const aiMsg: ChatMessage = {
        id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'assistant',
        mode: 'ai',
        text: reply.message,
        sql: reply.sql,
        sqlTitle: reply.title || 'Consulta SQL',
        explanation: reply.explanation,
        schemaVerified: reply.schemaVerified,
        unverifiedRefs: reply.unverifiedRefs,
        semanticWarnings: reply.semanticWarnings,
        assumptions: reply.assumptions,
        candidateTables: reply.needsClarification ? reply.candidateTables : undefined
      };
      if (reply.sql) rememberUsedTables(reply.sql);
      onUpdateActiveSession((session) => ({
        ...session,
        messages: [...session.messages, aiMsg],
        aiHistory: nextHistory
      }));
    } catch (err) {
      pushMsg({
        role: 'assistant',
        mode: 'ai',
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
        mode: 'ai',
        text: fixed.message,
        sql: fixed.sql,
        sqlTitle: fixed.title || 'Consulta corregida',
        explanation: fixed.explanation,
        schemaVerified: fixed.schemaVerified,
        unverifiedRefs: fixed.unverifiedRefs,
        semanticWarnings: fixed.semanticWarnings,
        assumptions: fixed.assumptions
      });
    } catch (err) {
      pushMsg({
        role: 'assistant',
        mode: 'ai',
        text: `No se pudo corregir con IA: ${err instanceof Error ? err.message : String(err)}`
      });
    } finally {
      setBusy(false);
    }
  };

  const toggleVoice = () => {
    if (!canUseConsole || activeMode !== 'ai') return;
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
  const firstTableObj = scopedTables[0];
  const secondTableObj = scopedTables[1];
  const firstTableRef = firstTableObj && schema ? formatTableRef(firstTableObj, schema.engine) : 'tabla';
  const secondTableRef = secondTableObj && schema ? formatTableRef(secondTableObj, schema.engine) : 'otra_tabla';

  const naturalSuggestions = [
    `Muéstrame los primeros 20 registros de ${firstTableObj?.name || 'Clientes'}`,
    `¿Cuántos registros tiene cada tabla de esta base de datos?`,
    `Haz un resumen relacionando ${firstTableObj?.name || 'Clientes'} con ${secondTableObj?.name || 'Pedidos'}`
  ];

  const localQuickCommands = schema
    ? [
        { label: '/tablas', detail: 'Listar todas las tablas', value: '/tablas', runNow: true },
        ...(firstTableObj
          ? [
              {
                label: `/top ${firstTableObj.name} 20`,
                detail: 'Vista previa en vivo',
                value: `/top ${firstTableRef} 20`,
                runNow: true
              },
              {
                label: `/ver ${firstTableObj.name}`,
                detail: 'Columnas, PK y FKs',
                value: `/ver ${firstTableRef}`,
                runNow: true
              },
              {
                label: `SELECT * FROM ${firstTableRef}`,
                detail: 'Cargar en consola con IntelliSense',
                value: buildSelectPreviewSql(firstTableObj, schema.engine, 50),
                runNow: false
              }
            ]
          : []),
        ...(firstTableObj && secondTableObj
          ? [
              {
                label: `/join ${firstTableObj.name} ${secondTableObj.name}`,
                detail: 'Calcular JOIN por FK',
                value: `/join ${firstTableRef} ${secondTableRef}`,
                runNow: true
              }
            ]
          : [])
      ]
    : [];

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-canvas">
      {/* Compact Session Telemetry, Quick Controls & SQL Local / IA Mode Switch */}
      <div className="px-3 py-1.5 border-b border-line-subtle bg-rail/70 flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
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

          {activeSession && (
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                disabled={reloadingSchema || busy}
                onClick={() => onReloadSchema()}
                title="Recargar esquema SQL en vivo desde la base de datos (/recargar)"
                className="px-2 py-0.5 rounded bg-elevated hover:bg-hover disabled:opacity-50 border border-line-subtle text-ink-secondary hover:text-ink-primary font-mono text-[10px] inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <RefreshCw className={`w-3 h-3 text-jade-400 ${reloadingSchema ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Esquema</span>
              </button>

              {activeMode === 'ai' && (
                <button
                  type="button"
                  disabled={busy || aiTurnCount === 0}
                  onClick={onResetContext}
                  title="Reiniciar memoria de la IA conservando los mensajes y resultados visibles (/contexto)"
                  className={`px-2 py-0.5 rounded border font-mono text-[10px] inline-flex items-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors ${
                    isMemoryHigh
                      ? 'bg-copper-500/20 hover:bg-copper-500/30 border-copper-500/55 text-copper-200 font-semibold'
                      : 'bg-elevated hover:bg-hover border-line-subtle text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  <RotateCcw className="w-3 h-3 text-copper-400" />
                  <span className="hidden md:inline">Memoria</span>
                  <span className="tabular-nums">
                    {Math.min(aiTurnCount, MAX_AI_MEMORY_TURNS)}/{MAX_AI_MEMORY_TURNS}
                  </span>
                </button>
              )}

              <button
                type="button"
                disabled={busy || (messages.length === 0 && aiHistory.length === 0)}
                onClick={onClearChat}
                title="Limpiar conversación visible y reiniciar memoria de la IA (/limpiar)"
                className="px-2 py-0.5 rounded bg-elevated hover:bg-hover disabled:opacity-45 disabled:cursor-not-allowed border border-line-subtle text-ink-secondary hover:text-rose-300 font-mono text-[10px] inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Trash2 className="w-3 h-3" />
                <span className="hidden sm:inline">Limpiar</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Interactive SQL Local <-> AI Toggle Switch */}
          <div
            role="group"
            aria-label="Modo de consola"
            className="inline-flex items-center rounded-md bg-code border border-line-subtle p-0.5"
          >
            <button
              type="button"
              onClick={() => onToggleChatAi(false)}
              title="Modo Consola SQL Local: SELECT, autocompletado y comandos /"
              className={`px-2 py-0.5 rounded text-[10px] font-mono inline-flex items-center gap-1 cursor-pointer transition-colors ${
                activeMode === 'local'
                  ? 'bg-jade-500/20 text-jade-300 border border-jade-500/45 font-semibold'
                  : 'text-ink-muted hover:text-ink-primary border border-transparent'
              }`}
            >
              <Terminal className="w-3 h-3" />
              SQL Local
            </button>
            <button
              type="button"
              onClick={() => {
                if (!hasApiKey) {
                  onOpenAiSettings();
                } else {
                  onToggleChatAi(true);
                }
              }}
              title={
                hasApiKey
                  ? 'Activar Asistente IA en lenguaje natural'
                  : 'Configura tu API Key para activar el Asistente IA'
              }
              className={`px-2 py-0.5 rounded text-[10px] font-mono inline-flex items-center gap-1 cursor-pointer transition-colors ${
                activeMode === 'ai'
                  ? 'bg-copper-500/20 text-copper-300 border border-copper-500/45 font-semibold'
                  : 'text-ink-muted hover:text-ink-primary border border-transparent'
              }`}
            >
              {hasApiKey ? <Sparkles className="w-3 h-3" /> : <KeyRound className="w-3 h-3" />}
              <span>{hasApiKey ? 'IA' : 'Config. IA'}</span>
            </button>
          </div>

          {schema && (
            <span className="hidden sm:inline-block text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-elevated border border-line-subtle text-ink-secondary">
              {schema.engine === 'postgres'
                ? 'PostgreSQL'
                : schema.engine === 'mysql'
                ? 'MySQL'
                : 'SQL Server'}
            </span>
          )}
        </div>
      </div>

      {/* Workbench Query & Command Feed */}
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
              <strong className="text-ink-primary">MySQL / MariaDB</strong>. Funciona 100% en{' '}
              <span className="text-jade-400 font-mono">MODO SQL LOCAL</span> (sin necesidad de API Key) y siempre en{' '}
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

        {/* Ready Empty Session Panel — Tailored to SQL Local OR AI Mode */}
        {activeSession && messages.length === 0 && (
          <div className="p-4 rounded-lg bg-panel border border-line-subtle space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {activeMode === 'local' ? (
                  <Terminal className="w-4 h-4 text-jade-400 shrink-0" />
                ) : (
                  <BrandMark className="w-4 h-4 shrink-0" />
                )}
                <span
                  className="font-semibold text-ink-primary truncate font-mono"
                  style={{ fontSize: `${Math.min(18, chatFontSize)}px` }}
                >
                  {activeSession.title}
                  {activeSession.schemaFilter ? ` · [${activeSession.schemaFilter}]` : ''}
                </span>
              </div>
              <span
                className={`px-2 py-0.5 rounded font-mono text-[10px] uppercase tracking-wider border ${
                  activeMode === 'local'
                    ? 'bg-jade-500/10 border-jade-500/35 text-jade-300'
                    : 'bg-copper-500/15 border-copper-500/40 text-copper-300'
                }`}
              >
                {activeMode === 'local' ? 'Consola SQL Local' : 'Asistente IA + SQL'}
              </span>
            </div>

            {activeMode === 'local' ? (
              <>
                <p
                  className="text-ink-secondary leading-relaxed"
                  style={{ fontSize: `${chatFontSize}px` }}
                >
                  Escribe consultas <span className="font-mono text-jade-400">SELECT</span> directamente con{' '}
                  <strong className="text-ink-primary">autocompletado predictivo</strong> sobre tus tablas, columnas y
                  llaves foráneas (presiona <kbd className="kbd-key">Tab</kbd> para completar,{' '}
                  <kbd className="kbd-key">Enter</kbd> para salto de línea y{' '}
                  <kbd className="kbd-key">Ctrl+Enter</kbd> para ejecutar). También puedes usar comandos rápidos con{' '}
                  <span className="font-mono text-copper-300">/</span>.
                </p>

                {schema && localQuickCommands.length > 0 && (
                  <div className="space-y-1.5 pt-0.5">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-ink-muted">
                      Comandos rápidos y consultas sobre tu esquema
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {localQuickCommands.map((cmd) => (
                        <button
                          key={cmd.label}
                          onClick={() => (cmd.runNow ? handleSend(cmd.value) : setInput(cmd.value))}
                          className="group text-left px-3 py-2 rounded-md bg-code border border-line-subtle hover:border-jade-500/60 hover:bg-elevated/80 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {cmd.value.startsWith('/') ? (
                              <Slash className="w-3.5 h-3.5 text-copper-400 shrink-0" />
                            ) : (
                              <Play className="w-3 h-3 text-jade-400 shrink-0" />
                            )}
                            <span className="font-mono text-xs text-ink-primary truncate">
                              {cmd.label}
                            </span>
                          </div>
                          <span className="text-[10px] text-ink-muted shrink-0 hidden sm:inline">
                            {cmd.detail}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {!hasApiKey && (
                  <div className="pt-2 border-t border-line-subtle flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-secondary">
                    <span>
                      ¿Quieres además generar consultas preguntando en español natural?
                    </span>
                    <button
                      onClick={onOpenAiSettings}
                      className="px-2.5 py-1 rounded-md bg-elevated hover:bg-hover border border-copper-500/40 text-copper-300 font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <KeyRound className="w-3 h-3" />
                      Configurar API Key (opcional)
                    </button>
                  </div>
                )}
              </>
            ) : (
              <>
                <p
                  className="text-ink-secondary leading-relaxed"
                  style={{ fontSize: `${chatFontSize}px` }}
                >
                  Escribe tu pregunta en español, un <span className="font-mono text-jade-400">SELECT</span> directo o
                  un comando <span className="font-mono text-copper-300">/</span>. Puedes apagar la IA en cualquier
                  momento desde el botón <strong className="text-ink-primary">SQL Local</strong> arriba.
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
              </>
            )}
          </div>
        )}

        {/* Structured Workbench Entries */}
        {messages.map((m) =>
          m.role === 'user' ? (
            <div
              key={m.id}
              className={`rounded-lg bg-elevated/80 border border-line-subtle border-l-2 px-3.5 py-2.5 space-y-1 ${
                m.mode === 'local'
                  ? 'border-l-jade-500'
                  : m.mode === 'command'
                  ? 'border-l-sky-400'
                  : 'border-l-copper-500'
              }`}
            >
              <div
                className={`text-[10px] font-mono uppercase tracking-wider ${
                  m.mode === 'local'
                    ? 'text-jade-400'
                    : m.mode === 'command'
                    ? 'text-sky-400'
                    : 'text-copper-400'
                }`}
              >
                {m.mode === 'local'
                  ? 'SQL Local'
                  : m.mode === 'command'
                  ? 'Comando rápido'
                  : 'Consulta'}
              </div>
              <div
                style={{ fontSize: `${chatFontSize}px` }}
                className={`text-ink-primary font-medium leading-relaxed whitespace-pre-wrap break-words ${
                  m.mode === 'local' || m.mode === 'command' ? 'font-mono' : ''
                }`}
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
                {m.mode === 'local' ? (
                  <Terminal className="w-3.5 h-3.5 text-jade-400 shrink-0" />
                ) : m.mode === 'command' ? (
                  <Slash className="w-3.5 h-3.5 text-copper-400 shrink-0" />
                ) : (
                  <BrandMark className="w-4 h-4 shrink-0" />
                )}
                <span className="text-[10px] font-mono uppercase tracking-wider text-ink-muted">
                  {m.mode === 'local'
                    ? 'Consola SQL Local'
                    : m.mode === 'command'
                    ? 'Resultado de Comando'
                    : 'Análisis SQL'}
                </span>
              </div>

              <div
                style={{ fontSize: `${chatFontSize}px` }}
                className="text-ink-primary leading-relaxed whitespace-pre-wrap break-words"
              >
                {m.text}
              </div>

              {/* /tablas and /contar Interactive Table List */}
              {m.tableList && m.tableList.length > 0 && (
                <div className="rounded-md bg-code border border-line-subtle divide-y divide-line-subtle/60 overflow-hidden">
                  {m.tableList.map((tbl) => (
                    <div
                      key={tbl.fullName}
                      className="px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-hover/40 transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Table2 className="w-3.5 h-3.5 text-copper-400 shrink-0" />
                        <span className="font-mono text-ink-primary font-medium truncate">
                          {tbl.label}
                        </span>
                        <span className="text-[10px] font-mono text-ink-muted tabular-nums shrink-0">
                          {tbl.columns} cols · {tbl.rowCount.toLocaleString()} filas
                          {tbl.fks > 0 ? ` · ${tbl.fks} FKs` : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleSend(`/ver ${tbl.label}`)}
                          className="px-2 py-0.5 rounded bg-elevated hover:bg-hover border border-line-subtle text-ink-secondary hover:text-ink-primary font-mono text-[10px] inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Eye className="w-3 h-3" />
                          Ver
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSend(`/top ${tbl.label} 50`)}
                          className="px-2 py-0.5 rounded bg-jade-500/15 hover:bg-jade-500/25 border border-jade-500/40 text-jade-300 font-mono text-[10px] inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Play className="w-2.5 h-2.5 fill-current" />
                          SELECT
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* /ver <table> Inline Table Structure Card */}
              {m.schemaTable && (
                <div className="rounded-md bg-code border border-line-subtle overflow-hidden">
                  <div className="px-3 py-1.5 bg-rail/80 border-b border-line-subtle flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="inline-flex items-center gap-1.5 text-copper-300 font-semibold">
                      <Columns3 className="w-3.5 h-3.5" />
                      {m.schemaTable.fullName}
                    </span>
                    <span className="text-ink-muted tabular-nums">
                      {m.schemaTable.columns.length} columnas
                    </span>
                  </div>
                  <div className="max-h-56 overflow-y-auto divide-y divide-line-subtle/50 px-3 py-1">
                    {m.schemaTable.columns.map((c) => (
                      <div
                        key={c.name}
                        className="py-1 flex items-center justify-between gap-2 text-[11px] font-mono"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-ink-primary truncate">{c.name}</span>
                          {c.isPrimaryKey && (
                            <span className="px-1 py-px rounded bg-copper-500/15 border border-copper-500/40 text-copper-300 text-[9px] font-semibold">
                              PK
                            </span>
                          )}
                          {c.isForeignKey && (
                            <span
                              title={c.fkTarget || 'Llave foránea'}
                              className="px-1 py-px rounded bg-jade-500/15 border border-jade-500/40 text-jade-300 text-[9px] font-semibold"
                            >
                              FK
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0 text-[10px]">
                          {c.fkTarget && (
                            <span className="hidden sm:inline text-jade-400/80 truncate max-w-[160px]">
                              → {c.fkTarget}
                            </span>
                          )}
                          <span className="text-ink-muted uppercase">{c.dataType}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* /buscar & /funciones Results */}
              {m.searchHits && m.searchHits.length > 0 && (
                <div className="rounded-md bg-code border border-line-subtle divide-y divide-line-subtle/50 overflow-hidden">
                  {m.searchHits.map((hit, idx) => (
                    <div
                      key={`${hit.kind}-${hit.location}-${idx}`}
                      className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] font-mono"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Search className="w-3 h-3 text-copper-400 shrink-0" />
                        <span className="px-1.5 py-px rounded bg-elevated border border-line-subtle text-[9px] uppercase text-copper-300 shrink-0">
                          {hit.kind}
                        </span>
                        <span className="text-ink-primary truncate">{hit.location}</span>
                      </div>
                      <span className="text-ink-muted text-[10px] truncate max-w-[40%] shrink-0">
                        {hit.info}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* /join FK Path Pill */}
              {m.relationChain && m.relationChain.length > 0 && (
                <div className="px-2.5 py-1.5 rounded-md bg-jade-500/10 border border-jade-500/35 text-jade-300 font-mono text-[11px] flex items-center gap-1.5 flex-wrap">
                  <Link2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{m.relationChain.join(' → ')}</span>
                </div>
              )}

              {m.candidateTables && m.candidateTables.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {m.candidateTables.map((tbl) => (
                    <button
                      key={tbl}
                      disabled={!canUseConsole || busy}
                      onClick={() =>
                        handleSend(
                          activeMode === 'ai' ? `Sí, usa la tabla ${tbl}` : `/top ${tbl} 50`
                        )
                      }
                      style={{ fontSize: `${Math.max(12, chatFontSize - 1)}px` }}
                      className="px-2 py-1 rounded bg-code border border-copper-500/45 hover:bg-copper-500/15 hover:border-copper-400 disabled:opacity-40 text-copper-300 font-mono cursor-pointer disabled:cursor-not-allowed transition-colors"
                    >
                      ✓ {tbl}
                    </button>
                  ))}
                </div>
              )}

              {m.sql && activeSession && (() => {
                const splitStmts = splitReadOnlySqlStatements(m.sql);
                if (splitStmts.length > 1) {
                  return (
                    <div className="space-y-2.5">
                      {splitStmts.map((stmt, idx) => (
                        <SqlCodeCard
                          key={`${m.id}-stmt-${idx}`}
                          connectionId={activeSession.connectionId}
                          title={`${m.sqlTitle || 'Consulta SQL'} (${idx + 1}/${splitStmts.length})`}
                          sql={stmt}
                          database={schema?.database || ''}
                          schema={schema}
                          sourceMode={m.mode}
                          aiActive={activeMode === 'ai'}
                          fontSize={chatFontSize}
                          isFavorite={settings.favorites.some((f) => f.sql.trim() === stmt.trim())}
                          initialExplanation={idx === 0 ? m.explanation : undefined}
                          autoExecute={false}
                          hasApiKey={hasApiKey}
                          onOpenKeyword={onOpenKeyword}
                          onToggleFavorite={onToggleFavorite}
                          onLoadInConsole={(loadedSql) => setInput(loadedSql)}
                          onFixWithAi={hasApiKey ? handleFixWithAi : undefined}
                        />
                      ))}
                    </div>
                  );
                }
                return (
                  <SqlCodeCard
                    connectionId={activeSession.connectionId}
                    title={m.sqlTitle || 'Consulta SQL'}
                    sql={m.sql}
                    database={schema?.database || ''}
                    schema={schema}
                    schemaVerified={m.schemaVerified}
                    unverifiedRefs={m.unverifiedRefs}
                    semanticWarnings={m.semanticWarnings}
                    assumptions={m.assumptions}
                    sourceMode={m.mode}
                    aiActive={activeMode === 'ai'}
                    fontSize={chatFontSize}
                    isFavorite={settings.favorites.some((f) => f.sql.trim() === m.sql?.trim())}
                    initialExplanation={m.explanation}
                    autoExecute={liveAutoExecIdsRef.current.has(m.id)}
                    hasApiKey={hasApiKey}
                    onOpenKeyword={onOpenKeyword}
                    onToggleFavorite={onToggleFavorite}
                    onLoadInConsole={(loadedSql) => setInput(loadedSql)}
                    onFixWithAi={hasApiKey ? handleFixWithAi : undefined}
                  />
                );
              })()}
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

      {activeSession && activeMode === 'ai' && isMemoryHigh && (
        <div className="mx-3 mb-1.5 px-3 py-1.5 rounded-md bg-copper-500/12 border border-copper-500/40 text-copper-200 text-[11px] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <RotateCcw className="w-3.5 h-3.5 text-copper-400 shrink-0" />
            <span className="leading-snug">
              La conversación ya lleva <strong className="font-mono">{aiTurnCount}</strong> turnos en memoria. Reinicia la memoria de la IA para mantener respuestas rápidas y precisas.
            </span>
          </div>
          <button
            type="button"
            onClick={onResetContext}
            className="px-2.5 py-1 rounded bg-copper-500/20 hover:bg-copper-500/30 border border-copper-500/50 text-copper-200 font-mono text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            Reiniciar memoria
          </button>
        </div>
      )}

      {/* VS Code-Style SQL & Command Input */}
      <SqlConsoleInput
        value={input}
        onChange={setInput}
        onSubmit={handleSend}
        schema={schema}
        schemaFilter={activeSession?.schemaFilter}
        recentTables={recentTables}
        commandHistory={commandHistory}
        mode={activeMode}
        disabled={!canUseConsole}
        busy={busy}
        fontSize={chatFontSize}
        listening={listening}
        onToggleVoice={toggleVoice}
      />
    </div>
  );
};
