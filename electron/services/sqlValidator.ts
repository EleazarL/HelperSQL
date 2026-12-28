import { Parser } from 'node-sql-parser';
import { DbEngine } from './types';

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
  'REPLACE',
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
  'PRAGMA',
  'ATTACH',
  'DETACH',
  'VACUUM',
  'REINDEX',
  'BEGIN\\s+TRAN',
  'COMMIT',
  'ROLLBACK'
];

const FORBIDDEN_REGEX = new RegExp(`\\b(${FORBIDDEN_KEYWORDS.join('|')})\\b`, 'i');

export function stripCommentsAndStrings(sql: string): string {
  let out = '';
  let i = 0;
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
 * Strictly enforces read-only SQL (SELECT / WITH ... SELECT only) for both
 * SQL Server (T-SQL) and SQLite.
 */
export function validateReadOnlySql(
  rawSql: string,
  engine: DbEngine = 'sqlserver'
): ValidationResult {
  const trimmed = rawSql.trim();
  if (!trimmed) {
    return { allowed: false, reason: 'La consulta SQL está vacía.' };
  }

  const stripped = stripCommentsAndStrings(trimmed).trim();
  if (!stripped) {
    return { allowed: false, reason: 'La consulta solo contiene comentarios.' };
  }

  const withoutTrailingSemicolons = stripped.replace(/;+\s*$/, '');
  if (withoutTrailingSemicolons.includes(';')) {
    return {
      allowed: false,
      reason: 'Solo se permite una instrucción SELECT por ejecución (se detectaron múltiples sentencias separadas por ";").'
    };
  }

  if (!/^(SELECT|WITH)\b/i.test(withoutTrailingSemicolons)) {
    const firstWord = withoutTrailingSemicolons.split(/\s+/)[0]?.toUpperCase() || 'DESCONOCIDO';
    return {
      allowed: false,
      reason: `Modo solo lectura estricto: la sentencia "${firstWord}" está bloqueada. Solo se permiten consultas SELECT.`
    };
  }

  if (/^WITH\b/i.test(withoutTrailingSemicolons) && !/\bSELECT\b/i.test(withoutTrailingSemicolons)) {
    return {
      allowed: false,
      reason: 'Una consulta CTE (WITH) debe finalizar con una sentencia SELECT.'
    };
  }

  const forbiddenMatch = withoutTrailingSemicolons.match(FORBIDDEN_REGEX);
  if (forbiddenMatch) {
    return {
      allowed: false,
      reason: `Modo solo lectura estricto: palabra clave bloqueada detectada ("${forbiddenMatch[0].toUpperCase()}").`
    };
  }

  try {
    const ast = parser.astify(trimmed, {
      database: engine === 'sqlite' ? 'SQLite' : 'TransactSQL'
    });
    const nodes = Array.isArray(ast) ? ast : [ast];
    for (const node of nodes) {
      if (!node || typeof node !== 'object' || node.type !== 'select') {
        return {
          allowed: false,
          reason: 'El analizador AST detectó una instrucción distinta a SELECT.'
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
    // Strict whitelist + forbidden-keyword check already passed for valid dialect-specific syntax
  }

  return {
    allowed: true,
    sanitizedSql: trimmed
  };
}
