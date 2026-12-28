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
  markKeywordLearned: (keyword: string) => ipcRenderer.invoke('settings:learnKeyword', keyword),

  // SQL Server
  testConnection: (cfg: SqlConnectionConfig) => ipcRenderer.invoke('sql:test', cfg),
  connect: (connectionId: string) => ipcRenderer.invoke('sql:connect', connectionId),
  disconnect: () => ipcRenderer.invoke('sql:disconnect'),
  reloadSchema: () => ipcRenderer.invoke('sql:reloadSchema'),
  getSchema: () => ipcRenderer.invoke('sql:getSchema'),
  executeQuery: (sqlText: string) => ipcRenderer.invoke('sql:execute', sqlText),
  findRelations: (tableA: string, tableB: string) =>
    ipcRenderer.invoke('sql:findRelations', tableA, tableB),
  getObjectDefinition: (objectName: string) =>
    ipcRenderer.invoke('sql:getObjectDefinition', objectName),
  runDbaPlugin: (plugin: 'salud' | 'indices' | 'jobs' | 'backups' | 'espacio') =>
    ipcRenderer.invoke('sql:dbaPlugin', plugin),

  // Cloud AI
  testAi: (ai: AiConfig) => ipcRenderer.invoke('ai:test', ai),
  askAi: (history: ChatTurn[], userMessage: string, skillLevel: SkillLevel) =>
    ipcRenderer.invoke('ai:ask', history, userMessage, skillLevel),
  explainSql: (sqlText: string, skillLevel: SkillLevel, objectName?: string) =>
    ipcRenderer.invoke('ai:explain', sqlText, skillLevel, objectName),
  fixSqlError: (failedSql: string, sqlError: string) =>
    ipcRenderer.invoke('ai:fixError', failedSql, sqlError),

  // File export & window controls
  saveFile: (defaultName: string, content: string, filterName: string, ext: string) =>
    ipcRenderer.invoke('file:save', defaultName, content, filterName, ext),
  windowMinimize: () => ipcRenderer.invoke('win:minimize'),
  windowHideToTray: () => ipcRenderer.invoke('win:hideToTray'),
  windowToggleMaximize: () => ipcRenderer.invoke('win:toggleMaximize'),
  windowSetAlwaysOnTop: (flag: boolean) => ipcRenderer.invoke('win:setAlwaysOnTop', flag),
  windowSetOpacity: (opacity: number) => ipcRenderer.invoke('win:setOpacity', opacity),
  windowCenter: () => ipcRenderer.invoke('win:center')
};

contextBridge.exposeInMainWorld('sqlCopilot', api);

export type SqlCopilotApi = typeof api;
