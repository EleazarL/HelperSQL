interface ParsedSemver {
  core: [number, number, number];
  prerelease: string[];
}

export function isPrereleaseVersion(version: string): boolean {
  const clean = (version || '').trim().replace(/^v/i, '');
  const dashIdx = clean.indexOf('-');
  return dashIdx !== -1 && clean.slice(dashIdx + 1).trim().length > 0;
}

function parseSemver(version: string): ParsedSemver {
  const clean = (version || '').trim().replace(/^v/i, '');
  const plusIdx = clean.indexOf('+');
  const withoutBuild = plusIdx >= 0 ? clean.slice(0, plusIdx) : clean;
  const dashIdx = withoutBuild.indexOf('-');

  const corePart = dashIdx >= 0 ? withoutBuild.slice(0, dashIdx) : withoutBuild;
  const prePart = dashIdx >= 0 ? withoutBuild.slice(dashIdx + 1) : '';

  const nums = corePart.split('.').map((n) => parseInt(n, 10) || 0);
  const core: [number, number, number] = [nums[0] || 0, nums[1] || 0, nums[2] || 0];
  const prerelease = prePart
    ? prePart
        .split('.')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  return { core, prerelease };
}

/**
 * Compares two SemVer strings including prerelease precedence (SemVer 2.0.0).
 * Returns 1 if a > b, -1 if a < b, 0 if equal.
 * Example ordering: 1.4.0 > 1.4.0-beta.29 > 1.4.0-beta.28 > 1.4.0-beta > 1.3.10
 */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);

  for (let i = 0; i < 3; i++) {
    if (pa.core[i] > pb.core[i]) return 1;
    if (pa.core[i] < pb.core[i]) return -1;
  }

  const aPre = pa.prerelease;
  const bPre = pb.prerelease;

  // Release without prerelease takes precedence over prerelease of the same core version
  if (aPre.length === 0 && bPre.length === 0) return 0;
  if (aPre.length === 0) return 1;
  if (bPre.length === 0) return -1;

  const len = Math.max(aPre.length, bPre.length);
  for (let i = 0; i < len; i++) {
    if (i >= aPre.length) return -1;
    if (i >= bPre.length) return 1;

    const sa = aPre[i];
    const sb = bPre[i];
    if (sa === sb) continue;

    const aIsNum = /^\d+$/.test(sa);
    const bIsNum = /^\d+$/.test(sb);

    if (aIsNum && bIsNum) {
      const na = parseInt(sa, 10);
      const nb = parseInt(sb, 10);
      if (na !== nb) return na > nb ? 1 : -1;
    } else if (aIsNum !== bIsNum) {
      // Numeric identifiers always have lower precedence than non-numeric identifiers
      return aIsNum ? -1 : 1;
    } else {
      return sa.toLowerCase() > sb.toLowerCase() ? 1 : -1;
    }
  }

  return 0;
}
