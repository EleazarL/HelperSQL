import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  Tray
} from 'electron';
import fs from 'fs';
import path from 'path';
import {
  askSqlAssistant,
  explainSqlWithAi,
  fixSqlErrorWithAi,
  testAiConnection
} from './services/aiService';
import { findRelationPath } from './services/relationPath';
import { SqlServerService } from './services/sqlService';
import { validateReadOnlySql } from './services/sqlValidator';
import { StoreService } from './services/storeService';
import {
  AiConfig,
  AppSettings,
  ChatTurn,
  SkillLevel,
  SqlConnectionConfig
} from './services/types';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let store: StoreService;
const sqlService = new SqlServerService();

function getIconPath(): string {
  const candidates = [
    path.join(__dirname, '..', 'build', 'icon.png'),
    path.join(process.resourcesPath || '', 'build', 'icon.png')
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return candidates[0];
}

function createWindow(): void {
  const settings = store.loadSettings();
  const bounds = store.loadWindowBounds();

  mainWindow = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    minWidth: 440,
    minHeight: 500,
    frame: false,
    alwaysOnTop: settings.alwaysOnTop,
    backgroundColor: '#020617',
    icon: getIconPath(),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  const saveBounds = () => {
    if (!mainWindow || mainWindow.isMaximized() || mainWindow.isMinimized()) return;
    store.saveWindowBounds(mainWindow.getBounds());
  };

  mainWindow.on('moved', saveBounds);
  mainWindow.on('resized', saveBounds);

  // Hide to system tray when user closes the floating window
  mainWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      mainWindow?.hide();
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

function toggleWindowVisibility(): void {
  if (!mainWindow) return;
  if (mainWindow.isVisible() && mainWindow.isFocused()) {
    mainWindow.hide();
  } else {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
}

function createTray(): void {
  const icon = nativeImage.createFromPath(getIconPath());
  tray = new Tray(icon.resize({ width: 16, height: 16 }));
  tray.setToolTip('SQL Copilot — Asistente SQL Server (Solo Lectura)');

  const rebuildMenu = () => {
    const settings = store.loadSettings();
    const menu = Menu.buildFromTemplate([
      { label: 'Mostrar / Ocultar SQL Copilot', click: () => toggleWindowVisibility() },
      {
        label: 'Siempre encima (sobre SSMS)',
        type: 'checkbox',
        checked: settings.alwaysOnTop,
        click: (item) => {
          const s = store.loadSettings();
          s.alwaysOnTop = item.checked;
          store.saveSettings(s);
          mainWindow?.setAlwaysOnTop(item.checked);
        }
      },
      {
        label: 'Centrar ventana',
        click: () => {
          mainWindow?.center();
          mainWindow?.show();
        }
      },
      { type: 'separator' },
      {
        label: 'Salir de SQL Copilot',
        click: () => {
          isQuitting = true;
          app.quit();
        }
      }
    ]);
    tray?.setContextMenu(menu);
  };

  rebuildMenu();
  tray.on('click', () => toggleWindowVisibility());
}

function registerShortcut(accelerator: string): void {
  globalShortcut.unregisterAll();
  const combo = accelerator?.trim() || 'CommandOrControl+Shift+Space';
  try {
    globalShortcut.register(combo, () => toggleWindowVisibility());
  } catch {
    // Ignore invalid shortcut string
  }
}

function registerIpcHandlers(): void {
  // Settings
  ipcMain.handle('settings:get', () => store.loadSettings());

  ipcMain.handle('settings:save', (_ev, next: AppSettings) => {
    store.saveSettings(next);
    mainWindow?.setAlwaysOnTop(next.alwaysOnTop);
    registerShortcut(next.globalShortcut);
    return store.loadSettings();
  });

  ipcMain.handle('settings:toggleFavorite', (_ev, fav) => store.toggleFavorite(fav));
  ipcMain.handle('settings:learnKeyword', (_ev, kw: string) => store.markKeywordLearned(kw));

  // SQL Server
  ipcMain.handle('sql:test', (_ev, cfg: SqlConnectionConfig) => sqlService.testConnection(cfg));

  ipcMain.handle('sql:connect', async (_ev, connectionId: string) => {
    const settings = store.loadSettings();
    const cfg = settings.connections.find((c) => c.id === connectionId);
    if (!cfg) throw new Error('Conexión no encontrada.');
    const schema = await sqlService.connect(cfg, settings.queryTimeoutSec);
    settings.activeConnectionId = cfg.id;
    store.saveSettings(settings);
    return schema;
  });

  ipcMain.handle('sql:disconnect', async () => {
    await sqlService.disconnect();
    return { ok: true };
  });

  ipcMain.handle('sql:reloadSchema', () => sqlService.introspectSchema());
  ipcMain.handle('sql:getSchema', () => sqlService.getCachedSchema());

  ipcMain.handle('sql:execute', async (_ev, sqlText: string) => {
    const settings = store.loadSettings();
    const dbName = sqlService.getActiveConfig()?.database || 'Sin conexión';
    const check = validateReadOnlySql(sqlText);
    if (!check.allowed) {
      store.addAuditEntry({
        database: dbName,
        sql: sqlText,
        status: 'blocked',
        error: check.reason
      });
      throw new Error(check.reason || 'Bloqueado por modo solo lectura estricto.');
    }
    try {
      const result = await sqlService.executeReadOnlyQuery(sqlText, settings.maxRows);
      store.addAuditEntry({
        database: dbName,
        sql: sqlText,
        status: 'ok',
        rowCount: result.rowCount
      });
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      store.addAuditEntry({
        database: dbName,
        sql: sqlText,
        status: 'error',
        error: message
      });
      throw new Error(message);
    }
  });

  ipcMain.handle('sql:findRelations', (_ev, tableA: string, tableB: string) => {
    const schema = sqlService.getCachedSchema();
    if (!schema) throw new Error('Conéctate primero a una base de datos SQL Server.');
    return findRelationPath(schema.tables, schema.foreignKeys, tableA, tableB);
  });

  ipcMain.handle('sql:getObjectDefinition', (_ev, objName: string) =>
    sqlService.getObjectDefinition(objName)
  );

  ipcMain.handle(
    'sql:dbaPlugin',
    (_ev, plugin: 'salud' | 'indices' | 'jobs' | 'backups' | 'espacio') =>
      sqlService.runDbaPlugin(plugin)
  );

  // Cloud AI
  ipcMain.handle('ai:test', (_ev, ai: AiConfig) => testAiConnection(ai));

  ipcMain.handle(
    'ai:ask',
    async (_ev, history: ChatTurn[], userMessage: string, skillLevel: SkillLevel) => {
      const settings = store.loadSettings();
      const schema = sqlService.getCachedSchema();
      if (!schema) {
        throw new Error('Primero conéctate a tu SQL Server en Ajustes para leer el esquema real.');
      }
      return askSqlAssistant(settings.ai, schema, history, userMessage, skillLevel);
    }
  );

  ipcMain.handle(
    'ai:explain',
    async (_ev, sqlText: string, skillLevel: SkillLevel, objectName?: string) => {
      const settings = store.loadSettings();
      return explainSqlWithAi(settings.ai, sqlText, skillLevel, objectName);
    }
  );

  ipcMain.handle('ai:fixError', async (_ev, failedSql: string, sqlError: string) => {
    const settings = store.loadSettings();
    const schema = sqlService.getCachedSchema();
    if (!schema) throw new Error('No hay esquema cargado.');
    return fixSqlErrorWithAi(settings.ai, schema, failedSql, sqlError);
  });

  // File export
  ipcMain.handle(
    'file:save',
    async (_ev, defaultName: string, content: string, filterName: string, ext: string) => {
      if (!mainWindow) return { saved: false };
      const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
        defaultPath: defaultName,
        filters: [{ name: filterName, extensions: [ext] }]
      });
      if (canceled || !filePath) return { saved: false };
      fs.writeFileSync(filePath, content, 'utf8');
      return { saved: true, filePath };
    }
  );

  // Window controls
  ipcMain.handle('win:minimize', () => mainWindow?.minimize());
  ipcMain.handle('win:hideToTray', () => mainWindow?.hide());
  ipcMain.handle('win:toggleMaximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.handle('win:setAlwaysOnTop', (_ev, flag: boolean) => {
    const s = store.loadSettings();
    s.alwaysOnTop = flag;
    store.saveSettings(s);
    mainWindow?.setAlwaysOnTop(flag);
  });
  ipcMain.handle('win:setOpacity', (_ev, opacity: number) => {
    mainWindow?.setOpacity(Math.max(0.55, Math.min(1, opacity)));
  });
  ipcMain.handle('win:center', () => {
    mainWindow?.unmaximize();
    mainWindow?.setSize(820, 640);
    mainWindow?.center();
  });
}

const singleLock = app.requestSingleInstanceLock();
if (!singleLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    store = new StoreService();
    registerIpcHandlers();
    createWindow();
    createTray();
    const settings = store.loadSettings();
    registerShortcut(settings.globalShortcut);
  });

  app.on('before-quit', async () => {
    isQuitting = true;
    globalShortcut.unregisterAll();
    await sqlService.disconnect();
  });
}
