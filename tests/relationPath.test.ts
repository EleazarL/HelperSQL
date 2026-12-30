import { describe, expect, it } from 'vitest';
import { findRelationPath } from '../electron/services/relationPath';
import { ForeignKeyMeta, TableMeta } from '../electron/services/types';

const mockTables: TableMeta[] = [
  { schema: 'dbo', name: 'Clientes', fullName: 'dbo.Clientes', rowCount: 100, sizeMB: 1, columns: [], indexes: [] },
  { schema: 'dbo', name: 'Ventas', fullName: 'dbo.Ventas', rowCount: 500, sizeMB: 5, columns: [], indexes: [] },
  { schema: 'dbo', name: 'DetalleVentas', fullName: 'dbo.DetalleVentas', rowCount: 1500, sizeMB: 12, columns: [], indexes: [] },
  { schema: 'dbo', name: 'Productos', fullName: 'dbo.Productos', rowCount: 200, sizeMB: 2, columns: [], indexes: [] },
  { schema: 'dbo', name: 'Logs', fullName: 'dbo.Logs', rowCount: 50, sizeMB: 1, columns: [], indexes: [] }
];

const mockFks: ForeignKeyMeta[] = [
  {
    name: 'FK_Ventas_Clientes',
    fromSchema: 'dbo',
    fromTable: 'Ventas',
    fromFullName: 'dbo.Ventas',
    fromColumn: 'ClienteID',
    toSchema: 'dbo',
    toTable: 'Clientes',
    toFullName: 'dbo.Clientes',
    toColumn: 'ClienteID'
  },
  {
    name: 'FK_Detalle_Ventas',
    fromSchema: 'dbo',
    fromTable: 'DetalleVentas',
    fromFullName: 'dbo.DetalleVentas',
    fromColumn: 'VentaID',
    toSchema: 'dbo',
    toTable: 'Ventas',
    toFullName: 'dbo.Ventas',
    toColumn: 'VentaID'
  },
  {
    name: 'FK_Detalle_Productos',
    fromSchema: 'dbo',
    fromTable: 'DetalleVentas',
    fromFullName: 'dbo.DetalleVentas',
    fromColumn: 'ProductoID',
    toSchema: 'dbo',
    toTable: 'Productos',
    toFullName: 'dbo.Productos',
    toColumn: 'ProductoID'
  }
];

describe('findRelationPath', () => {
  it('encuentra relación indirecta multi-salto y genera INNER JOIN correcto', () => {
    const res = findRelationPath(mockTables, mockFks, 'Clientes', 'Productos');
    expect(res.found).toBe(true);
    expect(res.path).toEqual(['dbo.Clientes', 'dbo.Ventas', 'dbo.DetalleVentas', 'dbo.Productos']);
    expect(res.joinSql).toContain('INNER JOIN [dbo].[Ventas]');
    expect(res.joinSql).toContain('INNER JOIN [dbo].[DetalleVentas]');
    expect(res.joinSql).toContain('INNER JOIN [dbo].[Productos]');
  });

  it('genera sintaxis idiomática para PostgreSQL (comillas dobles + LIMIT) y MySQL (backticks + LIMIT)', () => {
    const pgRes = findRelationPath(mockTables, mockFks, 'Clientes', 'Ventas', 'postgres');
    expect(pgRes.found).toBe(true);
    expect(pgRes.joinSql).toContain('FROM "dbo"."Clientes"');
    expect(pgRes.joinSql).toContain('INNER JOIN "dbo"."Ventas"');
    expect(pgRes.joinSql).toContain('LIMIT 100');

    const myRes = findRelationPath(mockTables, mockFks, 'Clientes', 'Ventas', 'mysql');
    expect(myRes.found).toBe(true);
    expect(myRes.joinSql).toContain('FROM `Clientes`');
    expect(myRes.joinSql).toContain('INNER JOIN `Ventas`');
    expect(myRes.joinSql).toContain('LIMIT 100');
  });

  it('detecta cuando dos tablas no tienen relación', () => {
    const res = findRelationPath(mockTables, mockFks, 'Clientes', 'Logs');
    expect(res.found).toBe(false);
    expect(res.path).toEqual([]);
  });
});
