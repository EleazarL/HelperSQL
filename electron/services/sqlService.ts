import sql from 'mssql';
import {
  ColumnMeta,
  DatabaseSchema,
  ForeignKeyMeta,
  QueryResult,
  RoutineMeta,
  SqlConnectionConfig,
  TableMeta
} from './types';
import { MysqlConnectionHandle } from './mysqlService';
import { PostgresConnectionHandle } from './postgresService';
import { validateReadOnlySql } from './sqlValidator';

interface ActiveConnectionEntry {
  config: SqlConnectionConfig;
  schema: DatabaseSchema;
  mssqlPool?: sql.ConnectionPool;
  pgHandle?: PostgresConnectionHandle;
  mysqlHandle?: MysqlConnectionHandle;
}

export class DatabaseManager {
  private connections = new Map<string, ActiveConnectionEntry>();

  private buildMssqlConfig(cfg: SqlConnectionConfig, timeoutSec = 30): sql.config {
    let serverHost = cfg.server.trim();
    let instanceName = cfg.instanceName?.trim() || undefined;

    if (!instanceName && serverHost.includes('\\')) {
      const parts = serverHost.split('\\');
      serverHost = parts[0];
      instanceName = parts[1];
    }

    const clampedTimeoutSec = Math.max(5, Math.min(120, Number(timeoutSec) || 30));

    const base: sql.config = {
      server: serverHost,
      database: cfg.database.trim(),
      connectionTimeout: 15000,
      requestTimeout: clampedTimeoutSec * 1000,
      pool: {
        max: 4,
        min: 0,
        idleTimeoutMillis: 30000
      },
      options: {
        encrypt: cfg.encrypt,
        trustServerCertificate: cfg.trustServerCertificate,
        readOnlyIntent: true,
        ...(instanceName ? { instanceName } : {})
      }
    };

    if (!instanceName && cfg.port) {
      const portNum = Number(cfg.port);
      if (Number.isInteger(portNum) && portNum >= 1 && portNum <= 65535) {
        base.port = portNum;
      }
    }

    if (cfg.authMode === 'ntlm') {
      base.authentication = {
        type: 'ntlm',
        options: {
          domain: (cfg.domain || '').trim(),
          userName: cfg.username.trim(),
          password: cfg.password || ''
        }
      };
    } else {
      base.user = cfg.username.trim();
      base.password = cfg.password || '';
    }

    return base;
  }

  private attachPoolErrorGuard(pool: sql.ConnectionPool): void {
    // Prevent Node EventEmitter unhandled 'error' crash when an idle VPN/TCP socket drops
    pool.on('error', () => {});
  }

  private async ensurePoolConnected(pool: sql.ConnectionPool): Promise<void> {
    if (!pool.connected && !pool.connecting) {
      await pool.connect();
    }
  }

  async testConnection(cfg: SqlConnectionConfig): Promise<{ ok: boolean; version?: string; error?: string }> {
    if (cfg.engine === 'postgres') {
      return PostgresConnectionHandle.testConnection(cfg);
    }
    if (cfg.engine === 'mysql') {
      return MysqlConnectionHandle.testConnection(cfg);
    }

    let tempPool: sql.ConnectionPool | null = null;
    try {
      tempPool = new sql.ConnectionPool(this.buildMssqlConfig(cfg, 15));
      this.attachPoolErrorGuard(tempPool);
      await tempPool.connect();
      const res = await tempPool.request().query('SELECT @@VERSION AS version, DB_NAME() AS dbName');
      const versionLine = String(res.recordset?.[0]?.version || '').split('\n')[0];
      return { ok: true, version: versionLine };
    } catch (err) {
      return { ok: false, error: formatSqlError(err) };
    } finally {
      if (tempPool) {
        await tempPool.close().catch(() => {});
      }
    }
  }

