import { app, shell } from 'electron';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { UpdateCheckResult } from './types';

const REPO_OWNER = 'EleazarL';
const REPO_NAME = 'HelperSQL';

interface GithubReleaseAsset {
  name: string;
  browser_download_url: string;
  size: number;
}

interface GithubReleaseResponse {
  tag_name: string;
  name: string;
  html_url: string;
  body?: string;
  assets?: GithubReleaseAsset[];
}

export function compareSemver(a: string, b: string): number {
  const clean = (v: string) =>
    v
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const pa = clean(a);
  const pb = clean(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export async function checkForGithubUpdate(): Promise<UpdateCheckResult> {
  const currentVersion = app.getVersion();
  const isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_DIR);
  const fallbackUrl = `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases`;

  try {
    const res = await fetch(
      `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/latest`,
      {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `HelperSQL/${currentVersion}`
        }
      }
    );
    if (!res.ok) {
      return {
        currentVersion,
        latestVersion: currentVersion,
        hasUpdate: false,
        releaseUrl: fallbackUrl,
        releaseNotes: '',
        isPortable,
        error: `GitHub respondió HTTP ${res.status}`
      };
    }

    const data = (await res.json()) as GithubReleaseResponse;
    const latestVersion = (data.tag_name || '').replace(/^v/i, '') || currentVersion;
    const hasUpdate = compareSemver(latestVersion, currentVersion) > 0;

    const assets = data.assets || [];
    const preferredAsset = isPortable
      ? assets.find((a) => /portable.*\.exe$/i.test(a.name)) || assets.find((a) => /\.exe$/i.test(a.name))
      : assets.find((a) => /setup.*\.exe$/i.test(a.name)) || assets.find((a) => /\.exe$/i.test(a.name));

    return {
      currentVersion,
      latestVersion,
      hasUpdate,
      releaseUrl: data.html_url || fallbackUrl,
      releaseNotes: (data.body || '').trim(),
      downloadUrl: preferredAsset?.browser_download_url,
      assetName: preferredAsset?.name,
      isPortable
    };
  } catch (err) {
    return {
      currentVersion,
      latestVersion: currentVersion,
      hasUpdate: false,
      releaseUrl: fallbackUrl,
      releaseNotes: '',
      isPortable,
      error: err instanceof Error ? err.message : String(err)
    };
  }
}

export async function downloadAndInstallUpdate(
  downloadUrl: string,
  assetName: string,
  isPortable: boolean,
  onProgress: (pct: number) => void
): Promise<{ ok: boolean; message?: string; error?: string }> {
  try {
    const res = await fetch(downloadUrl, {
      headers: { 'User-Agent': `HelperSQL/${app.getVersion()}` }
    });
    if (!res.ok || !res.body) {
      return { ok: false, error: `No se pudo descargar (HTTP ${res.status}).` };
    }

    const totalBytes = Number(res.headers.get('content-length') || 0);
    const safeName = path.basename(assetName || 'HelperSQL-Update.exe');
    const targetDir = isPortable ? app.getPath('downloads') : app.getPath('temp');
    const destPath = path.join(targetDir, safeName);

    const fileStream = fs.createWriteStream(destPath);
    const reader = res.body.getReader();
    let received = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        fileStream.write(Buffer.from(value));
        received += value.length;
        if (totalBytes > 0) {
          onProgress(Math.min(99, Math.round((received / totalBytes) * 100)));
        }
      }
    }

    await new Promise<void>((resolve, reject) => {
      fileStream.on('finish', () => resolve());
      fileStream.on('error', reject);
      fileStream.end();
    });

    onProgress(100);

    if (isPortable) {
      shell.showItemInFolder(destPath);
      return {
        ok: true,
        message: `Descargado en ${destPath}. Cierra esta versión y ejecuta el nuevo archivo portable.`
      };
    }

    // Launch NSIS Setup installer detached and quit HelperSQL so files can be replaced cleanly
    const child = spawn(destPath, [], {
      detached: true,
      stdio: 'ignore'
    });
    child.unref();

    setTimeout(() => {
      app.quit();
    }, 600);

    return {
      ok: true,
      message: 'Instalador iniciado. HelperSQL se cerrará para completar la actualización.'
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err)
    };
  }
}
