import { app, shell } from 'electron';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { compareSemver, isPrereleaseVersion } from './semver';
import { ReleaseNoteEntry, UpdateCheckResult } from './types';
import { validateTrustedUpdateDownload } from './updateSecurity';

export { compareSemver, isPrereleaseVersion, validateTrustedUpdateDownload };

const REPO_OWNER = 'EleazarL';
const REPO_NAME = 'HelperSQL';
const GITHUB_API_TIMEOUT_MS = 20_000;

interface GithubReleaseAsset {
  name: string;
  browser_download_url: string;
  size: number;
}

interface GithubReleaseResponse {
  tag_name: string;
  name: string;
  html_url: string;
  published_at?: string;
  draft?: boolean;
  prerelease?: boolean;
  body?: string;
  assets?: GithubReleaseAsset[];
}

function pickPreferredAsset(
  assets: GithubReleaseAsset[],
  isPortable: boolean
): GithubReleaseAsset | undefined {
  return isPortable
    ? assets.find((a) => /portable.*\.exe$/i.test(a.name)) ||
        assets.find((a) => /\.exe$/i.test(a.name))
    : assets.find((a) => /setup.*\.exe$/i.test(a.name)) ||
        assets.find((a) => /\.exe$/i.test(a.name));
}

export async function checkForGithubUpdate(includeBeta = false): Promise<UpdateCheckResult> {
  const currentVersion = app.getVersion();
  const currentIsBeta = isPrereleaseVersion(currentVersion);
  const isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_DIR);
  const fallbackUrl = `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases`;
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': `HelperSQL/${currentVersion}`
  };

  try {
    let chosen: GithubReleaseResponse | null = null;

    if (includeBeta) {
      const res = await fetch(
        `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases?per_page=15`,
        { headers, signal: AbortSignal.timeout(GITHUB_API_TIMEOUT_MS) }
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
      const list = ((await res.json()) as GithubReleaseResponse[]).filter((r) => !r.draft);
      for (const rel of list) {
        const relVer = (rel.tag_name || '').replace(/^v/i, '');
        if (!relVer) continue;
        if (!chosen) {
          chosen = rel;
        } else {
          const bestVer = (chosen.tag_name || '').replace(/^v/i, '');
          if (compareSemver(relVer, bestVer) > 0) {
            chosen = rel;
          }
        }
      }
      if (!chosen) {
        return {
          currentVersion,
          latestVersion: currentVersion,
          hasUpdate: false,
          releaseUrl: fallbackUrl,
          releaseNotes: '',
          isPortable
        };
      }
    } else {
      const res = await fetch(
        `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/latest`,
        { headers, signal: AbortSignal.timeout(GITHUB_API_TIMEOUT_MS) }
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
      chosen = (await res.json()) as GithubReleaseResponse;
    }

    const latestVersion = (chosen.tag_name || '').replace(/^v/i, '') || currentVersion;
    const cmp = compareSemver(latestVersion, currentVersion);
    const hasUpdate = cmp > 0;
    const isBeta = Boolean(chosen.prerelease) || isPrereleaseVersion(latestVersion);
    const isDowngradeToStable = !includeBeta && currentIsBeta && !hasUpdate && cmp < 0;

    const preferredAsset = pickPreferredAsset(chosen.assets || [], isPortable);

    return {
      currentVersion,
      latestVersion,
      hasUpdate,
      isBeta,
      isDowngradeToStable,
      releaseUrl: chosen.html_url || fallbackUrl,
      releaseNotes: (chosen.body || '').trim(),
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

export async function fetchGithubReleaseNotes(includeBeta = false): Promise<{
  releases: ReleaseNoteEntry[];
  error?: string;
}> {
  const currentVersion = app.getVersion();
  try {
    const res = await fetch(
      `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases?per_page=15`,
      {
        signal: AbortSignal.timeout(GITHUB_API_TIMEOUT_MS),
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `HelperSQL/${currentVersion}`
        }
      }
    );
    if (!res.ok) {
      return { releases: [], error: `GitHub respondió HTTP ${res.status}` };
    }
    const list = (await res.json()) as GithubReleaseResponse[];
    const published = list.filter((r) => !r.draft && (includeBeta || !r.prerelease));
    const latestStableTag = published.find((r) => !r.prerelease)?.tag_name || '';
    return {
      releases: published.map((r) => ({
        tagName: r.tag_name || '',
        version: (r.tag_name || '').replace(/^v/i, ''),
        title: r.name || r.tag_name || 'Release',
        body: (r.body || '').trim(),
        publishedAt: r.published_at || '',
        url: r.html_url || `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases`,
        isLatest: Boolean(!r.prerelease && r.tag_name === latestStableTag),
        prerelease: Boolean(r.prerelease) || isPrereleaseVersion(r.tag_name || '')
      }))
    };
  } catch (err) {
    return {
      releases: [],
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
  const securityCheck = validateTrustedUpdateDownload(downloadUrl, assetName);
  if (!securityCheck.ok || !securityCheck.safeAssetName) {
    return {
      ok: false,
      error: securityCheck.reason || 'Descarga bloqueada por validación de seguridad.'
    };
  }

  try {
    const res = await fetch(downloadUrl, {
      headers: { 'User-Agent': `HelperSQL/${app.getVersion()}` }
    });
    if (!res.ok || !res.body) {
      return { ok: false, error: `No se pudo descargar (HTTP ${res.status}).` };
    }

    const totalBytes = Number(res.headers.get('content-length') || 0);
    const safeName = securityCheck.safeAssetName;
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

    // Run NSIS updater silently (--updated /S --force-run):
    // - /S skips the entire wizard UI (uses existing per-user/per-machine install path)
    // - --updated waits cleanly for HelperSQL to exit and preserves user data
    // - --force-run automatically relaunches HelperSQL once files are replaced
    const child = spawn(destPath, ['--updated', '/S', '--force-run'], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    });
    child.unref();

    setTimeout(() => {
      app.quit();
    }, 350);

    return {
      ok: true,
      message: 'Actualizando en segundo plano... HelperSQL se reiniciará automáticamente.'
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err)
    };
  }
}