  async connect(cfg: SqlConnectionConfig, timeoutSec = 30): Promise<DatabaseSchema> {
    await this.disconnect(cfg.id);

    if (cfg.engine === 'postgres') {
      const pgHandle = await PostgresConnectionHandle.connect(cfg, timeoutSec);
      try {
        const schema = await pgHandle.introspectSchema();
        this.connections.set(cfg.id, { config: cfg, schema, pgHandle });
        return schema;
      } catch (err) {
        await pgHandle.close();
        throw err;
      }
    }

    if (cfg.engine === 'mysql') {
      const mysqlHandle = await MysqlConnectionHandle.connect(cfg, timeoutSec);
      try {
        const schema = await mysqlHandle.introspectSchema();
        this.connections.set(cfg.id, { config: cfg, schema, mysqlHandle });
        return schema;
      } catch (err) {
        await mysqlHandle.close();
        throw err;
      }
    }

    const mssqlPool = new sql.ConnectionPool(this.buildMssqlConfig(cfg, timeoutSec));
    this.attachPoolErrorGuard(mssqlPool);
    try {
      await mssqlPool.connect();
      const schema = await this.introspectSqlServer(mssqlPool, cfg);
      this.connections.set(cfg.id, { config: cfg, schema, mssqlPool });
      return schema;
    } catch (err) {
      await mssqlPool.close().catch(() => {});
      throw new Error(formatSqlError(err));
    }
  }

  async disconnect(connectionId?: string): Promise<void> {
    if (connectionId) {
      const entry = this.connections.get(connectionId);
      if (entry) {
        if (entry.mssqlPool) await entry.mssqlPool.close().catch(() => {});
        if (entry.pgHandle) await entry.pgHandle.close();
        if (entry.mysqlHandle) await entry.mysqlHandle.close();
        this.connections.delete(connectionId);
      }
      return;
    }
    for (const id of Array.from(this.connections.keys())) {
      await this.disconnect(id);
    }
  }

  getConnection(connectionId: string): ActiveConnectionEntry | undefined {
    return this.connections.get(connectionId);
  }

  getCachedSchema(connectionId: string): DatabaseSchema | null {
    return this.connections.get(connectionId)?.schema || null;
  }

  async reloadSchema(connectionId: string, cfg?: SqlConnectionConfig, timeoutSec = 30): Promise<DatabaseSchema> {
    const existing = this.connections.get(connectionId);
    if (!existing) {
      if (cfg) return this.connect(cfg, timeoutSec);
      throw new Error('Conexión no activa. Conecta primero esta base de datos.');
    }

    if (existing.config.engine === 'postgres' && existing.pgHandle) {
      const schema = await existing.pgHandle.introspectSchema();
      existing.schema = schema;
      return schema;
    }

    if (existing.config.engine === 'mysql' && existing.mysqlHandle) {
      const schema = await existing.mysqlHandle.introspectSchema();
      existing.schema = schema;
      return schema;
    }

    await this.ensurePoolConnected(existing.mssqlPool!);
    const schema = await this.introspectSqlServer(existing.mssqlPool!, existing.config);
    existing.schema = schema;
    return schema;
  }

