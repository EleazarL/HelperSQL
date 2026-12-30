import { describe, expect, it } from 'vitest';
import { validateSqlAgainstSchema } from '../electron/services/schemaGrounding';
import { DatabaseSchema } from '../src/types';
import { runLocalSlashCommand } from '../src/utils/sqlLocalCommands';
import { buildLocalSqlBreakdown } from '../src/utils/sqlLocalExplainer';

const sampleSchema: DatabaseSchema = {
  connectionId: 'conn-test',
  server: 'localhost',
  engine: 'postgres',
  database: 'postgres',
  schemas: ['public'],
  tables: [
    {
      schema: 'public',
      name: 'customers',
      fullName: 'public.customers',
      rowCount: 120,
      sizeMB: 0.1,
      indexes: [],
      columns: [
        { name: 'customer_id', dataType: 'integer', maxLength: null, nullable: false, isPrimaryKey: true, isForeignKey: false },
        { name: 'full_name', dataType: 'text', maxLength: null, nullable: false, isPrimaryKey: false, isForeignKey: false },
        { name: 'email', dataType: 'text', maxLength: null, nullable: true, isPrimaryKey: false, isForeignKey: false }
      ]
    },
    {
      schema: 'public',
      name: 'orders',
      fullName: 'public.orders',
      rowCount: 840,
      sizeMB: 0.4,
      indexes: [],
      columns: [
        { name: 'order_id', dataType: 'integer', maxLength: null, nullable: false, isPrimaryKey: true, isForeignKey: false },
        {
          name: 'customer_id',
          dataType: 'integer',
          maxLength: null,
          nullable: false,
          isPrimaryKey: false,
          isForeignKey: true,
          fkTarget: 'public.customers.customer_id'
        },
        { name: 'total_amount', dataType: 'numeric', maxLength: null, nullable: false, isPrimaryKey: false, isForeignKey: false },
        { name: 'created_at', dataType: 'timestamp', maxLength: null, nullable: false, isPrimaryKey: false, isForeignKey: false }
      ]
    },
    {
      schema: 'public',
      name: 'employees',
      fullName: 'public.employees',
      rowCount: 25,
      sizeMB: 0.05,
      indexes: [],
      columns: [
        { name: 'employee_id', dataType: 'integer', maxLength: null, nullable: false, isPrimaryKey: true, isForeignKey: false },
        { name: 'full_name', dataType: 'text', maxLength: null, nullable: false, isPrimaryKey: false, isForeignKey: false },
        { name: 'hire_date', dataType: 'date', maxLength: null, nullable: false, isPrimaryKey: false, isForeignKey: false }
      ]
    }
  ],
  foreignKeys: [
    {
      name: 'fk_orders_customers',
      fromSchema: 'public',
      fromTable: 'orders',
      fromFullName: 'public.orders',
      fromColumn: 'customer_id',
      toSchema: 'public',
      toTable: 'customers',
      toFullName: 'public.customers',
      toColumn: 'customer_id'
    }
  ],
  routines: [
    { schema: 'public', name: 'v_sales_summary', fullName: 'public.v_sales_summary', type: 'VIEW' }
  ],
  loadedAt: '2026-12-30T00:00:00.000Z'
};

describe('validateSqlAgainstSchema (anti-hallucination grounding)', () => {
  it('verifies valid JOIN query with aliases and Postgres EXTRACT(... FROM ...)', () => {
    const sql = `
      SELECT
        c.full_name,
        o.total_amount,
        EXTRACT(YEAR FROM AGE(CURRENT_DATE, e.hire_date)) AS anios_antiguedad
      FROM public.orders o
      INNER JOIN public.customers c ON c.customer_id = o.customer_id
      LEFT JOIN public.employees e ON e.employee_id = o.order_id
      WHERE o.total_amount > 100
      ORDER BY o.created_at DESC
      LIMIT 50;
    `;
    const res = validateSqlAgainstSchema(sql, sampleSchema);
    expect(res.verified).toBe(true);
    expect(res.unknownTables).toEqual([]);
    expect(res.unknownColumns).toEqual([]);
    expect(res.checkedTables).toContain('public.orders');
    expect(res.checkedTables).toContain('public.customers');
  });

  it('respects CTE names and loaded views without false positives', () => {
    const sql = `
      WITH resumen_ventas AS (
        SELECT customer_id, SUM(total_amount) AS total
        FROM public.orders
        GROUP BY customer_id
      )
      SELECT r.customer_id, r.total
      FROM resumen_ventas r
      JOIN public.v_sales_summary v ON v.customer_id = r.customer_id
      LIMIT 20;
    `;
    const res = validateSqlAgainstSchema(sql, sampleSchema);
    expect(res.verified).toBe(true);
    expect(res.unverifiedRefs).toEqual([]);
  });

  it('flags hallucinated table names that do not exist in schema', () => {
    const sql = `SELECT * FROM public.facturas_inventadas LIMIT 10;`;
    const res = validateSqlAgainstSchema(sql, sampleSchema);
    expect(res.verified).toBe(false);
    expect(res.unknownTables).toContain('public.facturas_inventadas');
    expect(res.unverifiedRefs).toContain('public.facturas_inventadas');
  });

  it('flags hallucinated qualified columns on a real aliased table', () => {
    const sql = `SELECT o.order_id, o.columna_inexistente FROM public.orders o LIMIT 10;`;
    const res = validateSqlAgainstSchema(sql, sampleSchema);
    expect(res.verified).toBe(false);
    expect(res.unknownTables).toEqual([]);
    expect(res.unknownColumns).toContain('o.columna_inexistente');
  });
});

