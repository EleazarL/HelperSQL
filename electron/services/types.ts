export type AuthMode = 'sql' | 'ntlm';
export type DbEngine = 'sqlserver' | 'postgres' | 'mysql';

export interface SqlConnectionConfig {
  id: string;
  name: string;
  engine: DbEngine;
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

export type AiProvider = 'openai' | 'deepseek' | 'gemini' | 'azure';
export const SAVED_API_KEY_SENTINEL = '__SAVED_DPAPI_SECRET__';

export interface AiConfig {
  provider: AiProvider;
  apiKey: string;
  model: string;
  azureEndpoint?: string;
  azureDeployment?: string;
  azureApiVersion?: string;
}

export interface AiModelOption {
  id: string;
  label: string;
}

export interface AiModelsResult {
  ok: boolean;
  models: AiModelOption[];
  allowManualDeployment?: boolean;
  error?: string;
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
  connectionId: string;
  engine: DbEngine;
  server: string;
  database: string;
  schemas: string[];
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

export interface StoredChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  mode?: 'local' | 'ai' | 'command';
  sql?: string;
  sqlTitle?: string;
  autoExecute?: boolean;
  schemaVerified?: boolean;
  unverifiedRefs?: string[];
  semanticWarnings?: string[];
  assumptions?: string[];
  explanation?: string[];
  candidateTables?: string[];
  schemaTable?: TableMeta;
  tableList?: Array<{ fullName: string; label: string; columns: number; rowCount: number; fks: number }>;
  relationChain?: string[];
  searchHits?: Array<{ kind: string; location: string; info: string }>;
  openViewAction?: { label: string; view: string; dbaTab?: string };
}

export interface ChatSession {
  id: string;
  title: string;
  connectionId: string;
  schemaFilter?: string;
  isOpen?: boolean;
  messages: StoredChatMessage[];
  aiHistory: ChatTurn[];
  createdAt: string;
}

export interface AiQueryResponse {
  message: string;
  needsClarification: boolean;
  candidateTables: string[];
  sql?: string;
  title?: string;
  explanation?: string[];
  schemaVerified?: boolean;
  unverifiedRefs?: string[];
  semanticWarnings?: string[];
  assumptions?: string[];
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

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  isBeta?: boolean;
  isDowngradeToStable?: boolean;
  releaseUrl: string;
  releaseNotes: string;
  downloadUrl?: string;
  assetName?: string;
  checksumUrl?: string;
  expectedSize?: number;
  isPortable: boolean;
  error?: string;
}

export type UpdatePhase =
  | 'idle'
  | 'downloading'
  | 'verifying'
  | 'installing'
  | 'portable_ready'
  | 'error';

export interface UpdateProgressState {
  active: boolean;
  phase: UpdatePhase;
  percent: number;
  targetVersion?: string;
  assetName?: string;
  isPortable?: boolean;
  receivedBytes?: number;
  totalBytes?: number;
  verifiedSha256?: boolean;
  message?: string;
  error?: string;
}

export interface ReleaseNoteEntry {
  tagName: string;
  version: string;
  title: string;
  body: string;
  publishedAt: string;
  url: string;
  isLatest: boolean;
  prerelease?: boolean;
}

export interface AppSettings {
  connections: SqlConnectionConfig[];
  activeConnectionId: string | null;
  chats: ChatSession[];
  activeChatId: string | null;
  ai: AiConfig;
  skillLevel: SkillLevel;
  globalShortcut: string;
  alwaysOnTop: boolean;
  launchOnStartup: boolean;
  autoUpdate: boolean;
  includeBetaUpdates: boolean;
  lastSeenReleaseVersion: string;
  chatFontSize: number;
  chatAiEnabled: boolean;
  maxRows: number;
  queryTimeoutSec: number;
  learnedKeywords: string[];
  favoriteRecipes: string[];
  favorites: FavoriteQuery[];
  auditLog: AuditEntry[];
}
