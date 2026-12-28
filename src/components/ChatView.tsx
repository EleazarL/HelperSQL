import React, { useEffect, useRef, useState } from 'react';
import {
  Database,
  Loader2,
  Mic,
  MicOff,
  Send,
  Settings,
  Sparkles
} from 'lucide-react';
import {
  AppSettings,
  AppView,
  ChatTurn,
  DatabaseSchema,
  DbaPlugin,
  SkillLevel,
  TableMeta
} from '../types';
import { SqlCodeCard } from './SqlCodeCard';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  sql?: string;
  sqlTitle?: string;
  explanation?: string[];
  candidateTables?: string[];
  schemaTable?: TableMeta;
  relationChain?: string[];
  searchHits?: Array<{ kind: string; location: string; info: string }>;
  openViewAction?: { label: string; view: AppView; dbaTab?: DbaPlugin };
}

interface ChatViewProps {
  settings: AppSettings;
  schema: DatabaseSchema | null;
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  aiHistory: ChatTurn[];
  setAiHistory: React.Dispatch<React.SetStateAction<ChatTurn[]>>;
  onOpenKeyword: (kw: string) => void;
  onToggleFavorite: (title: string, sql: string) => void;
  onChangeSkillLevel: (level: SkillLevel) => void;
  onOpenSettings: () => void;
  onSwitchView: (view: AppView, dbaTab?: DbaPlugin) => void;
  onResetChat: () => void;
  pendingCommand?: string | null;
  onConsumePendingCommand?: () => void;
}

const SLASH_COMMANDS = [
  { cmd: '/esquema', hint: 'Tabla', desc: 'Ver columnas, tipos, PK, FK e índices de una tabla' },
  { cmd: '/relaciones', hint: 'TablaA TablaB', desc: 'Ver si dos tablas se relacionan y el JOIN exacto' },
  { cmd: '/diagrama', hint: '', desc: 'Abrir diagrama ER interactivo de tu base de datos' },
  { cmd: '/buscar', hint: 'texto', desc: 'Buscar columnas, tablas o SPs por nombre en toda la BD' },
  { cmd: '/sp', hint: 'dbo.NombreSP', desc: 'Leer y explicar un procedimiento almacenado o vista' },
  { cmd: '/salud', hint: '', desc: 'Sesiones activas, bloqueos y esperas en SQL Server' },
  { cmd: '/indices', hint: '', desc: 'Fragmentación de índices (REORGANIZE / REBUILD)' },
  { cmd: '/jobs', hint: '', desc: 'Estado de los SQL Server Agent Jobs' },
  { cmd: '/backups', hint: '', desc: 'Último respaldo FULL/DIFF/LOG por base de datos' },
  { cmd: '/espacio', hint: '', desc: 'Tablas más grandes en MB y número de filas' },
  { cmd: '/reset', hint: '', desc: 'Limpiar conversación' }
];

