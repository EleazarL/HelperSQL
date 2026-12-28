import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  screen,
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
import { scanFolderForSqliteFiles } from './services/sqliteService';
import { DatabaseManager } from './services/sqlService';
import { validateReadOnlySql } from './services/sqlValidator';
import { StoreService } from './services/storeService';
import {
  AiConfig,
  AppSettings,
  ChatTurn,
  SkillLevel,
  SqlConnectionConfig
} from './services/types';
import { checkForGithubUpdate, downloadAndInstallUpdate } from './services/updateService';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let store: StoreService;
const dbManager = new DatabaseManager();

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

function snapWindow(preset: 'bottom-right' | 'top-right' | 'dock-right' | 'center'): void {
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  const display = screen.getDisplayMatching(mainWindow.getBounds());
  const wa = display.workArea;
  const margin = 12;

  if (preset === 'bottom-right') {
    const w = Math.min(360, wa.width - margin * 2);
    const h = Math.min(500, wa.height - margin * 2);
    mainWindow.setBounds({
      x: wa.x + wa.width - w - margin,
      y: wa.y + wa.height - h - margin,
      width: w,
      height: h
    });
  } else if (preset === 'top-right') {
    const w = Math.min(380, wa.width - margin * 2);
    const h = Math.min(520, wa.height - margin * 2);
    mainWindow.setBounds({
      x: wa.x + wa.width - w - margin,
      y: wa.y + margin,
      width: w,
      height: h
    });
  } else if (preset === 'dock-right') {
    const w = Math.min(390, Math.floor(wa.width * 0.4));
    mainWindow.setBounds({
      x: wa.x + wa.width - w,
      y: wa.y,
      width: w,
      height: wa.height
    });
  } else {
    const w = Math.min(820, wa.width - 40);
    const h = Math.min(640, wa.height - 40);
    mainWindow.setSize(w, h);
    mainWindow.center();
  }
  mainWindow.show();
  mainWindow.focus();
}

