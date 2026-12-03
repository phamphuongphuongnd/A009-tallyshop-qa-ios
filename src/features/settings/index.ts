/**
 * S-22 Settings, S-26 Legal & privacy, S-27 Delete all data for the screens. Jest imports the inner files.
 * S-23 Backup → `@/backup`; S-24 App lock → `@/lock`; reminders → `@/notifications` (`useReminderSettings`).
 */
import * as Application from 'expo-application';
import Constants from 'expo-constants';

import { clearBackupCache } from '@/backup/native';
import { db } from '@/db/client';
import { markTablesChanged, useLive } from '@/db/useLive';
import { getSettings, type AppSettings } from '@/db/repos/settings';
import { fileStore } from '@/files';
import { lockStore } from '@/lock/controller';
import { expoNotifications, refreshReminders } from '@/notifications';
import { setThemePreference, useThemePreference } from '@/theme/preference';

import { aboutLine, appVersion, legalParagraphs, versionLabel } from './about';
import { deleteEverything, isDeleteConfirmed } from './deleteAll';
import { loadSamples, removeSamples, setAppearance, settingsSummary, type Appearance, type SettingsSummary } from './settings';

export { APPEARANCE_OPTIONS, appearanceLabel, shopSettingsRoute, type Appearance, type SettingsSummary, type ShopSettingsRow } from './settings';
export { DELETE_WORD, isDeleteConfirmed } from './deleteAll';
export { legalParagraphs } from './about';

/** All settings, refreshed on every write to the settings table. */
export function useSettings(): AppSettings {
  'use no memo';
  return useLive(() => getSettings(db), [], ['settings']);
}

/** S-22 subtitles ("2 shops · 1 archived", "Sunday · 7:00 PM", "Last backup Nov 30, 2026"…). */
export function useSettingsSummary(): SettingsSummary {
  'use no memo';
  return useLive(() => settingsSummary(db), [], ['settings', 'shops', 'fee_schedules', 'overheads']);
}

/** S-22 Appearance: 1D's theme preference (the value the app is drawn with). */
export function useAppearance(): Appearance {
  return useThemePreference();
}

/** S-22 About: "Version 1.0.0 (1) · Not affiliated with Etsy, Inc.". */
export function aboutInfo() {
  const v = appVersion({
    nativeApplicationVersion: Application.nativeApplicationVersion,
    nativeBuildVersion: Application.nativeBuildVersion,
    expoConfig: Constants.expoConfig,
  });
  return { version: versionLabel(v), line: aboutLine(v), legal: legalParagraphs() };
}

export const settingsActions = {
  /** Writes 1D's theme preference (re-themes at once) and the settings row (so a backup carries it). */
  setAppearance(v: Appearance) {
    setAppearance(db, v);
    setThemePreference(v);
  },
  /** S-22 "Load sample shops". */
  loadSamples() {
    const ids = loadSamples(db);
    void refreshReminders();
    return ids;
  },
  /** S-22 "Remove sample shops" (no shop left → the root gate shows the first-shop editor). */
  removeSamples() {
    const n = removeSamples(db, fileStore);
    void refreshReminders();
    return n;
  },
  /**
   * S-27: `typed` must be "DELETE". Then `router.dismissTo(routes.onboarding())` — the root gate shows S-01 anyway.
   */
  async deleteAll(typed: string) {
    if (!isDeleteConfirmed(typed)) return false;
    await deleteEverything(
      { db, files: fileStore, notifications: expoNotifications, tablesChanged: markTablesChanged, lockDisabled: () => lockStore.dispatch({ type: 'disabled' }) },
      typed,
    );
    clearBackupCache();
    setThemePreference('system');
    return true;
  },
};
