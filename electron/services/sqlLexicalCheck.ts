export interface LexicalValidationResult {
  allowed: boolean;
  reason?: string;
  sanitizedSql?: string;
}

const FORBIDDEN_PATTERNS = [
  // Standard DML / DDL
  'INSERT',
  'UPDATE',
  'DELETE',
  'MERGE',
  'REPLACE\\s+INTO',
  'DROP',
  'TRUNCATE',
  'ALTER',
  'CREATE',
  'RENAME',
  // Stored procedures / execution / admin
  'EXEC',
  'EXECUTE',
  'CALL',
  'DO',
  'SP_EXECUTESQL',
  'SP_OA[A-Z0-9_]*',
  'XP_[A-Z0-9_]*',
  'GRANT',
  'REVOKE',
  'DENY',
  'BACKUP',
  'RESTORE',
  'SHUTDOWN',
  'KILL',
  'DBCC',
  'BULK',
  // External / file / SSRF access (SQL Server, PostgreSQL, MySQL)
  'OPENROWSET',
  'OPENDATASOURCE',
  'OPENQUERY',
  'OPEN\\s+(?:MASTER|SYMMETRIC|ASYMMETRIC)',
  'COPY',
  'LOAD\\s+(?:DATA|XML)',
  'INTO\\s+(?:OUTFILE|DUMPFILE)',
  'OUTFILE',
  'DUMPFILE',
  'PG_READ_FILE',
  'PG_READ_BINARY_FILE',
  'PG_LS_DIR',
  'PG_STAT_FILE',
  'PG_EXECUTE_SERVER_PROGRAM',
  'LO_IMPORT',
  'LO_EXPORT',
  'LO_UNLINK',
  'DBLINK(?:_EXEC|_CONNECT)?',
  'PG_TERMINATE_BACKEND',
  'PG_CANCEL_BACKEND',
  'PG_RELOAD_CONF',
  'PG_SLEEP',
  'SLEEP',
  'BENCHMARK',
  // Server state / locking / maintenance
  'RECONFIGURE',
  'WAITFOR',
  'INTO',
  'WRITETEXT',
  'UPDATETEXT',
  'READTEXT',
  'SETUSER',
  'EXECUTE\\s+AS',
  'REVERT',
  'PRAGMA',
  'ATTACH',
  'DETACH',
  'VACUUM',
  'ANALYZE',
  'CLUSTER',
  'REINDEX',
  'REFRESH',
  'LISTEN',
  'NOTIFY',
  'LOCK',
  'UNLOCK',
  'FLUSH',
  'RESET',
  'PURGE',
  'OPTIMIZE',
  'REPAIR',
  'HANDLER',
  'FOR\\s+(?:UPDATE|NO\\s+KEY\\s+UPDATE|SHARE|KEY\\s+SHARE)',
  'LOAD_EXTENSION',
  'DISABLE\\s+TRIGGER',
  'ENABLE\\s+TRIGGER',
  'CHECKPOINT',
  'USE',
  'DECLARE',
  'SET',
  'CURSOR',
  'FETCH\\s+(?:(?:NEXT|PRIOR|FIRST|LAST)\\s+)?FROM',
  'DEALLOCATE',
  'WHILE',
  'GOTO',
  'RAISERROR',
  'THROW',
  'SEND\\s+ON\\s+CONVERSATION',
  'BEGIN\\s+(?:DISTRIBUTED\\s+)?TRAN(?:SACTION)?',
  'START\\s+TRANSACTION',
  'SAVE\\s+TRAN(?:SACTION)?',
  'SAVEPOINT',
  'COMMIT',
  'ROLLBACK'
];

const FORBIDDEN_REGEX = new RegExp(`\\b(${FORBIDDEN_PATTERNS.join('|')})\\b`, 'i');
const GO_BATCH_REGEX = /^\s*GO(?:\s+\d+)?\s*$/im;
const PG_DOLLAR_QUOTE_REGEX = /\$[A-Za-z0-9_]*\$/;

export interface StripResult {
  text: string;
  unclosedComment: boolean;
  unclosedString: boolean;
  unclosedIdentifier: boolean;
}

/**
 * Strips SQL comments (--, # in MySQL, and nested /* ... *\/), single-quoted string literals ('...'),
 * bracketed T-SQL identifiers ([...]), double-quoted identifiers ("..."), and MySQL backticks (`...`),
 * replacing literals with '' and delimited identifiers with __ident__ so keywords inside
 * data or column names do not cause false positives and comments cannot mask commands.
 */
