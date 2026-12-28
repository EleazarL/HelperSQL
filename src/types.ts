export type AuthMode = 'sql' | 'ntlm';

export interface SqlConnectionConfig {
  id: string;
  name: string;
  server: string;
  port: number;
  instanceName?: string;
  database: string;
  authMode: AuthMode;
  username: string;
  password?: string;
  domain?: string;
  encrypt: boolean;
  trustServerCertificate: boolean;
}

export type AiProvider = 'openai' | 'azure' | 'gemini';

export interface AiConfig {
  provider: AiProvider;
  apiKey: string;
  model: string;
  azureEndpoint?: string;
  azureDeployment?: string;
  azureApiVersion?: string;
}

export type SkillLevel = 'principiante' | 'intermedio' | 'experto';

export interface ColumnMeta {
  name: string;
  dataType: string;
  maxLength: number | null;
  nullable: boolean;
  isPrimaryKey: boolean;
  isForeignKey: boolean;
  fkTarget?: string;
  description?: string;
}

export interface TableMeta {
  schema: string;
  name: string;
  fullName: string;
  rowCount: number;
  sizeMB: number;
  description?: string;
  columns: ColumnMeta[];
  indexes: string[];
}

export interface ForeignKeyMeta {
  name: string;
  fromSchema: string;
  fromTable: string;
  fromFullName: string;
  fromColumn: string;
  toSchema: string;
  toTable: string;
  toFullName: string;
  toColumn: string;
}

export interface RoutineMeta {
  schema: string;
  name: string;
  fullName: string;
  type: 'PROCEDURE' | 'VIEW' | 'FUNCTION';
}

export interface DatabaseSchema {
  server: string;
  database: string;
  loadedAt: string;
  tables: TableMeta[];
  foreignKeys: ForeignKeyMeta[];
  routines: RoutineMeta[];
}

export interface QueryResult {
  columns: string[];
  rows: Record<string, unknown>[];
  rowCount: number;
  truncated: boolean;
  elapsedMs: number;
}

export interface RelationStep {
  from: string;
  to: string;
  fk: ForeignKeyMeta;
}

export interface RelationPathResult {
  same?: boolean;
  found: boolean;
  path: string[];
  edges: RelationStep[];
  joinSql?: string;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiQueryResponse {
  message: string;
  needsClarification: boolean;
  candidateTables: string[];
  sql?: string;
  title?: string;
  explanation?: string[];
}

export interface FavoriteQuery {
  id: string;
  title: string;
  sql: string;
  database: string;
  savedAt: string;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  database: string;
  sql: string;
  status: 'ok' | 'blocked' | 'error';
  rowCount?: number;
  error?: string;
}

export interface AppSettings {
  connections: SqlConnectionConfig[];
  activeConnectionId: string | null;
  ai: AiConfig;
  skillLevel: SkillLevel;
  globalShortcut: string;
  alwaysOnTop: boolean;
  maxRows: number;
  queryTimeoutSec: number;
  learnedKeywords: string[];
  favorites: FavoriteQuery[];
  auditLog: AuditEntry[];
}

export type AppView = 'chat' | 'schema' | 'diagram' | 'dba' | 'learn' | 'favs';
export type DbaPlugin = 'salud' | 'indices' | 'jobs' | 'backups' | 'espacio';

export interface SqlCopilotBridge {
  getSettings: () => Promise<AppSettings>;
  saveSettings: (settings: AppSettings) => Promise<AppSettings>;
  toggleFavorite: (fav: { title: string; sql: string; database: string }) => Promise<AppSettings>;
  markKeywordLearned: (keyword: string) => Promise<AppSettings>;
  testConnection: (cfg: SqlConnectionConfig) => Promise<{ ok: boolean; version?: string; error?: string }>;
  connect: (connectionId: string) => Promise<DatabaseSchema>;
  disconnect: () => Promise<{ ok: boolean }>;
  reloadSchema: () => Promise<DatabaseSchema>;
  getSchema: () => Promise<DatabaseSchema | null>;
  executeQuery: (sqlText: string) => Promise<QueryResult>;
  findRelations: (tableA: string, tableB: string) => Promise<RelationPathResult>;
  getObjectDefinition: (objectName: string) => Promise<string | null>;
  runDbaPlugin: (plugin: DbaPlugin) => Promise<QueryResult>;
  testAi: (ai: AiConfig) => Promise<{ ok: boolean; reply?: string; error?: string }>;
  askAi: (history: ChatTurn[], userMessage: string, skillLevel: SkillLevel) => Promise<AiQueryResponse>;
  explainSql: (sqlText: string, skillLevel: SkillLevel, objectName?: string) => Promise<string>;
  fixSqlError: (failedSql: string, sqlError: string) => Promise<AiQueryResponse>;
  saveFile: (
    defaultName: string,
    content: string,
    filterName: string,
    ext: string
  ) => Promise<{ saved: boolean; filePath?: string }>;
  windowMinimize: () => Promise<void>;
  windowHideToTray: () => Promise<void>;
  windowToggleMaximize: () => Promise<void>;
  windowSetAlwaysOnTop: (flag: boolean) => Promise<void>;
  windowSetOpacity: (opacity: number) => Promise<void>;
  windowCenter: () => Promise<void>;
}

declare global {
  interface Window {
    sqlCopilot: SqlCopilotBridge;
  }
}
