import { createRequire } from 'node:module';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { askSqlAssistant } from '../electron/services/aiService';
import { analyzeSqlSemantics } from '../electron/services/sqlSemanticCheck';
import { DatabaseSchema } from '../src/types';

const requireNode = createRequire(import.meta.url);

interface InMemoryStatement {
  all: () => Array<Record<string, unknown>>;
}

interface InMemoryDatabase {
  exec: (sql: string) => void;
  prepare: (sql: string) => InMemoryStatement;
  close: () => void;
}

const enterpriseErpSchema: DatabaseSchema = {
  connectionId: 'conn-erp',
  server: 'db.empresa.internal',
  engine: 'postgres',
  database: 'erp_prod',
  schemas: ['billing'],
  loadedAt: '2026-12-30T00:00:00.000Z',
  tables: [
    {
      schema: 'billing',
      name: 'accounts',
      fullName: 'billing.accounts',
      rowCount: 15000,
      sizeMB: 12,
      indexes: [],
      columns: [
        { name: 'account_id', dataType: 'text', maxLength: null, nullable: false, isPrimaryKey: true, isForeignKey: false },
        { name: 'region', dataType: 'text', maxLength: null, nullable: false, isPrimaryKey: false, isForeignKey: false }
      ]
    },
    {
      schema: 'billing',
      name: 'invoices',
      fullName: 'billing.invoices',
      rowCount: 180000,
      sizeMB: 95,
      indexes: [],
      columns: [
        { name: 'invoice_id', dataType: 'integer', maxLength: null, nullable: false, isPrimaryKey: true, isForeignKey: false },
        {
          name: 'account_id',
          dataType: 'text',
          maxLength: null,
          nullable: false,
          isPrimaryKey: false,
          isForeignKey: true,
          fkTarget: 'billing.accounts.account_id'
        }
      ]
    },
    {
      schema: 'billing',
      name: 'invoice_lines',
      fullName: 'billing.invoice_lines',
      rowCount: 920000,
      sizeMB: 340,
      indexes: [],
      columns: [
        { name: 'line_id', dataType: 'integer', maxLength: null, nullable: false, isPrimaryKey: true, isForeignKey: false },
        {
          name: 'invoice_id',
          dataType: 'integer',
          maxLength: null,
          nullable: false,
          isPrimaryKey: false,
          isForeignKey: true,
          fkTarget: 'billing.invoices.invoice_id'
        },
        {
          name: 'item_id',
          dataType: 'integer',
          maxLength: null,
          nullable: false,
          isPrimaryKey: false,
          isForeignKey: true,
          fkTarget: 'billing.catalog_items.item_id'
        },
        { name: 'unit_price', dataType: 'numeric', maxLength: null, nullable: false, isPrimaryKey: false, isForeignKey: false },
        { name: 'qty', dataType: 'integer', maxLength: null, nullable: false, isPrimaryKey: false, isForeignKey: false },
        { name: 'discount_rate', dataType: 'numeric', maxLength: null, nullable: false, isPrimaryKey: false, isForeignKey: false }
      ]
    },
    {
      schema: 'billing',
      name: 'catalog_items',
      fullName: 'billing.catalog_items',
      rowCount: 4500,
      sizeMB: 4,
      indexes: [],
      columns: [
        { name: 'item_id', dataType: 'integer', maxLength: null, nullable: false, isPrimaryKey: true, isForeignKey: false },
        { name: 'is_archived', dataType: 'integer', maxLength: null, nullable: false, isPrimaryKey: false, isForeignKey: false }
      ]
    }
  ],
  foreignKeys: [
    {
      name: 'fk_inv_acc',
      fromSchema: 'billing',
      fromTable: 'invoices',
      fromFullName: 'billing.invoices',
      fromColumn: 'account_id',
      toSchema: 'billing',
      toTable: 'accounts',
      toFullName: 'billing.accounts',
      toColumn: 'account_id'
    },
    {
      name: 'fk_line_inv',
      fromSchema: 'billing',
      fromTable: 'invoice_lines',
      fromFullName: 'billing.invoice_lines',
      fromColumn: 'invoice_id',
      toSchema: 'billing',
      toTable: 'invoices',
      toFullName: 'billing.invoices',
      toColumn: 'invoice_id'
    },
    {
      name: 'fk_line_item',
      fromSchema: 'billing',
      fromTable: 'invoice_lines',
      fromFullName: 'billing.invoice_lines',
      fromColumn: 'item_id',
      toSchema: 'billing',
      toTable: 'catalog_items',
      toFullName: 'billing.catalog_items',
      toColumn: 'item_id'
    }
  ],
  routines: []
};

