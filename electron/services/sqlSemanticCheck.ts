import { DatabaseSchema } from './types';

export type SqlSemanticIssueCode =
  | 'unfiltered_left_join_agg'
  | 'null_rejected_left_join'
  | 'inner_join_breaks_left_join'
  | 'count_star_over_left_join';

export interface SqlSemanticIssue {
  code: SqlSemanticIssueCode;
  severity: 'high' | 'medium';
  summary: string;
  retryHint: string;
}

export interface SqlSemanticCheckResult {
  passed: boolean;
  issues: SqlSemanticIssue[];
  assumptions: string[];
  hasJoinsOrAggregations: boolean;
}

interface ParsedJoin {
  joinType: 'LEFT' | 'RIGHT' | 'FULL' | 'INNER' | 'CROSS';
  rawTable: string;
  alias: string;
  onClause: string;
  position: number;
}

interface SelectBlock {
  selectClause: string;
  fromClause: string;
  whereClause: string;
  groupByClause: string;
  orderByClause: string;
}

const RESERVED_WORDS = new Set([
  'WHERE',
  'INNER',
  'LEFT',
  'RIGHT',
  'FULL',
  'CROSS',
  'NATURAL',
  'OUTER',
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
  'SELECT',
  'FROM',
  'AS',
  'AND',
  'OR',
  'CASE',
  'WHEN',
  'THEN',
  'ELSE',
  'END'
]);

/**
 * Normalizes SQL comments, string literals (replaced with '__STR__'), and quoted identifiers
 * while keeping balanced parentheses and operators intact for structural semantic analysis.
 */
