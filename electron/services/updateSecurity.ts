export const TRUSTED_REPO_PREFIX = '/EleazarL/HelperSQL/releases/download/';

/**
 * Strictly validates that an in-app update binary URL is an HTTPS URL hosted on
 * official GitHub Releases for EleazarL/HelperSQL (or GitHub's official release CDN)
 * and targets a valid .exe filename, preventing arbitrary binary execution via IPC.
 */
export function validateTrustedUpdateDownload(
  downloadUrl: string,
  assetName: string
): { ok: boolean; safeAssetName?: string; reason?: string } {
  const rawUrl = (downloadUrl || '').trim();
  if (!rawUrl) {
    return { ok: false, reason: 'URL de descarga vacía.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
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

  const rawAsset = (assetName || '').trim() || parsed.pathname.split('/').pop() || '';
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
