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
  listAiModels,
  testAiConnection
} from './services/aiService';
import { findRelationPath } from './services/relationPath';
import { DatabaseManager } from './services/sqlService';
import { validateReadOnlySql } from './services/sqlValidator';
import { StoreService } from './services/storeService';
import {
  AiConfig,
  AppSettings,
  ChatTurn,
  SAVED_API_KEY_SENTINEL,
  SkillLevel,
  SqlConnectionConfig,
  UpdateCheckResult,
  UpdateProgressState
} from './services/types';
import {
  checkForGithubUpdate,
  downloadAndInstallUpdate,
  fetchGithubReleaseNotes
} from './services/updateService';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let rebuildTrayMenu: (() => void) | null = null;
let isQuitting = false;
let allowUpdaterQuit = false;
let store: StoreService;
const dbManager = new DatabaseManager();
let updatePollTimer: NodeJS.Timeout | null = null;
let lastNotifiedVersion: string | null = null;
let lastUpdateCheckAt = 0;
let autoUpdatingNow = false;
let latestDetectedUpdate: UpdateCheckResult | null = null;
let currentUpdateState: UpdateProgressState = {
  active: false,
  phase: 'idle',
  percent: 0
};

function isUpdateLocked(): boolean {
  return (
    currentUpdateState.active &&
    (currentUpdateState.phase === 'downloading' ||
      currentUpdateState.phase === 'verifying' ||
      currentUpdateState.phase === 'installing')
  );
}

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
    if (isUpdateLocked() && !allowUpdaterQuit) {
      e.preventDefault();
      if (mainWindow && !mainWindow.isVisible()) mainWindow.show();
      mainWindow?.focus();
      return;
    }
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
  if (isUpdateLocked()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    return;
  }
  if (mainWindow.isVisible() && mainWindow.isFocused()) {
    mainWindow.hide();
  } else {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
}

function applyUpdateStateToWindow(next: UpdateProgressState): void {
  const wasLocked = isUpdateLocked();
  currentUpdateState = next;
  const nowLocked = isUpdateLocked();

  mainWindow?.webContents.send('update:state', next);
  mainWindow?.webContents.send('update:progress', next.percent);

  if (mainWindow && !mainWindow.isDestroyed()) {
    if (nowLocked) {
      mainWindow.setClosable(false);
      if (next.phase === 'downloading') {
        mainWindow.setProgressBar(Math.max(0.02, Math.min(0.99, next.percent / 100)));
      } else {
        // Indeterminate taskbar progress while verifying SHA-256 or handing off to NSIS
        mainWindow.setProgressBar(2);
      }
      if (mainWindow.isMinimized()) mainWindow.restore();
      if (!mainWindow.isVisible()) mainWindow.show();
    } else {
      mainWindow.setClosable(true);
      mainWindow.setProgressBar(-1);
    }
  }

  if (wasLocked !== nowLocked) {
    rebuildTrayMenu?.();
  }
}

async function runProtectedUpdateInstall(
  downloadUrl: string,
  assetName: string,
  isPortable: boolean,
  meta?: { checksumUrl?: string; expectedSize?: number; targetVersion?: string }
): Promise<{ ok: boolean; message?: string; error?: string }> {
  return downloadAndInstallUpdate(downloadUrl, assetName, isPortable, {
    checksumUrl: meta?.checksumUrl,
    expectedSize: meta?.expectedSize,
    targetVersion: meta?.targetVersion,
    onStateChange: (state) => applyUpdateStateToWindow(state),
    onBeforeInstall: async () => {
      await dbManager.disconnect();
    },
    onReadyToQuit: () => {
      allowUpdaterQuit = true;
      isQuitting = true;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setClosable(true);
        mainWindow.setProgressBar(-1);
      }
      app.quit();
    }
  });
}

