import { Pool, PoolConfig } from 'pg';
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

// Exclude PostgreSQL system catalogs and noisy Supabase internal infrastructure schemas
const EXCLUDED_PG_SCHEMAS = [
  'pg_catalog',
  'information_schema',
  'pg_toast',
  'graphql',
  'graphql_public',
  'pgsodium',
  'pgsodium_masks',
  'vault',
  'extensions',
  'realtime',
  'supabase_migrations',
  'supabase_functions',
  'net',
  'cron',
  'pgbouncer',
  'storage',
  'auth'
];

export function buildPgPoolConfig(cfg: SqlConnectionConfig): PoolConfig {
  const portNum = Number(cfg.port);
  const validPort = Number.isInteger(portNum) && portNum >= 1 && portNum <= 65535 ? portNum : 5432;

  return {
    host: cfg.server.trim(),
    port: validPort,
    database: cfg.database.trim() || 'postgres',
    user: cfg.username.trim(),
    password: cfg.password || '',
    connectionTimeoutMillis: 15_000,
    idleTimeoutMillis: 30_000,
    max: 4,
    application_name: 'HelperSQL-ReadOnly',
    ...(cfg.encrypt ? { ssl: { rejectUnauthorized: false } } : {})
  };
}

function formatPgCell(val: unknown): unknown {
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

export function formatPgError(err: unknown): string {
  if (err && typeof err === 'object') {
    const e = err as { message?: string; code?: string; detail?: string; hint?: string };
    const parts = [e.message, e.detail, e.hint].filter(Boolean);
    if (parts.length > 0) return parts.join(' — ');
  }
  return String(err || 'Error desconocido al conectar con PostgreSQL.');
}

export class PostgresConnectionHandle {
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
    const pool = new Pool(buildPgPoolConfig(cfg));
    pool.on('error', () => {});
    try {
      const res = await pool.query('SELECT version() AS version, current_database() AS db_name');
      const ver = String(res.rows[0]?.version || 'PostgreSQL').split(',')[0];
      const dbName = String(res.rows[0]?.db_name || cfg.database || 'postgres');
      return { ok: true, version: `${ver} (${dbName})` };
    } catch (err) {
      return { ok: false, error: formatPgError(err) };
    } finally {
      await pool.end().catch(() => {});
    }
  }

  static async connect(
    cfg: SqlConnectionConfig,
    timeoutSec = 30
  ): Promise<PostgresConnectionHandle> {
    const pool = new Pool(buildPgPoolConfig(cfg));
    // Prevent Node EventEmitter crash when cloud pooler/VPN drops idle socket
    pool.on('error', () => {});
    try {
      const client = await pool.connect();
      client.release();
      return new PostgresConnectionHandle(pool, cfg, timeoutSec);
    } catch (err) {
      await pool.end().catch(() => {});
      throw new Error(formatPgError(err));
    }
  }

  async close(): Promise<void> {
    await this.pool.end().catch(() => {});
  }

  async introspectSchema(): Promise<DatabaseSchema> {
    const tablesRes = await this.pool.query(
      `
      SELECT
        n.nspname AS schema_name,
        c.relname AS table_name,
        GREATEST(COALESCE(c.reltuples, 0)::bigint, 0) AS row_count,
        ROUND(COALESCE(pg_total_relation_size(c.oid), 0)::numeric / 1048576.0, 2) AS size_mb,
        obj_description(c.oid, 'pg_class') AS table_desc
      FROM pg_class c
      INNER JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relkind IN ('r', 'p')
        AND n.nspname <> ALL($1::text[])
        AND n.nspname NOT LIKE 'pg_temp_%'
        AND n.nspname NOT LIKE 'pg_toast_temp_%'
      ORDER BY n.nspname, c.relname;
      `,
      [EXCLUDED_PG_SCHEMAS]
    );

    const columnsRes = await this.pool.query(
      `
      SELECT
        n.nspname AS schema_name,
        c.relname AS table_name,
        a.attname AS column_name,
        format_type(a.atttypid, a.atttypmod) AS data_type,
        NOT a.attnotnull AS is_nullable,
        EXISTS (
          SELECT 1
          FROM pg_index i
          WHERE i.indrelid = c.oid
            AND i.indisprimary
            AND a.attnum = ANY(i.indkey)
        ) AS is_primary_key,
        col_description(c.oid, a.attnum) AS col_desc
      FROM pg_attribute a
      INNER JOIN pg_class c ON c.oid = a.attrelid
      INNER JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relkind IN ('r', 'p')
        AND a.attnum > 0
        AND NOT a.attisdropped
        AND n.nspname <> ALL($1::text[])
        AND n.nspname NOT LIKE 'pg_temp_%'
        AND n.nspname NOT LIKE 'pg_toast_temp_%'
      ORDER BY n.nspname, c.relname, a.attnum;
      `,
      [EXCLUDED_PG_SCHEMAS]
    );

    const fkRes = await this.pool.query(
      `
      SELECT
        con.conname AS fk_name,
        ns1.nspname AS from_schema,
        cl1.relname AS from_table,
        att1.attname AS from_column,
        ns2.nspname AS to_schema,
        cl2.relname AS to_table,
        att2.attname AS to_column
      FROM pg_constraint con
      INNER JOIN pg_class cl1 ON cl1.oid = con.conrelid
      INNER JOIN pg_namespace ns1 ON ns1.oid = cl1.relnamespace
      INNER JOIN pg_class cl2 ON cl2.oid = con.confrelid
      INNER JOIN pg_namespace ns2 ON ns2.oid = cl2.relnamespace
      INNER JOIN unnest(con.conkey, con.confkey) WITH ORDINALITY AS cols(from_attnum, to_attnum, ord) ON true
      INNER JOIN pg_attribute att1 ON att1.attrelid = cl1.oid AND att1.attnum = cols.from_attnum
      INNER JOIN pg_attribute att2 ON att2.attrelid = cl2.oid AND att2.attnum = cols.to_attnum
      WHERE con.contype = 'f'
        AND ns1.nspname <> ALL($1::text[])
        AND ns2.nspname <> ALL($1::text[])
      ORDER BY con.conname, cols.ord;
      `,
      [EXCLUDED_PG_SCHEMAS]
    );

    const idxRes = await this.pool.query(
      `
      SELECT
        n.nspname AS schema_name,
        t.relname AS table_name,
        i.relname AS index_name,
        ix.indisunique AS is_unique,
        am.amname AS access_method
      FROM pg_index ix
      INNER JOIN pg_class t ON t.oid = ix.indrelid
      INNER JOIN pg_class i ON i.oid = ix.indexrelid
      INNER JOIN pg_namespace n ON n.oid = t.relnamespace
      INNER JOIN pg_am am ON am.oid = i.relam
      WHERE t.relkind IN ('r', 'p')
        AND n.nspname <> ALL($1::text[])
        AND n.nspname NOT LIKE 'pg_temp_%'
      ORDER BY n.nspname, t.relname, i.relname;
      `,
      [EXCLUDED_PG_SCHEMAS]
    );

    const routinesRes = await this.pool.query(
      `
      SELECT
        n.nspname AS schema_name,
        c.relname AS object_name,
        'VIEW' AS object_type
      FROM pg_class c
      INNER JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relkind IN ('v', 'm')
        AND n.nspname <> ALL($1::text[])
        AND n.nspname NOT LIKE 'pg_temp_%'
      UNION ALL
      SELECT
        n.nspname AS schema_name,
        p.proname AS object_name,
        CASE WHEN p.prokind = 'p' THEN 'PROCEDURE' ELSE 'FUNCTION' END AS object_type
      FROM pg_proc p
      INNER JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname <> ALL($1::text[])
        AND n.nspname NOT LIKE 'pg_temp_%'
      ORDER BY object_type, schema_name, object_name
      LIMIT 300;
      `,
      [EXCLUDED_PG_SCHEMAS]
    );

    const foreignKeys: ForeignKeyMeta[] = fkRes.rows.map((r) => ({
      name: String(r.fk_name),
      fromSchema: String(r.from_schema),
      fromTable: String(r.from_table),
      fromFullName: `${r.from_schema}.${r.from_table}`,
      fromColumn: String(r.from_column),
      toSchema: String(r.to_schema),
      toTable: String(r.to_table),
      toFullName: `${r.to_schema}.${r.to_table}`,
      toColumn: String(r.to_column)
    }));

    const fkLookup = new Map<string, string>();
    for (const fk of foreignKeys) {
      fkLookup.set(
        `${fk.fromFullName}.${fk.fromColumn}`.toLowerCase(),
        `${fk.toFullName}.${fk.toColumn}`
      );
    }

    const columnsByTable = new Map<string, ColumnMeta[]>();
    for (const r of columnsRes.rows) {
      const fullName = `${r.schema_name}.${r.table_name}`;
      const colName = String(r.column_name);
      const fkTarget = fkLookup.get(`${fullName}.${colName}`.toLowerCase());
      const col: ColumnMeta = {
        name: colName,
        dataType: String(r.data_type || 'TEXT').toUpperCase(),
        maxLength: null,
        nullable: Boolean(r.is_nullable),
        isPrimaryKey: Boolean(r.is_primary_key),
        isForeignKey: Boolean(fkTarget),
        ...(fkTarget ? { fkTarget } : {}),
        ...(r.col_desc ? { description: String(r.col_desc).slice(0, 300) } : {})
      };
      const list = columnsByTable.get(fullName) || [];
      list.push(col);
      columnsByTable.set(fullName, list);
    }

    const indexesByTable = new Map<string, string[]>();
    for (const r of idxRes.rows) {
      const fullName = `${r.schema_name}.${r.table_name}`;
      const list = indexesByTable.get(fullName) || [];
      const method = String(r.access_method || 'btree').toUpperCase();
      const tag = r.is_unique ? `${method}, UNIQUE` : method;
      list.push(`${r.index_name} (${tag})`);
      indexesByTable.set(fullName, list);
    }

    const schemaSet = new Set<string>();
    const tables: TableMeta[] = tablesRes.rows.map((r) => {
      const sch = String(r.schema_name);
      schemaSet.add(sch);
      const fullName = `${sch}.${r.table_name}`;
      return {
        schema: sch,
        name: String(r.table_name),
        fullName,
        rowCount: Number(r.row_count || 0),
        sizeMB: Number(r.size_mb || 0),
        ...(r.table_desc ? { description: String(r.table_desc).slice(0, 300) } : {}),
        columns: columnsByTable.get(fullName) || [],
        indexes: indexesByTable.get(fullName) || []
      };
    });

    const routines: RoutineMeta[] = routinesRes.rows.map((r) => {
      const rawType = String(r.object_type).toUpperCase();
      const type: RoutineMeta['type'] =
        rawType === 'PROCEDURE' ? 'PROCEDURE' : rawType === 'VIEW' ? 'VIEW' : 'FUNCTION';
      return {
        schema: String(r.schema_name),
        name: String(r.object_name),
        fullName: `${r.schema_name}.${r.object_name}`,
        type
      };
    });

    return {
      connectionId: this.config.id,
      engine: 'postgres',
      server: this.config.server,
      database: this.config.database || 'postgres',
      schemas: Array.from(schemaSet).sort(),
      loadedAt: new Date().toISOString(),
      tables,
      foreignKeys,
      routines
    };
  }

  async executeReadOnlyQuery(rawSql: string, maxRows = 300): Promise<QueryResult> {
    const validation = validateReadOnlySql(rawSql, 'postgres');
    if (!validation.allowed) {
      throw new Error(validation.reason || 'Consulta bloqueada por modo solo lectura.');
    }

    const safeLimit = Math.max(1, Math.min(2000, maxRows));
    const start = Date.now();
    const client = await this.pool.connect();

    try {
      // Engine-level read-only guarantee (compatible with Supabase Session & Transaction poolers)
      await client.query('BEGIN TRANSACTION READ ONLY');
      await client.query(`SET LOCAL statement_timeout = ${this.timeoutMs}`);

      const res = await client.query(rawSql);
      const columns = (res.fields || []).map((f) => f.name);
      const allRows = res.rows || [];
      const truncated = allRows.length > safeLimit;
      const sliced = truncated ? allRows.slice(0, safeLimit) : allRows;

      const rows = sliced.map((r) => {
        const cleanRow: Record<string, unknown> = {};
        const keys = columns.length > 0 ? columns : Object.keys(r);
        for (const key of keys) {
          cleanRow[key] = formatPgCell(r[key]);
        }
        return cleanRow;
      });

      return {
        columns: columns.length > 0 ? columns : rows[0] ? Object.keys(rows[0]) : [],
        rows,
        rowCount: rows.length,
        truncated,
        elapsedMs: Date.now() - start
      };
    } catch (err) {
      throw new Error(formatPgError(err));
    } finally {
      await client.query('ROLLBACK').catch(() => {});
      client.release();
    }
  }

  async getObjectDefinition(objectName: string): Promise<string | null> {
    const clean = objectName.trim().replace(/^"|"$|`/g, '');
    const parts = clean.split('.');
    const schemaName = parts.length > 1 ? parts[0] : 'public';
    const objName = parts.length > 1 ? parts[1] : parts[0];

    const viewRes = await this.pool.query(
      `
      SELECT pg_get_viewdef(c.oid, true) AS def
      FROM pg_class c
      INNER JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relkind IN ('v', 'm')
        AND lower(n.nspname) = lower($1)
        AND lower(c.relname) = lower($2)
      LIMIT 1;
      `,
      [schemaName, objName]
    );
    if (viewRes.rows[0]?.def) {
      return `CREATE OR REPLACE VIEW ${schemaName}.${objName} AS\n${String(viewRes.rows[0].def)}`;
    }

    const fnRes = await this.pool.query(
      `
      SELECT pg_get_functiondef(p.oid) AS def
      FROM pg_proc p
      INNER JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE lower(n.nspname) = lower($1)
        AND lower(p.proname) = lower($2)
      LIMIT 1;
      `,
      [schemaName, objName]
    );
    return fnRes.rows[0]?.def ? String(fnRes.rows[0].def) : null;
  }
}
