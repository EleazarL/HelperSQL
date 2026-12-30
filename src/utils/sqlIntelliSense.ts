import { DatabaseSchema, DbEngine, TableMeta } from '../types';

export type SuggestionKind =
  | 'command'
  | 'snippet'
  | 'table'
  | 'column'
  | 'function'
  | 'keyword'
  | 'join';

export interface SqlSuggestion {
  id: string;
  kind: SuggestionKind;
  label: string;
  insertText: string;
  detail: string;
  description?: string;
  replaceStart: number;
  replaceEnd: number;
  ghostSuffix?: string;
  executeOnPick?: boolean;
  score: number;
}

export interface SlashCommandMeta {
  name: string;
  aliases: string[];
  usage: string;
  description: string;
  needsTableArg?: boolean;
  needsSecondTableArg?: boolean;
}

export const SLASH_COMMANDS: SlashCommandMeta[] = [
  {
    name: '/tablas',
    aliases: ['/t', '/tables'],
    usage: '/tablas [filtro]',
    description: 'Lista y filtra tablas de la sesión con conteo de filas y acciones rápidas'
  },
  {
    name: '/buscar',
    aliases: ['/b', '/find'],
    usage: '/buscar <texto>',
    description: 'Busca una palabra en tablas, columnas, tipos y vistas/funciones'
  },
  {
    name: '/ver',
    aliases: ['/desc', '/d'],
    usage: '/ver <tabla>',
    description: 'Muestra columnas, tipos, PK y FKs de una tabla',
    needsTableArg: true
  },
  {
    name: '/top',
    aliases: ['/sel', '/preview'],
    usage: '/top <tabla> [n]',
    description: 'Genera y ejecuta SELECT de los primeros N registros (50 por defecto)',
    needsTableArg: true
  },
  {
    name: '/contar',
    aliases: ['/count', '/c'],
    usage: '/contar [tabla]',
    description: 'Cuenta filas en vivo de una tabla o resume las tablas principales',
    needsTableArg: true
  },
  {
    name: '/join',
    aliases: ['/rel', '/fk'],
    usage: '/join <tablaA> <tablaB>',
    description: 'Encuentra la ruta FK entre dos tablas y genera el SELECT con INNER JOIN',
    needsTableArg: true,
    needsSecondTableArg: true
  },
  {
    name: '/funciones',
    aliases: ['/fn', '/vistas'],
    usage: '/funciones [filtro]',
    description: 'Lista vistas, funciones y procedimientos disponibles en la base de datos'
  },
  {
    name: '/recargar',
    aliases: ['/esquema', '/reload'],
    usage: '/recargar',
    description: 'Recarga tablas, columnas y FKs en vivo desde la base de datos'
  },
  {
    name: '/contexto',
    aliases: ['/memoria', '/reset'],
    usage: '/contexto',
    description: 'Reinicia la memoria de la IA conservando los mensajes y resultados visibles'
  },
  {
    name: '/limpiar',
    aliases: ['/clear', '/cls'],
    usage: '/limpiar',
    description: 'Limpia la conversación visible y reinicia la memoria de la IA'
  },
  {
    name: '/ayuda',
    aliases: ['/help', '/?'],
    usage: '/ayuda',
    description: 'Muestra la guía rápida de comandos locales y atajos de teclado'
  }
];

interface SqlFnDef {
  name: string;
  insert: string;
  detail: string;
  engines?: DbEngine[];
}

