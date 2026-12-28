import { Parser } from 'node-sql-parser';

export interface ValidationResult {
  allowed: boolean;
  reason?: string;
  sanitizedSql?: string;
}

const FORBIDDEN_KEYWORDS = [
  'INSERT',
  'UPDATE',
  'DELETE',
  'MERGE',
  'DROP',
  'TRUNCATE',
  'ALTER',
  'CREATE',
  'EXEC',
  'EXECUTE',
  'SP_EXECUTESQL',
  'GRANT',
  'REVOKE',
  'DENY',
  'BACKUP',
  'RESTORE',
  'SHUTDOWN',
  'KILL',
  'DBCC',
  'BULK',
  'OPENROWSET',
  'OPENDATASOURCE',
  'OPENQUERY',
  'RECONFIGURE',
  'WAITFOR',
  'INTO',
  'WRITETEXT',
  'UPDATETEXT',
  'SETUSER',
  'XP_CMDSHELL',
  'BEGIN\\s+TRAN',
  'COMMIT',
  'ROLLBACK'
];

const FORBIDDEN_REGEX = new RegExp(`\\b(${FORBIDDEN_KEYWORDS.join('|')})\\b`, 'i');

/**
 * Strips SQL single-line comments (--), block comments (/* ... *\/), and
 * single-quoted string literals ('...') so keyword checks cannot be bypassed
 * or triggered by text values inside quotes.
 */
export function stripCommentsAndStrings(sql: string): string {
  let out = '';
  let i = 0;
  const len = sql.length;

  while (i < len) {
    const ch = sql[i];
    const next = sql[i + 1];

    // Single-line comment
    if (ch === '-' && next === '-') {
      i += 2;
      while (i < len && sql[i] !== '\n') i++;
      out += ' ';
      continue;
    }

    // Block comment (supports nesting in T-SQL)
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

    // Single-quoted string literal (handles '' escape)
    if (ch === "'") {
      i++;
      while (i < len) {
        if (sql[i] === "'" && sql[i + 1] === "'") {
          i += 2;
        } else if (sql[i] === "'") {
          i++;
          break;
        } else {
          i++;
        }
      }
      out += " '' ";
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

const parser = new Parser();

/**
 * Strictly enforces read-only SQL (SELECT / WITH ... SELECT only).
 * Any DML, DDL, stored procedure execution, SELECT INTO, or multi-statement
 * injection is unconditionally rejected.
 */
export function validateReadOnlySql(rawSql: string): ValidationResult {
  const trimmed = rawSql.trim();
  if (!trimmed) {
    return { allowed: false, reason: 'La consulta SQL está vacía.' };
  }

  const stripped = stripCommentsAndStrings(trimmed).trim();
  if (!stripped) {
    return { allowed: false, reason: 'La consulta solo contiene comentarios.' };
  }

  // Reject multiple statements separated by semicolons
  const withoutTrailingSemicolons = stripped.replace(/;+\s*$/, '');
  if (withoutTrailingSemicolons.includes(';')) {
    return {
      allowed: false,
      reason: 'Solo se permite una instrucción SELECT por ejecución (se detectaron múltiples sentencias separadas por ";").'
    };
  }

  // Must start with SELECT or WITH (CTE)
  if (!/^(SELECT|WITH)\b/i.test(withoutTrailingSemicolons)) {
    const firstWord = withoutTrailingSemicolons.split(/\s+/)[0]?.toUpperCase() || 'DESCONOCIDO';
    return {
      allowed: false,
      reason: `Modo solo lectura estricto: la sentencia "${firstWord}" está bloqueada. Solo se permiten consultas SELECT.`
    };
  }

  // If CTE (WITH ...), must contain SELECT
  if (/^WITH\b/i.test(withoutTrailingSemicolons) && !/\bSELECT\b/i.test(withoutTrailingSemicolons)) {
    return {
      allowed: false,
      reason: 'Una consulta CTE (WITH) debe finalizar con una sentencia SELECT.'
    };
  }

  // Reject any forbidden write/DDL/exec keyword
  const forbiddenMatch = withoutTrailingSemicolons.match(FORBIDDEN_REGEX);
  if (forbiddenMatch) {
    return {
      allowed: false,
      reason: `Modo solo lectura estricto: palabra clave bloqueada detectada ("${forbiddenMatch[0].toUpperCase()}").`
    };
  }

  // Secondary AST check using node-sql-parser (TransactSQL dialect)
  try {
    const ast = parser.astify(trimmed, { database: 'TransactSQL' });
    const nodes = Array.isArray(ast) ? ast : [ast];
    for (const node of nodes) {
      if (!node || typeof node !== 'object' || node.type !== 'select') {
        return {
          allowed: false,
          reason: 'El analizador AST de T-SQL detectó una instrucción distinta a SELECT.'
        };
      }
      if ('into' in node && (node as { into?: { position?: string } }).into?.position) {
        return {
          allowed: false,
          reason: 'SELECT INTO está bloqueado en modo solo lectura estricto.'
        };
      }
    }
  } catch {
    // Some valid SQL Server DMVs / T-SQL hints (e.g. OPTION (RECOMPILE)) are not
    // supported by node-sql-parser. Because the strict comment/string-stripped
    // whitelist + forbidden-keyword check already passed, we safely allow it.
  }

  return {
    allowed: true,
    sanitizedSql: trimmed
  };
}