function createTray(): void {
  const icon = nativeImage.createFromPath(getIconPath());
  tray = new Tray(icon.resize({ width: 16, height: 16 }));
  tray.setToolTip(
    IS_BETA_BUILD
      ? 'HelperSQL Beta — SQL Server, PostgreSQL/Supabase & MySQL (Solo Lectura)'
      : 'HelperSQL — Workbench SQL Server, PostgreSQL & MySQL (Solo Lectura)'
  );

  rebuildTrayMenu = () => {
    const settings = store.loadSettings();
    const locked = isUpdateLocked();
    const menu = Menu.buildFromTemplate([
      {
        label: locked
          ? `Mostrar progreso de actualización (${APP_DISPLAY_NAME})`
          : `Mostrar / Ocultar ${APP_DISPLAY_NAME}`,
        click: () => toggleWindowVisibility()
      },
      {
        label: 'Siempre encima (sobre SSMS)',
        type: 'checkbox',
        checked: settings.alwaysOnTop,
        enabled: !locked,
        click: (item) => {
          const s = store.loadSettings();
          s.alwaysOnTop = item.checked;
          store.saveSettings(s);
          mainWindow?.setAlwaysOnTop(item.checked);
        }
      },
      { type: 'separator' },
      {
        label: locked
          ? `Actualizando ${APP_DISPLAY_NAME}... (no cerrar)`
          : `Salir de ${APP_DISPLAY_NAME}`,
        enabled: !locked,
        click: () => {
          if (isUpdateLocked()) return;
          isQuitting = true;
          app.quit();
        }
      }
    ]);
    tray?.setContextMenu(menu);
  };

  rebuildTrayMenu();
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
  if (isUpdateLocked()) return;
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
      !autoUpdatingNow &&
      !isUpdateLocked();

    if (shouldAutoInstall && res.downloadUrl && res.assetName) {
      autoUpdatingNow = true;
      lastNotifiedVersion = res.latestVersion;
      if (Notification.isSupported()) {
        const n = new Notification({
          title: `HelperSQL v${res.latestVersion} — Actualizando automáticamente`,
          body: 'Descargando y verificando integridad. No cierres HelperSQL; se reiniciará solo.',
          icon: getIconPath()
        });
        n.on('click', () => showWindowAndOpenUpdates());
        n.show();
      }
      const installRes = await runProtectedUpdateInstall(
        res.downloadUrl,
        res.assetName,
        res.isPortable,
        {
          checksumUrl: res.checksumUrl,
          expectedSize: res.expectedSize,
          targetVersion: res.latestVersion
        }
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

function sanitizeSettingsForRenderer(settings: AppSettings): AppSettings {
  return {
    ...settings,
    ai: {
      ...settings.ai,
      apiKey: settings.ai.apiKey?.trim() ? SAVED_API_KEY_SENTINEL : ''
    }
  };
}

function resolveAiConfigWithStoredSecret(ai: AiConfig): AiConfig {
  if (ai.apiKey === SAVED_API_KEY_SENTINEL) {
    const stored = store.loadSettings();
    return {
      ...ai,
      apiKey: stored.ai.apiKey || ''
    };
  }
  return ai;
}

function registerIpcHandlers(): void {
  // Settings (never return plaintext saved API key back to renderer!)
  ipcMain.handle('settings:get', () => sanitizeSettingsForRenderer(store.loadSettings()));

  ipcMain.handle('settings:save', (_ev, next: AppSettings) => {
    const prev = store.loadSettings();
    const resolvedNext: AppSettings = {
      ...next,
      ai: {
        ...next.ai,
        apiKey:
          next.ai.apiKey === SAVED_API_KEY_SENTINEL
            ? prev.ai.apiKey || ''
            : (next.ai.apiKey || '').trim()
      }
    };
    store.saveSettings(resolvedNext);
    mainWindow?.setAlwaysOnTop(resolvedNext.alwaysOnTop);
    registerShortcut(resolvedNext.globalShortcut);
    applyLaunchOnStartup(resolvedNext.launchOnStartup);
    if (prev.includeBetaUpdates !== resolvedNext.includeBetaUpdates) {
      lastNotifiedVersion = null;
    }
    if (resolvedNext.autoUpdate && latestDetectedUpdate?.hasUpdate && !autoUpdatingNow) {
      runBackgroundUpdateCheck(true).catch(() => {});
    }
    return sanitizeSettingsForRenderer(store.loadSettings());
  });

  ipcMain.handle('settings:toggleFavorite', (_ev, fav) =>
    sanitizeSettingsForRenderer(store.toggleFavorite(fav))
  );
  ipcMain.handle('settings:toggleFavoriteRecipe', (_ev, recipeKey: string) =>
    sanitizeSettingsForRenderer(store.toggleFavoriteRecipe(recipeKey))
  );
  ipcMain.handle('settings:learnKeyword', (_ev, kw: string) =>
    sanitizeSettingsForRenderer(store.markKeywordLearned(kw))
  );

  // Multi-DB Connections (SQL Server, PostgreSQL/Supabase, MySQL/MariaDB)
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
  ipcMain.handle('ai:test', (_ev, ai: AiConfig) =>
    testAiConnection(resolveAiConfigWithStoredSecret(ai))
  );
  ipcMain.handle('ai:listModels', (_ev, ai: AiConfig) =>
    listAiModels(resolveAiConfigWithStoredSecret(ai))
  );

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
  ipcMain.handle('update:getState', () => currentUpdateState);
  ipcMain.handle(
    'update:download',
    (
      _ev,
      downloadUrl: string,
      assetName: string,
      isPortable: boolean,
      options?: { checksumUrl?: string; expectedSize?: number; targetVersion?: string }
    ) => runProtectedUpdateInstall(downloadUrl, assetName, isPortable, options)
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
  ipcMain.handle('win:minimize', () => {
    if (isUpdateLocked()) return;
    mainWindow?.minimize();
  });
  ipcMain.handle('win:hideToTray', () => {
    if (isUpdateLocked()) return;
    mainWindow?.hide();
  });
  ipcMain.handle('win:toggleMaximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.handle('win:setAlwaysOnTop', (_ev, flag: boolean) => {
    if (isUpdateLocked()) return;
    const s = store.loadSettings();
    s.alwaysOnTop = flag;
    store.saveSettings(s);
    mainWindow?.setAlwaysOnTop(flag);
  });
  ipcMain.handle('win:setOpacity', (_ev, opacity: number) => {
    if (isUpdateLocked()) return;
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

  app.on('before-quit', (event) => {
    if (isUpdateLocked() && !allowUpdaterQuit) {
      event.preventDefault();
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      }
      return;
    }
    isQuitting = true;
    if (updatePollTimer) {
      clearInterval(updatePollTimer);
      updatePollTimer = null;
    }
    globalShortcut.unregisterAll();
    dbManager.disconnect().catch(() => {});
  });
}
