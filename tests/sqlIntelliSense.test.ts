import { describe, expect, it } from 'vitest';
import { DatabaseSchema } from '../src/types';
import { buildSelectPreviewSql, getSqlSuggestions } from '../src/utils/sqlIntelliSense';
import { isDirectSqlStatement, runLocalSlashCommand } from '../src/utils/sqlLocalCommands';

const SAMPLE_PG_SCHEMA: DatabaseSchema = {
  connectionId: 'pg-1',
  engine: 'postgres',
  server: 'aws-1-us-east-2.pooler.supabase.com',
  database: 'postgres',
  schemas: ['public'],
  loadedAt: '2026-12-29T00:00:00.000Z',
  tables: [
    {
      schema: 'public',
      name: 'orders',
      fullName: 'public.orders',
      rowCount: 830,
      sizeMB: 0.4,
      columns: [
        { name: 'order_id', dataType: 'smallint', maxLength: null, nullable: false, isPrimaryKey: true, isForeignKey: false },
        { name: 'customer_id', dataType: 'bpchar', maxLength: 5, nullable: true, isPrimaryKey: false, isForeignKey: true, fkTarget: 'public.customers.customer_id' },
        { name: 'order_date', dataType: 'date', maxLength: null, nullable: true, isPrimaryKey: false, isForeignKey: false }
      ],
      indexes: []
    },
    {
      schema: 'public',
      name: 'customers',
      fullName: 'public.customers',
      rowCount: 91,
      sizeMB: 0.1,
      columns: [
        { name: 'customer_id', dataType: 'bpchar', maxLength: 5, nullable: false, isPrimaryKey: true, isForeignKey: false },
        { name: 'company_name', dataType: 'varchar', maxLength: 40, nullable: false, isPrimaryKey: false, isForeignKey: false },
        { name: 'city', dataType: 'varchar', maxLength: 15, nullable: true, isPrimaryKey: false, isForeignKey: false }
      ],
      indexes: []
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
    { schema: 'public', name: 'v_active_orders', fullName: 'public.v_active_orders', type: 'VIEW' }
  ]
};

describe('Motor SQL IntelliSense local estilo VS Code', () => {
  it('corrige typos rápidos como "SELECT * FROMT" sugiriendo FROM + tablas reales', () => {
    const input = 'SELECT * FROMT';
    const suggestions = getSqlSuggestions(input, input.length, SAMPLE_PG_SCHEMA, { mode: 'local' });
    expect(suggestions.length).toBeGreaterThan(0);
    expect(suggestions[0].label).toMatch(/^FROM public\./);
    expect(suggestions[0].insertText).toContain('FROM public.');
    expect(suggestions[0].replaceStart).toBe(input.length - 'FROMT'.length);
  });

  it('sugiere tablas reales tras FROM y auto-JOIN por llave foránea tras INNER JOIN', () => {
    const fromInput = 'SELECT * FROM ord';
    const fromSug = getSqlSuggestions(fromInput, fromInput.length, SAMPLE_PG_SCHEMA, { mode: 'local' });
    expect(fromSug[0].label).toBe('public.orders');

    const joinInput = 'SELECT * FROM public.orders INNER JOIN ';
    const joinSug = getSqlSuggestions(joinInput, joinInput.length, SAMPLE_PG_SCHEMA, { mode: 'local' });
    expect(joinSug[0].kind).toBe('join');
    expect(joinSug[0].insertText).toContain('public.customers ON public.orders.customer_id = public.customers.customer_id');
  });

  it('completa columnas reales tras alias o tabla con punto (o.) y nunca sugiere comandos de escritura', () => {
    const dotInput = 'SELECT o. FROM public.orders o';
    const cursor = 'SELECT o.'.length;
    const dotSug = getSqlSuggestions(dotInput, cursor, SAMPLE_PG_SCHEMA, { mode: 'local' });
    const labels = dotSug.map((s) => s.label);
    expect(labels).toContain('order_id');
    expect(labels).toContain('customer_id');

    const writeInput = 'DEL';
    const writeSug = getSqlSuggestions(writeInput, writeInput.length, SAMPLE_PG_SCHEMA, { mode: 'local' });
    expect(writeSug.some((s) => /\b(DELETE|UPDATE|INSERT|DROP|ALTER)\b/i.test(s.insertText))).toBe(false);
  });

  it('genera SELECT de vista previa según el dialecto (PostgreSQL LIMIT vs SQL Server TOP)', () => {
    expect(buildSelectPreviewSql(SAMPLE_PG_SCHEMA.tables[0], 'postgres', 25)).toBe(
      'SELECT *\nFROM public.orders\nLIMIT 25;'
    );
    expect(buildSelectPreviewSql(SAMPLE_PG_SCHEMA.tables[0], 'sqlserver', 25)).toBe(
      'SELECT TOP 25 *\nFROM public.orders;'
    );
  });
});

describe('Sistema de comandos rápidos locales (/)', () => {
  it('ejecuta /tablas, /buscar, /ver y /top sin IA y detecta SELECT directo', async () => {
    expect(isDirectSqlStatement('SELECT * FROM public.orders;')).toBe(true);
    expect(isDirectSqlStatement('Muéstrame los pedidos de ayer')).toBe(false);

    const noopFind = async () => ({ found: false, path: [], edges: [] });

    const tablasRes = await runLocalSlashCommand('/tablas ord', SAMPLE_PG_SCHEMA, { findRelations: noopFind });
    expect(tablasRes.handled).toBe(true);
    expect(tablasRes.reply?.tableList?.map((t) => t.fullName)).toEqual(['public.orders']);

    const buscarRes = await runLocalSlashCommand('/buscar company_name', SAMPLE_PG_SCHEMA, { findRelations: noopFind });
    expect(buscarRes.reply?.searchHits?.some((h) => h.location === 'public.customers.company_name')).toBe(true);

    const topRes = await runLocalSlashCommand('/top customers 10', SAMPLE_PG_SCHEMA, { findRelations: noopFind });
    expect(topRes.reply?.autoExecute).toBe(true);
    expect(topRes.reply?.sql).toContain('FROM public.customers');
    expect(topRes.reply?.sql).toContain('LIMIT 10');
  });
});
