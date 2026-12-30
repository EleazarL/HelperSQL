import mysql, { FieldPacket, Pool, PoolOptions, RowDataPacket } from 'mysql2/promise';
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

export function buildMysqlPoolOptions(cfg: SqlConnectionConfig): PoolOptions {
  const portNum = Number(cfg.port);
  const validPort = Number.isInteger(portNum) && portNum >= 1 && portNum <= 65535 ? portNum : 3306;

  return {
    host: cfg.server.trim(),
    port: validPort,
    database: cfg.database.trim(),
    user: cfg.username.trim(),
    password: cfg.password || '',
    connectTimeout: 15_000,
    waitForConnections: true,
    connectionLimit: 4,
    queueLimit: 0,
    multipleStatements: false, // Protocol-level protection against stacked SQL statements
    ...(cfg.encrypt ? { ssl: { rejectUnauthorized: false } } : {})
  };
}

function formatMysqlCell(val: unknown): unknown {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) {
    return val.toISOString().replace('T', ' ').slice(0, 19);
  }
  if (Buffer.isBuffer(val)) {
    return `0x${val.toString('hex').slice(0, 32)}`;
  }
  if (typeof val === 'object') {
    try {
      const json = JSON.stringify(val);
      return json.length > 180 ? `${json.slice(0, 180)}…` : json;
    } catch {
      return String(val);
    }
  }
  return val;
}

export function formatMysqlError(err: unknown): string {
  if (err && typeof err === 'object') {
    const e = err as { message?: string; sqlMessage?: string; code?: string };
    if (e.sqlMessage) return e.sqlMessage;
    if (e.message) return e.message;
  }
  return String(err || 'Error desconocido al conectar con MySQL / MariaDB.');
}

export class MysqlConnectionHandle {
  private pool: Pool;
  private config: SqlConnectionConfig;
  private timeoutMs: number;

  private constructor(pool: Pool, config: SqlConnectionConfig, timeoutSec: number) {
    this.pool = pool;
    this.config = config;
    const clampedSec = Math.max(5, Math.min(120, Number(timeoutSec) || 30));
    this.timeoutMs = clampedSec * 1000;
  }

  static async testConnection(
    cfg: SqlConnectionConfig
  ): Promise<{ ok: boolean; version?: string; error?: string }> {
    const pool = mysql.createPool(buildMysqlPoolOptions(cfg));
    try {
      const [rows] = await pool.query<RowDataPacket[]>(
        'SELECT VERSION() AS version, DATABASE() AS dbName'
      );
      const ver = String(rows[0]?.version || 'MySQL');
      const dbName = String(rows[0]?.dbName || cfg.database);
      return { ok: true, version: `MySQL/MariaDB ${ver} (${dbName})` };
    } catch (err) {
      return { ok: false, error: formatMysqlError(err) };
    } finally {
      await pool.end().catch(() => {});
    }
  }

  static async connect(
    cfg: SqlConnectionConfig,
    timeoutSec = 30
  ): Promise<MysqlConnectionHandle> {
    const pool = mysql.createPool(buildMysqlPoolOptions(cfg));
    try {
      const conn = await pool.getConnection();
      conn.release();
      return new MysqlConnectionHandle(pool, cfg, timeoutSec);
    } catch (err) {
      await pool.end().catch(() => {});
      throw new Error(formatMysqlError(err));
    }
  }

  async close(): Promise<void> {
    await this.pool.end().catch(() => {});
  }

