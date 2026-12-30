import { describe, expect, it } from 'vitest';
import { getDefaultPort, parseConnectionUri } from '../electron/services/connectionUri';

describe('parseConnectionUri (PostgreSQL/Supabase, MySQL y SQL Server)', () => {
  it('parsea URI de Supabase Session Pooler y detecta el placeholder [YOUR-DATABASE-PASSWORD]', () => {
    const uri =
      'postgresql://postgres.mxlkdqwwwpgmvjwhinrk:[YOUR-DATABASE-PASSWORD]@aws-1-us-east-2.pooler.supabase.com:5432/postgres';
    const res = parseConnectionUri(uri);
    expect(res.ok).toBe(true);
    expect(res.engine).toBe('postgres');
    expect(res.server).toBe('aws-1-us-east-2.pooler.supabase.com');
    expect(res.port).toBe(5432);
    expect(res.database).toBe('postgres');
    expect(res.username).toBe('postgres.mxlkdqwwwpgmvjwhinrk');
    expect(res.password).toBe('');
    expect(res.passwordPlaceholderDetected).toBe(true);
    expect(res.isSupabase).toBe(true);
    expect(res.encrypt).toBe(true);
  });

  it('parsea URI estándar de PostgreSQL con contraseña codificada y sslmode=disable', () => {
    const res = parseConnectionUri(
      'postgres://reader:MiClave%402026@10.0.0.5:5433/erp_prod?sslmode=disable'
    );
    expect(res.ok).toBe(true);
    expect(res.engine).toBe('postgres');
    expect(res.server).toBe('10.0.0.5');
    expect(res.port).toBe(5433);
    expect(res.database).toBe('erp_prod');
    expect(res.username).toBe('reader');
    expect(res.password).toBe('MiClave@2026');
    expect(res.encrypt).toBe(false);
    expect(res.passwordPlaceholderDetected).toBe(false);
  });

  it('parsea URI de MySQL y MariaDB con puerto por defecto y SSL cloud', () => {
    const res = parseConnectionUri(
      'mysql://app_reader:Secret123@db.us-east.rds.amazonaws.com/tienda_prod'
    );
    expect(res.ok).toBe(true);
    expect(res.engine).toBe('mysql');
    expect(res.server).toBe('db.us-east.rds.amazonaws.com');
    expect(res.port).toBe(3306);
    expect(res.database).toBe('tienda_prod');
    expect(res.username).toBe('app_reader');
    expect(res.password).toBe('Secret123');
    expect(res.encrypt).toBe(true);
  });

  it('parsea cadenas ADO.NET de SQL Server / Azure SQL', () => {
    const res = parseConnectionUri(
      'Server=tcp:mi-servidor.database.windows.net,1433;Initial Catalog=VentasDB;User ID=reader;Password=ClaveSegura!;Encrypt=True;'
    );
    expect(res.ok).toBe(true);
    expect(res.engine).toBe('sqlserver');
    expect(res.server).toBe('mi-servidor.database.windows.net');
    expect(res.port).toBe(1433);
    expect(res.database).toBe('VentasDB');
    expect(res.username).toBe('reader');
    expect(res.password).toBe('ClaveSegura!');
    expect(res.encrypt).toBe(true);
  });

  it('rechaza protocolos no soportados y devuelve puertos por defecto correctos', () => {
    expect(parseConnectionUri('sqlite:///tmp/local.db').ok).toBe(false);
    expect(parseConnectionUri('texto cualquiera').ok).toBe(false);
    expect(getDefaultPort('sqlserver')).toBe(1433);
    expect(getDefaultPort('postgres')).toBe(5432);
    expect(getDefaultPort('mysql')).toBe(3306);
  });
});
