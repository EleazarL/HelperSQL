import fs from 'fs';
import path from 'path';
import initSqlJs, { Database as SqlJsDatabase, SqlJsStatic } from 'sql.js';
import {
  ColumnMeta,
  DatabaseSchema,
  ForeignKeyMeta,
  QueryResult,
  RoutineMeta,
  SqlConnectionConfig,
  TableMeta
} from './types';
import { validateReadOnlySql } from './sqlValidator';

const SQLITE_EXTENSIONS = new Set(['.db', '.sqlite', '.sqlite3', '.db3']);

let sqlJsPromise: Promise<SqlJsStatic> | null = null;

async function getSqlJs(): Promise<SqlJsStatic> {
  if (!sqlJsPromise) {
    const wasmPath = require.resolve('sql.js/dist/sql-wasm.wasm');
    const wasmBinary = fs.readFileSync(wasmPath);
    sqlJsPromise = initSqlJs({ wasmBinary: wasmBinary.buffer.slice(wasmBinary.byteOffset, wasmBinary.byteOffset + wasmBinary.byteLength) });
  }
  return sqlJsPromise;
}

export function scanFolderForSqliteFiles(
  folderPath: string,
  maxDepth = 3
): Array<{ name: string; filePath: string }> {
  const results: Array<{ name: string; filePath: string }> = [];

  const walk = (dir: string, depth: number) => {
    if (depth > maxDepth || results.length >= 60) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (results.length >= 60) break;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (['node_modules', '.git', '.venv', 'dist', 'build'].includes(entry.name)) continue;
        walk(full, depth + 1);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (SQLITE_EXTENSIONS.has(ext)) {
          results.push({ name: entry.name, filePath: full });
        }
      }
    }
  };

  walk(folderPath, 0);
  return results.sort((a, b) => a.name.localeCompare(b.name));
}

function escapeSqliteIdent(ident: string): string {
  return `"${ident.replace(/"/g, '""')}"`;
}

const MAX_SQLITE_FILE_BYTES = 512 * 1024 * 1024; // 512 MB safe in-memory WASM limit
const SQLITE_MAGIC_HEADER = 'SQLite format 3\0';

export class SqliteConnectionHandle {
  private db: SqlJsDatabase;
  private filePath: string;
  private connectionId: string;

  private constructor(db: SqlJsDatabase, filePath: string, connectionId: string) {
    this.db = db;
    this.filePath = filePath;
    this.connectionId = connectionId;
  }