const READONLY_FUNCTIONS: SqlFnDef[] = [
  { name: 'COUNT(*)', insert: 'COUNT(*)', detail: 'Agregación · Conteo de filas' },
  { name: 'COUNT(DISTINCT )', insert: 'COUNT(DISTINCT )', detail: 'Agregación · Valores únicos' },
  { name: 'SUM()', insert: 'SUM()', detail: 'Agregación · Suma numérica' },
  { name: 'AVG()', insert: 'AVG()', detail: 'Agregación · Promedio' },
  { name: 'MIN()', insert: 'MIN()', detail: 'Agregación · Valor mínimo' },
  { name: 'MAX()', insert: 'MAX()', detail: 'Agregación · Valor máximo' },
  { name: 'COALESCE()', insert: 'COALESCE(, )', detail: 'Control NULL · Primer no nulo' },
  { name: 'LOWER()', insert: 'LOWER()', detail: 'Texto · Minúsculas' },
  { name: 'UPPER()', insert: 'UPPER()', detail: 'Texto · Mayúsculas' },
  { name: 'TRIM()', insert: 'TRIM()', detail: 'Texto · Recortar espacios' },
  { name: 'CAST()', insert: 'CAST( AS )', detail: 'Conversión de tipo' },
  { name: 'ROUND()', insert: 'ROUND(, 2)', detail: 'Numérico · Redondeo' },
  { name: 'DISTINCT', insert: 'DISTINCT ', detail: 'Cláusula · Filas sin duplicados' },
  {
    name: 'DATE_TRUNC()',
    insert: "DATE_TRUNC('month', )",
    detail: 'PostgreSQL · Truncar fecha',
    engines: ['postgres']
  },
  {
    name: 'NOW()',
    insert: 'NOW()',
    detail: 'Fecha/hora actual',
    engines: ['postgres', 'mysql']
  },
  {
    name: 'TO_CHAR()',
    insert: "TO_CHAR(, 'YYYY-MM-DD')",
    detail: 'PostgreSQL · Formatear fecha/número',
    engines: ['postgres']
  },
  {
    name: 'ILIKE',
    insert: "ILIKE '%%'",
    detail: 'PostgreSQL · Búsqueda sin mayúsculas',
    engines: ['postgres']
  },
  {
    name: 'GETDATE()',
    insert: 'GETDATE()',
    detail: 'SQL Server · Fecha/hora actual',
    engines: ['sqlserver']
  },
  {
    name: 'ISNULL()',
    insert: 'ISNULL(, )',
    detail: 'SQL Server · Reemplazar NULL',
    engines: ['sqlserver']
  },
  {
    name: 'FORMAT()',
    insert: "FORMAT(, 'yyyy-MM-dd')",
    detail: 'SQL Server · Formatear fecha/número',
    engines: ['sqlserver']
  },
  {
    name: 'DATE_FORMAT()',
    insert: "DATE_FORMAT(, '%Y-%m-%d')",
    detail: 'MySQL · Formatear fecha',
    engines: ['mysql']
  },
  {
    name: 'IFNULL()',
    insert: 'IFNULL(, )',
    detail: 'MySQL · Reemplazar NULL',
    engines: ['mysql']
  }
];

const READONLY_KEYWORDS: Array<{ word: string; insert: string; detail: string; engines?: DbEngine[] }> = [
  { word: 'SELECT', insert: 'SELECT ', detail: 'Consulta de solo lectura' },
  { word: 'FROM', insert: 'FROM ', detail: 'Origen de tabla o vista' },
  { word: 'WHERE', insert: 'WHERE ', detail: 'Filtrar filas por condición' },
  { word: 'AND', insert: 'AND ', detail: 'Condición lógica Y' },
  { word: 'OR', insert: 'OR ', detail: 'Condición lógica O' },
  { word: 'INNER JOIN', insert: 'INNER JOIN ', detail: 'Unión de filas coincidentes' },
  { word: 'LEFT JOIN', insert: 'LEFT JOIN ', detail: 'Unión conservando tabla izquierda' },
  { word: 'GROUP BY', insert: 'GROUP BY ', detail: 'Agrupar para agregaciones' },
  { word: 'HAVING', insert: 'HAVING ', detail: 'Filtrar grupos agregados' },
  { word: 'ORDER BY', insert: 'ORDER BY ', detail: 'Ordenar resultados' },
  { word: 'DESC', insert: 'DESC', detail: 'Orden descendente' },
  { word: 'ASC', insert: 'ASC', detail: 'Orden ascendente' },
  { word: 'LIMIT 50', insert: 'LIMIT 50', detail: 'Limitar filas devueltas', engines: ['postgres', 'mysql'] },
  { word: 'TOP 50', insert: 'TOP 50 ', detail: 'SQL Server · Limitar filas', engines: ['sqlserver'] },
  { word: 'OFFSET', insert: 'OFFSET 0', detail: 'Paginación de resultados' },
  { word: 'IS NULL', insert: 'IS NULL', detail: 'Evaluar valor nulo' },
  { word: 'IS NOT NULL', insert: 'IS NOT NULL', detail: 'Evaluar valor no nulo' },
  { word: 'BETWEEN', insert: 'BETWEEN  AND ', detail: 'Rango inclusivo' },
  { word: 'LIKE', insert: "LIKE '%%'", detail: 'Coincidencia por patrón' },
  { word: 'IN ()', insert: 'IN ()', detail: 'Coincidencia en lista de valores' },
  { word: 'AS', insert: 'AS ', detail: 'Alias de columna o tabla' },
  { word: 'WITH', insert: 'WITH cte AS (\n  SELECT *\n  FROM \n)\nSELECT * FROM cte;', detail: 'Expresión de tabla común (CTE)' },
  { word: 'CASE WHEN', insert: 'CASE WHEN  THEN  ELSE  END', detail: 'Expresión condicional' }
];

