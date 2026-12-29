import { DbEngine } from './types';

export interface ParsedConnectionUri {
  ok: boolean;
  engine?: DbEngine;
  server?: string;
  port?: number;
  instanceName?: string;
  database?: string;
  username?: string;
  password?: string;
  encrypt?: boolean;
  passwordPlaceholderDetected?: boolean;
  isSupabase?: boolean;
  error?: string;
}

export function getDefaultPort(engine: DbEngine): number {
  if (engine === 'postgres') return 5432;
  if (engine === 'mysql') return 3306;
  return 1433;
}

export function getEngineDisplay(engine: DbEngine): {
  shortLabel: string;
  fullLabel: string;
  placeholderDb: string;
  placeholderUser: string;
  placeholderHost: string;
  placeholderSchema: string;
} {
  if (engine === 'postgres') {
    return {
      shortLabel: 'PG',
      fullLabel: 'PostgreSQL',
      placeholderDb: 'postgres',
      placeholderUser: 'postgres.tu_ref',
      placeholderHost: 'aws-0-us-east-2.pooler.supabase.com',
      placeholderSchema: 'public (vacío = todos)'
    };
  }
  if (engine === 'mysql') {
    return {
      shortLabel: 'MySQL',
      fullLabel: 'MySQL / MariaDB',
      placeholderDb: 'mi_tienda',
      placeholderUser: 'readonly_user',
      placeholderHost: 'mysql.mi-servidor.com',
      placeholderSchema: ''
    };
  }
  return {
    shortLabel: 'MSSQL',
    fullLabel: 'SQL Server',
    placeholderDb: 'VentasDB',
    placeholderUser: 'helpersql_reader',
    placeholderHost: 'SRV-SQL01 o 192.168.1.10',
    placeholderSchema: 'dbo, ventas (vacío = todos)'
  };
}

function safeDecode(val: string): string {
  try {
    return decodeURIComponent(val);
  } catch {
    return val;
  }
}

function isPlaceholderPassword(pw: string): boolean {
  const trimmed = pw.trim();
  if (!trimmed) return false;
  return (
    /^\[.*password.*\]$/i.test(trimmed) ||
    /^<.*password.*>$/i.test(trimmed) ||
    /^your[-_]?database[-_]?password$/i.test(trimmed) ||
    /^your[-_]?password$/i.test(trimmed)
  );
}

function isCloudManagedHost(host: string): boolean {
  const h = host.toLowerCase();
  return (
    h.includes('supabase.com') ||
    h.includes('supabase.co') ||
    h.includes('neon.tech') ||
    h.includes('amazonaws.com') ||
    h.includes('database.windows.net') ||
    h.includes('azure.com') ||
    h.includes('railway.app') ||
    h.includes('rlwy.net') ||
    h.includes('render.com') ||
    h.includes('aivencloud.com') ||
    h.includes('psdb.cloud') ||
    h.includes('digitalocean.com')
  );
}

function parseAdoNetSqlServerString(raw: string): ParsedConnectionUri | null {
  if (!/(?:^|;)\s*(?:server|data source)\s*=/i.test(raw)) {
    return null;
  }

  const pairs = new Map<string, string>();
  for (const part of raw.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim().toLowerCase();
    const val = part.slice(eqIdx + 1).trim();
    if (key) pairs.set(key, val);
  }

  let serverRaw = pairs.get('server') || pairs.get('data source') || '';
  if (!serverRaw) return null;

  serverRaw = serverRaw.replace(/^tcp:/i, '');
  let server = serverRaw;
  let port = 1433;
  let instanceName: string | undefined;

  if (serverRaw.includes(',')) {
    const [hostPart, portPart] = serverRaw.split(',');
    server = hostPart.trim();
    const parsedPort = parseInt(portPart.trim(), 10);
    if (Number.isInteger(parsedPort) && parsedPort >= 1 && parsedPort <= 65535) {
      port = parsedPort;
    }
  }
  if (server.includes('\\')) {
    const [hostPart, instPart] = server.split('\\');
    server = hostPart.trim();
    instanceName = instPart.trim() || undefined;
  }

  const database = pairs.get('initial catalog') || pairs.get('database') || '';
  const username = pairs.get('user id') || pairs.get('uid') || pairs.get('user') || '';
  const rawPass = pairs.get('password') || pairs.get('pwd') || '';
  const placeholder = isPlaceholderPassword(rawPass);
  const encryptRaw = (pairs.get('encrypt') || '').toLowerCase();
  const encrypt =
    encryptRaw === 'false' || encryptRaw === 'no'
      ? false
      : true;

  return {
    ok: true,
    engine: 'sqlserver',
    server,
    port,
    ...(instanceName ? { instanceName } : {}),
    database,
    username,
    password: placeholder ? '' : rawPass,
    encrypt,
    passwordPlaceholderDetected: placeholder,
    isSupabase: false
  };
}

