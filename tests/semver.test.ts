import { describe, expect, it } from 'vitest';
import { compareSemver, isPrereleaseVersion } from '../electron/services/semver';

describe('compareSemver (unified Stable & Beta channel)', () => {
  it('compares stable versions accurately', () => {
    expect(compareSemver('1.4.0', '1.3.10')).toBe(1);
    expect(compareSemver('1.3.10', '1.4.0')).toBe(-1);
    expect(compareSemver('v1.3.10', '1.3.10')).toBe(0);
    expect(compareSemver('1.3.10', '1.3.9')).toBe(1);
  });

  it('orders stable releases above prereleases of the same version', () => {
    expect(compareSemver('1.4.0', '1.4.0-beta.31')).toBe(1);
    expect(compareSemver('1.4.0-beta.31', '1.4.0')).toBe(-1);
    expect(compareSemver('v1.4.0', 'v1.4.0-beta')).toBe(1);
  });

  it('orders numeric beta build numbers numerically, not lexicographically', () => {
    expect(compareSemver('1.4.0-beta.31', '1.4.0-beta.9')).toBe(1);
    expect(compareSemver('1.4.0-beta.29', '1.4.0-beta.28')).toBe(1);
    expect(compareSemver('1.4.0-beta.28', '1.4.0-beta.29')).toBe(-1);
    expect(compareSemver('1.4.0-beta.28', '1.4.0-beta.28')).toBe(0);
    expect(compareSemver('1.4.0-beta.1', '1.4.0-beta')).toBe(1);
  });

  it('orders next-minor beta above previous stable release', () => {
    expect(compareSemver('1.4.0-beta.31', '1.3.10')).toBe(1);
    expect(compareSemver('1.3.10', '1.4.0-beta.31')).toBe(-1);
  });

  it('detects prerelease versions accurately', () => {
    expect(isPrereleaseVersion('1.4.0-beta.31')).toBe(true);
    expect(isPrereleaseVersion('v1.4.0-beta')).toBe(true);
    expect(isPrereleaseVersion('1.4.0-rc.1')).toBe(true);
    expect(isPrereleaseVersion('1.4.0')).toBe(false);
    expect(isPrereleaseVersion('v1.3.10')).toBe(false);
  });
});