export function formatTableRef(table: TableMeta, engine: DbEngine): string {
  return engine === 'mysql' ? table.name : table.fullName;
}

export function buildSelectPreviewSql(table: TableMeta, engine: DbEngine, limit = 50): string {
  const safeLimit = Math.max(1, Math.min(1000, Math.round(limit)));
  const ref = formatTableRef(table, engine);
  if (engine === 'sqlserver') {
    return `SELECT TOP ${safeLimit} *\nFROM ${ref};`;
  }
  return `SELECT *\nFROM ${ref}\nLIMIT ${safeLimit};`;
}

export function buildCountSql(table: TableMeta, engine: DbEngine): string {
  const ref = formatTableRef(table, engine);
  return `SELECT COUNT(*) AS total\nFROM ${ref};`;
}

export function getScopedTables(schema: DatabaseSchema | null, schemaFilter?: string): TableMeta[] {
  if (!schema) return [];
  if (!schemaFilter) return schema.tables;
  return schema.tables.filter((t) => t.schema.toLowerCase() === schemaFilter.toLowerCase());
}

function buildFkDegreeMap(schema: DatabaseSchema | null): Map<string, number> {
  const map = new Map<string, number>();
  if (!schema) return map;
  for (const fk of schema.foreignKeys) {
    map.set(fk.fromFullName, (map.get(fk.fromFullName) || 0) + 1);
    map.set(fk.toFullName, (map.get(fk.toFullName) || 0) + 1);
  }
  return map;
}

function rankTables(
  tables: TableMeta[],
  schema: DatabaseSchema | null,
  recentTables: string[]
): TableMeta[] {
  const degree = buildFkDegreeMap(schema);
  const recentRank = new Map<string, number>();
  recentTables.forEach((name, idx) => recentRank.set(name.toLowerCase(), recentTables.length - idx));

  return [...tables].sort((a, b) => {
    const rA = recentRank.get(a.fullName.toLowerCase()) || recentRank.get(a.name.toLowerCase()) || 0;
    const rB = recentRank.get(b.fullName.toLowerCase()) || recentRank.get(b.name.toLowerCase()) || 0;
    if (rA !== rB) return rB - rA;
    const dA = degree.get(a.fullName) || 0;
    const dB = degree.get(b.fullName) || 0;
    if (dA !== dB) return dB - dA;
    return a.name.localeCompare(b.name);
  });
}

interface ReferencedTableInfo {
  table: TableMeta;
  alias?: string;
}