  async introspectSchema(): Promise<DatabaseSchema> {
    const dbName = this.config.database.trim();

    const [tablesRows] = await this.pool.query<RowDataPacket[]>(
      `
      SELECT
        TABLE_SCHEMA AS schemaName,
        TABLE_NAME AS tableName,
        COALESCE(TABLE_ROWS, 0) AS rowCount,
        ROUND(COALESCE(DATA_LENGTH + INDEX_LENGTH, 0) / 1048576, 2) AS sizeMB,
        TABLE_COMMENT AS tableDesc
      FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = ?
        AND TABLE_TYPE = 'BASE TABLE'
      ORDER BY TABLE_NAME;
      `,
      [dbName]
    );

    const [columnsRows] = await this.pool.query<RowDataPacket[]>(
      `
      SELECT
        TABLE_SCHEMA AS schemaName,
        TABLE_NAME AS tableName,
        COLUMN_NAME AS columnName,
        COLUMN_TYPE AS dataType,
        CHARACTER_MAXIMUM_LENGTH AS maxLength,
        IS_NULLABLE AS isNullable,
        COLUMN_KEY AS columnKey,
        COLUMN_COMMENT AS colDesc
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = ?
      ORDER BY TABLE_NAME, ORDINAL_POSITION;
      `,
      [dbName]
    );

    const [fkRows] = await this.pool.query<RowDataPacket[]>(
      `
      SELECT
        CONSTRAINT_NAME AS fkName,
        TABLE_SCHEMA AS fromSchema,
        TABLE_NAME AS fromTable,
        COLUMN_NAME AS fromColumn,
        REFERENCED_TABLE_SCHEMA AS toSchema,
        REFERENCED_TABLE_NAME AS toTable,
        REFERENCED_COLUMN_NAME AS toColumn
      FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = ?
        AND REFERENCED_TABLE_NAME IS NOT NULL
      ORDER BY CONSTRAINT_NAME, ORDINAL_POSITION;
      `,
      [dbName]
    );

    const [idxRows] = await this.pool.query<RowDataPacket[]>(
      `
      SELECT DISTINCT
        TABLE_SCHEMA AS schemaName,
        TABLE_NAME AS tableName,
        INDEX_NAME AS indexName,
        NON_UNIQUE AS nonUnique,
        INDEX_TYPE AS indexType
      FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = ?
      ORDER BY TABLE_NAME, INDEX_NAME;
      `,
      [dbName]
    );

    const [viewsRows] = await this.pool.query<RowDataPacket[]>(
      `
      SELECT
        TABLE_SCHEMA AS schemaName,
        TABLE_NAME AS objectName,
        'VIEW' AS objectType
      FROM information_schema.VIEWS
      WHERE TABLE_SCHEMA = ?
      ORDER BY TABLE_NAME;
      `,
      [dbName]
    );

    const [routinesRows] = await this.pool.query<RowDataPacket[]>(
      `
      SELECT
        ROUTINE_SCHEMA AS schemaName,
        ROUTINE_NAME AS objectName,
        ROUTINE_TYPE AS objectType
      FROM information_schema.ROUTINES
      WHERE ROUTINE_SCHEMA = ?
      ORDER BY ROUTINE_TYPE, ROUTINE_NAME;
      `,
      [dbName]
    );

    const foreignKeys: ForeignKeyMeta[] = fkRows.map((r) => ({
      name: String(r.fkName),
      fromSchema: String(r.fromSchema),
      fromTable: String(r.fromTable),
      fromFullName: `${r.fromSchema}.${r.fromTable}`,
      fromColumn: String(r.fromColumn),
      toSchema: String(r.toSchema),
      toTable: String(r.toTable),
      toFullName: `${r.toSchema}.${r.toTable}`,
      toColumn: String(r.toColumn)
    }));

    const fkLookup = new Map<string, string>();
    for (const fk of foreignKeys) {
      fkLookup.set(
        `${fk.fromFullName}.${fk.fromColumn}`.toLowerCase(),
        `${fk.toFullName}.${fk.toColumn}`
      );
    }

    const columnsByTable = new Map<string, ColumnMeta[]>();
    for (const r of columnsRows) {
      const fullName = `${r.schemaName}.${r.tableName}`;
      const colName = String(r.columnName);
      const fkTarget = fkLookup.get(`${fullName}.${colName}`.toLowerCase());
      const col: ColumnMeta = {
        name: colName,
        dataType: String(r.dataType || 'VARCHAR').toUpperCase(),
        maxLength: typeof r.maxLength === 'number' ? r.maxLength : null,
        nullable: String(r.isNullable).toUpperCase() === 'YES',
        isPrimaryKey: String(r.columnKey).toUpperCase() === 'PRI',
        isForeignKey: Boolean(fkTarget),
        ...(fkTarget ? { fkTarget } : {}),
        ...(r.colDesc ? { description: String(r.colDesc).slice(0, 300) } : {})
      };
      const list = columnsByTable.get(fullName) || [];
      list.push(col);
      columnsByTable.set(fullName, list);
    }

    const indexesByTable = new Map<string, string[]>();
    for (const r of idxRows) {
      const fullName = `${r.schemaName}.${r.tableName}`;
      const list = indexesByTable.get(fullName) || [];
      const typeLabel = String(r.indexType || 'BTREE').toUpperCase();
      const tag = Number(r.nonUnique) === 0 ? `${typeLabel}, UNIQUE` : typeLabel;
      list.push(`${r.indexName} (${tag})`);
      indexesByTable.set(fullName, list);
    }

    const tables: TableMeta[] = tablesRows.map((r) => {
      const sch = String(r.schemaName);
      const fullName = `${sch}.${r.tableName}`;
      return {
        schema: sch,
        name: String(r.tableName),
        fullName,
        rowCount: Number(r.rowCount || 0),
        sizeMB: Number(r.sizeMB || 0),
        ...(r.tableDesc ? { description: String(r.tableDesc).slice(0, 300) } : {}),
        columns: columnsByTable.get(fullName) || [],
        indexes: indexesByTable.get(fullName) || []
      };
    });

    const routines: RoutineMeta[] = [...viewsRows, ...routinesRows].map((r) => {
      const rawType = String(r.objectType || '').toUpperCase();
      const type: RoutineMeta['type'] =
        rawType === 'PROCEDURE' ? 'PROCEDURE' : rawType === 'VIEW' ? 'VIEW' : 'FUNCTION';
      return {
        schema: String(r.schemaName),
        name: String(r.objectName),
        fullName: `${r.schemaName}.${r.objectName}`,
        type
      };
    });

    return {
      connectionId: this.config.id,
      engine: 'mysql',
      server: this.config.server,
      database: dbName,
      schemas: [dbName],
      loadedAt: new Date().toISOString(),
      tables,
      foreignKeys,
      routines
    };
  }

