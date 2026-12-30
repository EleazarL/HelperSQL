import { DatabaseSchema, TableMeta } from './types';

export interface SchemaGroundingResult {
  verified: boolean;
  checkedTables: string[];
  unknownTables: string[];
  unknownColumns: string[];
  unverifiedRefs: string[];
}

const IGNORED_FROM_TARGETS = new Set([
  'dual',
  'unnest',
  'generate_series',
  'lateral',
  'values',
  'json_each',
  'jsonb_each',
  'json_array_elements',
  'jsonb_array_elements',
  'json_to_recordset',
  'jsonb_to_recordset',
  'openjson',
  'string_split',
  'regexp_split_to_table'
]);

const RESERVED_AFTER_TABLE = new Set([
  'WHERE',
  'INNER',
  'LEFT',
  'RIGHT',
  'FULL',
  'CROSS',
  'NATURAL',
  'JOIN',
  'ON',
  'USING',
  'GROUP',
  'ORDER',
  'LIMIT',
  'OFFSET',
  'FETCH',
  'HAVING',
  'UNION',
  'INTERSECT',
  'EXCEPT',
  'WINDOW',
  'FOR',
  'SET',
  'INTO',
  'VALUES',
  'SELECT',
  'WITH',
  'WHEN',
  'THEN',
  'ELSE',
  'END',
  'AND',
  'OR'
]);

function stripCommentsAndStrings(sql: string): string {
  // Replace comments and single-quoted string literals with spaces so identifiers stay clean
  return (sql || '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\r\n]*/g, ' ')
    .replace(/'(?:''|[^'])*'/g, "''");
}

function stripNonTableFromClauses(sql: string): string {
  // Neutralize EXTRACT(YEAR FROM expr), TRIM(... FROM expr), SUBSTRING(... FROM ...)
  // so their internal FROM keyword is never parsed as a table source.
  return sql
    .replace(/\bEXTRACT\s*\([^()]*\bFROM\b[^()]*\)/gi, 'EXTRACT_EXPR')
    .replace(/\bTRIM\s*\([^()]*\bFROM\b[^()]*\)/gi, 'TRIM_EXPR')
    .replace(/\bSUBSTRING\s*\([^()]*\bFROM\b[^()]*\)/gi, 'SUBSTRING_EXPR')
    .replace(/\bOVERLAY\s*\([^()]*\bFROM\b[^()]*\)/gi, 'OVERLAY_EXPR')
    .replace(/\bPOSITION\s*\([^()]*\)/gi, 'POSITION_EXPR');
}