export const ChatView: React.FC<ChatViewProps> = ({
  settings,
  schema,
  messages,
  setMessages,
  aiHistory,
  setAiHistory,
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

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, busy]);

  useEffect(() => {
    if (pendingCommand) {
      const cmd = pendingCommand;
      onConsumePendingCommand?.();
      handleSend(cmd);
    }
  }, [pendingCommand]);

  const pushMsg = (msg: Omit<ChatMessage, 'id'>) => {
    setMessages((prev) => [
      ...prev,
      { ...msg, id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` }
    ]);
  };

  const handleSend = async (rawText?: string) => {
    const text = (rawText ?? input).trim();
    if (!text || busy) return;
    setInput('');
    setShowSlash(false);

    pushMsg({ role: 'user', text });
    const lower = text.toLowerCase();

    // Local & SQL Server slash plugins (work immediately without wasting AI tokens)
    if (lower === '/reset') {
      onResetChat();
      return;
    }

    if (lower.startsWith('/diagrama')) {
      pushMsg({
        role: 'assistant',
        text: schema
          ? `Diagrama ER listo con ${schema.tables.length} tabla(s) y ${schema.foreignKeys.length} llave(s) foránea(s) reales de ${schema.database}.`
          : 'Conéctate primero a tu SQL Server en Ajustes para generar el diagrama ER real.',
        openViewAction: schema ? { label: 'Abrir Diagrama ER interactivo', view: 'diagram' } : undefined
      });
      return;
    }

    const dbaMatch = lower.match(/^\/(salud|indices|jobs|backups|espacio)\b/);
    if (dbaMatch) {
      const plugin = dbaMatch[1] as DbaPlugin;
      pushMsg({
        role: 'assistant',
        text: `Abriendo el plugin real /${plugin} sobre tu instancia de SQL Server...`,
        openViewAction: { label: `Ver panel /${plugin}`, view: 'dba', dbaTab: plugin }
      });
      onSwitchView('dba', plugin);
      return;
    }

    if (lower.startsWith('/esquema')) {
      if (!schema) {
        pushMsg({ role: 'assistant', text: 'Primero conéctate a SQL Server en Ajustes.' });
        return;
      }
      const arg = text.slice(8).trim().toLowerCase();
      if (!arg) {
        pushMsg({
          role: 'assistant',
          text: `Indica el nombre de la tabla, por ejemplo: /esquema ${schema.tables[0]?.name || 'MiTabla'}.`,
          openViewAction: { label: 'Abrir explorador de esquema', view: 'schema' }
        });
        return;
      }
      const found =
        schema.tables.find((t) => t.fullName.toLowerCase() === arg) ||
        schema.tables.find((t) => t.name.toLowerCase() === arg) ||
        schema.tables.find((t) => t.fullName.toLowerCase().includes(arg));
      if (!found) {
        pushMsg({ role: 'assistant', text: `No encontré ninguna tabla que coincida con "${arg}" en ${schema.database}.` });
        return;
      }
      pushMsg({
        role: 'assistant',
        text: `Esquema real de ${found.fullName}:`,
        schemaTable: found
      });
      return;
    }

    if (lower.startsWith('/relaciones')) {
      if (!schema) {
        pushMsg({ role: 'assistant', text: 'Primero conéctate a SQL Server en Ajustes.' });
        return;
      }
      const args = text.slice(11).trim().split(/\s+/).filter(Boolean);
      if (args.length < 2) {
        pushMsg({
          role: 'assistant',
          text: 'Indica dos tablas separadas por espacio. Ejemplo: /relaciones Clientes Ventas',
          openViewAction: { label: 'Abrir buscador visual de relaciones', view: 'schema' }
        });
        return;
      }
      setBusy(true);
      try {
        const res = await window.sqlCopilot.findRelations(args[0], args[1]);
        if (!res.found) {
          pushMsg({
            role: 'assistant',
            text: `No encontré ninguna ruta de llaves foráneas entre "${args[0]}" y "${args[1]}" en ${schema.database}.`
          });
        } else if (res.same) {
          pushMsg({ role: 'assistant', text: `Ambas referencias apuntan a la misma tabla (${res.path[0]}).` });
        } else {
          pushMsg({
            role: 'assistant',
            text:
              res.edges.length === 1
                ? 'Sí, tienen una relación directa por llave foránea:'
                : `Sí, se relacionan en ${res.edges.length} saltos a través de llaves foráneas:`,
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
        pushMsg({ role: 'assistant', text: 'Primero conéctate a SQL Server en Ajustes.' });
        return;
      }
      const q = text.slice(7).trim().toLowerCase();
      if (!q) {
        pushMsg({ role: 'assistant', text: 'Escribe qué deseas buscar, por ejemplo: /buscar email' });
        return;
      }
      const hits: Array<{ kind: string; location: string; info: string }> = [];
      for (const t of schema.tables) {
        if (t.fullName.toLowerCase().includes(q) || (t.description || '').toLowerCase().includes(q)) {
          hits.push({ kind: 'Tabla', location: t.fullName, info: `${t.rowCount.toLocaleString()} filas` });
        }
        for (const c of t.columns) {
          if (c.name.toLowerCase().includes(q) || (c.description || '').toLowerCase().includes(q)) {
            hits.push({ kind: 'Columna', location: `${t.fullName}.${c.name}`, info: c.dataType });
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
            ? `Encontré ${hits.length} coincidencia(s) para "${q}" en ${schema.database}:`
            : `No encontré tablas, columnas ni rutinas que contengan "${q}".`,
        searchHits: hits.slice(0, 30)
      });
      return;
    }

    if (lower.startsWith('/sp')) {
      if (!schema) {
        pushMsg({ role: 'assistant', text: 'Primero conéctate a SQL Server en Ajustes.' });
        return;
      }
      const objName = text.slice(3).trim();
      if (!objName) {
        pushMsg({ role: 'assistant', text: 'Indica el procedimiento o vista, por ejemplo: /sp dbo.MiProcedimiento' });
        return;
      }
      setBusy(true);
      try {
        const def = await window.sqlCopilot.getObjectDefinition(objName);
        if (!def) {
          pushMsg({
            role: 'assistant',
            text: `No se encontró definición visible para "${objName}" (verifica el nombre o el permiso VIEW DEFINITION).`
          });
        } else {
          const explanation = await window.sqlCopilot.explainSql(def, settings.skillLevel, objName);
          pushMsg({ role: 'assistant', text: explanation });
        }
      } catch (err) {
        pushMsg({ role: 'assistant', text: `Error: ${err instanceof Error ? err.message : String(err)}` });
      } finally {
        setBusy(false);
      }
      return;
    }

    // Cloud AI Assistant
    if (!schema) {
      pushMsg({
        role: 'assistant',
        text: 'Aún no estás conectado a ninguna base de datos SQL Server. Abre Ajustes para agregar tu servidor y leer su esquema real.'
      });
      return;
    }
    if (!settings.ai.apiKey) {
      pushMsg({
        role: 'assistant',
        text: 'Falta tu API Key de IA en la nube (OpenAI, Azure OpenAI o Gemini). Configúrala en Ajustes para hacer preguntas en lenguaje natural.'
      });
      return;
    }

    setBusy(true);
    try {
      const reply = await window.sqlCopilot.askAi(aiHistory, text, settings.skillLevel);
      setAiHistory((prev) => [
        ...prev.slice(-10),
        { role: 'user', content: text },
        { role: 'assistant', content: reply.sql ? `${reply.message}\n${reply.sql}` : reply.message }
      ]);
      pushMsg({
        role: 'assistant',
        text: reply.message,
        sql: reply.sql,
        sqlTitle: reply.title || 'Consulta T-SQL',
        explanation: reply.explanation,
        candidateTables: reply.needsClarification ? reply.candidateTables : undefined
      });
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
    setBusy(true);
    try {
      const fixed = await window.sqlCopilot.fixSqlError(failedSql, sqlError);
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
      setTimeout(() => setVoiceNote(null), 3500);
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
        if (transcript) {
          setInput(transcript);
        }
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

  const needsSetup = !schema || !settings.ai.apiKey;

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-slate-950">
      {/* Sub-bar: Status + Skill Level */}
      <div className="px-3 py-1.5 border-b border-slate-800 bg-slate-900/60 flex items-center justify-between gap-2 text-xs shrink-0">
        <div className="text-slate-400 truncate">
          {schema ? (
            <span>
              Esquema real cargado: <strong className="text-slate-200">{schema.tables.length}</strong> tablas ·{' '}
              <strong className="text-slate-200">{schema.foreignKeys.length}</strong> FKs
            </span>
          ) : (
            <span>Sin base de datos conectada</span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-slate-400">Nivel ?:</span>
          <select
            value={settings.skillLevel}
            onChange={(e) => onChangeSkillLevel(e.target.value as SkillLevel)}
            className="bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-xs text-slate-200 focus:outline-none cursor-pointer"
          >
            <option value="principiante">Principiante</option>
            <option value="intermedio">Intermedio</option>
            <option value="experto">Experto</option>
          </select>
        </div>
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {needsSetup && messages.length === 0 && (
          <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3 text-xs">
            <div className="flex items-center gap-2 text-sky-400 font-semibold text-sm">
              <Database className="w-4 h-4" />
              Configura tu SQL Server y tu IA en la nube
            </div>
            <p className="text-slate-300 leading-relaxed">
              Esta es la aplicación real (sin datos simulados). Para comenzar, agrega tu instancia de SQL Server y tu
              API Key de OpenAI, Azure OpenAI o Google Gemini. Tus credenciales se cifran localmente con Windows DPAPI.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={onOpenSettings}
                className="px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
                Abrir Ajustes
              </button>
            </div>
          </div>
        )}

        {messages.length === 0 && !needsSetup && (
          <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2.5 text-xs">
            <div className="font-semibold text-slate-100 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-sky-400" />
              Listo en {schema?.database}
            </div>
            <p className="text-slate-400 leading-relaxed">
              Pide cualquier consulta en español normal o escribe <code className="text-sky-300">/</code> para usar
              los plugins de esquema, relaciones, diagrama ER y monitoreo de SQL Server.
            </p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {['/diagrama', '/salud', '/indices', '/backups', '/espacio'].map((cmd) => (
                <button
                  key={cmd}
                  onClick={() => handleSend(cmd)}
                  className="px-2.5 py-1 rounded-full bg-slate-950 border border-slate-700 hover:border-sky-500 text-slate-300 cursor-pointer"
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
              <div className="max-w-[85%] px-3 py-2 rounded-2xl rounded-tr-sm bg-sky-600 text-white text-xs leading-relaxed">
                {m.text}
              </div>
            </div>
          ) : (
            <div key={m.id} className="flex items-start gap-2">
              <div className="w-6 h-6 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0 mt-0.5 text-sky-400">
                <Sparkles className="w-3.5 h-3.5" />
              </div>
              <div className="flex-1 min-w-0 bg-slate-900 border border-slate-800 rounded-2xl rounded-tl-sm p-3 text-xs space-y-2.5">
                <div className="text-slate-100 leading-relaxed whitespace-pre-wrap">{m.text}</div>

                {/* Disambiguation Candidate Tables */}
                {m.candidateTables && m.candidateTables.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {m.candidateTables.map((tbl) => (
                      <button
                        key={tbl}
                        onClick={() => handleSend(`Sí, usa la tabla ${tbl}`)}
                        className="px-2.5 py-1 rounded-md bg-sky-600/20 border border-sky-500/40 hover:bg-sky-600/35 text-sky-200 font-mono cursor-pointer"
                      >
                        ✓ Sí, {tbl}
                      </button>
                    ))}
                  </div>
                )}

                {/* Relation Path Badges */}
                {m.relationChain && m.relationChain.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {m.relationChain.map((t, i) => (
                      <React.Fragment key={t}>
                        <span className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 font-mono text-sky-300">
                          {t}
                        </span>
                        {i < m.relationChain!.length - 1 && <span className="text-slate-500 font-bold">→</span>}
                      </React.Fragment>
                    ))}
                  </div>
                )}

                {/* Schema Table Card */}
                {m.schemaTable && (
                  <div className="rounded-lg border border-slate-800 bg-slate-950 overflow-hidden">
                    <div className="px-3 py-1.5 bg-slate-900 border-b border-slate-800 flex justify-between text-slate-300">
                      <span className="font-mono font-semibold">{m.schemaTable.fullName}</span>
                      <span className="text-slate-400">
                        {m.schemaTable.rowCount.toLocaleString()} filas · {m.schemaTable.sizeMB} MB
                      </span>
                    </div>
                    <div className="max-h-56 overflow-y-auto">
                      <table className="w-full text-xs border-collapse">
                        <tbody>
                          {m.schemaTable.columns.map((c) => (
                            <tr key={c.name} className="border-b border-slate-900">
                              <td className="px-2.5 py-1 font-mono text-slate-200">
                                {c.name}{' '}
                                {c.isPrimaryKey && (
                                  <span className="px-1 rounded bg-sky-500/20 text-sky-300">PK</span>
                                )}
                                {c.isForeignKey && (
                                  <span className="px-1 rounded bg-amber-500/20 text-amber-300">FK</span>
                                )}
                              </td>
                              <td className="px-2.5 py-1 font-mono text-slate-400">{c.dataType}</td>
                              <td className="px-2.5 py-1 text-slate-400">
                                {c.fkTarget ? `→ ${c.fkTarget}` : c.nullable ? 'NULL' : 'NOT NULL'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Search Hits */}
                {m.searchHits && m.searchHits.length > 0 && (
                  <div className="space-y-1 max-h-56 overflow-y-auto">
                    {m.searchHits.map((h, i) => (
                      <div
                        key={i}
                        className="px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 flex items-center justify-between gap-2"
                      >
                        <span className="font-mono text-slate-200 truncate">
                          <span className="text-sky-400 mr-1.5">[{h.kind}]</span>
                          {h.location}
                        </span>
                        <span className="text-slate-400 shrink-0">{h.info}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Interactive SQL Code Card */}
                {m.sql && (
                  <SqlCodeCard
                    title={m.sqlTitle || 'Consulta T-SQL'}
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
                    className="px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white font-medium cursor-pointer"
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
        <div className="mx-3 mb-1 bg-slate-900 border border-slate-700 rounded-lg shadow-2xl max-h-48 overflow-y-auto text-xs">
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
              className="w-full text-left px-3 py-2 hover:bg-slate-800 flex items-center justify-between gap-3 border-b border-slate-800/60 cursor-pointer"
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
        <div className="mx-3 mb-1 px-3 py-1.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs">
          {voiceNote}
        </div>
      )}

      {/* Input Footer */}
      <div className="p-2.5 border-t border-slate-800 bg-slate-900 shrink-0">
        <div className="flex items-center gap-2 bg-slate-950 border border-slate-700 focus-within:border-sky-500 rounded-lg px-2.5 py-1.5">
          <button
            onClick={() => setShowSlash((v) => !v)}
            title="Ver comandos de plugins (/)"
            className="px-1.5 py-0.5 rounded bg-slate-800 text-sky-400 font-mono font-bold text-xs hover:bg-slate-700 cursor-pointer"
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
            placeholder={
              listening
                ? 'Escuchando micrófono...'
                : 'Pregunta sobre tu SQL Server o escribe /esquema, /relaciones, /diagrama...'
            }
            className="flex-1 bg-transparent text-xs text-slate-100 placeholder-slate-500 focus:outline-none min-w-0"
          />
          <button
            onClick={toggleVoice}
            title={listening ? 'Detener dictado' : 'Dictar por voz'}
            className={`p-1.5 rounded-md cursor-pointer ${
              listening
                ? 'bg-rose-600 text-white animate-pulse'
                : 'text-slate-400 hover:bg-slate-800 hover:text-sky-400'
            }`}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
          <button
            onClick={() => handleSend()}
            disabled={busy || !input.trim()}
            className="px-3 py-1 rounded-md bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 px-0.5">
          <span>Plugins: /esquema · /relaciones · /diagrama · /buscar · /sp · /salud</span>
          <span>Solo se envían metadatos del esquema a la IA</span>
        </div>
      </div>
    </div>
  );
};
