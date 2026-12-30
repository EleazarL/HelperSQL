import { ChatMessage, DatabaseSchema, RelationPathResult, TableMeta } from '../types';
import {
  buildCountSql,
  buildSelectPreviewSql,
  formatTableRef,
  getScopedTables,
  SLASH_COMMANDS
} from './sqlIntelliSense';

export interface LocalCommandOutcome {
  handled: boolean;
  clearChat?: boolean;
  resetContext?: boolean;
  reloadSchema?: boolean;
  reply?: Omit<ChatMessage, 'id'>;
}

export function isDirectSqlStatement(text: string): boolean {
  const cleaned = text
    .trim()
    .replace(/^(--[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*/g, '')
    .trim();
  return /^(?:SELECT|WITH|EXPLAIN|SHOW|DESCRIBE|DESC)\b/i.test(cleaned);
}

function findBestTable(tables: TableMeta[], rawQuery: string): TableMeta | null {
  const q = rawQuery.replace(/[`"\[\];]/g, '').trim().toLowerCase();
  if (!q) return null;
  return (
    tables.find((t) => t.fullName.toLowerCase() === q) ||
    tables.find((t) => t.name.toLowerCase() === q) ||
    tables.find((t) => t.name.toLowerCase().startsWith(q)) ||
    tables.find((t) => t.fullName.toLowerCase().includes(q)) ||
    null
  );
}

export async function runLocalSlashCommand(
  rawInput: string,
  schema: DatabaseSchema,
  options: {
    schemaFilter?: string;
    findRelations: (tableA: string, tableB: string) => Promise<RelationPathResult>;
  }
): Promise<LocalCommandOutcome> {
  const trimmed = rawInput.trim();
  if (!trimmed.startsWith('/')) {
    return { handled: false };
  }

  const parts = trimmed.split(/\s+/);
  const cmd = parts[0].toLowerCase();
  const args = parts.slice(1);
  const argStr = args.join(' ').trim();
  const scopedTables = getScopedTables(schema, options.schemaFilter);
  const engine = schema.engine;

  // /recargar | /esquema | /reload
  if (cmd === '/recargar' || cmd === '/esquema' || cmd === '/reload') {
    return { handled: true, reloadSchema: true };
  }

  // /contexto | /memoria | /reset
  if (cmd === '/contexto' || cmd === '/memoria' || cmd === '/reset') {
    return { handled: true, resetContext: true };
  }

  // /limpiar | /clear | /cls
  if (cmd === '/limpiar' || cmd === '/clear' || cmd === '/cls') {
    return { handled: true, clearChat: true };
  }

  // /ayuda | /help | /?
  if (cmd === '/ayuda' || cmd === '/help' || cmd === '/?') {
    const lines = SLASH_COMMANDS.map((c) => `• ${c.usage} — ${c.description}`);
    return {
      handled: true,
      reply: {
        role: 'assistant',
        mode: 'command',
        text:
          `Comandos rápidos locales (respuesta inmediata):\n\n` +
          `${lines.join('\n')}\n\n` +
          `Atajos de consola SQL:\n` +
          `• Tab — Aceptar predicción / autocompletar tabla, columna o JOIN\n` +
          `• Enter — Salto de línea para escribir consultas cómodamente\n` +
          `• Ctrl+Enter — Ejecutar consulta SELECT o comando actual`
      }
    };
  }

  // /tablas [filtro] | /t | /tables
  if (cmd === '/tablas' || cmd === '/t' || cmd === '/tables') {
    const q = argStr.toLowerCase();
    const matched = scopedTables.filter(
      (t) =>
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.fullName.toLowerCase().includes(q)
    );
    const fkCountByTable = new Map<string, number>();
    for (const fk of schema.foreignKeys) {
      fkCountByTable.set(fk.fromFullName, (fkCountByTable.get(fk.fromFullName) || 0) + 1);
      fkCountByTable.set(fk.toFullName, (fkCountByTable.get(fk.toFullName) || 0) + 1);
    }

    if (matched.length === 0) {
      return {
        handled: true,
        reply: {
          role: 'assistant',
          mode: 'command',
          text: `No se encontraron tablas que coincidan con "${argStr}".`
        }
      };
    }

    return {
      handled: true,
      reply: {
        role: 'assistant',
        mode: 'command',
        text: q
          ? `Se encontraron ${matched.length} tabla(s) que coinciden con "${argStr}":`
          : `Tablas disponibles en ${schema.database} (${matched.length}):`,
        tableList: matched.slice(0, 40).map((t) => ({
          fullName: t.fullName,
          label: formatTableRef(t, engine),
          columns: t.columns.length,
          rowCount: t.rowCount,
          fks: fkCountByTable.get(t.fullName) || 0
        }))
      }
    };
  }

  // /buscar <texto> | /b | /find
  if (cmd === '/buscar' || cmd === '/b' || cmd === '/find') {
    if (!argStr) {
      return {
        handled: true,
        reply: {
          role: 'assistant',
          mode: 'command',
          text: 'Indica qué texto quieres buscar. Ejemplo: /buscar customer_id'
        }
      };
    }
    const q = argStr.toLowerCase();
    const hits: Array<{ kind: string; location: string; info: string }> = [];

    for (const t of scopedTables) {
      const ref = formatTableRef(t, engine);
      if (t.name.toLowerCase().includes(q) || t.fullName.toLowerCase().includes(q)) {
        hits.push({
          kind: 'TABLA',
          location: ref,
          info: `${t.columns.length} cols · ${t.rowCount.toLocaleString()} filas`
        });
      }
      for (const c of t.columns) {
        if (c.name.toLowerCase().includes(q) || c.dataType.toLowerCase().includes(q)) {
          const flags = [c.isPrimaryKey ? 'PK' : '', c.isForeignKey ? 'FK' : ''].filter(Boolean).join('/');
          hits.push({
            kind: flags || 'COLUMNA',
            location: `${ref}.${c.name}`,
            info: `${c.dataType}${c.fkTarget ? ` → ${c.fkTarget}` : ''}`
          });
        }
      }
    }

    for (const r of schema.routines) {
      if (r.name.toLowerCase().includes(q) || r.fullName.toLowerCase().includes(q)) {
        hits.push({
          kind: r.type,
          location: engine === 'mysql' ? r.name : r.fullName,
          info: r.type
        });
      }
    }

    if (hits.length === 0) {
      return {
        handled: true,
        reply: {
          role: 'assistant',
          mode: 'command',
          text: `Sin coincidencias para "${argStr}" en tablas, columnas ni vistas de ${schema.database}.`
        }
      };
    }

    return {
      handled: true,
      reply: {
        role: 'assistant',
        mode: 'command',
        text: `Resultados locales para "${argStr}" (${hits.length} coincidencia${hits.length === 1 ? '' : 's'}):`,
        searchHits: hits.slice(0, 30)
      }
    };
  }

  // /ver <tabla> | /desc | /d
  if (cmd === '/ver' || cmd === '/desc' || cmd === '/d') {
    const tbl = findBestTable(scopedTables, argStr);
    if (!tbl) {
      return {
        handled: true,
        reply: {
          role: 'assistant',
          mode: 'command',
          text: argStr
            ? `No encontré la tabla "${argStr}". Usa /tablas para listar las disponibles.`
            : 'Indica una tabla para inspeccionar. Ejemplo: /ver orders'
        }
      };
    }
    const ref = formatTableRef(tbl, engine);
    return {
      handled: true,
      reply: {
        role: 'assistant',
        mode: 'command',
        text: `Estructura real de ${ref} (${tbl.columns.length} columnas · ${tbl.rowCount.toLocaleString()} filas aprox.):`,
        schemaTable: tbl,
        sql: buildSelectPreviewSql(tbl, engine, 20),
        sqlTitle: `Vista rápida de ${ref}`
      }
    };
  }

  // /top <tabla> [n] | /sel | /preview
  if (cmd === '/top' || cmd === '/sel' || cmd === '/preview') {
    const rawTable = args[0] || '';
    const limitNum = Number(args[1] || 50);
    const tbl = findBestTable(scopedTables, rawTable);
    if (!tbl) {
      return {
        handled: true,
        reply: {
          role: 'assistant',
          mode: 'command',
          text: rawTable
            ? `No encontré la tabla "${rawTable}". Usa /tablas para ver los nombres reales.`
            : 'Indica una tabla. Ejemplo: /top orders 25'
        }
      };
    }
    const safeLimit = Number.isFinite(limitNum) && limitNum > 0 ? Math.min(1000, Math.round(limitNum)) : 50;
    const ref = formatTableRef(tbl, engine);
    return {
      handled: true,
      reply: {
        role: 'assistant',
        mode: 'command',
        text: `Ejecutando vista previa de los primeros ${safeLimit} registros de ${ref}:`,
        sql: buildSelectPreviewSql(tbl, engine, safeLimit),
        sqlTitle: `Top ${safeLimit} · ${ref}`,
        autoExecute: true
      }
    };
  }

  // /contar [tabla] | /count | /c
  if (cmd === '/contar' || cmd === '/count' || cmd === '/c') {
    if (!argStr) {
      const top = [...scopedTables]
        .sort((a, b) => b.rowCount - a.rowCount)
        .slice(0, 15);
      return {
        handled: true,
        reply: {
          role: 'assistant',
          mode: 'command',
          text: `Conteo estimado de registros por tabla en ${schema.database} (usa /contar <tabla> para un COUNT(*) exacto en vivo):`,
          tableList: top.map((t) => ({
            fullName: t.fullName,
            label: formatTableRef(t, engine),
            columns: t.columns.length,
            rowCount: t.rowCount,
            fks: 0
          }))
        }
      };
    }
    const tbl = findBestTable(scopedTables, argStr);
    if (!tbl) {
      return {
        handled: true,
        reply: {
          role: 'assistant',
          mode: 'command',
          text: `No encontré la tabla "${argStr}".`
        }
      };
    }
    const ref = formatTableRef(tbl, engine);
    return {
      handled: true,
      reply: {
        role: 'assistant',
        mode: 'command',
        text: `Conteo exacto en vivo de ${ref}:`,
        sql: buildCountSql(tbl, engine),
        sqlTitle: `COUNT(*) · ${ref}`,
        autoExecute: true
      }
    };
  }

  // /join <tablaA> <tablaB> | /rel | /fk
  if (cmd === '/join' || cmd === '/rel' || cmd === '/fk') {
    const tA = findBestTable(scopedTables, args[0] || '');
    const tB = findBestTable(scopedTables, args[1] || '');
    if (!tA || !tB) {
      return {
        handled: true,
        reply: {
          role: 'assistant',
          mode: 'command',
          text: 'Indica dos tablas válidas para calcular su JOIN por llaves foráneas. Ejemplo: /join orders customers'
        }
      };
    }
    const rel = await options.findRelations(tA.fullName, tB.fullName);
    if (!rel.found || rel.same || !rel.joinSql) {
      return {
        handled: true,
        reply: {
          role: 'assistant',
          mode: 'command',
          text: `No existe una ruta directa o indirecta de llaves foráneas entre ${formatTableRef(tA, engine)} y ${formatTableRef(tB, engine)}.`
        }
      };
    }
    return {
      handled: true,
      reply: {
        role: 'assistant',
        mode: 'command',
        text: `Ruta FK encontrada (${rel.edges.length} salto${rel.edges.length === 1 ? '' : 's'}):`,
        relationChain: rel.path,
        sql: rel.joinSql,
        sqlTitle: `JOIN · ${tA.name} ↔ ${tB.name}`,
        autoExecute: true
      }
    };
  }

  // /funciones [filtro] | /fn | /vistas
  if (cmd === '/funciones' || cmd === '/fn' || cmd === '/vistas') {
    const q = argStr.toLowerCase();
    const matched = schema.routines.filter(
      (r) => !q || r.name.toLowerCase().includes(q) || r.fullName.toLowerCase().includes(q)
    );
    if (matched.length === 0) {
      return {
        handled: true,
        reply: {
          role: 'assistant',
          mode: 'command',
          text: q
            ? `No se encontraron vistas ni funciones que coincidan con "${argStr}".`
            : `No se detectaron vistas, funciones ni procedimientos en ${schema.database}.`
        }
      };
    }
    return {
      handled: true,
      reply: {
        role: 'assistant',
        mode: 'command',
        text: `Vistas y rutinas detectadas (${matched.length}):`,
        searchHits: matched.slice(0, 30).map((r) => ({
          kind: r.type,
          location: engine === 'mysql' ? r.name : r.fullName,
          info: r.schema
        }))
      }
    };
  }

  return {
    handled: true,
    reply: {
      role: 'assistant',
      mode: 'command',
      text: `Comando "${cmd}" no reconocido. Escribe /ayuda para ver los comandos disponibles.`
    }
  };
}
