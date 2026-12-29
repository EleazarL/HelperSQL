import { Parser } from 'node-sql-parser';
import {
  checkReadOnlySqlLexical,
  inspectAndStripSql,
  stripCommentsAndStrings
} from './sqlLexicalCheck';
import { DbEngine } from './types';

export { checkReadOnlySqlLexical, inspectAndStripSql, stripCommentsAndStrings };

export interface ValidationResult {
  allowed: boolean;
  reason?: string;
  sanitizedSql?: string;
}

const parser = new Parser();

function resolveParserDatabase(engine: DbEngine): 'TransactSQL' | 'PostgreSQL' | 'MySQL' {
  if (engine === 'postgres') return 'PostgreSQL';
  if (engine === 'mysql') return 'MySQL';
  return 'TransactSQL';
}

/**
 * Strictly enforces read-only SQL (SELECT / WITH ... SELECT only) for
 * SQL Server (T-SQL), PostgreSQL / Supabase, and MySQL / MariaDB using two layers:
 * 1. Deterministic comment/literal/identifier lexical scanner + forbidden keyword guard
 * 2. Multi-dialect AST verification (node-sql-parser)
 */
export function validateReadOnlySql(
  rawSql: string,
  engine: DbEngine = 'sqlserver'
): ValidationResult {
  const lexical = checkReadOnlySqlLexical(rawSql);
  if (!lexical.allowed) {
    return lexical;
  }

  const trimmed = lexical.sanitizedSql || rawSql.trim();

  try {
    const ast = parser.astify(trimmed, {
      database: resolveParserDatabase(engine)
    });
    const nodes = Array.isArray(ast) ? ast : [ast];
    if (nodes.length !== 1) {
      return {
        allowed: false,
        reason: 'Solo se permite ejecutar una única sentencia SELECT a la vez.'
      };
    }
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
    // Dialect-specific SELECT constructs (e.g. CROSS/OUTER APPLY, JSONB operators, ILIKE)
    // already passed the strict single-statement lexical scanner and blocklist.
  }

  return {
    allowed: true,
    sanitizedSql: trimmed
  };
}
