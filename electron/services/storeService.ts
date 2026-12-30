import { app, safeStorage } from 'electron';
import fs from 'fs';
import path from 'path';
import { isPrereleaseVersion } from './semver';
import { AppSettings, AuditEntry, FavoriteQuery, SqlConnectionConfig } from './types';

interface WindowBounds {
  x?: number;
  y?: number;
  width: number;
  height: number;
}

const DEFAULT_SETTINGS: AppSettings = {
  connections: [],
  activeConnectionId: null,
  chats: [],
  activeChatId: null,
  ai: {
    provider: 'openai',
    apiKey: '',
    model: '',
    azureEndpoint: '',
    azureDeployment: '',
    azureApiVersion: '2024-06-01'
  },
  skillLevel: 'intermedio',
  globalShortcut: 'CommandOrControl+Shift+Space',
  alwaysOnTop: true,
  launchOnStartup: false,
  autoUpdate: false,
  includeBetaUpdates: false,
  lastSeenReleaseVersion: '',
  chatFontSize: 13,
  chatAiEnabled: true,
  maxRows: 300,
  queryTimeoutSec: 30,
  learnedKeywords: [],
  favoriteRecipes: [],
  favorites: [],
  auditLog: []
};

function encryptSecret(plain: string): string {
  if (!plain) return '';
  try {
    if (safeStorage.isEncryptionAvailable()) {
      return 'enc:' + safeStorage.encryptString(plain).toString('base64');
    }
  } catch {
    // Fallback if OS keyring unavailable
  }
  return 'b64:' + Buffer.from(plain, 'utf8').toString('base64');
}

function decryptSecret(stored: string | undefined): string {
  if (!stored) return '';
  try {
    if (stored.startsWith('enc:') && safeStorage.isEncryptionAvailable()) {
      return safeStorage.decryptString(Buffer.from(stored.slice(4), 'base64'));
    }
    if (stored.startsWith('b64:')) {
      return Buffer.from(stored.slice(4), 'base64').toString('utf8');
    }
  } catch {
    return '';
  }
  return stored;
}

export class StoreService {
  private settingsPath: string;
  private boundsPath: string;

  constructor() {
    const dir = app.getPath('userData');
    fs.mkdirSync(dir, { recursive: true });
    this.settingsPath = path.join(dir, 'settings.json');
    this.boundsPath = path.join(dir, 'window-bounds.json');
  }

  loadSettings(): AppSettings {
    const runningBeta = isPrereleaseVersion(app.getVersion());
    try {
      if (!fs.existsSync(this.settingsPath)) {
        return {
          ...structuredClone(DEFAULT_SETTINGS),
          includeBetaUpdates: runningBeta
        };
      }
      const raw = JSON.parse(fs.readFileSync(this.settingsPath, 'utf8')) as Partial<AppSettings>;
      const rawFont = Number(raw.chatFontSize);
      const chatFontSize =
        Number.isFinite(rawFont) && rawFont >= 12 && rawFont <= 20 ? Math.round(rawFont) : 13;
      const includeBetaUpdates =
        typeof raw.includeBetaUpdates === 'boolean' ? raw.includeBetaUpdates : runningBeta;
      const rawConnections = Array.isArray(raw.connections) ? raw.connections : [];
      const validConnections = rawConnections
        .filter((c) => {
          const eng = String((c as { engine?: string }).engine || 'sqlserver');
          return eng === 'sqlserver' || eng === 'postgres' || eng === 'mysql';
        })
        .map((c: SqlConnectionConfig) => ({
          ...c,
          engine:
            c.engine === 'postgres' || c.engine === 'mysql' ? c.engine : ('sqlserver' as const),
          password: decryptSecret(c.password)
        }));
      const validConnIds = new Set(validConnections.map((c) => c.id));
      const validChats = Array.isArray(raw.chats)
        ? raw.chats
            .filter((chat) => validConnIds.has(chat.connectionId))
            .map((chat) => ({
              ...chat,
              isOpen: chat.isOpen !== false
            }))
        : [];
      const activeConnectionId =
        raw.activeConnectionId && validConnIds.has(raw.activeConnectionId)
          ? raw.activeConnectionId
          : validConnections[0]?.id || null;
      const activeChatId =
        raw.activeChatId && validChats.some((c) => c.id === raw.activeChatId)
          ? raw.activeChatId
          : validChats[0]?.id || null;

      const merged: AppSettings = {
        ...structuredClone(DEFAULT_SETTINGS),
        ...raw,
        includeBetaUpdates,
        chatFontSize,
        activeConnectionId,
        activeChatId,
        ai: (() => {
          const decryptedKey = decryptSecret(raw.ai?.apiKey);
          return {
            ...DEFAULT_SETTINGS.ai,
            ...(raw.ai || {}),
            apiKey: decryptedKey,
            model: decryptedKey ? (raw.ai?.model || '') : '',
            azureDeployment: decryptedKey ? (raw.ai?.azureDeployment || '') : ''
          };
        })(),
        connections: validConnections,
        chats: validChats,
        favoriteRecipes: Array.isArray(raw.favoriteRecipes) ? raw.favoriteRecipes : []
      };
      return merged;
    } catch {
      try {
        if (fs.existsSync(this.settingsPath)) {
          const backupPath = `${this.settingsPath}.corrupt-${Date.now()}`;
          fs.copyFileSync(this.settingsPath, backupPath);
        }
      } catch {
        // ignore backup error
      }
      return {
        ...structuredClone(DEFAULT_SETTINGS),
        includeBetaUpdates: runningBeta
      };
    }
  }

