export type AuthMode = 'sql' | 'ntlm';
export type DbEngine = 'sqlserver' | 'sqlite';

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
  filePath?: string;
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

export type AppView = 'chat' | 'schema' | 'diagram' | 'learn' | 'dba' | 'updates' | 'settings';
export type DbaPlugin = 'salud' | 'indices' | 'jobs' | 'backups' | 'espacio';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  sql?: string;
  sqlTitle?: string;
  explanation?: string[];
  candidateTables?: string[];
  schemaTable?: TableMeta;
  relationChain?: string[];
  searchHits?: Array<{ kind: string; location: string; info: string }>;
  openViewAction?: { label: string; view: AppView; dbaTab?: DbaPlugin };
}

export interface ChatSession {
  id: string;
  title: string;
  connectionId: string;
  schemaFilter?: string;
  isOpen?: boolean;
  messages: ChatMessage[];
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
  isPortable: boolean;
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
  maxRows: number;
  queryTimeoutSec: number;
  learnedKeywords: string[];
  favoriteRecipes: string[];
  favorites: FavoriteQuery[];
  auditLog: AuditEntry[];
}

export interface HelperSqlBridge {
  getSettings: () => Promise<AppSettings>;
  saveSettings: (settings: AppSettings) => Promise<AppSettings>;
  toggleFavorite: (fav: { title: string; sql: string; database: string }) => Promise<AppSettings>;
  toggleFavoriteRecipe: (recipeKey: string) => Promise<AppSettings>;
  markKeywordLearned: (keyword: string) => Promise<AppSettings>;

  // Connections & Multi-DB (SQL Server + SQLite)
  testConnection: (cfg: SqlConnectionConfig) => Promise<{ ok: boolean; version?: string; error?: string }>;
  connect: (connectionId: string) => Promise<DatabaseSchema>;
  disconnect: (connectionId?: string) => Promise<{ ok: boolean }>;
  reloadSchema: (connectionId: string) => Promise<DatabaseSchema>;
  getSchema: (connectionId: string) => Promise<DatabaseSchema | null>;
  pickSqliteFile: () => Promise<{ canceled: boolean; files: Array<{ name: string; filePath: string }> }>;
  pickSqliteFolder: () => Promise<{ canceled: boolean; folderPath?: string; files: Array<{ name: string; filePath: string }> }>;

  // Query & plugins scoped to connectionId
  executeQuery: (connectionId: string, sqlText: string) => Promise<QueryResult>;
  findRelations: (connectionId: string, tableA: string, tableB: string) => Promise<RelationPathResult>;
  getObjectDefinition: (connectionId: string, objectName: string) => Promise<string | null>;
  runDbaPlugin: (connectionId: string, plugin: DbaPlugin) => Promise<QueryResult>;

  // Cloud AI
  testAi: (ai: AiConfig) => Promise<{ ok: boolean; reply?: string; error?: string }>;
  askAi: (
    connectionId: string,
    history: ChatTurn[],
    userMessage: string,
    skillLevel: SkillLevel,
    schemaFilter?: string
  ) => Promise<AiQueryResponse>;
  explainSql: (sqlText: string, skillLevel: SkillLevel, objectName?: string) => Promise<string>;
  fixSqlError: (
    connectionId: string,
    failedSql: string,
    sqlError: string,
    schemaFilter?: string
  ) => Promise<AiQueryResponse>;

  // Updates & notifications (GitHub Releases)
  getAppVersion: () => Promise<string>;
  checkForUpdates: () => Promise<UpdateCheckResult>;
  getReleaseNotes: () => Promise<{ releases: ReleaseNoteEntry[]; error?: string }>;
  downloadAndInstallUpdate: (downloadUrl: string, assetName: string, isPortable: boolean) => Promise<{ ok: boolean; message?: string; error?: string }>;
  onUpdateProgress: (cb: (pct: number) => void) => () => void;
  onUpdateAvailable: (cb: (info: UpdateCheckResult) => void) => () => void;
  onOpenUpdatesView: (cb: () => void) => () => void;

  // File export & window controls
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
}

declare global {
  interface Window {
    helperSql: HelperSqlBridge;
  }
}
