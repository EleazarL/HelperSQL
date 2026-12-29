import { app, shell } from 'electron';
import { spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { compareSemver, isPrereleaseVersion } from './semver';
import { ReleaseNoteEntry, UpdateCheckResult, UpdateProgressState } from './types';
import {
  isValidPeHeader,
  MIN_INSTALLER_BYTES,
  parseSha256Sums,
  validateTrustedChecksumUrl,
  validateTrustedUpdateDownload
} from './updateSecurity';

export { compareSemver, isPrereleaseVersion, validateTrustedUpdateDownload };

const REPO_OWNER = 'EleazarL';
const REPO_NAME = 'HelperSQL';
const GITHUB_API_TIMEOUT_MS = 20_000;
const CHECKSUM_TIMEOUT_MS = 15_000;

let activeInstallInFlight = false;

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

export interface DownloadAndInstallOptions {
  checksumUrl?: string;
  expectedSize?: number;
  targetVersion?: string;
  onProgress?: (pct: number) => void;
  onStateChange?: (state: UpdateProgressState) => void;
  onBeforeInstall?: () => Promise<void>;
  onReadyToQuit?: () => void;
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

function pickChecksumAsset(assets: GithubReleaseAsset[]): GithubReleaseAsset | undefined {
  return assets.find((a) => /^sha256sums\.txt$/i.test(a.name.trim()));
}

function safeUnlink(filePath: string): void {
  try {
    if (filePath && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // ignore cleanup errors on temp files
  }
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

    const assets = chosen.assets || [];
    const preferredAsset = pickPreferredAsset(assets, isPortable);
    const checksumAsset = pickChecksumAsset(assets);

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
      checksumUrl: checksumAsset?.browser_download_url,
      expectedSize: preferredAsset?.size,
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

async function fetchExpectedSha256(
  checksumUrl: string,
  assetName: string
): Promise<string | null> {
  const check = validateTrustedChecksumUrl(checksumUrl);
  if (!check.ok) {
    throw new Error(check.reason || 'URL de SHA256SUMS.txt rechazada por seguridad.');
  }

  const res = await fetch(checksumUrl, {
    headers: { 'User-Agent': `HelperSQL/${app.getVersion()}` },
    signal: AbortSignal.timeout(CHECKSUM_TIMEOUT_MS)
  });
  if (!res.ok) {
    throw new Error(`No se pudo descargar SHA256SUMS.txt (HTTP ${res.status}).`);
  }
  const text = await res.text();
  return parseSha256Sums(text, assetName);
}

export async function downloadAndInstallUpdate(
  downloadUrl: string,
  assetName: string,
  isPortable: boolean,
  options: DownloadAndInstallOptions = {}
): Promise<{ ok: boolean; message?: string; error?: string }> {
  if (activeInstallInFlight) {
    return {
      ok: false,
      error: 'Ya hay una actualización en progreso. Espera a que finalice.'
    };
  }

  const securityCheck = validateTrustedUpdateDownload(downloadUrl, assetName);
  if (!securityCheck.ok || !securityCheck.safeAssetName) {
    return {
      ok: false,
      error: securityCheck.reason || 'Descarga bloqueada por validación de seguridad.'
    };
  }

  const safeName = securityCheck.safeAssetName;
  const targetVersion = options.targetVersion;
  const emitState = (state: UpdateProgressState) => {
    options.onStateChange?.(state);
    options.onProgress?.(state.percent);
  };

  activeInstallInFlight = true;
  let partPath = '';
  let handedOffToInstaller = false;

  try {
    emitState({
      active: true,
      phase: 'downloading',
      percent: 0,
      targetVersion,
      assetName: safeName,
      isPortable,
      receivedBytes: 0,
      totalBytes: options.expectedSize || 0,
      message: 'Conectando con GitHub Releases...'
    });

    const res = await fetch(downloadUrl, {
      headers: { 'User-Agent': `HelperSQL/${app.getVersion()}` }
    });
    if (!res.ok || !res.body) {
      throw new Error(`No se pudo descargar el paquete oficial (HTTP ${res.status}).`);
    }

    const headerBytes = Number(res.headers.get('content-length') || 0);
    const totalBytes = headerBytes > 0 ? headerBytes : Number(options.expectedSize || 0);
    const targetDir = isPortable ? app.getPath('downloads') : app.getPath('temp');
    const destPath = path.join(targetDir, safeName);
    partPath = path.join(targetDir, `${safeName}.${Date.now()}.part`);

    const fileStream = fs.createWriteStream(partPath);
    const hasher = crypto.createHash('sha256');
    const reader = res.body.getReader();
    let received = 0;
    let firstTwoBytes: Buffer | null = null;
    let lastEmitAt = 0;

    let streamError: Error | null = null;
    fileStream.on('error', (err) => {
      streamError = err;
    });

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (streamError) throw streamError;
      if (value && value.length > 0) {
        const chunk = Buffer.from(value);
        if (!firstTwoBytes) {
          firstTwoBytes = chunk.subarray(0, 2);
        } else if (firstTwoBytes.length < 2) {
          firstTwoBytes = Buffer.concat([firstTwoBytes, chunk]).subarray(0, 2);
        }
        hasher.update(chunk);
        if (!fileStream.write(chunk)) {
          await new Promise<void>((resolve, reject) => {
            fileStream.once('drain', resolve);
            fileStream.once('error', reject);
          });
        }
        received += chunk.length;

        const now = Date.now();
        if (now - lastEmitAt >= 120) {
          lastEmitAt = now;
          const pct = totalBytes > 0 ? Math.min(99, Math.round((received / totalBytes) * 100)) : 50;
          emitState({
            active: true,
            phase: 'downloading',
            percent: pct,
            targetVersion,
            assetName: safeName,
            isPortable,
            receivedBytes: received,
            totalBytes,
            message: 'Descargando paquete oficial desde GitHub...'
          });
        }
      }
    }

    await new Promise<void>((resolve, reject) => {
      if (streamError) return reject(streamError);
      fileStream.on('finish', () => resolve());
      fileStream.on('error', reject);
      fileStream.end();
    });

    // Phase 2: Integrity & cryptographic verification before touching final file
    emitState({
      active: true,
      phase: 'verifying',
      percent: 100,
      targetVersion,
      assetName: safeName,
      isPortable,
      receivedBytes: received,
      totalBytes: totalBytes || received,
      message: 'Verificando integridad y firma SHA-256 del instalador...'
    });

    if (received < MIN_INSTALLER_BYTES) {
      throw new Error(
        `El archivo descargado está incompleto (${received} bytes). Se canceló por seguridad.`
      );
    }
    if (headerBytes > 0 && received !== headerBytes) {
      throw new Error(
        `Descarga truncada (${received} de ${headerBytes} bytes). Se eliminó el archivo parcial.`
      );
    }
    if (!firstTwoBytes || !isValidPeHeader(firstTwoBytes)) {
      throw new Error(
        'El archivo descargado no tiene un encabezado ejecutable Windows válido (PE/MZ). Se bloqueó por seguridad.'
      );
    }

    let verifiedSha256 = false;
    if (options.checksumUrl) {
      const actualSha256 = hasher.digest('hex').toLowerCase();
      const expectedSha256 = await fetchExpectedSha256(options.checksumUrl, safeName);
      if (expectedSha256) {
        if (actualSha256 !== expectedSha256) {
          throw new Error(
            'La verificación criptográfica SHA-256 falló. El archivo fue eliminado para proteger tu instalación.'
          );
        }
        verifiedSha256 = true;
      }
    }

    // Atomic promotion: remove stale copy if present, then rename verified .part -> final .exe
    safeUnlink(destPath);
    fs.renameSync(partPath, destPath);
    partPath = '';

    if (isPortable) {
      shell.showItemInFolder(destPath);
      const msg = `Paquete verificado en ${destPath}. Cierra esta versión y ejecuta el nuevo archivo portable.`;
      emitState({
        active: false,
        phase: 'portable_ready',
        percent: 100,
        targetVersion,
        assetName: safeName,
        isPortable: true,
        receivedBytes: received,
        totalBytes: received,
        verifiedSha256,
        message: msg
      });
      return { ok: true, message: msg };
    }

    // Phase 3: Protected handoff to silent NSIS updater
    emitState({
      active: true,
      phase: 'installing',
      percent: 100,
      targetVersion,
      assetName: safeName,
      isPortable: false,
      receivedBytes: received,
      totalBytes: received,
      verifiedSha256,
      message: 'Cerrando conexiones y aplicando actualización de forma segura...'
    });

    if (options.onBeforeInstall) {
      try {
        await options.onBeforeInstall();
      } catch {
        // never block installer handoff on disconnect warnings
      }
    }

    // Run NSIS updater silently (--updated /S --force-run):
    // - /S skips the entire wizard UI (no cancel button to abort halfway)
    // - --updated waits cleanly for HelperSQL to exit and preserves user data
    // - --force-run automatically relaunches HelperSQL once files are replaced
    const child = spawn(destPath, ['--updated', '/S', '--force-run'], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true
    });

    await new Promise<void>((resolve, reject) => {
      child.once('error', (err) => reject(err));
      child.once('spawn', () => resolve());
    });
    child.unref();

    handedOffToInstaller = true;

    setTimeout(() => {
      if (options.onReadyToQuit) {
        options.onReadyToQuit();
      } else {
        app.quit();
      }
    }, 550);

    return {
      ok: true,
      message: 'Actualización verificada. HelperSQL se cerrará y reiniciará automáticamente.'
    };
  } catch (err) {
    safeUnlink(partPath);
    const errorMsg = err instanceof Error ? err.message : String(err);
    emitState({
      active: false,
      phase: 'error',
      percent: 0,
      targetVersion,
      assetName: safeName,
      isPortable,
      error: errorMsg
    });
    return { ok: false, error: errorMsg };
  } finally {
    if (!handedOffToInstaller) {
      activeInstallInFlight = false;
    }
  }
}