  saveSettings(settings: AppSettings): void {
    const toDisk: AppSettings = {
      ...settings,
      ai: {
        ...settings.ai,
        apiKey: encryptSecret(settings.ai.apiKey || '')
      },
      connections: settings.connections.map((c) => ({
        ...c,
        engine: c.engine || 'sqlserver',
        password: encryptSecret(c.password || '')
      })),
      chats: (settings.chats || []).slice(0, 40).map((chat) => ({
        ...chat,
        isOpen: chat.isOpen !== false,
        messages: (chat.messages || []).slice(-60),
        aiHistory: (chat.aiHistory || []).slice(-16)
      })),
      favoriteRecipes: Array.isArray(settings.favoriteRecipes) ? settings.favoriteRecipes : [],
      auditLog: (settings.auditLog || []).slice(0, 200)
    };
    const serialized = JSON.stringify(toDisk, null, 2);
    const tmpPath = `${this.settingsPath}.tmp`;
    fs.writeFileSync(tmpPath, serialized, { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, this.settingsPath);
  }

  addAuditEntry(entry: Omit<AuditEntry, 'id' | 'timestamp'>): AppSettings {
    const settings = this.loadSettings();
    settings.auditLog.unshift({
      ...entry,
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString()
    });
    settings.auditLog = settings.auditLog.slice(0, 200);
    this.saveSettings(settings);
    return settings;
  }

  toggleFavorite(fav: Omit<FavoriteQuery, 'id' | 'savedAt'>): AppSettings {
    const settings = this.loadSettings();
    const existingIdx = settings.favorites.findIndex((f) => f.sql.trim() === fav.sql.trim());
    if (existingIdx >= 0) {
      settings.favorites.splice(existingIdx, 1);
    } else {
      settings.favorites.unshift({
        ...fav,
        id: `fav-${Date.now()}`,
        savedAt: new Date().toISOString()
      });
    }
    this.saveSettings(settings);
    return settings;
  }

  toggleFavoriteRecipe(recipeKey: string): AppSettings {
    const settings = this.loadSettings();
    const key = recipeKey.trim().toUpperCase();
    if (!key) return settings;
    const idx = settings.favoriteRecipes.indexOf(key);
    if (idx >= 0) {
      settings.favoriteRecipes.splice(idx, 1);
    } else {
      settings.favoriteRecipes.unshift(key);
    }
    this.saveSettings(settings);
    return settings;
  }

  markKeywordLearned(keyword: string): AppSettings {
    const settings = this.loadSettings();
    const norm = keyword.trim().toUpperCase();
    if (norm && !settings.learnedKeywords.includes(norm)) {
      settings.learnedKeywords.push(norm);
      this.saveSettings(settings);
    }
    return settings;
  }

  loadWindowBounds(): WindowBounds {
    try {
      if (fs.existsSync(this.boundsPath)) {
        const parsed = JSON.parse(fs.readFileSync(this.boundsPath, 'utf8')) as WindowBounds;
        if (parsed.width >= 320 && parsed.height >= 360) return parsed;
      }
    } catch {
      // ignore
    }
    return { width: 460, height: 640 };
  }

  saveWindowBounds(bounds: WindowBounds): void {
    try {
      fs.writeFileSync(this.boundsPath, JSON.stringify(bounds), 'utf8');
    } catch {
      // ignore
    }
  }
}
