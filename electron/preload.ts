import { contextBridge, ipcRenderer } from 'electron';
import type {
  AiConfig,
  AppSettings,
  ChatTurn,
  SkillLevel,
  SqlConnectionConfig
} from './services/types';

const api = {
  // Settings & persistence
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (settings: AppSettings) => ipcRenderer.invoke('settings:save', settings),
  toggleFavorite: (fav: { title: string; sql: string; database: string }) =>
    ipcRenderer.invoke('settings:toggleFavorite', fav),
  toggleFavoriteRecipe: (recipeKey: string) =>
    ipcRenderer.invoke('settings:toggleFavoriteRecipe', recipeKey),
  markKeywordLearned: (keyword: string) => ipcRenderer.invoke('settings:learnKeyword', keyword),

  // Multi-DB Connections (SQL Server + PostgreSQL/Supabase + MySQL)
  testConnection: (cfg: SqlConnectionConfig) => ipcRenderer.invoke('sql:test', cfg),
  connect: (connectionId: string) => ipcRenderer.invoke('sql:connect', connectionId),
  disconnect: (connectionId?: string) => ipcRenderer.invoke('sql:disconnect', connectionId),
  reloadSchema: (connectionId: string) => ipcRenderer.invoke('sql:reloadSchema', connectionId),
  getSchema: (connectionId: string) => ipcRenderer.invoke('sql:getSchema', connectionId),

  // Query & plugins per connectionId
  executeQuery: (connectionId: string, sqlText: string) =>
    ipcRenderer.invoke('sql:execute', connectionId, sqlText),
  findRelations: (connectionId: string, tableA: string, tableB: string) =>
    ipcRenderer.invoke('sql:findRelations', connectionId, tableA, tableB),
  getObjectDefinition: (connectionId: string, objectName: string) =>
    ipcRenderer.invoke('sql:getObjectDefinition', connectionId, objectName),
  runDbaPlugin: (
    connectionId: string,
    plugin: 'salud' | 'indices' | 'jobs' | 'backups' | 'espacio'
  ) => ipcRenderer.invoke('sql:dbaPlugin', connectionId, plugin),

  // Cloud AI
  testAi: (ai: AiConfig) => ipcRenderer.invoke('ai:test', ai),
  listAiModels: (ai: AiConfig) => ipcRenderer.invoke('ai:listModels', ai),
  askAi: (
    connectionId: string,
    history: ChatTurn[],
    userMessage: string,
    skillLevel: SkillLevel,
    schemaFilter?: string
  ) => ipcRenderer.invoke('ai:ask', connectionId, history, userMessage, skillLevel, schemaFilter),
  explainSql: (sqlText: string, skillLevel: SkillLevel, objectName?: string) =>
    ipcRenderer.invoke('ai:explain', sqlText, skillLevel, objectName),
  fixSqlError: (
    connectionId: string,
    failedSql: string,
    sqlError: string,
    schemaFilter?: string
  ) => ipcRenderer.invoke('ai:fixError', connectionId, failedSql, sqlError, schemaFilter),

  // In-app updates from GitHub Releases
  getAppVersion: () => ipcRenderer.invoke('app:version'),
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  getReleaseNotes: () => ipcRenderer.invoke('update:releases'),
  getUpdateState: () => ipcRenderer.invoke('update:getState'),
  downloadAndInstallUpdate: (
    downloadUrl: string,
    assetName: string,
    isPortable: boolean,
    options?: { checksumUrl?: string; expectedSize?: number; targetVersion?: string }
  ) => ipcRenderer.invoke('update:download', downloadUrl, assetName, isPortable, options),
  onUpdateProgress: (cb: (pct: number) => void) => {
    const listener = (_ev: unknown, pct: number) => cb(pct);
    ipcRenderer.on('update:progress', listener);
    return () => {
      ipcRenderer.removeListener('update:progress', listener);
    };
  },
  onUpdateState: (cb: (state: unknown) => void) => {
    const listener = (_ev: unknown, state: unknown) => cb(state);
    ipcRenderer.on('update:state', listener);
    return () => {
      ipcRenderer.removeListener('update:state', listener);
    };
  },
  onUpdateAvailable: (cb: (info: unknown) => void) => {
    const listener = (_ev: unknown, info: unknown) => cb(info);
    ipcRenderer.on('update:available', listener);
    return () => {
      ipcRenderer.removeListener('update:available', listener);
    };
  },
  onOpenUpdatesView: (cb: () => void) => {
    const listener = () => cb();
    ipcRenderer.on('ui:openUpdates', listener);
    return () => {
      ipcRenderer.removeListener('ui:openUpdates', listener);
    };
  },

  // File export & window controls
  saveFile: (defaultName: string, content: string, filterName: string, ext: string) =>
    ipcRenderer.invoke('file:save', defaultName, content, filterName, ext),
  windowMinimize: () => ipcRenderer.invoke('win:minimize'),
  windowHideToTray: () => ipcRenderer.invoke('win:hideToTray'),
  windowToggleMaximize: () => ipcRenderer.invoke('win:toggleMaximize'),
  windowSetAlwaysOnTop: (flag: boolean) => ipcRenderer.invoke('win:setAlwaysOnTop', flag),
  windowSetOpacity: (opacity: number) => ipcRenderer.invoke('win:setOpacity', opacity)
};

contextBridge.exposeInMainWorld('helperSql', api);

export type HelperSqlApi = typeof api;