function normalizeSqlForSemantics(rawSql: string): string {
  let out = '';
  let i = 0;
  const sql = rawSql || '';
  const len = sql.length;

  while (i < len) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (ch === '-' && next === '-') {
      i += 2;
      while (i < len && sql[i] !== '\n') i++;
      out += ' ';
      continue;
    }

    if (ch === '/' && next === '*') {
      let depth = 1;
      i += 2;
      while (i < len && depth > 0) {
        if (sql[i] === '/' && sql[i + 1] === '*') {
          depth++;
          i += 2;
        } else if (sql[i] === '*' && sql[i + 1] === '/') {
          depth--;
          i += 2;
        } else {
          i++;
        }
      }
      out += ' ';
      continue;
    }

    if (ch === "'") {
      i++;
      while (i < len) {
        if (sql[i] === '\\' && i + 1 < len) {
          i += 2;
        } else if (sql[i] === "'" && sql[i + 1] === "'") {
          i += 2;
        } else if (sql[i] === "'") {
          i++;
          break;
        } else {
          i++;
        }
      }
      out += "'__STR__'";
      continue;
    }

    if (ch === '"' || ch === '`' || ch === '[') {
      const closeChar = ch === '[' ? ']' : ch;
      i++;
      let ident = '';
      while (i < len) {
        if (sql[i] === closeChar && sql[i + 1] === closeChar) {
          ident += closeChar;
          i += 2;
        } else if (sql[i] === closeChar) {
          i++;
          break;
        } else {
          ident += sql[i];
          i++;
        }
      }
      out += ident.replace(/\s+/g, '_');
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

function isWordBoundary(str: string, idx: number): boolean {
  if (idx < 0 || idx >= str.length) return true;
  return !/[a-zA-Z0-9_]/.test(str[idx]);
}

function matchKeywordAt(str: string, idx: number, kw: string): boolean {
  if (!isWordBoundary(str, idx - 1)) return false;
  if (str.slice(idx, idx + kw.length).toUpperCase() !== kw) return false;
  return isWordBoundary(str, idx + kw.length);
}

/**
 * Extracts every SELECT query block (both inside CTEs / subqueries and the outer query)
 * so each SELECT scope is analyzed at its own parenthesis depth without cross-CTE false positives.
 */
function extractSelectScopes(normalizedSql: string): Array<{ sql: string; isTopLevel: boolean }> {
  const scopes: Array<{ sql: string; isTopLevel: boolean }> = [];
  const len = normalizedSql.length;
  let globalDepth = 0;

  for (let i = 0; i < len; i++) {
    const c = normalizedSql[i];
    if (c === '(') {
      globalDepth++;
      continue;
    }
    if (c === ')') {
      globalDepth = Math.max(0, globalDepth - 1);
      continue;
    }

    if (!matchKeywordAt(normalizedSql, i, 'SELECT')) continue;

    // Walk forward from this SELECT until the enclosing parenthesis closes or top-level semicolon / set operator
    let depth = 0;
    let end = len;
    for (let j = i; j < len; j++) {
      const ch = normalizedSql[j];
      if (ch === '(') {
        depth++;
      } else if (ch === ')') {
        if (depth === 0) {
          end = j;
          break;
        }
        depth--;
      } else if (depth === 0 && ch === ';') {
        end = j;
        break;
      } else if (
        depth === 0 &&
        j > i + 6 &&
        (matchKeywordAt(normalizedSql, j, 'UNION') ||
          matchKeywordAt(normalizedSql, j, 'INTERSECT') ||
          matchKeywordAt(normalizedSql, j, 'EXCEPT'))
      ) {
        end = j;
        break;
      }
    }

    scopes.push({
      sql: normalizedSql.slice(i, end).trim(),
      isTopLevel: globalDepth === 0
    });
  }

  return scopes;
}

/**
 * Splits a single SELECT scope into depth-0 clauses (SELECT, FROM, WHERE, GROUP BY, ORDER BY).
 * Nested subqueries inside (...) are skipped at depth > 0 so inner FROM/WHERE never leak out.
 */
function splitSelectClauses(scopeSql: string): SelectBlock | null {
  let depth = 0;
  const len = scopeSql.length;

  let fromIdx = -1;
  let whereIdx = -1;
  let groupIdx = -1;
  let havingIdx = -1;
  let orderIdx = -1;
  let limitIdx = -1;

  for (let i = 0; i < len; i++) {
    const ch = scopeSql[i];
    if (ch === '(') {
      depth++;
      continue;
    }
    if (ch === ')') {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth !== 0) continue;

    if (fromIdx === -1 && i > 0 && matchKeywordAt(scopeSql, i, 'FROM')) {
      fromIdx = i;
    } else if (fromIdx !== -1 && whereIdx === -1 && matchKeywordAt(scopeSql, i, 'WHERE')) {
      whereIdx = i;
    } else if (
      fromIdx !== -1 &&
      groupIdx === -1 &&
      matchKeywordAt(scopeSql, i, 'GROUP') &&
      /^\s+BY\b/i.test(scopeSql.slice(i + 5))
    ) {
      groupIdx = i;
    } else if (fromIdx !== -1 && havingIdx === -1 && matchKeywordAt(scopeSql, i, 'HAVING')) {
      havingIdx = i;
    } else if (
      fromIdx !== -1 &&
      orderIdx === -1 &&
      matchKeywordAt(scopeSql, i, 'ORDER') &&
      /^\s+BY\b/i.test(scopeSql.slice(i + 5))
    ) {
      orderIdx = i;
    } else if (
      fromIdx !== -1 &&
      limitIdx === -1 &&
      (matchKeywordAt(scopeSql, i, 'LIMIT') ||
        matchKeywordAt(scopeSql, i, 'OFFSET') ||
        matchKeywordAt(scopeSql, i, 'FETCH'))
    ) {
      limitIdx = i;
    }
  }

  if (fromIdx === -1) return null;

  const nextStop = (after: number, candidates: number[]): number => {
    const valid = candidates.filter((idx) => idx > after);
    return valid.length > 0 ? Math.min(...valid) : len;
  };

  const stops = [whereIdx, groupIdx, havingIdx, orderIdx, limitIdx];
  const selectClause = scopeSql.slice(6, fromIdx).trim();
  const fromClause = scopeSql.slice(fromIdx + 4, nextStop(fromIdx, stops)).trim();
  const whereClause =
    whereIdx !== -1
      ? scopeSql.slice(whereIdx + 5, nextStop(whereIdx, [groupIdx, havingIdx, orderIdx, limitIdx])).trim()
      : '';
  const groupByClause =
    groupIdx !== -1
      ? scopeSql
          .slice(groupIdx, nextStop(groupIdx, [havingIdx, orderIdx, limitIdx]))
          .replace(/^GROUP\s+BY\s+/i, '')
          .trim()
      : '';
  const orderByClause =
    orderIdx !== -1
      ? scopeSql
          .slice(orderIdx, nextStop(orderIdx, [limitIdx]))
          .replace(/^ORDER\s+BY\s+/i, '')
          .trim()
      : '';

  return { selectClause, fromClause, whereClause, groupByClause, orderByClause };
}

function parseTableAndAlias(segment: string): { rawTable: string; alias: string } | null {
  const trimmed = segment.trim();
  if (!trimmed || trimmed.startsWith('(')) {
    // Subquery source: (...) [AS] alias
    const closeMatch = /\)\s*(?:AS\s+)?([a-zA-Z_][a-zA-Z0-9_]*)\s*$/i.exec(trimmed);
    if (closeMatch && !RESERVED_WORDS.has(closeMatch[1].toUpperCase())) {
      const alias = closeMatch[1].toLowerCase();
      return { rawTable: alias, alias };
    }
    return null;
  }

  const m = /^([a-zA-Z_][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*)?)(?:\s+(?:AS\s+)?([a-zA-Z_][a-zA-Z0-9_]*))?/i.exec(
    trimmed
  );
  if (!m) return null;
  const rawTable = m[1];
  const candidateAlias = m[2] && !RESERVED_WORDS.has(m[2].toUpperCase()) ? m[2] : rawTable.split('.').pop()!;
  return { rawTable, alias: candidateAlias.toLowerCase() };
}

/**
 * Parses depth-0 FROM base table and JOIN chain within a SELECT scope.
 */
function parseFromAndJoins(fromClause: string): {
  base: { rawTable: string; alias: string } | null;
  joins: ParsedJoin[];
} {
  let depth = 0;
  const len = fromClause.length;
  const joinBoundaries: Array<{ start: number; kwEnd: number; joinType: ParsedJoin['joinType'] }> = [];

  for (let i = 0; i < len; i++) {
    const ch = fromClause[i];
    if (ch === '(') {
      depth++;
      continue;
    }
    if (ch === ')') {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth !== 0) continue;

    const rest = fromClause.slice(i);
    const jm =
      /^(LEFT(?:\s+OUTER)?\s+JOIN|RIGHT(?:\s+OUTER)?\s+JOIN|FULL(?:\s+OUTER)?\s+JOIN|INNER\s+JOIN|CROSS\s+JOIN|JOIN)\b/i.exec(
        rest
      );
    if (jm && isWordBoundary(fromClause, i - 1)) {
      // Avoid matching the 'JOIN' word twice if we already matched 'LEFT JOIN'
      const prev = joinBoundaries[joinBoundaries.length - 1];
      if (prev && i < prev.kwEnd) continue;

      const upper = jm[1].toUpperCase();
      const joinType: ParsedJoin['joinType'] = upper.startsWith('LEFT')
        ? 'LEFT'
        : upper.startsWith('RIGHT')
        ? 'RIGHT'
        : upper.startsWith('FULL')
        ? 'FULL'
        : upper.startsWith('CROSS')
        ? 'CROSS'
        : 'INNER';

      joinBoundaries.push({ start: i, kwEnd: i + jm[1].length, joinType });
      i += jm[1].length - 1;
    }
  }

  const baseSegment =
    joinBoundaries.length > 0 ? fromClause.slice(0, joinBoundaries[0].start) : fromClause;
  const base = parseTableAndAlias(baseSegment);

  const joins: ParsedJoin[] = [];
  for (let idx = 0; idx < joinBoundaries.length; idx++) {
    const curr = joinBoundaries[idx];
    const nextStart = idx + 1 < joinBoundaries.length ? joinBoundaries[idx + 1].start : len;
    const joinBody = fromClause.slice(curr.kwEnd, nextStart).trim();

    // Split joinBody at depth-0 ON keyword
    let onIdx = -1;
    let d = 0;
    for (let k = 0; k < joinBody.length; k++) {
      if (joinBody[k] === '(') d++;
      else if (joinBody[k] === ')') d = Math.max(0, d - 1);
      else if (d === 0 && matchKeywordAt(joinBody, k, 'ON')) {
        onIdx = k;
        break;
      }
    }

    const targetPart = onIdx !== -1 ? joinBody.slice(0, onIdx) : joinBody;
    const onClause = onIdx !== -1 ? joinBody.slice(onIdx + 2).trim() : '';
    const parsedTarget = parseTableAndAlias(targetPart);
    if (!parsedTarget) continue;

    joins.push({
      joinType: curr.joinType,
      rawTable: parsedTarget.rawTable,
      alias: parsedTarget.alias,
      onClause,
      position: idx + 1
    });
  }

  return { base, joins };
}

interface ExtractedAggregate {
  fn: 'SUM' | 'AVG' | 'COUNT' | 'MIN' | 'MAX';
  arg: string;
  filterWhere: string;
  isWindow: boolean;
}

function extractAggregates(selectClause: string): ExtractedAggregate[] {
  const aggs: ExtractedAggregate[] = [];
  const regex = /\b(SUM|AVG|COUNT|MIN|MAX)\s*\(/gi;
  let m: RegExpExecArray | null;

  while ((m = regex.exec(selectClause)) !== null) {
    const fn = m[1].toUpperCase() as ExtractedAggregate['fn'];
    const openParenIdx = m.index + m[0].length - 1;
    let depth = 1;
    let k = openParenIdx + 1;
    while (k < selectClause.length && depth > 0) {
      if (selectClause[k] === '(') depth++;
      else if (selectClause[k] === ')') depth--;
      k++;
    }
    const arg = selectClause.slice(openParenIdx + 1, k - 1).trim();
    const afterClose = selectClause.slice(k).trimStart();

    let filterWhere = '';
    let restAfterFilter = afterClose;
    if (/^FILTER\s*\(\s*WHERE\b/i.test(afterClose)) {
      const fOpen = afterClose.indexOf('(');
      let fDepth = 1;
      let fk = fOpen + 1;
      while (fk < afterClose.length && fDepth > 0) {
        if (afterClose[fk] === '(') fDepth++;
        else if (afterClose[fk] === ')') fDepth--;
        fk++;
      }
      filterWhere = afterClose.slice(fOpen + 1, fk - 1).replace(/^WHERE\b/i, '').trim();
      restAfterFilter = afterClose.slice(fk).trimStart();
    }

    const isWindow = /^OVER\s*\(/i.test(restAfterFilter);
    aggs.push({ fn, arg, filterWhere, isWindow });
  }

  return aggs;
}

/**
 * Checks if an ON clause contains a non-join filter predicate on `targetAlias`
 * (e.g. `AND p.discontinued = 0`, `AND p.status = 'active'`, `AND p.deleted_at IS NULL`).
 */
function findExtraFilterInOnClause(onClause: string, targetAlias: string): string | null {
  if (!onClause) return null;
  // Remove pure column-to-column equality predicates: a.col = b.col
  const withoutEquiJoins = onClause.replace(
    /\b[a-zA-Z_][a-zA-Z0-9_]*\.[a-zA-Z_][a-zA-Z0-9_]*\s*=\s*[a-zA-Z_][a-zA-Z0-9_]*\.[a-zA-Z_][a-zA-Z0-9_]*\b/g,
    ' __EQUI_JOIN__ '
  );

  const aliasEsc = targetAlias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const filterRegex = new RegExp(
    `\\b((?:NOT\\s+)?${aliasEsc}\\.[a-zA-Z_][a-zA-Z0-9_]*(?:\\s*(?:=|!=|<>|<=|>=|<|>|IS\\s+NOT\\s+(?:NULL|TRUE|FALSE)|IS\\s+(?:NULL|TRUE|FALSE)|NOT\\s+IN\\b|IN\\b|ILIKE\\b|LIKE\\b|BETWEEN\\b)[^)\\n]*?)?)` +
      `(?=\\s+AND\\b|\\s+OR\\b|$)`,
    'i'
  );
  const m = filterRegex.exec(withoutEquiJoins);
  if (m && m[1]) {
    const cand = m[1].replace(/__STR__/g, '...').replace(/\s+/g, ' ').trim();
    // Ensure it's either a comparison/IS/IN/LIKE/BETWEEN or an explicit NOT alias.bool_col
    if (
      /^NOT\s+/i.test(cand) ||
      /(?:=|!=|<>|<=|>=|<|>|\bIS\b|\bIN\b|\bILIKE\b|\bLIKE\b|\bBETWEEN\b)/i.test(cand)
    ) {
      return cand;
    }
  }
  return null;
}

function splitTopLevelConjuncts(whereClause: string): string[] {
  if (!whereClause) return [];
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < whereClause.length; i++) {
    const ch = whereClause[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0 && matchKeywordAt(whereClause, i, 'OR')) {
      // Top-level OR means we should not treat individual sides as strict null-rejecting conjuncts
      return [];
    } else if (depth === 0 && matchKeywordAt(whereClause, i, 'AND')) {
      parts.push(whereClause.slice(start, i).trim());
      start = i + 3;
      i += 2;
    }
  }
  const tail = whereClause.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function extractReferencedAliases(
  expr: string,
  aliasToColumns?: Map<string, Set<string>>
): Set<string> {
  const out = new Set<string>();
  const qualRegex = /\b([a-zA-Z_][a-zA-Z0-9_]*)\.([a-zA-Z_][a-zA-Z0-9_]*)\b/g;
  let m: RegExpExecArray | null;
  while ((m = qualRegex.exec(expr)) !== null) {
    out.add(m[1].toLowerCase());
  }

  // Resolve unqualified column identifiers against schema tables in scope when available
  if (aliasToColumns && aliasToColumns.size > 0) {
    const withoutQual = expr.replace(/\b[a-zA-Z_][a-zA-Z0-9_]*\.[a-zA-Z_][a-zA-Z0-9_]*\b/g, ' ');
    const tokRegex = /\b([a-zA-Z_][a-zA-Z0-9_]*)\b/g;
    while ((m = tokRegex.exec(withoutQual)) !== null) {
      const tok = m[1].toLowerCase();
      if (RESERVED_WORDS.has(tok.toUpperCase())) continue;
      const owners: string[] = [];
      for (const [alias, cols] of aliasToColumns.entries()) {
        if (cols.has(tok)) owners.push(alias);
      }
      if (owners.length === 1) {
        out.add(owners[0]);
      }
    }
  }

  return out;
}

function resolveTableColumns(rawTable: string, schema?: DatabaseSchema | null): Set<string> | null {
  if (!schema) return null;
  const norm = rawTable.toLowerCase();
  const short = norm.split('.').pop() || norm;
  const tbl =
    schema.tables.find((t) => t.fullName.toLowerCase() === norm) ||
    schema.tables.find((t) => t.name.toLowerCase() === short);
  if (!tbl) return null;
  return new Set(tbl.columns.map((c) => c.name.toLowerCase()));
}

/**
 * Deterministically analyzes a SQL query for semantic / logical pitfalls that syntactic
 * and schema-name checks cannot catch (such as LEFT JOIN filters not controlling SUM,
 * WHERE predicates cancelling LEFT JOINs, INNER JOINs breaking outer join chains, and COUNT(*) over LEFT JOIN).
 */
export function analyzeSqlSemantics(
  rawSql: string,
  schema?: DatabaseSchema | null
): SqlSemanticCheckResult {
  if (!rawSql?.trim()) {
    return { passed: true, issues: [], assumptions: [], hasJoinsOrAggregations: false };
  }

  const normalized = normalizeSqlForSemantics(rawSql);
  const scopes = extractSelectScopes(normalized);
  const issues: SqlSemanticIssue[] = [];
  const seenCodes = new Set<string>();
  const assumptionsSet = new Set<string>();
  let hasJoinsOrAggregations = false;

  const addIssue = (issue: SqlSemanticIssue, dedupeKey: string) => {
    if (seenCodes.has(dedupeKey)) return;
    seenCodes.add(dedupeKey);
    issues.push(issue);
  };

  for (let sIdx = 0; sIdx < scopes.length; sIdx++) {
    const parsed = splitSelectClauses(scopes[sIdx].sql);
    if (!parsed) continue;

    const { base, joins } = parseFromAndJoins(parsed.fromClause);
    const aggs = extractAggregates(parsed.selectClause);

    if (joins.length > 0 || aggs.length > 0 || Boolean(parsed.groupByClause)) {
      hasJoinsOrAggregations = true;
    }

    if (!base || joins.length === 0) continue;

    const aliasPositions = new Map<string, number>();
    const aliasToColumns = new Map<string, Set<string>>();
    aliasPositions.set(base.alias, 0);
    const baseCols = resolveTableColumns(base.rawTable, schema);
    if (baseCols) aliasToColumns.set(base.alias, baseCols);

    for (const j of joins) {
      aliasPositions.set(j.alias, j.position);
      const jCols = resolveTableColumns(j.rawTable, schema);
      if (jCols) aliasToColumns.set(j.alias, jCols);
    }

    // Track aliases that can be NULL due to a LEFT JOIN
    const nullableLeftAliases = new Set<string>();
    for (const j of joins) {
      if (j.joinType === 'LEFT') {
        nullableLeftAliases.add(j.alias);
      }
    }

    // Record key assumptions on the outer query
    const isOuterSelect = scopes[sIdx].isTopLevel;
    if (isOuterSelect && nullableLeftAliases.size > 0) {
      assumptionsSet.add(
        `Conserva filas de ${base.rawTable} sin registros relacionados (LEFT JOIN).`
      );
    }
    if (
      isOuterSelect &&
      /\b(?:COALESCE|ISNULL|IFNULL)\s*\(\s*(?:SUM|AVG|COUNT|[a-zA-Z_][a-zA-Z0-9_.]*)/i.test(parsed.selectClause)
    ) {
      assumptionsSet.add('Convierte montos sin coincidencias (NULL) en 0.');
    }
    if (
      isOuterSelect &&
      aggs.some((a) => /\bCASE\s+WHEN\b/i.test(a.arg) || Boolean(a.filterWhere))
    ) {
      assumptionsSet.add('Filtra líneas dentro de la agregación sin excluir filas principales.');
    }
    if (isOuterSelect && parsed.orderByClause && parsed.orderByClause.includes(',')) {
      const orderCols = parsed.orderByClause
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean);
      if (orderCols.length >= 2) {
        assumptionsSet.add(`Desempate determinista en ORDER BY (${orderCols.slice(1).join(', ')}).`);
      }
    }

    // RULE 1: LEFT JOIN with filter in ON that fails to control an upstream SUM/AVG/COUNT
    for (const j of joins) {
      if (j.joinType !== 'LEFT') continue;
      const extraOnFilter = findExtraFilterInOnClause(j.onClause, j.alias);
      if (!extraOnFilter) continue;

      // Collect downstream aliases that depend exclusively on j.alias (if j becomes NULL, they become NULL too)
      const dependentOnJ = new Set<string>([j.alias]);
      for (const later of joins) {
        if (later.position <= j.position) continue;
        const refs = extractReferencedAliases(later.onClause, aliasToColumns);
        refs.delete(later.alias);
        if (refs.size > 0 && Array.from(refs).every((r) => dependentOnJ.has(r))) {
          dependentOnJ.add(later.alias);
        }
      }

      for (const agg of aggs) {
        const combinedAggExpr = `${agg.arg} ${agg.filterWhere}`;
        const aggRefs = extractReferencedAliases(combinedAggExpr, aliasToColumns);
        const touchesFilteredChain = Array.from(aggRefs).some((r) => dependentOnJ.has(r));
        if (touchesFilteredChain) continue;

        const touchesUpstreamAlias =
          agg.arg.trim() === '*' ||
          Array.from(aggRefs).some((r) => {
            const pos = aliasPositions.get(r);
            return pos !== undefined && pos < j.position;
          });

        if (touchesUpstreamAlias) {
          addIssue(
            {
              code: 'unfiltered_left_join_agg',
              severity: 'high',
              summary: `Filtro "${extraOnFilter}" en LEFT JOIN de ${j.rawTable} no excluye filas en ${agg.fn}(...): solo deja ${j.alias}.* en NULL y sobreestima el cálculo.`,
              retryHint:
                `ERROR SEMÁNTICO CRÍTICO: Pusiste "${extraOnFilter}" en el ON del LEFT JOIN de ${j.rawTable} (${j.alias}), pero calculas ${agg.fn}(${agg.arg}) sobre tablas previas sin condicionar por ${j.alias}. ` +
                `Eso NO excluye las filas filtradas del ${agg.fn} (solo deja ${j.alias}.* en NULL y sigue sumando las líneas excluidas). ` +
                `Corrige usando CASE WHEN ${extraOnFilter} THEN ... ELSE 0 END dentro del ${agg.fn}(...) (quitando "${extraOnFilter}" del ON), O pre-filtrando con INNER JOIN + WHERE en un CTE y haciendo LEFT JOIN desde ${base.rawTable} hacia ese CTE.`
            },
            `unfiltered_left_join_agg:${j.alias}:${agg.fn}`
          );
        }
      }
    }

    // RULE 2: Strict WHERE filter on a LEFT JOIN alias cancels the LEFT JOIN (drops unmatched base rows)
    if (nullableLeftAliases.size > 0 && parsed.whereClause) {
      const conjuncts = splitTopLevelConjuncts(parsed.whereClause);
      for (const conj of conjuncts) {
        if (/\bOR\b/i.test(conj) || /\b(?:COALESCE|ISNULL|IFNULL)\s*\(/i.test(conj)) continue;
        if (/\bIS\s+(?:NOT\s+)?DISTINCT\s+FROM\b/i.test(conj)) continue;
        if (/\bIS\s+NULL\b/i.test(conj) && !/\bIS\s+NOT\s+NULL\b/i.test(conj)) continue;

        for (const leftAlias of nullableLeftAliases) {
          const aliasEsc = leftAlias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const strictPredRegex = new RegExp(
            `(?:\\bNOT\\s+${aliasEsc}\\.[a-zA-Z_][a-zA-Z0-9_]*\\b|\\b${aliasEsc}\\.[a-zA-Z_][a-zA-Z0-9_]*\\s*(?:=|!=|<>|<=|>=|<|>|IS\\s+NOT\\s+(?:NULL|TRUE|FALSE)|IS\\s+(?:TRUE|FALSE)|NOT\\s+IN\\b|IN\\b|ILIKE\\b|LIKE\\b|BETWEEN\\b))`,
            'i'
          );
          if (strictPredRegex.test(conj)) {
            const joinObj = joins.find((x) => x.alias === leftAlias);
            addIssue(
              {
                code: 'null_rejected_left_join',
                severity: 'high',
                summary: `Filtro WHERE sobre "${leftAlias}." descarta los NULL y anula el LEFT JOIN de ${joinObj?.rawTable || leftAlias} (excluye filas de ${base.rawTable} sin coincidencias).`,
                retryHint:
                  `ERROR SEMÁNTICO CRÍTICO: Usaste LEFT JOIN en ${joinObj?.rawTable || leftAlias} (${leftAlias}), pero el filtro en WHERE (${conj}) rechaza NULL y elimina las filas de ${base.rawTable} sin coincidencias. ` +
                  `Si debes conservar filas de ${base.rawTable} sin coincidencias, mueve el filtro a un CTE pre-filtrado antes del LEFT JOIN o usa agregación condicional con CASE WHEN.`
              },
              `null_rejected_left_join:${leftAlias}`
            );
          }
        }
      }
    }

    // RULE 3: Downstream INNER JOIN connected solely to a LEFT JOIN alias breaks the outer join chain
    if (nullableLeftAliases.size > 0) {
      for (const j of joins) {
        if (j.joinType !== 'INNER' || !j.onClause) continue;
        const onRefs = extractReferencedAliases(j.onClause);
        onRefs.delete(j.alias);
        if (onRefs.size > 0 && Array.from(onRefs).every((r) => nullableLeftAliases.has(r))) {
          addIssue(
            {
              code: 'inner_join_breaks_left_join',
              severity: 'high',
              summary: `El INNER JOIN con ${j.rawTable} depende de una tabla en LEFT JOIN (${Array.from(onRefs).join(', ')}) y elimina las filas de ${base.rawTable} sin coincidencias.`,
              retryHint:
                `ERROR SEMÁNTICO: ${j.rawTable} usa INNER JOIN contra ${Array.from(onRefs).join(', ')} que venía de un LEFT JOIN; eso descarta los registros de ${base.rawTable} con NULL. ` +
                `Cambia ${j.rawTable} a LEFT JOIN (condicionando el SUM/COUNT con CASE WHEN si hay filtros) o agrupa el detalle en un CTE y haz LEFT JOIN desde ${base.rawTable}.`
            },
            `inner_join_breaks_left_join:${j.alias}`
          );
        }
      }
    }

    // RULE 4: COUNT(*) over LEFT JOIN + GROUP BY counts unmatched parent rows as 1 instead of 0
    if (nullableLeftAliases.size > 0 && parsed.groupByClause && !/\bIS\s+NULL\b/i.test(parsed.whereClause)) {
      const badCountStar = aggs.find(
        (a) =>
          a.fn === 'COUNT' &&
          !a.isWindow &&
          !a.filterWhere &&
          (a.arg.trim() === '*' || a.arg.trim() === '1')
      );
      if (badCountStar) {
        const firstLeft = joins.find((j) => j.joinType === 'LEFT');
        addIssue(
          {
            code: 'count_star_over_left_join',
            severity: 'medium',
            summary: `COUNT(*) con LEFT JOIN devuelve 1 en lugar de 0 para registros de ${base.rawTable} sin coincidencias; usa COUNT(${firstLeft?.alias || 'detalle'}.id).`,
            retryHint:
              `ERROR SEMÁNTICO: Usaste COUNT(*) con LEFT JOIN y GROUP BY; para registros de ${base.rawTable} sin coincidencias devolverá 1 en vez de 0. ` +
              `Usa COUNT(${firstLeft?.alias || 'tabla_derecha'}.<columna_pk>) para contar únicamente coincidencias reales.`
          },
          `count_star_over_left_join:${sIdx}`
        );
      }
    }
  }

  return {
    passed: issues.length === 0,
    issues,
    assumptions: Array.from(assumptionsSet),
    hasJoinsOrAggregations
  };
}