function createWindow(): void {
  const settings = store.loadSettings();
  const bounds = store.loadWindowBounds();

  mainWindow = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    minWidth: 320,
    minHeight: 360,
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
  tray.setToolTip('HelperSQL — Asistente SQL Server & SQLite (Solo Lectura)');

  const rebuildMenu = () => {
    const settings = store.loadSettings();
    const menu = Menu.buildFromTemplate([
      { label: 'Mostrar / Ocultar HelperSQL', click: () => toggleWindowVisibility() },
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
      { type: 'separator' },
      { label: 'Mini — Esquina inferior derecha', click: () => snapWindow('bottom-right') },
      { label: 'Mini — Esquina superior derecha', click: () => snapWindow('top-right') },
      { label: 'Panel lateral derecho', click: () => snapWindow('dock-right') },
      { label: 'Centrar ventana (Normal)', click: () => snapWindow('center') },
      { type: 'separator' },
      {
        label: 'Salir de HelperSQL',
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
    // ignore invalid shortcut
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

  // SQLite File & Folder Pickers
  ipcMain.handle('sqlite:pickFile', async () => {
    if (!mainWindow) return { canceled: true, files: [] };
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      title: 'Abrir base de datos SQLite',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Bases de datos SQLite', extensions: ['db', 'sqlite', 'sqlite3', 'db3'] },
        { name: 'Todos los archivos', extensions: ['*'] }
      ]
    });
    if (canceled || !filePaths.length) return { canceled: true, files: [] };
    return {
      canceled: false,
      files: filePaths.map((fp) => ({ name: path.basename(fp), filePath: fp }))
    };
  });

  ipcMain.handle('sqlite:pickFolder', async () => {
    if (!mainWindow) return { canceled: true, files: [] };
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      title: 'Abrir carpeta con bases de datos SQLite',
      properties: ['openDirectory']
    });
    if (canceled || !filePaths.length) return { canceled: true, files: [] };
    const folderPath = filePaths[0];
    const files = scanFolderForSqliteFiles(folderPath);
    return { canceled: false, folderPath, files };
  });

  // Multi-DB Connections
  ipcMain.handle('sql:test', (_ev, cfg: SqlConnectionConfig) => dbManager.testConnection(cfg));

  ipcMain.handle('sql:connect', async (_ev, connectionId: string) => {
    const settings = store.loadSettings();
    const cfg = settings.connections.find((c) => c.id === connectionId);
    if (!cfg) throw new Error('Conexión no encontrada.');
    const schema = await dbManager.connect(cfg, settings.queryTimeoutSec);
    settings.activeConnectionId = cfg.id;
    store.saveSettings(settings);
    return schema;
  });

  ipcMain.handle('sql:disconnect', async (_ev, connectionId?: string) => {
    await dbManager.disconnect(connectionId);
    return { ok: true };
  });

  ipcMain.handle('sql:reloadSchema', async (_ev, connectionId: string) => {
    const settings = store.loadSettings();
    const cfg = settings.connections.find((c) => c.id === connectionId);
    return dbManager.reloadSchema(connectionId, cfg, settings.queryTimeoutSec);
  });

  ipcMain.handle('sql:getSchema', (_ev, connectionId: string) => dbManager.getCachedSchema(connectionId));

  ipcMain.handle('sql:execute', async (_ev, connectionId: string, sqlText: string) => {
    const settings = store.loadSettings();
    const entry = dbManager.getConnection(connectionId);
    const engine = entry?.config.engine || 'sqlserver';
    const dbName = entry?.schema.database || 'Sin conexión';
    const check = validateReadOnlySql(sqlText, engine);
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
      const result = await dbManager.executeReadOnlyQuery(connectionId, sqlText, settings.maxRows);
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

  ipcMain.handle('sql:findRelations', (_ev, connectionId: string, tableA: string, tableB: string) => {
    const schema = dbManager.getCachedSchema(connectionId);
    if (!schema) throw new Error('Conéctate primero a una base de datos.');
    return findRelationPath(schema.tables, schema.foreignKeys, tableA, tableB, schema.engine);
  });

  ipcMain.handle('sql:getObjectDefinition', (_ev, connectionId: string, objName: string) =>
    dbManager.getObjectDefinition(connectionId, objName)
  );

  ipcMain.handle(
    'sql:dbaPlugin',
    (_ev, connectionId: string, plugin: 'salud' | 'indices' | 'jobs' | 'backups' | 'espacio') =>
      dbManager.runDbaPlugin(connectionId, plugin)
  );

  // Cloud AI
  ipcMain.handle('ai:test', (_ev, ai: AiConfig) => testAiConnection(ai));

  ipcMain.handle(
    'ai:ask',
    async (
      _ev,
      connectionId: string,
      history: ChatTurn[],
      userMessage: string,
      skillLevel: SkillLevel,
      schemaFilter?: string
    ) => {
      const settings = store.loadSettings();
      const schema = dbManager.getCachedSchema(connectionId);
      if (!schema) {
        throw new Error('Primero conecta la base de datos de este chat para leer su esquema real.');
      }
      return askSqlAssistant(settings.ai, schema, history, userMessage, skillLevel, schemaFilter);
    }
  );

  ipcMain.handle(
    'ai:explain',
    async (_ev, sqlText: string, skillLevel: SkillLevel, objectName?: string) => {
      const settings = store.loadSettings();
      return explainSqlWithAi(settings.ai, sqlText, skillLevel, objectName);
    }
  );

  ipcMain.handle(
    'ai:fixError',
    async (_ev, connectionId: string, failedSql: string, sqlError: string, schemaFilter?: string) => {
      const settings = store.loadSettings();
      const schema = dbManager.getCachedSchema(connectionId);
      if (!schema) throw new Error('No hay esquema cargado para este chat.');
      return fixSqlErrorWithAi(settings.ai, schema, failedSql, sqlError, schemaFilter);
    }
  );

  // In-app updates from GitHub Releases
  ipcMain.handle('app:version', () => app.getVersion());
  ipcMain.handle('update:check', () => checkForGithubUpdate());
  ipcMain.handle(
    'update:download',
    (_ev, downloadUrl: string, assetName: string, isPortable: boolean) =>
      downloadAndInstallUpdate(downloadUrl, assetName, isPortable, (pct) => {
        mainWindow?.webContents.send('update:progress', pct);
      })
  );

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
  ipcMain.handle('win:snap', (_ev, preset: 'bottom-right' | 'top-right' | 'dock-right' | 'center') =>
    snapWindow(preset)
  );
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
    await dbManager.disconnect();
  });
}
