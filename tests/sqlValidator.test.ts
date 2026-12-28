import { describe, expect, it } from 'vitest';
import { validateReadOnlySql } from '../electron/services/sqlValidator';

describe('validateReadOnlySql (modo solo lectura estricto)', () => {
  it('permite consultas SELECT válidas con JOIN, WHERE, LIKE y CTE', () => {
    expect(
      validateReadOnlySql(`
        SELECT TOP 100 p.Nombre, i.Stock
        FROM dbo.Productos p
        INNER JOIN dbo.Inventario i ON p.ProductoID = i.ProductoID
        WHERE p.Nombre LIKE '%DELETE%' -- texto dentro de comillas no debe bloquearse
        ORDER BY i.Stock DESC;
      `).allowed
    ).toBe(true);

    expect(
      validateReadOnlySql(`
        WITH VentasMes AS (
          SELECT ClienteID, SUM(Total) AS Monto
          FROM dbo.Ventas
          GROUP BY ClienteID
        )
        SELECT TOP 10 * FROM VentasMes ORDER BY Monto DESC;
      `).allowed
    ).toBe(true);
  });

  it('bloquea cualquier operación DML (INSERT, UPDATE, DELETE, MERGE)', () => {
    expect(validateReadOnlySql('DELETE FROM dbo.Productos WHERE ProductoID = 1').allowed).toBe(false);
    expect(validateReadOnlySql('UPDATE dbo.Inventario SET Stock = 0').allowed).toBe(false);
    expect(validateReadOnlySql("INSERT INTO dbo.Categorias (Nombre) VALUES ('X')").allowed).toBe(false);
    expect(validateReadOnlySql('MERGE INTO dbo.Productos USING dbo.Staging ON 1=1 WHEN MATCHED THEN DELETE;').allowed).toBe(false);
  });

  it('bloquea cualquier DDL, EXEC y SELECT INTO', () => {
    expect(validateReadOnlySql('DROP TABLE dbo.Productos').allowed).toBe(false);
    expect(validateReadOnlySql('TRUNCATE TABLE dbo.Ventas').allowed).toBe(false);
    expect(validateReadOnlySql('ALTER TABLE dbo.Clientes ADD Test INT').allowed).toBe(false);
    expect(validateReadOnlySql('EXEC dbo.sp_EliminarTodo').allowed).toBe(false);
    expect(validateReadOnlySql('SELECT * INTO dbo.Copia FROM dbo.Productos').allowed).toBe(false);
  });

  it('bloquea múltiples sentencias e intentos ocultos en comentarios', () => {
    expect(validateReadOnlySql('SELECT 1; DROP TABLE dbo.Productos;').allowed).toBe(false);
    expect(validateReadOnlySql('/* comentario */ UPDATE dbo.Productos SET Precio = 1').allowed).toBe(false);
    expect(validateReadOnlySql('-- solo comentario').allowed).toBe(false);
    expect(validateReadOnlySql('   ').allowed).toBe(false);
  });
});