  private async introspectSqlServer(pool: sql.ConnectionPool, cfg: SqlConnectionConfig): Promise<DatabaseSchema> {
    const tablesRes = await pool.request().query(`
      SELECT
        s.name AS schemaName,
        t.name AS tableName,
        ISNULL(SUM(CASE WHEN p.index_id IN (0, 1) THEN p.rows ELSE 0 END), 0) AS [rowCount],
        CAST(ISNULL(SUM(a.total_pages) * 8.0 / 1024.0, 0) AS DECIMAL(12, 2)) AS sizeMB,
        CAST(ep.value AS NVARCHAR(400)) AS tableDesc
      FROM sys.tables t
      INNER JOIN sys.schemas s ON t.schema_id = s.schema_id
      LEFT JOIN sys.partitions p ON t.object_id = p.object_id
      LEFT JOIN sys.allocation_units a ON p.partition_id = a.container_id
      LEFT JOIN sys.extended_properties ep
        ON ep.major_id = t.object_id AND ep.minor_id = 0 AND ep.name = 'MS_Description'
      WHERE t.is_ms_shipped = 0
      GROUP BY s.name, t.name, CAST(ep.value AS NVARCHAR(400))
      ORDER BY s.name, t.name;
    `);

    const columnsRes = await pool.request().query(`
      SELECT
        s.name AS schemaName,
        t.name AS tableName,
        c.name AS columnName,
        ty.name AS dataType,
        c.max_length AS maxLength,
        c.is_nullable AS isNullable,
        CASE WHEN pk.column_id IS NOT NULL THEN 1 ELSE 0 END AS isPrimaryKey,
        CAST(ep.value AS NVARCHAR(400)) AS colDesc
      FROM sys.tables t
      INNER JOIN sys.schemas s ON t.schema_id = s.schema_id
      INNER JOIN sys.columns c ON t.object_id = c.object_id
      INNER JOIN sys.types ty ON c.user_type_id = ty.user_type_id
      LEFT JOIN (
        SELECT ic.object_id, ic.column_id
        FROM sys.indexes i
        INNER JOIN sys.index_columns ic
          ON i.object_id = ic.object_id AND i.index_id = ic.index_id
        WHERE i.is_primary_key = 1
      ) pk ON pk.object_id = c.object_id AND pk.column_id = c.column_id
      LEFT JOIN sys.extended_properties ep
        ON ep.major_id = c.object_id AND ep.minor_id = c.column_id AND ep.name = 'MS_Description'
      WHERE t.is_ms_shipped = 0
      ORDER BY s.name, t.name, c.column_id;
    `);

    const fkRes = await pool.request().query(`
      SELECT
        fk.name AS fkName,
        s1.name AS fromSchema,
        t1.name AS fromTable,
        c1.name AS fromColumn,
        s2.name AS toSchema,
        t2.name AS toTable,
        c2.name AS toColumn
      FROM sys.foreign_keys fk
      INNER JOIN sys.foreign_key_columns fkc ON fk.object_id = fkc.constraint_object_id
      INNER JOIN sys.tables t1 ON fkc.parent_object_id = t1.object_id
      INNER JOIN sys.schemas s1 ON t1.schema_id = s1.schema_id
      INNER JOIN sys.columns c1 ON fkc.parent_object_id = c1.object_id AND fkc.parent_column_id = c1.column_id
      INNER JOIN sys.tables t2 ON fkc.referenced_object_id = t2.object_id
      INNER JOIN sys.schemas s2 ON t2.schema_id = s2.schema_id
      INNER JOIN sys.columns c2 ON fkc.referenced_object_id = c2.object_id AND fkc.referenced_column_id = c2.column_id
      ORDER BY fk.name;
    `);

    const idxRes = await pool.request().query(`
      SELECT
        s.name AS schemaName,
        t.name AS tableName,
        i.name AS indexName,
        i.type_desc AS typeDesc,
        i.is_unique AS isUnique
      FROM sys.indexes i
      INNER JOIN sys.tables t ON i.object_id = t.object_id
      INNER JOIN sys.schemas s ON t.schema_id = s.schema_id
      WHERE t.is_ms_shipped = 0 AND i.name IS NOT NULL
      ORDER BY s.name, t.name, i.index_id;
    `);

    const routinesRes = await pool.request().query(`
      SELECT
        s.name AS schemaName,
        o.name AS objectName,
        o.type AS objectType
      FROM sys.objects o
      INNER JOIN sys.schemas s ON o.schema_id = s.schema_id
      WHERE o.is_ms_shipped = 0
        AND o.type IN ('P', 'V', 'FN', 'IF', 'TF')
      ORDER BY o.type, s.name, o.name;
    `);

    const foreignKeys: ForeignKeyMeta[] = (fkRes.recordset || []).map((r) => ({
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
      fkLookup.set(`${fk.fromFullName}.${fk.fromColumn}`.toLowerCase(), `${fk.toFullName}.${fk.toColumn}`);
    }

    const columnsByTable = new Map<string, ColumnMeta[]>();
    for (const r of columnsRes.recordset || []) {
      const fullName = `${r.schemaName}.${r.tableName}`;
      const colName = String(r.columnName);
      const fkTarget = fkLookup.get(`${fullName}.${colName}`.toLowerCase());
      const col: ColumnMeta = {
        name: colName,
        dataType: formatDataType(String(r.dataType), r.maxLength),
        maxLength: typeof r.maxLength === 'number' ? r.maxLength : null,
        nullable: Boolean(r.isNullable),
        isPrimaryKey: Boolean(r.isPrimaryKey),
        isForeignKey: Boolean(fkTarget),
        ...(fkTarget ? { fkTarget } : {}),
        ...(r.colDesc ? { description: String(r.colDesc) } : {})
      };
      const list = columnsByTable.get(fullName) || [];
      list.push(col);
      columnsByTable.set(fullName, list);
    }

    const indexesByTable = new Map<string, string[]>();
    for (const r of idxRes.recordset || []) {
      const fullName = `${r.schemaName}.${r.tableName}`;
      const list = indexesByTable.get(fullName) || [];
      const tag = r.isUnique ? `${r.typeDesc}, UNIQUE` : String(r.typeDesc);
      list.push(`${r.indexName} (${tag})`);
      indexesByTable.set(fullName, list);
    }

    const schemaSet = new Set<string>();
    const tables: TableMeta[] = (tablesRes.recordset || []).map((r) => {
      const sch = String(r.schemaName);
      schemaSet.add(sch);
      const fullName = `${sch}.${r.tableName}`;
      return {
        schema: sch,
        name: String(r.tableName),
        fullName,
        rowCount: Number(r.rowCount || 0),
        sizeMB: Number(r.sizeMB || 0),
        ...(r.tableDesc ? { description: String(r.tableDesc) } : {}),
        columns: columnsByTable.get(fullName) || [],
        indexes: indexesByTable.get(fullName) || []
      };
    });

    const routines: RoutineMeta[] = (routinesRes.recordset || []).map((r) => {
      const t = String(r.objectType).trim();
      const type: RoutineMeta['type'] = t === 'P' ? 'PROCEDURE' : t === 'V' ? 'VIEW' : 'FUNCTION';
      return {
        schema: String(r.schemaName),
        name: String(r.objectName),
        fullName: `${r.schemaName}.${r.objectName}`,
        type
      };
    });

    return {
      connectionId: cfg.id,
      engine: 'sqlserver',
      server: cfg.instanceName ? `${cfg.server}\\${cfg.instanceName}` : cfg.server,
      database: cfg.database,
      schemas: Array.from(schemaSet).sort(),
      loadedAt: new Date().toISOString(),
      tables,
      foreignKeys,
      routines
    };
  }

  async executeReadOnlyQuery(connectionId: string, rawSql: string, maxRows = 300): Promise<QueryResult> {
    const entry = this.connections.get(connectionId);
    if (!entry) {
      throw new Error('No hay conexión activa para este chat. Conecta la base de datos primero.');
    }

    if (entry.config.engine === 'postgres' && entry.pgHandle) {
      return entry.pgHandle.executeReadOnlyQuery(rawSql, maxRows);
    }
    if (entry.config.engine === 'mysql' && entry.mysqlHandle) {
      return entry.mysqlHandle.executeReadOnlyQuery(rawSql, maxRows);
    }

    const validation = validateReadOnlySql(rawSql, 'sqlserver');
    if (!validation.allowed) {
      throw new Error(validation.reason || 'Consulta bloqueada por modo solo lectura.');
    }

    const pool = entry.mssqlPool!;
    await this.ensurePoolConnected(pool);
    const start = Date.now();
    const safeLimit = Math.max(1, Math.min(2000, maxRows));

    return new Promise<QueryResult>((resolve, reject) => {
      const request = pool.request();
      request.stream = true;

      let columns: string[] = [];
      const rows: Record<string, unknown>[] = [];
      let truncated = false;
      let finished = false;

      request.on('recordset', (cols) => {
        if (columns.length === 0) columns = Object.keys(cols);
      });

      request.on('row', (row) => {
        if (rows.length < safeLimit) {
          const cleanRow: Record<string, unknown> = {};
          for (const key of Object.keys(row)) {
            const val = row[key];
            if (val instanceof Date) {
              cleanRow[key] = val.toISOString().replace('T', ' ').slice(0, 19);
            } else if (Buffer.isBuffer(val)) {
              cleanRow[key] = `0x${val.toString('hex').slice(0, 32)}`;
            } else {
              cleanRow[key] = val;
            }
          }
          if (columns.length === 0) columns = Object.keys(cleanRow);
          rows.push(cleanRow);
        } else if (!truncated) {
          truncated = true;
          try {
            request.cancel();
          } catch {
            // ignore
          }
        }
      });

      request.on('error', (err) => {
        if (finished) return;
        if (truncated && (err as { code?: string })?.code === 'ECANCEL') {
          finished = true;
          resolve({ columns, rows, rowCount: rows.length, truncated: true, elapsedMs: Date.now() - start });
          return;
        }
        finished = true;
        reject(new Error(formatSqlError(err)));
      });

      request.on('done', () => {
        if (finished) return;
        finished = true;
        resolve({ columns, rows, rowCount: rows.length, truncated, elapsedMs: Date.now() - start });
      });

      request.query(rawSql);
    });
  }

  async getObjectDefinition(connectionId: string, objectName: string): Promise<string | null> {
    const entry = this.connections.get(connectionId);
    if (!entry) throw new Error('Conexión no activa.');
    if (entry.config.engine === 'postgres' && entry.pgHandle) {
      return entry.pgHandle.getObjectDefinition(objectName);
    }
    if (entry.config.engine === 'mysql' && entry.mysqlHandle) {
      return entry.mysqlHandle.getObjectDefinition(objectName);
    }
    const pool = entry.mssqlPool!;
    await this.ensurePoolConnected(pool);
    const req = pool.request();
    req.input('obj', sql.NVarChar(260), objectName.trim());
    const res = await req.query('SELECT OBJECT_DEFINITION(OBJECT_ID(@obj)) AS def');
    const def = res.recordset?.[0]?.def;
    return def ? String(def) : null;
  }

  async runDbaPlugin(
    connectionId: string,
    plugin: 'salud' | 'indices' | 'jobs' | 'backups' | 'espacio'
  ): Promise<QueryResult> {
    const entry = this.connections.get(connectionId);
    if (!entry) throw new Error('Conexión no activa.');

    if (entry.config.engine !== 'sqlserver') {
      if (plugin === 'espacio') {
        const rows = entry.schema.tables
          .map((t) => ({
            Tabla: t.fullName,
            Columnas: t.columns.length,
            Filas: t.rowCount,
            TamanoMB: t.sizeMB,
            Indices: t.indexes.length
          }))
          .sort((a, b) => b.Filas - a.Filas);
        return {
          columns: ['Tabla', 'Columnas', 'Filas', 'TamanoMB', 'Indices'],
          rows,
          rowCount: rows.length,
          truncated: false,
          elapsedMs: 2
        };
      }
      if (plugin === 'indices') {
        const rows = entry.schema.tables.flatMap((t) =>
          t.indexes.map((idx) => ({ Tabla: t.fullName, Indice: idx }))
        );
        return {
          columns: ['Tabla', 'Indice'],
          rows,
          rowCount: rows.length,
          truncated: false,
          elapsedMs: 2
        };
      }
      const engineName = entry.config.engine === 'postgres' ? 'PostgreSQL' : 'MySQL';
      throw new Error(
        `El plugin /${plugin} está en preparación para ${engineName} (actualmente disponible en SQL Server).`
      );
    }

    const queries: Record<typeof plugin, string> = {
      salud: `
        SELECT TOP 50
          r.session_id AS SPID,
          r.blocking_session_id AS BloqueadoPor,
          s.login_name AS Usuario,
          s.host_name AS Equipo,
          DB_NAME(r.database_id) AS BaseDatos,
          r.status AS Estado,
          r.command AS Comando,
          r.wait_type AS TipoEspera,
          r.wait_time AS EsperaMs,
          r.cpu_time AS CpuMs,
          LEFT(t.text, 180) AS ConsultaActual
        FROM sys.dm_exec_requests r
        INNER JOIN sys.dm_exec_sessions s ON r.session_id = s.session_id
        OUTER APPLY sys.dm_exec_sql_text(r.sql_handle) t
        WHERE r.session_id <> @@SPID AND s.is_user_process = 1
        ORDER BY r.blocking_session_id DESC, r.cpu_time DESC;
      `,
      indices: `
        SELECT TOP 40
          s.name + '.' + t.name AS Tabla,
          i.name AS Indice,
          CAST(ips.avg_fragmentation_in_percent AS DECIMAL(5, 1)) AS FragmentacionPct,
          ips.page_count AS Paginas,
          CASE
            WHEN ips.avg_fragmentation_in_percent >= 30 THEN 'REBUILD recomendado'
            WHEN ips.avg_fragmentation_in_percent >= 10 THEN 'REORGANIZE recomendado'
            ELSE 'Saludable'
          END AS Recomendacion
        FROM sys.dm_db_index_physical_stats(DB_ID(), NULL, NULL, NULL, 'LIMITED') ips
        INNER JOIN sys.tables t ON ips.object_id = t.object_id
        INNER JOIN sys.schemas s ON t.schema_id = s.schema_id
        INNER JOIN sys.indexes i ON ips.object_id = i.object_id AND ips.index_id = i.index_id
        WHERE ips.index_id > 0 AND ips.page_count >= 100 AND i.name IS NOT NULL
        ORDER BY ips.avg_fragmentation_in_percent DESC;
      `,
      jobs: `
        SELECT TOP 40
          j.name AS Job,
          CASE WHEN j.enabled = 1 THEN 'Activo' ELSE 'Deshabilitado' END AS EstadoJob,
          CASE h.run_status
            WHEN 0 THEN 'Fallido'
            WHEN 1 THEN 'Exito'
            WHEN 2 THEN 'Reintento'
            WHEN 3 THEN 'Cancelado'
            ELSE 'Sin historial'
          END AS UltimoResultado,
          h.run_date AS Fecha,
          h.run_time AS Hora,
          h.run_duration AS DuracionHHMMSS
        FROM msdb.dbo.sysjobs j
        OUTER APPLY (
          SELECT TOP 1 run_status, run_date, run_time, run_duration
          FROM msdb.dbo.sysjobhistory
          WHERE job_id = j.job_id AND step_id = 0
          ORDER BY instance_id DESC
        ) h
        ORDER BY h.run_status ASC, j.name ASC;
      `,
      backups: `
        SELECT
          d.name AS BaseDatos,
          d.recovery_model_desc AS ModeloRecuperacion,
          MAX(CASE WHEN b.type = 'D' THEN b.backup_finish_date END) AS UltimoFull,
          MAX(CASE WHEN b.type = 'I' THEN b.backup_finish_date END) AS UltimoDiff,
          MAX(CASE WHEN b.type = 'L' THEN b.backup_finish_date END) AS UltimoLog,
          CASE
            WHEN MAX(CASE WHEN b.type = 'D' THEN b.backup_finish_date END) IS NULL THEN 'Sin respaldo FULL'
            WHEN DATEDIFF(HOUR, MAX(CASE WHEN b.type = 'D' THEN b.backup_finish_date END), GETDATE()) > 24 THEN 'Alerta (>24h)'
            ELSE 'Al dia'
          END AS Estado
        FROM sys.databases d
        LEFT JOIN msdb.dbo.backupset b ON d.name = b.database_name
        WHERE d.database_id > 4
        GROUP BY d.name, d.recovery_model_desc
        ORDER BY d.name;
      `,
      espacio: `
        SELECT TOP 30
          s.name + '.' + t.name AS Tabla,
          SUM(CASE WHEN p.index_id IN (0, 1) THEN p.rows ELSE 0 END) AS Filas,
          CAST(SUM(a.total_pages) * 8.0 / 1024.0 AS DECIMAL(12, 2)) AS TotalMB,
          CAST(SUM(a.used_pages) * 8.0 / 1024.0 AS DECIMAL(12, 2)) AS UsadoMB
        FROM sys.tables t
        INNER JOIN sys.schemas s ON t.schema_id = s.schema_id
        INNER JOIN sys.partitions p ON t.object_id = p.object_id
        INNER JOIN sys.allocation_units a ON p.partition_id = a.container_id
        WHERE t.is_ms_shipped = 0
        GROUP BY s.name, t.name
        ORDER BY SUM(a.total_pages) DESC;
      `
    };

    return this.executeReadOnlyQuery(connectionId, queries[plugin], 200);
  }
}

function formatDataType(type: string, maxLength: number | null): string {
  const lower = type.toLowerCase();
  if (['varchar', 'char', 'varbinary', 'binary'].includes(lower)) {
    return maxLength === -1 ? `${type.toUpperCase()}(MAX)` : `${type.toUpperCase()}(${maxLength})`;
  }
  if (['nvarchar', 'nchar'].includes(lower)) {
    if (maxLength === -1) return `${type.toUpperCase()}(MAX)`;
    return `${type.toUpperCase()}(${Math.floor((maxLength || 0) / 2)})`;
  }
  return type.toUpperCase();
}

function formatSqlError(err: unknown): string {
  if (err && typeof err === 'object') {
    const e = err as { message?: string; originalError?: { info?: { message?: string } } };
    if (e.originalError?.info?.message) return e.originalError.info.message;
    if (e.message) return e.message;
  }
  return String(err || 'Error desconocido al conectar con la base de datos.');
}