describe('buildLocalSqlBreakdown & slash commands (concise, zero token jargon)', () => {
  it('produces at most 4 short plain-Spanish bullets with zero mention of tokens', () => {
    const sql = `
      SELECT c.full_name, COUNT(o.order_id) AS pedidos
      FROM public.customers c
      INNER JOIN public.orders o ON o.customer_id = c.customer_id
      WHERE o.total_amount > 50
      GROUP BY c.full_name
      ORDER BY pedidos DESC
      LIMIT 20;
    `;
    const lines = buildLocalSqlBreakdown(sql, sampleSchema);
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(lines.length).toBeLessThanOrEqual(4);
    expect(lines.join(' ')).toContain('public.customers');
    expect(lines.join(' ')).toMatch(/JOIN/i);
    expect(lines.join(' ')).not.toMatch(/token/i);
  });

  it('supports /recargar, /contexto and clean /ayuda without token jargon', async () => {
    const noopRelations = async () => ({ found: false, path: [], edges: [] });
    const reload = await runLocalSlashCommand('/recargar', sampleSchema, { findRelations: noopRelations });
    expect(reload.handled).toBe(true);
    expect(reload.reloadSchema).toBe(true);

    const ctx = await runLocalSlashCommand('/memoria', sampleSchema, { findRelations: noopRelations });
    expect(ctx.handled).toBe(true);
    expect(ctx.resetContext).toBe(true);

    const help = await runLocalSlashCommand('/ayuda', sampleSchema, { findRelations: noopRelations });
    expect(help.handled).toBe(true);
    expect(help.reply?.text).toContain('/recargar');
    expect(help.reply?.text).toContain('/contexto');
    expect(help.reply?.text).not.toMatch(/token/i);
  });
});

describe('splitReadOnlySqlStatements & formatResultAsTsv', () => {
  it('splits multiple pure read-only SELECT/WITH statements safely', async () => {
    const { splitReadOnlySqlStatements } = await import('../electron/services/sqlLexicalCheck');
    const batch = `
      WITH a AS (SELECT * FROM public.orders)
      SELECT * FROM a LIMIT 10;

      SELECT ';' AS semi, customer_id FROM public.customers LIMIT 5;
    `;
    const parts = splitReadOnlySqlStatements(batch);
    expect(parts).toHaveLength(2);
    expect(parts[0]).toMatch(/^WITH a AS/i);
    expect(parts[1]).toContain("';'");
  });

  it('refuses to split when any statement is non-read-only (stacked write injection)', async () => {
    const { splitReadOnlySqlStatements } = await import('../electron/services/sqlLexicalCheck');
    const malicious = `SELECT * FROM public.orders LIMIT 5; DELETE FROM public.orders WHERE order_id = 1;`;
    expect(splitReadOnlySqlStatements(malicious)).toEqual([]);
  });

  it('formats tabular results as clean TSV ready for Excel/Sheets clipboard paste', async () => {
    const { formatResultAsTsv } = await import('../electron/services/sqlLexicalCheck');
    const tsv = formatResultAsTsv(
      ['category_name', 'units_sold', 'note'],
      [
        { category_name: 'Beverages', units_sold: 623, note: 'linea1\nlinea2\tfin' },
        { category_name: 'Seafood', units_sold: 539, note: null }
      ]
    );
    expect(tsv).toBe('category_name\tunits_sold\tnote\nBeverages\t623\tlinea1 linea2 fin\nSeafood\t539\t');
  });
});
