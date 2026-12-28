import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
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
  SqlConnectionConfig,
  UpdateCheckResult
} from './services/types';
import {
  checkForGithubUpdate,
  downloadAndInstallUpdate,
  fetchGithubReleaseNotes
} from './services/updateService';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let store: StoreService;
const dbManager = new DatabaseManager();
let updatePollTimer: NodeJS.Timeout | null = null;
let lastNotifiedVersion: string | null = null;
let lastUpdateCheckAt = 0;
let autoUpdatingNow = false;
let latestDetectedUpdate: UpdateCheckResult | null = null;

const IS_BETA_BUILD = /beta|preview/i.test(app.getVersion());
const APP_DISPLAY_NAME = IS_BETA_BUILD ? 'HelperSQL Beta' : 'HelperSQL';

function getIconPath(): string {
  const iconFile = IS_BETA_BUILD ? 'icon-beta.png' : 'icon.png';
  const candidates = [
    path.join(__dirname, '..', 'build', iconFile),
    path.join(process.resourcesPath || '', 'build', iconFile),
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
    minWidth: 320,
    minHeight: 360,
    title: APP_DISPLAY_NAME,
    frame: false,
    alwaysOnTop: settings.alwaysOnTop,
    backgroundColor: '#111215',
    icon: getIconPath(),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  // Security: block arbitrary popups and external navigation inside the workbench window
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    const devOrigin = process.env.VITE_DEV_SERVER_URL;
    const allowed =
      targetUrl.startsWith('file://') || (Boolean(devOrigin) && targetUrl.startsWith(devOrigin!));
    if (!allowed) {
      event.preventDefault();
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
  tray.setToolTip(
    IS_BETA_BUILD
      ? 'HelperSQL Beta — Canal Vista Previa SQL Server & SQLite (Solo Lectura)'
      : 'HelperSQL — Asistente SQL Server & SQLite (Solo Lectura)'
  );

  const rebuildMenu = () => {
    const settings = store.loadSettings();
    const menu = Menu.buildFromTemplate([
      { label: `Mostrar / Ocultar ${APP_DISPLAY_NAME}`, click: () => toggleWindowVisibility() },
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
      {
        label: `Salir de ${APP_DISPLAY_NAME}`,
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

function applyLaunchOnStartup(enabled: boolean): void {
  if (!app.isPackaged) return;
  try {
    app.setLoginItemSettings({
      openAtLogin: Boolean(enabled),
      path: process.execPath
    });
  } catch {
    // ignore OS-level restriction
  }
}

function showWindowAndOpenUpdates(): void {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  mainWindow.webContents.send('ui:openUpdates');
}

async function runBackgroundUpdateCheck(force = false): Promise<void> {
  const now = Date.now();
  if (!force && now - lastUpdateCheckAt < 3 * 60 * 1000) return;
  lastUpdateCheckAt = now;

  try {
    const settings = store.loadSettings();
    const res = await checkForGithubUpdate(Boolean(settings.includeBetaUpdates));
    latestDetectedUpdate = res;
    if (!res.hasUpdate) return;

    mainWindow?.webContents.send('update:available', res);

    const shouldAutoInstall =
      Boolean(settings.autoUpdate) &&
      !res.isPortable &&
      Boolean(res.downloadUrl && res.assetName) &&
      !autoUpdatingNow;

    if (shouldAutoInstall && res.downloadUrl && res.assetName) {
      autoUpdatingNow = true;
      lastNotifiedVersion = res.latestVersion;
      if (Notification.isSupported()) {
        const n = new Notification({
          title: `HelperSQL v${res.latestVersion} — Actualizando automáticamente`,
          body: 'Descargando en segundo plano. HelperSQL se reiniciará solo al terminar.',
          icon: getIconPath()
        });
        n.on('click', () => showWindowAndOpenUpdates());
        n.show();
      }
      const installRes = await downloadAndInstallUpdate(
        res.downloadUrl,
        res.assetName,
        res.isPortable,
        (pct) => mainWindow?.webContents.send('update:progress', pct)
      );
      if (!installRes.ok) {
        autoUpdatingNow = false;
      }
      return;
    }

    if (res.latestVersion !== lastNotifiedVersion) {
      lastNotifiedVersion = res.latestVersion;
      if (Notification.isSupported()) {
        const label = res.isBeta ? 'Beta' : 'actualización';
        const n = new Notification({
          title: `Nueva ${label} de HelperSQL (v${res.latestVersion})`,
          body: 'Haz clic para ver las notas de Release y actualizar en 1 clic.',
          icon: getIconPath()
        });
        n.on('click', () => showWindowAndOpenUpdates());
        n.show();
      }
    }
  } catch {
    // ignore transient offline/network errors
  }
}

function registerIpcHandlers(): void {
  // Settings
  ipcMain.handle('settings:get', () => store.loadSettings());

  ipcMain.handle('settings:save', (_ev, next: AppSettings) => {
    const prev = store.loadSettings();
    store.saveSettings(next);
    mainWindow?.setAlwaysOnTop(next.alwaysOnTop);
    registerShortcut(next.globalShortcut);
    applyLaunchOnStartup(next.launchOnStartup);
    if (prev.includeBetaUpdates !== next.includeBetaUpdates) {
      lastNotifiedVersion = null;
    }
    if (next.autoUpdate && latestDetectedUpdate?.hasUpdate && !autoUpdatingNow) {
      runBackgroundUpdateCheck(true).catch(() => {});
    }
    return store.loadSettings();
  });

  ipcMain.handle('settings:toggleFavorite', (_ev, fav) => store.toggleFavorite(fav));
  ipcMain.handle('settings:toggleFavoriteRecipe', (_ev, recipeKey: string) =>
    store.toggleFavoriteRecipe(recipeKey)
  );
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
  ipcMain.handle('update:check', () => {
    const settings = store.loadSettings();
    return checkForGithubUpdate(Boolean(settings.includeBetaUpdates));
  });
  ipcMain.handle('update:releases', () => {
    const settings = store.loadSettings();
    return fetchGithubReleaseNotes(Boolean(settings.includeBetaUpdates));
  });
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
    if (process.platform === 'win32') {
      app.setAppUserModelId('com.helpersql.desktop');
    }
    store = new StoreService();
    registerIpcHandlers();
    createWindow();
    createTray();
    const settings = store.loadSettings();
    registerShortcut(settings.globalShortcut);
    applyLaunchOnStartup(settings.launchOnStartup);

    // Check for updates shortly after startup and periodically every 10 minutes
    setTimeout(() => {
      runBackgroundUpdateCheck(true).catch(() => {});
    }, 5000);
    updatePollTimer = setInterval(() => {
      runBackgroundUpdateCheck(true).catch(() => {});
    }, 10 * 60 * 1000);

    mainWindow?.on('show', () => {
      runBackgroundUpdateCheck(false).catch(() => {});
    });
  });

  app.on('before-quit', async () => {
    isQuitting = true;
    if (updatePollTimer) {
      clearInterval(updatePollTimer);
      updatePollTimer = null;
    }
    globalShortcut.unregisterAll();
    await dbManager.disconnect();
  });
}
