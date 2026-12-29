import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import initSqlJs from 'sql.js';
import { describe, expect, it } from 'vitest';
import { scanFolderForSqliteFiles, SqliteConnectionHandle } from '../electron/services/sqliteService';
import { validateReadOnlySql } from '../electron/services/sqlValidator';

describe('SqliteConnectionHandle (SQLite real en solo lectura)', () => {
  it('abre un archivo .sqlite real, lee esquema/FKs, ejecuta SELECT seguro y deja el archivo intacto en disco', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'helpersql-test-'));
    const dbPath = path.join(tmpDir, 'ventas_demo.sqlite');

    const SQL = await initSqlJs();
    const rawDb = new SQL.Database();
    rawDb.run(`
      CREATE TABLE Categorias (CategoriaID INTEGER PRIMARY KEY, Nombre TEXT NOT NULL);
      CREATE TABLE Productos (
        ProductoID INTEGER PRIMARY KEY,
        Nombre TEXT NOT NULL,
        CategoriaID INTEGER REFERENCES Categorias(CategoriaID),
        Precio REAL
      );
      INSERT INTO Categorias VALUES (1, 'Laptops');
      INSERT INTO Productos VALUES (10, 'Dell XPS', 1, 25000);
    `);
    fs.writeFileSync(dbPath, Buffer.from(rawDb.export()));
    rawDb.close();

    const hashBefore = crypto.createHash('sha256').update(fs.readFileSync(dbPath)).digest('hex');

    // Verify folder scanner finds the sqlite file
    const scanned = scanFolderForSqliteFiles(tmpDir);
    expect(scanned).toHaveLength(1);
    expect(scanned[0].name).toBe('ventas_demo.sqlite');

    // Open via SqliteConnectionHandle
    const handle = await SqliteConnectionHandle.open({
      id: 'c1',
      name: 'Demo',
      engine: 'sqlite',
      server: '',
      port: 0,
      database: 'ventas_demo.sqlite',
      authMode: 'sql',
      username: '',
      encrypt: false,
      trustServerCertificate: false,
      filePath: dbPath
    });

    const schema = handle.introspectSchema();
    expect(schema.engine).toBe('sqlite');
    expect(schema.tables.map((t) => t.name)).toEqual(['Categorias', 'Productos']);
    expect(schema.foreignKeys).toHaveLength(1);
    expect(schema.foreignKeys[0].toTable).toBe('Categorias');

    const res = handle.executeReadOnlyQuery(
      'SELECT p.Nombre, c.Nombre AS Cat FROM Productos p INNER JOIN Categorias c ON p.CategoriaID = c.CategoriaID LIMIT 10;',
      50
    );
    expect(res.rowCount).toBe(1);
    expect(res.rows[0].Nombre).toBe('Dell XPS');

    // Ensure SQLite dangerous statements are blocked
    expect(validateReadOnlySql('PRAGMA user_version = 1;', 'sqlite').allowed).toBe(false);
    expect(validateReadOnlySql('VACUUM;', 'sqlite').allowed).toBe(false);
    expect(() => handle.executeReadOnlyQuery('DELETE FROM Productos;', 50)).toThrow();
    expect(() => handle.executeReadOnlyQuery("INSERT INTO Categorias VALUES (2, 'X');", 50)).toThrow();

    handle.close();

    // Physical file on disk must be byte-for-byte identical
    const hashAfter = crypto.createHash('sha256').update(fs.readFileSync(dbPath)).digest('hex');
    expect(hashAfter).toBe(hashBefore);

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('rechaza limpiamente archivos que no tienen encabezado válido de SQLite 3', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'helpersql-bad-sqlite-'));
    const badFile = path.join(tmpDir, 'falso.sqlite');
    fs.writeFileSync(badFile, 'ESTE ARCHIVO NO ES UNA BASE DE DATOS SQLITE VALIDA', 'utf8');

    await expect(
      SqliteConnectionHandle.open({
        id: 'bad-1',
        name: 'Falso',
        engine: 'sqlite',
        server: '',
        port: 0,
        database: 'falso.sqlite',
        authMode: 'sql',
        username: '',
        encrypt: false,
        trustServerCertificate: false,
        filePath: badFile
      })
    ).rejects.toThrow(/encabezado válido de base de datos SQLite 3/);

    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
});