  async executeReadOnlyQuery(rawSql: string, maxRows = 300): Promise<QueryResult> {
    const validation = validateReadOnlySql(rawSql, 'mysql');
    if (!validation.allowed) {
      throw new Error(validation.reason || 'Consulta bloqueada por modo solo lectura.');
    }

    const safeLimit = Math.max(1, Math.min(2000, maxRows));
    const start = Date.now();
    const conn = await this.pool.getConnection();

    try {
      // Engine-level read-only guarantee
      await conn.query('SET SESSION TRANSACTION READ ONLY');
      await conn.query('START TRANSACTION READ ONLY');

      const [rawRows, fields] = (await conn.query({
        sql: rawSql,
        timeout: this.timeoutMs
      })) as [RowDataPacket[], FieldPacket[]];

      const allRows = Array.isArray(rawRows) ? rawRows : [];
      const columns = Array.isArray(fields)
        ? fields.map((f) => f.name)
        : allRows[0]
        ? Object.keys(allRows[0])
        : [];
      const truncated = allRows.length > safeLimit;
      const sliced = truncated ? allRows.slice(0, safeLimit) : allRows;

      const rows = sliced.map((r) => {
        const cleanRow: Record<string, unknown> = {};
        const keys = columns.length > 0 ? columns : Object.keys(r);
        for (const key of keys) {
          cleanRow[key] = formatMysqlCell(r[key]);
        }
        return cleanRow;
      });

      return {
        columns,
        rows,
        rowCount: rows.length,
        truncated,
        elapsedMs: Date.now() - start
      };
    } catch (err) {
      throw new Error(formatMysqlError(err));
    } finally {
      await conn.query('ROLLBACK').catch(() => {});
      conn.release();
    }
  }

  async getObjectDefinition(objectName: string): Promise<string | null> {
    const clean = objectName.trim().replace(/^`|`$/g, '');
    const parts = clean.split('.');
    const objName = parts.length > 1 ? parts[1] : parts[0];
    const dbName = this.config.database.trim();

    const [viewRows] = await this.pool.query<RowDataPacket[]>(
      `
      SELECT VIEW_DEFINITION AS def
      FROM information_schema.VIEWS
      WHERE TABLE_SCHEMA = ? AND LOWER(TABLE_NAME) = LOWER(?)
      LIMIT 1;
      `,
      [dbName, objName]
    );
    if (viewRows[0]?.def) {
      return `CREATE OR REPLACE VIEW \`${objName}\` AS\n${String(viewRows[0].def)}`;
    }

    const [routineRows] = await this.pool.query<RowDataPacket[]>(
      `
      SELECT ROUTINE_DEFINITION AS def
      FROM information_schema.ROUTINES
      WHERE ROUTINE_SCHEMA = ? AND LOWER(ROUTINE_NAME) = LOWER(?)
      LIMIT 1;
      `,
      [dbName, objName]
    );
    return routineRows[0]?.def ? String(routineRows[0].def) : null;
  }
}
