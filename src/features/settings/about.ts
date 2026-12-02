/**
 * S-22 About + S-26 Legal & privacy, as pure data.
 */
import { t } from '@/i18n';

/**
 * Where the version line reads from. Native values first (expo-application: what the installed binary says — the
 * build number EAS gave it, A008 B-73), then app config via expo-constants (dev / tests).
 */
export interface VersionSource {
  nativeApplicationVersion?: string | null;
  nativeBuildVersion?: string | null;
  expoConfig?: { version?: string | null } | null;
}

export interface AppVersion {
  /** "1.0.0" in full. */
  version: string | null;
  /** "1" — Android versionCode / iOS CFBundleVersion; null in tests and dev. */
  build: string | null;
}

const filled = (v: string | number | null | undefined): string | null => (v != null && String(v).trim() !== '' ? String(v).trim() : null);

export function appVersion(c: VersionSource): AppVersion {
  return { version: filled(c.nativeApplicationVersion) ?? filled(c.expoConfig?.version), build: filled(c.nativeBuildVersion) };
}

/** "Version 1.0.0 (1)" · "Version 1.0.0" without a build number · null without a version. */
export function versionLabel(v: AppVersion): string | null {
  if (!v.version) return null;
  return v.build ? t('system:about.versionBuild', { version: v.version, build: v.build }) : t('system:about.version', { version: v.version });
}

/** S-22 About row (mockup "Version 1.0 · Not affiliated with Etsy, Inc."). */
export function aboutLine(v: AppVersion): string {
  return [versionLabel(v), t('common:notAffiliated')].filter(Boolean).join(' · ');
}

/** S-26 Legal & privacy paragraphs (product.md S-26 / mockup). */
export function legalParagraphs(): string[] {
  return [t('system:s26.calculator'), t('system:s26.data'), t('system:s26.trademark')];
}
