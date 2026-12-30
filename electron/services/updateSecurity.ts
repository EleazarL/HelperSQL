export const TRUSTED_REPO_PREFIX = '/EleazarL/HelperSQL/releases/download/';
export const MIN_INSTALLER_BYTES = 1_000_000; // 1 MB sanity floor for packaged Electron .exe

function validateTrustedGithubReleaseUrl(rawUrl: string): {
  ok: boolean;
  parsed?: URL;
  reason?: string;
} {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return { ok: false, reason: 'URL de descarga vacía.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: 'URL de actualización inválida.' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Por seguridad solo se permiten descargas cifradas por HTTPS.' };
  }

  const host = parsed.hostname.toLowerCase();
  const isOfficialGithubRepoDownload =
    host === 'github.com' &&
    parsed.pathname.toLowerCase().startsWith(TRUSTED_REPO_PREFIX.toLowerCase());
  const isGithubReleaseCdn =
    host === 'objects.githubusercontent.com' ||
    host === 'release-assets.githubusercontent.com';

  if (!isOfficialGithubRepoDownload && !isGithubReleaseCdn) {
    return {
      ok: false,
      reason: `Origen de descarga no autorizado (${host}). Solo se permiten releases oficiales de GitHub.`
    };
  }

  return { ok: true, parsed };
}

/**
 * Strictly validates that an in-app update binary URL is an HTTPS URL hosted on
 * official GitHub Releases for EleazarL/HelperSQL (or GitHub's official release CDN)
 * and targets a valid .exe filename, preventing arbitrary binary execution via IPC.
 */
export function validateTrustedUpdateDownload(
  downloadUrl: string,
  assetName: string
): { ok: boolean; safeAssetName?: string; reason?: string } {
  const urlCheck = validateTrustedGithubReleaseUrl(downloadUrl);
  if (!urlCheck.ok || !urlCheck.parsed) {
    return { ok: false, reason: urlCheck.reason };
  }

  const rawAsset = (assetName || '').trim() || urlCheck.parsed.pathname.split('/').pop() || '';
  // Strip any path separators and restrict to safe Windows filename characters ending in .exe
  const baseName = rawAsset.replace(/^.*[\\/]/, '').replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!baseName || !/\.exe$/i.test(baseName)) {
    return {
      ok: false,
      reason: 'El archivo de actualización debe ser un ejecutable oficial (.exe).'
    };
  }

  return { ok: true, safeAssetName: baseName };
}

/**
 * Strictly validates that a SHA256SUMS.txt URL originates from official GitHub Releases.
 */
export function validateTrustedChecksumUrl(checksumUrl: string): {
  ok: boolean;
  reason?: string;
} {
  const urlCheck = validateTrustedGithubReleaseUrl(checksumUrl);
  if (!urlCheck.ok || !urlCheck.parsed) {
    return { ok: false, reason: urlCheck.reason };
  }
  const fileName = (urlCheck.parsed.pathname.split('/').pop() || '').toLowerCase();
  if (
    urlCheck.parsed.hostname.toLowerCase() === 'github.com' &&
    fileName !== 'sha256sums.txt'
  ) {
    return {
      ok: false,
      reason: 'El manifiesto de integridad debe llamarse SHA256SUMS.txt.'
    };
  }
  return { ok: true };
}

/**
 * Extracts the expected lowercase 64-char SHA-256 hex digest for a given asset basename
 * from a standard sha256sum file (`<hash>  <filename>` or `<hash> *<filename>`).
 */
export function parseSha256Sums(content: string, assetName: string): string | null {
  const target = (assetName || '').replace(/^.*[\\/]/, '').trim().toLowerCase();
  if (!target) return null;

  for (const rawLine of (content || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
    if (!match) continue;
    const hash = match[1].toLowerCase();
    const file = match[2].trim().replace(/^.*[\\/]/, '').toLowerCase();
    if (file === target) {
      return hash;
    }
  }
  return null;
}

/**
 * Verifies the Windows PE executable magic bytes ('MZ' = 0x4D 0x5A) so truncated
 * downloads or HTML error pages can never be launched as installers.
 */
export function isValidPeHeader(bytes: Uint8Array | Buffer): boolean {
  return Boolean(bytes && bytes.length >= 2 && bytes[0] === 0x4d && bytes[1] === 0x5a);
}