  static async open(cfg: SqlConnectionConfig): Promise<SqliteConnectionHandle> {
    const filePath = (cfg.filePath || '').trim();
    if (!filePath || !fs.existsSync(filePath)) {
      throw new Error(`No se encontró el archivo SQLite: ${filePath || '(vacío)'}`);
    }
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) {
      throw new Error(`La ruta seleccionada no es un archivo válido: ${filePath}`);
    }
    if (stat.size > MAX_SQLITE_FILE_BYTES) {
      const sizeMB = Math.round(stat.size / (1024 * 1024));
      throw new Error(
        `El archivo SQLite (${sizeMB} MB) supera el límite seguro de 512 MB para carga en memoria de solo lectura.`
      );
    }
    if (stat.size > 0) {
      const headerBuf = Buffer.alloc(16);
      const fd = fs.openSync(filePath, 'r');
      let bytesRead = 0;
      try {
        bytesRead = fs.readSync(fd, headerBuf, 0, 16, 0);
      } finally {
        fs.closeSync(fd);
      }
      if (bytesRead < 16 || headerBuf.toString('utf8') !== SQLITE_MAGIC_HEADER) {
        throw new Error('El archivo seleccionado no tiene un encabezado válido de base de datos SQLite 3.');
      }
    }
    const SQL = await getSqlJs();
    const buf = fs.readFileSync(filePath);
    const db = new SQL.Database(new Uint8Array(buf));
    return new SqliteConnectionHandle(db, filePath, cfg.id);
  }

  close(): void {
    try {
      this.db.close();
    } catch {
      // ignore
    }
  }

  introspectSchema(): DatabaseSchema {
    const fileSizeMB = Number((fs.statSync(this.filePath).size / (1024 * 1024)).toFixed(2));
    const dbName = path.basename(this.filePath);

    const tablesRaw = this.runInternal(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name;"
    );

    const viewsRaw = this.runInternal(
      "SELECT name FROM sqlite_master WHERE type = 'view' ORDER BY name;"
    );

    const foreignKeys: ForeignKeyMeta[] = [];
    const tables: TableMeta[] = [];

    for (const tRow of tablesRaw) {
      const tableName = String(tRow.name);
      const fullName = `main.${tableName}`;

      // Foreign keys
      const fkRows = this.runInternal(`PRAGMA foreign_key_list(${escapeSqliteIdent(tableName)});`);
      const fkMap = new Map<string, string>();
      for (const fk of fkRows) {
        const fromCol = String(fk.from || '');
        const toTbl = String(fk.table || '');
        const toCol = String(fk.to || 'rowid');
        if (!fromCol || !toTbl) continue;
        const target = `main.${toTbl}.${toCol}`;
        fkMap.set(fromCol.toLowerCase(), target);
        foreignKeys.push({
          name: `FK_${tableName}_${fromCol}`,
          fromSchema: 'main',
          fromTable: tableName,
          fromFullName: fullName,
          fromColumn: fromCol,
          toSchema: 'main',
          toTable: toTbl,
          toFullName: `main.${toTbl}`,
          toColumn: toCol
        });
      }

      // Columns
      const colRows = this.runInternal(`PRAGMA table_info(${escapeSqliteIdent(tableName)});`);
      const columns: ColumnMeta[] = colRows.map((c) => {
        const name = String(c.name);
        const fkTarget = fkMap.get(name.toLowerCase());
        return {
          name,
          dataType: String(c.type || 'ANY').toUpperCase(),
          maxLength: null,
          nullable: Number(c.notnull) === 0,
          isPrimaryKey: Number(c.pk) > 0,
          isForeignKey: Boolean(fkTarget),
          ...(fkTarget ? { fkTarget } : {})
        };
      });

      // Indexes
      const idxRows = this.runInternal(`PRAGMA index_list(${escapeSqliteIdent(tableName)});`);
      const indexes = idxRows.map((idx) => {
        const uniq = Number(idx.unique) === 1 ? 'UNIQUE' : 'INDEX';
        return `${String(idx.name)} (${uniq})`;
      });

      // Exact row count
      let rowCount = 0;
      try {
        const cnt = this.runInternal(`SELECT COUNT(*) AS c FROM ${escapeSqliteIdent(tableName)};`);
        rowCount = Number(cnt[0]?.c || 0);
      } catch {
        rowCount = 0;
      }

      tables.push({
        schema: 'main',
        name: tableName,
        fullName,
        rowCount,
        sizeMB: fileSizeMB,
        columns,
        indexes
      });
    }

    const routines: RoutineMeta[] = viewsRaw.map((v) => {
      const name = String(v.name);
      return {
        schema: 'main',
        name,
        fullName: `main.${name}`,
        type: 'VIEW'
      };
    });

    return {
      connectionId: this.connectionId,
      engine: 'sqlite',
      server: path.dirname(this.filePath),
      database: dbName,
      schemas: ['main'],
      loadedAt: new Date().toISOString(),
      tables,
      foreignKeys,
      routines
    };
  }

  getViewDefinition(objectName: string): string | null {
    const clean = objectName.replace(/^main\./i, '').trim();
    const stmt = this.db.prepare(
      "SELECT sql FROM sqlite_master WHERE type IN ('view', 'table') AND lower(name) = lower(?)"
    );
    try {
      stmt.bind([clean]);
      if (stmt.step()) {
        const row = stmt.getAsObject();
        return row.sql ? String(row.sql) : null;
      }
      return null;
    } finally {
      stmt.free();
    }
  }

  executeReadOnlyQuery(rawSql: string, maxRows = 300): QueryResult {
    const validation = validateReadOnlySql(rawSql, 'sqlite');
    if (!validation.allowed) {
      throw new Error(validation.reason || 'Consulta bloqueada por modo solo lectura.');
    }

    const start = Date.now();
    const safeLimit = Math.max(1, Math.min(2000, maxRows));
    const stmt = this.db.prepare(rawSql);
    const columns = stmt.getColumnNames();
    const rows: Record<string, unknown>[] = [];
    let truncated = false;

    try {
      while (stmt.step()) {
        if (rows.length < safeLimit) {
          const obj = stmt.getAsObject();
          const cleanRow: Record<string, unknown> = {};
          for (const col of columns) {
            const val = obj[col];
            if (val instanceof Uint8Array) {
              cleanRow[col] = `0x${Buffer.from(val).toString('hex').slice(0, 32)}`;
            } else {
              cleanRow[col] = val;
            }
          }
          rows.push(cleanRow);
        } else {
          truncated = true;
          break;
        }
      }
    } finally {
      stmt.free();
    }

    return {
      columns,
      rows,
      rowCount: rows.length,
      truncated,
      elapsedMs: Date.now() - start
    };
  }

  private runInternal(query: string): Record<string, unknown>[] {
    const stmt = this.db.prepare(query);
    const cols = stmt.getColumnNames();
    const out: Record<string, unknown>[] = [];
    try {
      while (stmt.step()) {
        const obj = stmt.getAsObject();
        const row: Record<string, unknown> = {};
        for (const c of cols) row[c] = obj[c];
        out.push(row);
      }
    } finally {
      stmt.free();
    }
    return out;
  }
}