function normalizeIdent(raw: string): string {
  return (raw || '').replace(/[`"\[\]]/g, '').trim().toLowerCase();
}

function extractCteNames(cleanedSql: string): Set<string> {
  const ctes = new Set<string>();
  const withRegex = /\bWITH(?:\s+RECURSIVE)?\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*(?:\([^)]*\))?\s*AS\s*\(/gi;
  let m: RegExpExecArray | null;
  while ((m = withRegex.exec(cleanedSql)) !== null) {
    ctes.add(normalizeIdent(m[1]));
  }
  const extraCteRegex = /,\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*(?:\([^)]*\))?\s*AS\s*\(/gi;
  while ((m = extraCteRegex.exec(cleanedSql)) !== null) {
    ctes.add(normalizeIdent(m[1]));
  }
  return ctes;
}

/**
 * Deterministically validates that tables and qualified columns referenced in a SQL query
 * actually exist in the active DatabaseSchema, preventing LLM schema hallucinations.
 */
export function validateSqlAgainstSchema(
  sql: string,
  schema: DatabaseSchema | null | undefined
): SchemaGroundingResult {
  if (!sql?.trim() || !schema) {
    return {
      verified: true,
      checkedTables: [],
      unknownTables: [],
      unknownColumns: [],
      unverifiedRefs: []
    };
  }

  const stripped = stripNonTableFromClauses(stripCommentsAndStrings(sql));
  const cteNames = extractCteNames(stripped);

  const tableByFull = new Map<string, TableMeta>();
  const tableByShort = new Map<string, TableMeta[]>();
  const viewNames = new Set<string>();

  for (const t of schema.tables) {
    tableByFull.set(t.fullName.toLowerCase(), t);
    const shortKey = t.name.toLowerCase();
    const arr = tableByShort.get(shortKey) || [];
    arr.push(t);
    tableByShort.set(shortKey, arr);
  }
  for (const r of schema.routines || []) {
    if (r.type === 'VIEW') {
      viewNames.add(r.fullName.toLowerCase());
      viewNames.add(r.name.toLowerCase());
    }
  }

  const checkedTablesSet = new Set<string>();
  const unknownTablesSet = new Set<string>();
  const aliasToTable = new Map<string, TableMeta>();

  // Scan FROM <target> [AS] [alias] and JOIN <target> [AS] [alias]
  const fromJoinRegex =
    /\b(?:FROM|JOIN)\s+([`"\[\]a-zA-Z0-9_]+(?:\.[`"\[\]a-zA-Z0-9_]+)?)(?:\s+(?:AS\s+)?([a-zA-Z_][a-zA-Z0-9_]*))?/gi;

  let match: RegExpExecArray | null;
  while ((match = fromJoinRegex.exec(stripped)) !== null) {
    const rawTarget = match[1] || '';
    const normTarget = normalizeIdent(rawTarget);
    if (!normTarget) continue;

    // Skip built-in table functions, subqueries, and catalog/system introspection views
    if (
      IGNORED_FROM_TARGETS.has(normTarget) ||
      normTarget.startsWith('information_schema.') ||
      normTarget.startsWith('pg_catalog.') ||
      normTarget.startsWith('pg_') ||
      normTarget.startsWith('sys.') ||
      normTarget.startsWith('mysql.')
    ) {
      continue;
    }

    // Check if followed immediately by "(" (table-valued function call like generate_series(...))
    const afterTargetIdx = match.index + match[0].indexOf(rawTarget) + rawTarget.length;
    if (/^\s*\(/.test(stripped.slice(afterTargetIdx))) {
      continue;
    }

    const rawAlias = match[2] && !RESERVED_AFTER_TABLE.has(match[2].toUpperCase())
      ? normalizeIdent(match[2])
      : undefined;

    if (cteNames.has(normTarget)) {
      continue;
    }

    // Resolve against loaded tables & views
    const resolvedTable =
      tableByFull.get(normTarget) ||
      (tableByShort.get(normTarget)?.length ? tableByShort.get(normTarget)![0] : undefined) ||
      (normTarget.includes('.')
        ? tableByShort.get(normTarget.split('.').pop() || '')?.find(
            (t) => t.fullName.toLowerCase() === normTarget
          )
        : undefined);

    if (resolvedTable) {
      checkedTablesSet.add(resolvedTable.fullName);
      aliasToTable.set(resolvedTable.name.toLowerCase(), resolvedTable);
      aliasToTable.set(resolvedTable.fullName.toLowerCase(), resolvedTable);
      if (rawAlias) {
        aliasToTable.set(rawAlias, resolvedTable);
      }
    } else if (viewNames.has(normTarget)) {
      checkedTablesSet.add(normTarget);
    } else {
      unknownTablesSet.add(rawTarget.replace(/[`"\[\]]/g, ''));
    }
  }

  // Validate qualified column references (e.g. o.order_id or orders.fake_col)
  const unknownColumnsSet = new Set<string>();
  if (aliasToTable.size > 0) {
    const colRefRegex = /\b([a-zA-Z_][a-zA-Z0-9_]*)\.([a-zA-Z_][a-zA-Z0-9_]*)\b/g;
    while ((match = colRefRegex.exec(stripped)) !== null) {
      const qual = normalizeIdent(match[1]);
      const col = normalizeIdent(match[2]);
      if (!qual || !col) continue;

      // Skip schema.table references (e.g. public.orders)
      if (
        tableByFull.has(`${qual}.${col}`) ||
        viewNames.has(`${qual}.${col}`) ||
        schema.schemas.some((s) => s.toLowerCase() === qual)
      ) {
        continue;
      }

      const tbl = aliasToTable.get(qual);
      if (!tbl) continue;

      // Skip function calls like tbl.method(...) if any
      const afterColIdx = match.index + match[0].length;
      if (/^\s*\(/.test(stripped.slice(afterColIdx))) continue;

      const exists = tbl.columns.some((c) => c.name.toLowerCase() === col);
      if (!exists) {
        unknownColumnsSet.add(`${match[1]}.${match[2]}`);
      }
    }
  }

  const unknownTables = Array.from(unknownTablesSet);
  const unknownColumns = Array.from(unknownColumnsSet);
  const unverifiedRefs = [...unknownTables, ...unknownColumns];

  return {
    verified: unverifiedRefs.length === 0,
    checkedTables: Array.from(checkedTablesSet),
    unknownTables,
    unknownColumns,
    unverifiedRefs
  };
}
