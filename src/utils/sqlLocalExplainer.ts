import { checkReadOnlySqlLexical } from '../../electron/services/sqlLexicalCheck';
import { validateSqlAgainstSchema } from '../../electron/services/schemaGrounding';
import { analyzeSqlSemantics } from '../../electron/services/sqlSemanticCheck';
import { DatabaseSchema } from '../types';

function stripCommentsAndStrings(sql: string): string {
  return (sql || '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\r\n]*/g, ' ')
    .replace(/'(?:''|[^'])*'/g, "''");
}

function summarizeClause(cleaned: string, regex: RegExp, maxLen = 70): string | null {
  const m = regex.exec(cleaned);
  if (!m || !m[1]) return null;
  const compact = m[1].replace(/\s+/g, ' ').trim();
  if (!compact) return null;
  return compact.length > maxLen ? `${compact.slice(0, maxLen - 3).trimEnd()}...` : compact;
}

/**
 * Generates a short, deterministic 3-to-4-line plain-Spanish summary of a SQL query
 * without calling any external AI provider.
 */
export function buildLocalSqlBreakdown(
  sql: string,
  schema: DatabaseSchema | null | undefined
): string[] {
  const lines: string[] = [];
  const cleaned = stripCommentsAndStrings(sql).replace(/\s+/g, ' ').trim();
  const readOnly = checkReadOnlySqlLexical(sql);
  const grounding = validateSqlAgainstSchema(sql, schema);
  const semantics = analyzeSqlSemantics(sql, schema);

  // 1. Source tables & JOINs
  const joinMatches = cleaned.match(/\b(?:INNER|LEFT|RIGHT|FULL|CROSS)?\s*JOIN\b/gi) || [];
  if (grounding.checkedTables.length > 0) {
    const formattedTables = grounding.checkedTables.slice(0, 4).map((fullName) => {
      const meta = schema?.tables.find(
        (t) => t.fullName.toLowerCase() === fullName.toLowerCase() || t.name.toLowerCase() === fullName.toLowerCase()
      );
      return meta ? `${meta.fullName} (~${meta.rowCount.toLocaleString()} filas)` : fullName;
    });
    const extra = grounding.checkedTables.length > 4 ? ` y ${grounding.checkedTables.length - 4} más` : '';
    if (joinMatches.length > 0) {
      lines.push(
        `Combina ${formattedTables.join(', ')}${extra} usando ${joinMatches.length} unión${joinMatches.length === 1 ? '' : 'es'} JOIN.`
      );
    } else {
      lines.push(`Consulta ${formattedTables.join(', ')}${extra}.`);
    }
  } else if (grounding.unknownTables.length > 0) {
    lines.push(
      `Referencia tablas fuera del esquema cargado: ${grounding.unknownTables.slice(0, 3).join(', ')}.`
    );
  } else if (/^WITH\b/i.test(cleaned)) {
    lines.push('Usa una consulta temporal (CTE) para preparar los datos antes del resultado final.');
  } else {
    lines.push('Ejecuta una consulta directa sobre la base de datos conectada.');
  }

  // 2. Filters, aggregations or grouping
  const whereSnippet = summarizeClause(
    cleaned,
    /\bWHERE\s+(.+?)(?=\bGROUP\s+BY\b|\bHAVING\b|\bORDER\s+BY\b|\bLIMIT\b|\bOFFSET\b|\bFETCH\b|;|$)/i
  );
  const groupSnippet = summarizeClause(
    cleaned,
    /\bGROUP\s+BY\s+(.+?)(?=\bHAVING\b|\bORDER\s+BY\b|\bLIMIT\b|\bOFFSET\b|\bFETCH\b|;|$)/i,
    55
  );
  const aggFunctions = Array.from(
    new Set((cleaned.match(/\b(COUNT|SUM|AVG|MIN|MAX)\s*\(/gi) || []).map((f) => f.replace(/\s*\($/, '').toUpperCase()))
  );

  if (whereSnippet && groupSnippet) {
    lines.push(`Filtra por (${whereSnippet}) y agrupa por ${groupSnippet}.`);
  } else if (whereSnippet) {
    lines.push(`Aplica filtro WHERE: ${whereSnippet}.`);
  } else if (groupSnippet) {
    lines.push(
      `Agrupa resultados por ${groupSnippet}${aggFunctions.length ? ` calculando ${aggFunctions.join(', ')}` : ''}.`
    );
  } else if (aggFunctions.length > 0) {
    lines.push(`Calcula agregaciones (${aggFunctions.join(', ')}) sobre los registros seleccionados.`);
  }

  // 3. Ordering & row limit
  const orderSnippet = summarizeClause(
    cleaned,
    /\bORDER\s+BY\s+(.+?)(?=\bLIMIT\b|\bOFFSET\b|\bFETCH\b|;|$)/i,
    55
  );
  const limitMatch = /\bLIMIT\s+(\d+)/i.exec(cleaned) || /\bTOP\s*\(?(\d+)\)?/i.exec(cleaned);
  const limitNum = limitMatch ? limitMatch[1] : null;

  if (orderSnippet && limitNum) {
    lines.push(`Ordena por ${orderSnippet} y limita el resultado a ${limitNum} fila(s).`);
  } else if (orderSnippet) {
    lines.push(`Ordena los resultados por ${orderSnippet}.`);
  } else if (limitNum) {
    lines.push(`Limita la vista a un máximo de ${limitNum} fila(s).`);
  }

  // 4. Semantic alert, assumptions, or schema/read-only status (keep total <= 4 short lines)
  if (!readOnly.allowed) {
    lines.push('Script de referencia: solo para copiar en tu consola o SSMS (ejecución bloqueada aquí).');
  } else if (!semantics.passed && semantics.issues.length > 0) {
    lines.push(`Alerta lógica: ${semantics.issues[0].summary}`);
  } else if (!grounding.verified && grounding.unverifiedRefs.length > 0) {
    lines.push(`Revisar nombres: ${grounding.unverifiedRefs.slice(0, 3).join(', ')} no figura en el esquema.`);
  } else if (semantics.assumptions.length > 0) {
    lines.push(`Supuesto: ${semantics.assumptions.slice(0, 2).join(' ')}`);
  } else if (lines.length < 4) {
    lines.push('Tablas verificadas en el esquema actual (consulta de solo lectura).');
  }

  return lines.slice(0, 4);
}
