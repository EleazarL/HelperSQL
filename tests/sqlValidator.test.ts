import { describe, expect, it } from 'vitest';
import { validateReadOnlySql } from '../electron/services/sqlValidator';

describe('validateReadOnlySql (modo solo lectura estricto multi-motor)', () => {
  it('permite consultas SELECT avanzadas legítimas en SQL Server, PostgreSQL y MySQL', () => {
    expect(
      validateReadOnlySql(
        `
        SELECT TOP 100
          p.Nombre,
          REPLACE(p.Codigo, '-', '') AS CodigoLimpio,
          p.[Update] AS FechaActualizacion,
          i.Stock
        FROM dbo.Productos p
        INNER JOIN dbo.Inventario i ON p.ProductoID = i.ProductoID
        WHERE p.Nombre LIKE '%DELETE FROM dbo.Productos;%' -- texto dentro de comillas no se bloquea
        ORDER BY i.Stock DESC;
      `,
        'sqlserver'
      ).allowed
    ).toBe(true);

    expect(
      validateReadOnlySql(
        `
        SELECT ClienteID, Nombre
        FROM dbo.Clientes
        ORDER BY ClienteID
        OFFSET 0 ROWS FETCH NEXT 25 ROWS ONLY;
      `,
        'sqlserver'
      ).allowed
    ).toBe(true);

    expect(
      validateReadOnlySql(
        `
        WITH ventas_mes AS (
          SELECT cliente_id, SUM(total) AS monto
          FROM public.ventas
          WHERE estado ILIKE '%pagado%'
          GROUP BY cliente_id
        )
        SELECT "cliente_id", "monto" FROM ventas_mes ORDER BY monto DESC LIMIT 50;
      `,
        'postgres'
      ).allowed
    ).toBe(true);

    expect(
      validateReadOnlySql(
        'SELECT `id`, REPLACE(`telefono`, \'-\', \'\') AS tel, `update` FROM `clientes` LIMIT 20;',
        'mysql'
      ).allowed
    ).toBe(true);
  });

  it('bloquea cualquier operación DML (INSERT, UPDATE, DELETE, MERGE, REPLACE INTO)', () => {
    expect(validateReadOnlySql('DELETE FROM dbo.Productos WHERE ProductoID = 1', 'sqlserver').allowed).toBe(false);
    expect(validateReadOnlySql('UPDATE public.productos SET precio = 0', 'postgres').allowed).toBe(false);
    expect(validateReadOnlySql("INSERT INTO public.categorias (nombre) VALUES ('X')", 'postgres').allowed).toBe(false);
    expect(
      validateReadOnlySql('MERGE INTO dbo.Productos USING dbo.Staging ON 1=1 WHEN MATCHED THEN DELETE;', 'sqlserver')
        .allowed
    ).toBe(false);
    expect(
      validateReadOnlySql("REPLACE INTO `categorias` (`id`, `nombre`) VALUES (1, 'X');", 'mysql').allowed
    ).toBe(false);
  });

  it('bloquea cualquier DDL, EXEC, CALL, DO $$ y SELECT INTO', () => {
    expect(validateReadOnlySql('DROP TABLE dbo.Productos', 'sqlserver').allowed).toBe(false);
    expect(validateReadOnlySql('TRUNCATE TABLE public.ventas', 'postgres').allowed).toBe(false);
    expect(validateReadOnlySql('ALTER TABLE clientes ADD COLUMN test INT', 'mysql').allowed).toBe(false);
    expect(validateReadOnlySql('CREATE TABLE nueva (id INT)', 'postgres').allowed).toBe(false);
    expect(validateReadOnlySql('EXEC dbo.sp_EliminarTodo', 'sqlserver').allowed).toBe(false);
    expect(validateReadOnlySql('CALL sp_borrar_datos()', 'mysql').allowed).toBe(false);
    expect(validateReadOnlySql('DO $$ BEGIN DELETE FROM public.users; END $$;', 'postgres').allowed).toBe(false);
    expect(validateReadOnlySql('SELECT * INTO dbo.Copia FROM dbo.Productos', 'sqlserver').allowed).toBe(false);
  });

  it('bloquea comandos peligrosos específicos de PostgreSQL / Supabase', () => {
    expect(validateReadOnlySql("COPY public.users TO '/tmp/out.csv';", 'postgres').allowed).toBe(false);
    expect(validateReadOnlySql("SELECT pg_read_file('/etc/passwd');", 'postgres').allowed).toBe(false);
    expect(validateReadOnlySql('SELECT pg_sleep(10);', 'postgres').allowed).toBe(false);
    expect(validateReadOnlySql('SELECT pg_terminate_backend(1234);', 'postgres').allowed).toBe(false);
    expect(validateReadOnlySql('SELECT * FROM public.orders FOR UPDATE;', 'postgres').allowed).toBe(false);
    expect(validateReadOnlySql('VACUUM FULL public.orders;', 'postgres').allowed).toBe(false);
  });

  it('bloquea comandos peligrosos específicos de MySQL / MariaDB', () => {
    expect(validateReadOnlySql("SELECT * FROM users INTO OUTFILE '/tmp/x.txt';", 'mysql').allowed).toBe(false);
    expect(validateReadOnlySql("LOAD DATA INFILE '/etc/passwd' INTO TABLE t;", 'mysql').allowed).toBe(false);
    expect(validateReadOnlySql('SELECT SLEEP(10);', 'mysql').allowed).toBe(false);
    expect(validateReadOnlySql('SELECT BENCHMARK(1000000, MD5(1));', 'mysql').allowed).toBe(false);
    expect(validateReadOnlySql('FLUSH PRIVILEGES;', 'mysql').allowed).toBe(false);
  });

  it('bloquea ataques T-SQL sin punto y coma, lotes GO, SSRF y comentarios/cadenas sin cerrar', () => {
    expect(validateReadOnlySql('SELECT 1\nDELETE FROM dbo.Productos', 'sqlserver').allowed).toBe(false);
    expect(validateReadOnlySql('SELECT 1\nUSE master', 'sqlserver').allowed).toBe(false);
    expect(validateReadOnlySql('SELECT 1\nDISABLE TRIGGER ALL ON DATABASE', 'sqlserver').allowed).toBe(false);
    expect(validateReadOnlySql('SELECT 1\nGO\nSELECT 2', 'sqlserver').allowed).toBe(false);
    expect(
      validateReadOnlySql(
        "SELECT * FROM OPENROWSET('SQLNCLI', 'Server=evil;Trusted_Connection=yes;', 'SELECT 1')",
        'sqlserver'
      ).allowed
    ).toBe(false);
    expect(validateReadOnlySql('/* externo /* anidado */ */ UPDATE dbo.Productos SET Precio = 1').allowed).toBe(false);
    expect(validateReadOnlySql('SELECT * FROM dbo.Productos /* comentario sin cerrar').allowed).toBe(false);
    expect(validateReadOnlySql("SELECT 'cadena sin cerrar FROM dbo.Productos").allowed).toBe(false);
    expect(validateReadOnlySql('SELECT `identificador sin cerrar FROM clientes', 'mysql').allowed).toBe(false);
  });
});