function extractReferencedTables(sqlText: string, tables: TableMeta[]): ReferencedTableInfo[] {
  const found: ReferencedTableInfo[] = [];
  const seen = new Set<string>();
  const regex = /\b(?:FROM|JOIN)\s+([`"\[\]a-zA-Z0-9_.-]+)(?:\s+(?:AS\s+)?([a-zA-Z_][a-zA-Z0-9_]*))?/gi;
  const reservedAliases = new Set([
    'WHERE',
    'INNER',
    'LEFT',
    'RIGHT',
    'FULL',
    'CROSS',
    'JOIN',
    'ON',
    'GROUP',
    'ORDER',
    'LIMIT',
    'HAVING',
    'UNION',
    'SET',
    'OFFSET'
  ]);

  let m: RegExpExecArray | null;
  while ((m = regex.exec(sqlText)) !== null) {
    const rawName = (m[1] || '').replace(/[`"\[\]]/g, '').toLowerCase();
    const rawAlias = m[2] && !reservedAliases.has(m[2].toUpperCase()) ? m[2] : undefined;
    const match = tables.find(
      (t) => t.fullName.toLowerCase() === rawName || t.name.toLowerCase() === rawName
    );
    if (match && !seen.has(match.fullName)) {
      seen.add(match.fullName);
      found.push({ table: match, alias: rawAlias });
    }
  }
  return found;
}

function attachGhostSuffix(
  suggestions: SqlSuggestion[],
  input: string,
  cursor: number
): SqlSuggestion[] {
  if (suggestions.length === 0 || cursor !== input.length) return suggestions;
  const first = suggestions[0];
  const replaced = input.slice(first.replaceStart, first.replaceEnd);
  if (
    replaced.length > 0 &&
    first.insertText.length > replaced.length &&
    first.insertText.toLowerCase().startsWith(replaced.toLowerCase()) &&
    !first.insertText.includes('\n')
  ) {
    first.ghostSuffix = first.insertText.slice(replaced.length);
  }
  return suggestions;
}

export function getSqlSuggestions(
  input: string,
  cursor: number,
  schema: DatabaseSchema | null,
  options?: {
    schemaFilter?: string;
    recentTables?: string[];
    mode?: 'local' | 'ai';
  }
): SqlSuggestion[] {
  const safeCursor = Math.max(0, Math.min(cursor, input.length));
  const before = input.slice(0, safeCursor);
  const trimmedStart = before.trimStart();
  const engine: DbEngine = schema?.engine || 'postgres';
  const mode = options?.mode || 'local';
  const scopedTables = getScopedTables(schema, options?.schemaFilter);
  const rankedTables = rankTables(scopedTables, schema, options?.recentTables || []);

  // 1. Slash command autocomplete (works in BOTH SQL Local & AI modes!)
  if (trimmedStart.startsWith('/')) {
    const slashOffset = before.length - trimmedStart.length;
    const parts = trimmedStart.split(/\s+/);
    const cmdToken = parts[0].toLowerCase();

    // Still typing the command name (e.g. "/", "/ta", "/j")
    if (parts.length === 1 && !/\s$/.test(before)) {
      const matches = SLASH_COMMANDS.filter(
        (c) =>
          c.name.startsWith(cmdToken) ||
          c.aliases.some((a) => a.startsWith(cmdToken)) ||
          c.description.toLowerCase().includes(cmdToken.slice(1))
      );
      return attachGhostSuffix(
        matches.map((c, idx) => ({
          id: `cmd-${c.name}`,
          kind: 'command' as const,
          label: c.usage,
          insertText: c.needsTableArg || c.name === '/buscar' || c.name === '/tablas' || c.name === '/funciones'
            ? `${c.name} `
            : c.name,
          detail: c.aliases.join(', '),
          description: c.description,
          replaceStart: slashOffset,
          replaceEnd: safeCursor,
          executeOnPick: !c.needsTableArg && c.name !== '/buscar',
          score: 100 - idx
        })),
        input,
        safeCursor
      );
    }

    // Typing table arguments for /ver, /top, /contar, /join
    const cmdMeta = SLASH_COMMANDS.find(
      (c) => c.name === cmdToken || c.aliases.includes(cmdToken)
    );
    if (cmdMeta?.needsTableArg && rankedTables.length > 0) {
      const trailingSpace = /\s$/.test(before);
      const argToken = trailingSpace ? '' : parts[parts.length - 1] || '';
      const argStart = safeCursor - argToken.length;
      const argIndex = trailingSpace ? parts.length : parts.length - 1; // 1 = first arg, 2 = second arg

      // For /join tableA <tableB>, prioritize direct FK neighbors of tableA!
      let preferredNeighbors = new Set<string>();
      if (cmdMeta.needsSecondTableArg && argIndex === 2 && schema) {
        const firstArg = (parts[1] || '').toLowerCase();
        const firstTbl = rankedTables.find(
          (t) => t.fullName.toLowerCase() === firstArg || t.name.toLowerCase() === firstArg
        );
        if (firstTbl) {
          for (const fk of schema.foreignKeys) {
            if (fk.fromFullName === firstTbl.fullName) preferredNeighbors.add(fk.toFullName);
            if (fk.toFullName === firstTbl.fullName) preferredNeighbors.add(fk.fromFullName);
          }
        }
      }

      if (argIndex === 1 || (cmdMeta.needsSecondTableArg && argIndex === 2)) {
        const q = argToken.toLowerCase();
        const tableMatches = rankedTables
          .filter(
            (t) =>
              !q ||
              t.name.toLowerCase().includes(q) ||
              t.fullName.toLowerCase().includes(q)
          )
          .sort((a, b) => {
            const nA = preferredNeighbors.has(a.fullName) ? 1 : 0;
            const nB = preferredNeighbors.has(b.fullName) ? 1 : 0;
            if (nA !== nB) return nB - nA;
            const pA = a.name.toLowerCase().startsWith(q) ? 1 : 0;
            const pB = b.name.toLowerCase().startsWith(q) ? 1 : 0;
            return pB - pA;
          })
          .slice(0, 10);

        return attachGhostSuffix(
          tableMatches.map((t, idx) => {
            const ref = formatTableRef(t, engine);
            const isFkNeighbor = preferredNeighbors.has(t.fullName);
            return {
              id: `cmd-tbl-${t.fullName}`,
              kind: isFkNeighbor ? ('join' as const) : ('table' as const),
              label: ref,
              insertText: cmdMeta.needsSecondTableArg && argIndex === 1 ? `${ref} ` : ref,
              detail: isFkNeighbor
                ? `FK directa · ${t.columns.length} cols`
                : `${t.columns.length} cols · ${t.rowCount.toLocaleString()} filas`,
              replaceStart: argStart,
              replaceEnd: safeCursor,
              score: (isFkNeighbor ? 120 : 90) - idx
            };
          }),
          input,
          safeCursor
        );
      }
    }
    return [];
  }

  // In AI mode, only trigger SQL IntelliSense if user is actually writing a SQL statement
  if (mode === 'ai' && !/^(?:SELECT|WITH|EXPLAIN|SHOW)\b/i.test(trimmedStart)) {
    return [];
  }

  const results: SqlSuggestion[] = [];
  const topTable = rankedTables[0];
  const topRef = topTable ? formatTableRef(topTable, engine) : 'tabla';

  // 2. Smart typo & fast snippet triggers ("SELECT * FROMT", "sel", "s*", "SELECT * FORM")
  const fromTypoMatch = before.match(/(?:\b(?:fromt|form|frm|fom))$/i);
  if (fromTypoMatch && /\bSELECT\b/i.test(before)) {
    const typoWord = fromTypoMatch[0];
    const replaceStart = safeCursor - typoWord.length;
    rankedTables.slice(0, 8).forEach((t, idx) => {
      const ref = formatTableRef(t, engine);
      const limitClause = engine === 'sqlserver' ? '' : '\nLIMIT 50;';
      results.push({
        id: `fromtypo-${t.fullName}`,
        kind: 'table',
        label: `FROM ${ref}`,
        insertText: `FROM ${ref}${limitClause}`,
        detail: `Corrección rápida · ${t.columns.length} cols · ${t.rowCount.toLocaleString()} filas`,
        description: `Corrige "${typoWord}" → FROM ${ref}`,
        replaceStart,
        replaceEnd: safeCursor,
        score: 200 - idx
      });
    });
    return attachGhostSuffix(results, input, safeCursor);
  }

  // Quick start snippets when beginning a query in SQL Local mode
  if (/^(?:s|se|sel|sele|selec|select|s\*|select\s+\*)$/i.test(trimmedStart) && !/\sFROM\b/i.test(before)) {
    const startIdx = before.length - trimmedStart.length;
    const isStarPrefix = /^s\*|select\s+\*$/i.test(trimmedStart);
    if (topTable) {
      rankedTables.slice(0, 5).forEach((t, idx) => {
        const ref = formatTableRef(t, engine);
        const preview = buildSelectPreviewSql(t, engine, 50);
        results.push({
          id: `snip-sel-${t.fullName}`,
          kind: 'snippet',
          label: engine === 'sqlserver' ? `SELECT TOP 50 * FROM ${ref}` : `SELECT * FROM ${ref} LIMIT 50`,
          insertText: preview,
          detail: `Consulta rápida · ${t.rowCount.toLocaleString()} filas`,
          replaceStart: startIdx,
          replaceEnd: safeCursor,
          score: (isStarPrefix ? 190 : 150) - idx
        });
      });
    }
    if (!isStarPrefix) {
      results.push({
        id: 'snip-count',
        kind: 'snippet',
        label: `SELECT COUNT(*) AS total FROM ${topRef}`,
        insertText: topTable ? buildCountSql(topTable, engine) : 'SELECT COUNT(*) AS total\nFROM ',
        detail: 'Snippet · Conteo rápido',
        replaceStart: startIdx,
        replaceEnd: safeCursor,
        score: 120
      });
    }
    return attachGhostSuffix(results.slice(0, 8), input, safeCursor);
  }

  // 3. Dot-completion: tableOrAlias.<column>
  const dotMatch = before.match(/([a-zA-Z0-9_]+)\.([a-zA-Z0-9_]*)$/);
  if (dotMatch) {
    const qualifier = dotMatch[1].toLowerCase();
    const colPrefix = dotMatch[2].toLowerCase();
    const replaceStart = safeCursor - colPrefix.length;

    const refTables = extractReferencedTables(input, scopedTables);
    const targetTable =
      refTables.find(
        (r) =>
          r.alias?.toLowerCase() === qualifier ||
          r.table.name.toLowerCase() === qualifier ||
          r.table.fullName.toLowerCase() === qualifier
      )?.table ||
      scopedTables.find((t) => t.name.toLowerCase() === qualifier);

    if (targetTable) {
      targetTable.columns
        .filter((c) => !colPrefix || c.name.toLowerCase().includes(colPrefix))
        .sort((a, b) => {
          const pA = a.name.toLowerCase().startsWith(colPrefix) ? 2 : 0;
          const pB = b.name.toLowerCase().startsWith(colPrefix) ? 2 : 0;
          const kA = a.isPrimaryKey ? 2 : a.isForeignKey ? 1 : 0;
          const kB = b.isPrimaryKey ? 2 : b.isForeignKey ? 1 : 0;
          return pB + kB - (pA + kA);
        })
        .slice(0, 14)
        .forEach((c, idx) => {
          const tag = c.isPrimaryKey ? 'PK · ' : c.isForeignKey ? 'FK · ' : '';
          results.push({
            id: `dot-col-${targetTable.name}-${c.name}`,
            kind: 'column',
            label: c.name,
            insertText: c.name,
            detail: `${tag}${c.dataType}`,
            description: c.fkTarget ? `→ ${c.fkTarget}` : targetTable.fullName,
            replaceStart,
            replaceEnd: safeCursor,
            score: 180 - idx
          });
        });
      return attachGhostSuffix(results, input, safeCursor);
    }

    // Check if qualifier is a schema prefix (e.g. "public.")
    const schemaTables = rankedTables.filter(
      (t) =>
        t.schema.toLowerCase() === qualifier &&
        (!colPrefix || t.name.toLowerCase().includes(colPrefix))
    );
    if (schemaTables.length > 0) {
      schemaTables.slice(0, 10).forEach((t, idx) => {
        results.push({
          id: `schema-tbl-${t.fullName}`,
          kind: 'table',
          label: t.fullName,
          insertText: t.name,
          detail: `${t.columns.length} cols · ${t.rowCount.toLocaleString()} filas`,
          replaceStart,
          replaceEnd: safeCursor,
          score: 170 - idx
        });
      });
      return attachGhostSuffix(results, input, safeCursor);
    }
  }

  // Extract current partial word at cursor
  const wordMatch = before.match(/([a-zA-Z0-9_.*]*)$/);
  const currentWord = wordMatch ? wordMatch[1] : '';
  const wordLower = currentWord.toLowerCase();
  const replaceStart = safeCursor - currentWord.length;
  const beforeWord = before.slice(0, replaceStart).trimEnd();

  // 4. After FROM or JOIN -> Smart FK JOINs + Real Tables & Views
  const isAfterJoin = /\b(?:INNER|LEFT|RIGHT|FULL|CROSS)?\s*JOIN$/i.test(beforeWord);
  const isAfterFrom = /\bFROM$/i.test(beforeWord);
  if (isAfterFrom || isAfterJoin) {
    const referenced = extractReferencedTables(input, scopedTables);

    // If after JOIN and we have referenced tables, suggest exact FK JOINs first!
    if (isAfterJoin && schema && referenced.length > 0) {
      const refFullNames = new Set(referenced.map((r) => r.table.fullName));
      const addedJoinTargets = new Set<string>();
      for (const fk of schema.foreignKeys) {
        let targetName: string | null = null;
        let joinClause = '';
        if (refFullNames.has(fk.fromFullName) && !refFullNames.has(fk.toFullName)) {
          targetName = fk.toFullName;
          const tObj = scopedTables.find((t) => t.fullName === fk.toFullName);
          const fObj = scopedTables.find((t) => t.fullName === fk.fromFullName);
          if (tObj && fObj) {
            const tRef = formatTableRef(tObj, engine);
            const fRef = formatTableRef(fObj, engine);
            joinClause = `${tRef} ON ${fRef}.${fk.fromColumn} = ${tRef}.${fk.toColumn}`;
          }
        } else if (refFullNames.has(fk.toFullName) && !refFullNames.has(fk.fromFullName)) {
          targetName = fk.fromFullName;
          const tObj = scopedTables.find((t) => t.fullName === fk.fromFullName);
          const fObj = scopedTables.find((t) => t.fullName === fk.toFullName);
          if (tObj && fObj) {
            const tRef = formatTableRef(tObj, engine);
            const fRef = formatTableRef(fObj, engine);
            joinClause = `${tRef} ON ${tRef}.${fk.fromColumn} = ${fRef}.${fk.toColumn}`;
          }
        }
        if (
          targetName &&
          joinClause &&
          !addedJoinTargets.has(targetName) &&
          (!wordLower || targetName.toLowerCase().includes(wordLower))
        ) {
          addedJoinTargets.add(targetName);
          results.push({
            id: `fk-join-${targetName}`,
            kind: 'join',
            label: joinClause,
            insertText: `${joinClause}\n`,
            detail: `FK automática (${fk.fromColumn} = ${fk.toColumn})`,
            replaceStart,
            replaceEnd: safeCursor,
            score: 195
          });
        }
      }
    }

    rankedTables
      .filter(
        (t) =>
          !wordLower ||
          t.name.toLowerCase().includes(wordLower) ||
          t.fullName.toLowerCase().includes(wordLower)
      )
      .slice(0, 12)
      .forEach((t, idx) => {
        const ref = formatTableRef(t, engine);
        const starts =
          t.name.toLowerCase().startsWith(wordLower) || t.fullName.toLowerCase().startsWith(wordLower);
        results.push({
          id: `tbl-${t.fullName}`,
          kind: 'table',
          label: ref,
          insertText: `${ref} `,
          detail: `${t.columns.length} cols · ${t.rowCount.toLocaleString()} filas`,
          replaceStart,
          replaceEnd: safeCursor,
          score: (starts ? 170 : 140) - idx
        });
      });

    // Include Views if any
    (schema?.routines || [])
      .filter(
        (r) =>
          r.type === 'VIEW' &&
          (!wordLower ||
            r.name.toLowerCase().includes(wordLower) ||
            r.fullName.toLowerCase().includes(wordLower))
      )
      .slice(0, 4)
      .forEach((v, idx) => {
        const ref = engine === 'mysql' ? v.name : v.fullName;
        results.push({
          id: `view-${v.fullName}`,
          kind: 'table',
          label: ref,
          insertText: `${ref} `,
          detail: 'VIEW',
          replaceStart,
          replaceEnd: safeCursor,
          score: 120 - idx
        });
      });

    return attachGhostSuffix(
      results.sort((a, b) => b.score - a.score).slice(0, 12),
      input,
      safeCursor
    );
  }

  // 5. After completing a table name in FROM/JOIN -> suggest next most common clauses
  if (
    !currentWord &&
    /\b(?:FROM|JOIN)\s+[`"\[\]a-zA-Z0-9_.-]+(?:\s+(?:AS\s+)?[a-zA-Z_][a-zA-Z0-9_]*)?$/i.test(beforeWord)
  ) {
    const nextClauses = [
      { word: 'WHERE ', detail: 'Filtrar registros' },
      { word: 'ORDER BY ', detail: 'Ordenar resultados' },
      {
        word: engine === 'sqlserver' ? 'INNER JOIN ' : 'LIMIT 50;',
        detail: engine === 'sqlserver' ? 'Unir con otra tabla' : 'Limitar a 50 filas'
      },
      { word: 'INNER JOIN ', detail: 'Unir tabla relacionada por FK' },
      { word: 'LEFT JOIN ', detail: 'Unión izquierda por FK' },
      { word: 'GROUP BY ', detail: 'Agrupar filas' }
    ];
    const seen = new Set<string>();
    nextClauses.forEach((c, idx) => {
      if (seen.has(c.word)) return;
      seen.add(c.word);
      results.push({
        id: `next-${c.word}`,
        kind: 'keyword',
        label: c.word.trim(),
        insertText: c.word,
        detail: c.detail,
        replaceStart: safeCursor,
        replaceEnd: safeCursor,
        score: 150 - idx
      });
    });
    return results;
  }

  // Only show inline keyword/column/function menu when user has typed at least 1 character
  if (!wordLower) {
    return [];
  }

  // 6. Columns of referenced tables (or top tables if FROM not typed yet)
  const referenced = extractReferencedTables(input, scopedTables);
  const candidateTables = referenced.length > 0 ? referenced.map((r) => r.table) : rankedTables.slice(0, 4);
  const seenCols = new Set<string>();

  for (const tbl of candidateTables) {
    for (const col of tbl.columns) {
      if (
        !seenCols.has(col.name.toLowerCase()) &&
        col.name.toLowerCase().includes(wordLower)
      ) {
        seenCols.add(col.name.toLowerCase());
        const starts = col.name.toLowerCase().startsWith(wordLower);
        const tag = col.isPrimaryKey ? 'PK · ' : col.isForeignKey ? 'FK · ' : '';
        results.push({
          id: `col-${tbl.name}-${col.name}`,
          kind: 'column',
          label: col.name,
          insertText: col.name,
          detail: `${tag}${col.dataType} · ${tbl.name}`,
          replaceStart,
          replaceEnd: safeCursor,
          score: (referenced.length > 0 ? 165 : 110) + (starts ? 15 : 0) + (col.isPrimaryKey ? 5 : 0)
        });
      }
    }
  }

  // 7. Read-only SQL functions for active engine
  for (const fn of READONLY_FUNCTIONS) {
    if (fn.engines && !fn.engines.includes(engine)) continue;
    if (fn.name.toLowerCase().includes(wordLower)) {
      const starts = fn.name.toLowerCase().startsWith(wordLower);
      results.push({
        id: `fn-${fn.name}`,
        kind: 'function',
        label: fn.name,
        insertText: fn.insert,
        detail: fn.detail,
        replaceStart,
        replaceEnd: safeCursor,
        score: starts ? 145 : 105
      });
    }
  }

  // 8. Read-only SQL keywords (also catches typos like "wher", "ordr", "limt")
  const typoKeywordMap: Record<string, string> = {
    wher: 'WHERE',
    whre: 'WHERE',
    ordr: 'ORDER BY',
    limt: 'LIMIT 50',
    grup: 'GROUP BY',
    jion: 'INNER JOIN'
  };
  const correctedKw = typoKeywordMap[wordLower];

  for (const kw of READONLY_KEYWORDS) {
    if (kw.engines && !kw.engines.includes(engine)) continue;
    const isTypoHit = correctedKw && kw.word === correctedKw;
    if (isTypoHit || kw.word.toLowerCase().includes(wordLower)) {
      const starts = kw.word.toLowerCase().startsWith(wordLower);
      results.push({
        id: `kw-${kw.word}`,
        kind: 'keyword',
        label: kw.word,
        insertText: kw.insert,
        detail: isTypoHit ? `Corrección · ${kw.detail}` : kw.detail,
        replaceStart,
        replaceEnd: safeCursor,
        score: isTypoHit ? 175 : starts ? 140 : 95
      });
    }
  }

  // 9. Also include matching table names if user types a table directly
  for (const tbl of rankedTables) {
    if (
      tbl.name.toLowerCase().includes(wordLower) ||
      tbl.fullName.toLowerCase().includes(wordLower)
    ) {
      const ref = formatTableRef(tbl, engine);
      const starts = tbl.name.toLowerCase().startsWith(wordLower);
      results.push({
        id: `any-tbl-${tbl.fullName}`,
        kind: 'table',
        label: ref,
        insertText: ref,
        detail: `Tabla · ${tbl.columns.length} cols`,
        replaceStart,
        replaceEnd: safeCursor,
        score: starts ? 130 : 90
      });
    }
  }

  return attachGhostSuffix(
    results.sort((a, b) => b.score - a.score).slice(0, 12),
    input,
    safeCursor
  );
}