export function inspectAndStripSql(sql: string): StripResult {
  let out = '';
  let i = 0;
  const len = sql.length;
  let unclosedComment = false;
  let unclosedString = false;
  let unclosedIdentifier = false;

  while (i < len) {
    const ch = sql[i];
    const next = sql[i + 1];

    // Single-line comment: -- ...
    if (ch === '-' && next === '-') {
      i += 2;
      while (i < len && sql[i] !== '\n') i++;
      out += ' ';
      continue;
    }

    // Nested block comment: /* ... */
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
      if (depth > 0) unclosedComment = true;
      out += ' ';
      continue;
    }

    // Single-quoted string literal (handles '' and backslash escapes in MySQL/Postgres E'...')
    if (ch === "'") {
      i++;
      let closed = false;
      while (i < len) {
        if (sql[i] === '\\' && i + 1 < len) {
          i += 2;
        } else if (sql[i] === "'" && sql[i + 1] === "'") {
          i += 2;
        } else if (sql[i] === "'") {
          i++;
          closed = true;
          break;
        } else {
          i++;
        }
      }
      if (!closed) unclosedString = true;
      out += " '' ";
      continue;
    }

    // Bracketed T-SQL identifier: [ column ] (with ]] escape)
    if (ch === '[') {
      i++;
      let closed = false;
      while (i < len) {
        if (sql[i] === ']' && sql[i + 1] === ']') {
          i += 2;
        } else if (sql[i] === ']') {
          i++;
          closed = true;
          break;
        } else {
          i++;
        }
      }
      if (!closed) unclosedIdentifier = true;
      out += ' __ident__ ';
      continue;
    }

    // Double-quoted identifier: "column" (with "" escape)
    if (ch === '"') {
      i++;
      let closed = false;
      while (i < len) {
        if (sql[i] === '"' && sql[i + 1] === '"') {
          i += 2;
        } else if (sql[i] === '"') {
          i++;
          closed = true;
          break;
        } else {
          i++;
        }
      }
      if (!closed) unclosedIdentifier = true;
      out += ' __ident__ ';
      continue;
    }

    // Backtick-quoted MySQL identifier: `column` (with `` escape)
    if (ch === '`') {
      i++;
      let closed = false;
      while (i < len) {
        if (sql[i] === '`' && sql[i + 1] === '`') {
          i += 2;
        } else if (sql[i] === '`') {
          i++;
          closed = true;
          break;
        } else {
          i++;
        }
      }
      if (!closed) unclosedIdentifier = true;
      out += ' __ident__ ';
      continue;
    }

    out += ch;
    i++;
  }

  return { text: out, unclosedComment, unclosedString, unclosedIdentifier };
}

export function stripCommentsAndStrings(sql: string): string {
  return inspectAndStripSql(sql).text;
}

/**
 * Pure zero-dependency lexical read-only validator usable in both Electron main
 * process and React renderer (to detect copy-only write scripts vs executable SELECTs).
 */