/**
 * Parses standard PostgreSQL / Supabase, MySQL / MariaDB, and SQL Server URIs
 * (as well as ADO.NET key=value strings) into structured connection parameters.
 */
export function parseConnectionUri(rawInput: string): ParsedConnectionUri {
  const raw = (rawInput || '').trim();
  if (!raw) {
    return { ok: false, error: 'Pega una cadena de conexión válida.' };
  }

  // Handle ADO.NET SQL Server key=value format (e.g. Server=tcp:...;Initial Catalog=...;)
  const ado = parseAdoNetSqlServerString(raw);
  if (ado) return ado;

  // Detect URI scheme
  const schemeMatch = raw.match(/^([a-z][a-z0-9+.-]*):\/\//i);
  if (!schemeMatch) {
    return {
      ok: false,
      error:
        'Formato no reconocido. Usa una URI tipo postgresql://..., mysql://..., mssql://... o Server=...;Database=...;'
    };
  }

  const scheme = schemeMatch[1].toLowerCase();
  let engine: DbEngine;
  if (scheme === 'postgres' || scheme === 'postgresql') {
    engine = 'postgres';
  } else if (scheme === 'mysql' || scheme === 'mysql2' || scheme === 'mariadb') {
    engine = 'mysql';
  } else if (scheme === 'mssql' || scheme === 'sqlserver') {
    engine = 'sqlserver';
  } else {
    return {
      ok: false,
      error: `Protocolo "${scheme}://" no soportado. Usa postgresql://, mysql:// o mssql://.`
    };
  }

  // Temporarily sanitize unencoded brackets in Supabase placeholder password so URL() parses cleanly
  const normalizedForUrl = raw.replace(
    /:\/\/([^:@/\s]+):(\[[^\]@/\s]+\])@/,
    (_full, user, bracketPass) => `://${user}:${encodeURIComponent(bracketPass)}@`
  );

  let parsed: URL;
  try {
    parsed = new URL(normalizedForUrl);
  } catch {
    return {
      ok: false,
      error:
        'No se pudo leer la URI. Si tu contraseña tiene símbolos (@, #, ?, /), escríbela directamente en el campo Contraseña.'
    };
  }

  const server = parsed.hostname;
  if (!server) {
    return { ok: false, error: 'La cadena de conexión no incluye un servidor (host).' };
  }

  const port = parsed.port ? parseInt(parsed.port, 10) || getDefaultPort(engine) : getDefaultPort(engine);
  const pathDb = safeDecode(parsed.pathname.replace(/^\/+/, '').split('/')[0] || '');
  const database = pathDb || (engine === 'postgres' ? 'postgres' : '');
  const username = safeDecode(parsed.username || '');
  const decodedPassword = safeDecode(parsed.password || '');
  const placeholder = isPlaceholderPassword(decodedPassword);

  const sslMode = (
    parsed.searchParams.get('sslmode') ||
    parsed.searchParams.get('ssl-mode') ||
    parsed.searchParams.get('ssl') ||
    parsed.searchParams.get('encrypt') ||
    ''
  ).toLowerCase();

  const isSupabase =
    server.toLowerCase().includes('supabase.com') || server.toLowerCase().includes('supabase.co');

  let encrypt: boolean;
  if (sslMode === 'disable' || sslMode === 'false' || sslMode === '0' || sslMode === 'disabled') {
    encrypt = false;
  } else if (
    sslMode === 'require' ||
    sslMode === 'verify-ca' ||
    sslMode === 'verify-full' ||
    sslMode === 'true' ||
    sslMode === '1' ||
    sslMode === 'required' ||
    sslMode === 'prefer'
  ) {
    encrypt = true;
  } else {
    encrypt = isCloudManagedHost(server) || engine === 'sqlserver';
  }

  return {
    ok: true,
    engine,
    server,
    port,
    database,
    username,
    password: placeholder ? '' : decodedPassword,
    encrypt,
    passwordPlaceholderDetected: placeholder,
    isSupabase
  };
}