describe('analyzeSqlSemantics — generic relational JOIN & aggregation validation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('catches filter in LEFT JOIN ON that fails to exclude rows from upstream SUM', () => {
    const buggySql = `
      SELECT
        a.account_id,
        a.region,
        COALESCE(SUM(il.unit_price * il.qty * (1 - il.discount_rate)), 0) AS net_total
      FROM billing.accounts a
      LEFT JOIN billing.invoices inv ON inv.account_id = a.account_id
      LEFT JOIN billing.invoice_lines il ON il.invoice_id = inv.invoice_id
      LEFT JOIN billing.catalog_items ci ON ci.item_id = il.item_id AND ci.is_archived = 0
      GROUP BY a.account_id, a.region
      ORDER BY net_total DESC, a.account_id ASC
      LIMIT 10;
    `;
    const res = analyzeSqlSemantics(buggySql, enterpriseErpSchema);
    expect(res.passed).toBe(false);
    expect(res.issues.some((i) => i.code === 'unfiltered_left_join_agg')).toBe(true);
  });

  it('catches strict WHERE predicate on LEFT JOIN table that eliminates unmatched parent rows', () => {
    const whereCancelsLeftJoin = `
      SELECT
        a.account_id,
        COALESCE(SUM(il.unit_price * il.qty * (1 - il.discount_rate)), 0) AS net_total
      FROM billing.accounts a
      LEFT JOIN billing.invoices inv ON inv.account_id = a.account_id
      LEFT JOIN billing.invoice_lines il ON il.invoice_id = inv.invoice_id
      LEFT JOIN billing.catalog_items ci ON ci.item_id = il.item_id
      WHERE ci.is_archived = 0
      GROUP BY a.account_id;
    `;
    const res = analyzeSqlSemantics(whereCancelsLeftJoin, enterpriseErpSchema);
    expect(res.passed).toBe(false);
    expect(res.issues.some((i) => i.code === 'null_rejected_left_join')).toBe(true);
  });

  it('catches downstream INNER JOIN that breaks an upstream LEFT JOIN chain', () => {
    const innerBreaksOuter = `
      SELECT a.account_id, COALESCE(SUM(il.unit_price * il.qty), 0) AS total
      FROM billing.accounts a
      LEFT JOIN billing.invoices inv ON inv.account_id = a.account_id
      INNER JOIN billing.invoice_lines il ON il.invoice_id = inv.invoice_id
      GROUP BY a.account_id;
    `;
    const res = analyzeSqlSemantics(innerBreaksOuter, enterpriseErpSchema);
    expect(res.passed).toBe(false);
    expect(res.issues.some((i) => i.code === 'inner_join_breaks_left_join')).toBe(true);
  });

  it('catches COUNT(*) over LEFT JOIN + GROUP BY counting unmatched parents as 1', () => {
    const badCountStar = `
      SELECT a.account_id, COUNT(*) AS invoice_count
      FROM billing.accounts a
      LEFT JOIN billing.invoices inv ON inv.account_id = a.account_id
      GROUP BY a.account_id;
    `;
    const res = analyzeSqlSemantics(badCountStar, enterpriseErpSchema);
    expect(res.passed).toBe(false);
    expect(res.issues.some((i) => i.code === 'count_star_over_left_join')).toBe(true);
  });

  it('passes valid conditional CASE WHEN, Postgres FILTER (WHERE ...), pre-filtered CTE, and anti-join IS NULL', () => {
    const validCaseWhen = `
      SELECT
        a.account_id,
        a.region,
        COALESCE(
          SUM(CASE WHEN ci.is_archived = 0 THEN il.unit_price * il.qty * (1 - il.discount_rate) ELSE 0 END),
          0
        ) AS net_total
      FROM billing.accounts a
      LEFT JOIN billing.invoices inv ON inv.account_id = a.account_id
      LEFT JOIN billing.invoice_lines il ON il.invoice_id = inv.invoice_id
      LEFT JOIN billing.catalog_items ci ON ci.item_id = il.item_id
      GROUP BY a.account_id, a.region
      ORDER BY net_total DESC, a.account_id ASC
      LIMIT 10;
    `;
    const resCase = analyzeSqlSemantics(validCaseWhen, enterpriseErpSchema);
    expect(resCase.passed).toBe(true);
    expect(resCase.assumptions.join(' ')).toMatch(/LEFT JOIN/);
    expect(resCase.assumptions.join(' ')).toMatch(/ORDER BY/);

    const validPgFilter = `
      SELECT
        a.account_id,
        COALESCE(SUM(il.unit_price * il.qty) FILTER (WHERE ci.is_archived = 0), 0) AS net_total
      FROM billing.accounts a
      LEFT JOIN billing.invoices inv ON inv.account_id = a.account_id
      LEFT JOIN billing.invoice_lines il ON il.invoice_id = inv.invoice_id
      LEFT JOIN billing.catalog_items ci ON ci.item_id = il.item_id
      GROUP BY a.account_id;
    `;
    expect(analyzeSqlSemantics(validPgFilter, enterpriseErpSchema).passed).toBe(true);

    const validPreFilteredCte = `
      WITH active_totals AS (
        SELECT
          inv.account_id,
          SUM(il.unit_price * il.qty * (1 - il.discount_rate)) AS net_total
        FROM billing.invoices inv
        INNER JOIN billing.invoice_lines il ON il.invoice_id = inv.invoice_id
        INNER JOIN billing.catalog_items ci ON ci.item_id = il.item_id
        WHERE ci.is_archived = 0
        GROUP BY inv.account_id
      )
      SELECT a.account_id, COALESCE(at.net_total, 0) AS net_total
      FROM billing.accounts a
      LEFT JOIN active_totals at ON at.account_id = a.account_id
      ORDER BY net_total DESC, a.account_id ASC;
    `;
    expect(analyzeSqlSemantics(validPreFilteredCte, enterpriseErpSchema).passed).toBe(true);

    const validAntiJoin = `
      SELECT a.account_id
      FROM billing.accounts a
      LEFT JOIN billing.invoices inv ON inv.account_id = a.account_id
      WHERE inv.invoice_id IS NULL;
    `;
    expect(analyzeSqlSemantics(validAntiJoin, enterpriseErpSchema).passed).toBe(true);
  });

  it('verifies exact totals, unmatched parents, excluded items, discounts, and ties in an in-memory relational engine', () => {
    const { DatabaseSync } = requireNode('node:sqlite') as {
      DatabaseSync: new (location: string) => InMemoryDatabase;
    };
    const db = new DatabaseSync(':memory:');
    try {
      db.exec(`
        CREATE TABLE accounts (account_id TEXT PRIMARY KEY, region TEXT);
        CREATE TABLE invoices (invoice_id INTEGER PRIMARY KEY, account_id TEXT);
        CREATE TABLE catalog_items (item_id INTEGER PRIMARY KEY, is_archived INTEGER);
        CREATE TABLE invoice_lines (
          line_id INTEGER PRIMARY KEY,
          invoice_id INTEGER,
          item_id INTEGER,
          unit_price REAL,
          qty INTEGER,
          discount_rate REAL
        );

        -- Accounts: mixed items, tie accounts, archived-only account, and zero-invoice account
        INSERT INTO accounts VALUES
          ('ACC_MIX', 'MX'),
          ('ACC_TIE_B', 'US'),
          ('ACC_TIE_A', 'US'),
          ('ACC_ONLY_ARCH', 'CO'),
          ('ACC_ZERO_INV', 'CL');

        INSERT INTO catalog_items VALUES (1, 0), (2, 1);

        INSERT INTO invoices VALUES (101, 'ACC_MIX'), (102, 'ACC_TIE_B'), (103, 'ACC_TIE_A'), (104, 'ACC_ONLY_ARCH');

        -- ACC_MIX: active line 100 * 2 * (1 - 0.10) = 180.0 + archived line 500 * 1 * 1 = 500.0 (must be excluded!)
        -- ACC_TIE_B & ACC_TIE_A: both active 200 * 1 * (1 - 0.25) = 150.0 (tie broken by account_id ASC -> A then B)
        -- ACC_ONLY_ARCH: archived line 300 * 2 * 1 = 600.0 (must result in 0, NOT dropped!)
        -- ACC_ZERO_INV: no invoices at all (must result in 0, NOT dropped!)
        INSERT INTO invoice_lines VALUES
          (1, 101, 1, 100.0, 2, 0.10),
          (2, 101, 2, 500.0, 1, 0.00),
          (3, 102, 1, 200.0, 1, 0.25),
          (4, 103, 1, 200.0, 1, 0.25),
          (5, 104, 2, 300.0, 2, 0.00);
      `);

      const buggyRows = db
        .prepare(`
          SELECT a.account_id, ROUND(COALESCE(SUM(il.unit_price * il.qty * (1 - il.discount_rate)), 0), 4) AS net_total
          FROM accounts a
          LEFT JOIN invoices inv ON inv.account_id = a.account_id
          LEFT JOIN invoice_lines il ON il.invoice_id = inv.invoice_id
          LEFT JOIN catalog_items ci ON ci.item_id = il.item_id AND ci.is_archived = 0
          GROUP BY a.account_id
          ORDER BY net_total DESC, a.account_id ASC;
        `)
        .all();

      // Confirm the buggy pattern overestimates ACC_MIX (680 instead of 180) and ACC_ONLY_ARCH (600 instead of 0)
      expect(buggyRows[0]).toEqual({ account_id: 'ACC_MIX', net_total: 680 });

      const refCaseRows = db
        .prepare(`
          SELECT
            a.account_id,
            ROUND(
              COALESCE(
                SUM(CASE WHEN ci.is_archived = 0 THEN il.unit_price * il.qty * (1 - il.discount_rate) ELSE 0 END),
                0
              ),
              4
            ) AS net_total
          FROM accounts a
          LEFT JOIN invoices inv ON inv.account_id = a.account_id
          LEFT JOIN invoice_lines il ON il.invoice_id = inv.invoice_id
          LEFT JOIN catalog_items ci ON ci.item_id = il.item_id
          GROUP BY a.account_id
          ORDER BY net_total DESC, a.account_id ASC;
        `)
        .all();

      const refCteRows = db
        .prepare(`
          WITH valid_lines AS (
            SELECT
              inv.account_id,
              SUM(il.unit_price * il.qty * (1 - il.discount_rate)) AS net_total
            FROM invoices inv
            INNER JOIN invoice_lines il ON il.invoice_id = inv.invoice_id
            INNER JOIN catalog_items ci ON ci.item_id = il.item_id
            WHERE ci.is_archived = 0
            GROUP BY inv.account_id
          )
          SELECT a.account_id, ROUND(COALESCE(vl.net_total, 0), 4) AS net_total
          FROM accounts a
          LEFT JOIN valid_lines vl ON vl.account_id = a.account_id
          ORDER BY net_total DESC, a.account_id ASC;
        `)
        .all();

      const expected = [
        { account_id: 'ACC_MIX', net_total: 180 },
        { account_id: 'ACC_TIE_A', net_total: 150 },
        { account_id: 'ACC_TIE_B', net_total: 150 },
        { account_id: 'ACC_ONLY_ARCH', net_total: 0 },
        { account_id: 'ACC_ZERO_INV', net_total: 0 }
      ];

      expect(refCaseRows).toEqual(expected);
      expect(refCteRows).toEqual(expected);
    } finally {
      db.close();
    }
  });

  it('triggers 1-shot silent semantic self-correction in askSqlAssistant when LLM emits faulty LEFT JOIN + SUM', async () => {
    const firstAttemptBuggy = JSON.stringify({
      message: 'Top cuentas por facturación neta excluyendo archivados.',
      needsClarification: false,
      candidateTables: [],
      title: 'Facturación neta por cuenta',
      sql: `SELECT a.account_id, COALESCE(SUM(il.unit_price * il.qty * (1 - il.discount_rate)), 0) AS net_total
FROM billing.accounts a
LEFT JOIN billing.invoices inv ON inv.account_id = a.account_id
LEFT JOIN billing.invoice_lines il ON il.invoice_id = inv.invoice_id
LEFT JOIN billing.catalog_items ci ON ci.item_id = il.item_id AND ci.is_archived = 0
GROUP BY a.account_id
ORDER BY net_total DESC, a.account_id ASC
LIMIT 10;`,
      explanation: ['Agrupa cuentas.']
    });

    const secondAttemptFixed = JSON.stringify({
      message: 'Top cuentas por facturación neta excluyendo ítems archivados.',
      needsClarification: false,
      candidateTables: [],
      title: 'Facturación neta por cuenta',
      sql: `SELECT a.account_id, COALESCE(SUM(CASE WHEN ci.is_archived = 0 THEN il.unit_price * il.qty * (1 - il.discount_rate) ELSE 0 END), 0) AS net_total
FROM billing.accounts a
LEFT JOIN billing.invoices inv ON inv.account_id = a.account_id
LEFT JOIN billing.invoice_lines il ON il.invoice_id = inv.invoice_id
LEFT JOIN billing.catalog_items ci ON ci.item_id = il.item_id
GROUP BY a.account_id
ORDER BY net_total DESC, a.account_id ASC
LIMIT 10;`,
      explanation: [
        'Suma ventas netas solo cuando ci.is_archived = 0.',
        'Conserva cuentas sin facturas con monto 0 (LEFT JOIN).'
      ]
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ choices: [{ message: { content: firstAttemptBuggy } }] })
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ choices: [{ message: { content: secondAttemptFixed } }] })
      });

    vi.stubGlobal('fetch', fetchMock);

    const result = await askSqlAssistant(
      { provider: 'openai', apiKey: 'sk-test-1234567890abcdef', model: 'gpt-5.4-mini' },
      enterpriseErpSchema,
      [],
      'Total neto por cuenta incluyendo cuentas sin facturas y excluyendo ítems archivados',
      'intermedio'
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.sql).toContain('CASE WHEN ci.is_archived = 0');
    expect(result.schemaVerified).toBe(true);
    expect(result.semanticWarnings).toBeUndefined();
    expect(result.assumptions?.length).toBeGreaterThan(0);
  });
});