export function checkReadOnlySqlLexical(rawSql: string): LexicalValidationResult {
  const trimmed = (rawSql || '').trim();
  if (!trimmed) {
    return { allowed: false, reason: 'La consulta SQL está vacía.' };
  }

  const inspected = inspectAndStripSql(trimmed);
  if (inspected.unclosedComment) {
    return {
      allowed: false,
      reason: 'Modo solo lectura estricto: comentario de bloque "/*" sin cerrar.'
    };
  }
  if (inspected.unclosedString) {
    return {
      allowed: false,
      reason: 'Modo solo lectura estricto: cadena de texto con comilla simple sin cerrar.'
    };
  }
  if (inspected.unclosedIdentifier) {
    return {
      allowed: false,
      reason: 'Modo solo lectura estricto: identificador entre corchetes o comillas dobles sin cerrar.'
    };
  }

  const stripped = inspected.text.trim();
  if (!stripped) {
    return { allowed: false, reason: 'La consulta solo contiene comentarios.' };
  }

  if (GO_BATCH_REGEX.test(stripped)) {
    return {
      allowed: false,
      reason: 'Modo solo lectura estricto: no se permiten múltiples lotes separados por "GO".'
    };
  }

  if (PG_DOLLAR_QUOTE_REGEX.test(stripped)) {
    return {
      allowed: false,
      reason: 'Modo solo lectura estricto: los bloques con delimitadores "$$" están bloqueados.'
    };
  }

  const withoutTrailingSemicolons = stripped.replace(/;+\s*$/, '');
  if (withoutTrailingSemicolons.includes(';')) {
    return {
      allowed: false,
      reason:
        'Solo se permite una instrucción SELECT por ejecución (se detectaron múltiples sentencias separadas por ";").'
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
    const detected = forbiddenMatch[0].replace(/\s+/g, ' ').toUpperCase();
    return {
      allowed: false,
      reason: `Modo solo lectura estricto: operación o palabra clave bloqueada detectada ("${detected}").`
    };
  }

  return {
    allowed: true,
    sanitizedSql: trimmed
  };
}

/**
 * Splits a multi-statement SQL block into individual statements ONLY when every
 * statement is an independent, valid read-only SELECT/WITH query.
 * If any statement is non-read-only (e.g. INSERT/UPDATE/DELETE/DDL/BEGIN TRAN),
 * returns an empty array so the caller keeps the script intact as copy-only.
 */
export function splitReadOnlySqlStatements(rawSql: string): string[] {
  const input = (rawSql || '').trim();
  if (!input) return [];

  const statements: string[] = [];
  let start = 0;
  let i = 0;
  const len = input.length;

  while (i < len) {
    const ch = input[i];
    const next = input[i + 1];

    // Single-line comment
    if (ch === '-' && next === '-') {
      i += 2;
      while (i < len && input[i] !== '\n') i++;
      continue;
    }

    // Nested block comment
    if (ch === '/' && next === '*') {
      let depth = 1;
      i += 2;
      while (i < len && depth > 0) {
        if (input[i] === '/' && input[i + 1] === '*') {
          depth++;
          i += 2;
        } else if (input[i] === '*' && input[i + 1] === '/') {
          depth--;
          i += 2;
        } else {
          i++;
        }
      }
      continue;
    }

    // Single-quoted literal
    if (ch === "'") {
      i++;
      while (i < len) {
        if (input[i] === '\\' && i + 1 < len) {
          i += 2;
        } else if (input[i] === "'" && input[i + 1] === "'") {
          i += 2;
        } else if (input[i] === "'") {
          i++;
          break;
        } else {
          i++;
        }
      }
      continue;
    }

    // Bracketed identifier
    if (ch === '[') {
      i++;
      while (i < len) {
        if (input[i] === ']' && input[i + 1] === ']') {
          i += 2;
        } else if (input[i] === ']') {
          i++;
          break;
        } else {
          i++;
        }
      }
      continue;
    }

    // Double-quoted identifier
    if (ch === '"') {
      i++;
      while (i < len) {
        if (input[i] === '"' && input[i + 1] === '"') {
          i += 2;
        } else if (input[i] === '"') {
          i++;
          break;
        } else {
          i++;
        }
      }
      continue;
    }

    // Backtick identifier
    if (ch === '`') {
      i++;
      while (i < len) {
        if (input[i] === '`' && input[i + 1] === '`') {
          i += 2;
        } else if (input[i] === '`') {
          i++;
          break;
        } else {
          i++;
        }
      }
      continue;
    }

    if (ch === ';') {
      const piece = input.slice(start, i).trim();
      if (piece) {
        statements.push(`${piece};`);
      }
      start = i + 1;
    }

    i++;
  }

  const tail = input.slice(start).trim();
  if (tail) {
    statements.push(`${tail};`);
  }

  if (statements.length <= 1) {
    return [];
  }

  // Only split if EVERY individual statement is a safe read-only SELECT/WITH
  const allSafe = statements.every((stmt) => checkReadOnlySqlLexical(stmt).allowed);
  return allSafe ? statements : [];
}

/**
 * Protects exported CSV cells against spreadsheet formula injection (=, +, -, @)
 * while preserving genuine numeric values (including negative numbers like -42.5).
 */
export function sanitizeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  const str = String(val);
  if (/^[=+@\t\r]/.test(str) || (/^-/.test(str) && !/^-\d+(?:\.\d+)?$/.test(str.trim()))) {
    return `'${str}`;
  }
  return str;
}

/**
 * Formats tabular query results as Tab-Separated Values (TSV) ready to paste cleanly
 * into Excel, Google Sheets, Notion, Slack, or plain text editors.
 */
export function formatResultAsTsv(
  columns: string[],
  rows: Array<Record<string, unknown>>
): string {
  const cleanCell = (val: unknown): string => {
    if (val === null || val === undefined) return '';
    return String(val).replace(/[\t\r\n]+/g, ' ');
  };
  const header = columns.map(cleanCell).join('\t');
  const body = rows.map((row) => columns.map((c) => cleanCell(row[c])).join('\t'));
  return [header, ...body].join('\n');
}
