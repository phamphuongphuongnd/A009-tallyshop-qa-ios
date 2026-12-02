import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useSyncExternalStore, type ReactNode } from 'react';

import { useNavigationBarStyle } from '@/services/navigationBar';

import { THEME_PREFERENCES, ThemeProvider, useTheme, type ThemePreference } from './ThemeProvider';

/**
 * Appearance preference (System / Light / Dark), kept in expo-sqlite's key-value store (`expo-sqlite/kv-store`, its own
 * small SQLite file — independent of the app database of 1C). 2E wires Settings › Appearance to
 * `useThemePreference()` / `setThemePreference()`; if the coordinator moves it into the settings table, only this
 * file changes. Not exported from `@/theme` (index) so Jest tests of the UI kit never load the native store.
 */
const KEY = 'tallyshop.theme';

type KV = { getItemSync(key: string): string | null; setItemSync(key: string, value: string): void };
let kv: KV | null | undefined;
function store(): KV | null {
  if (kv === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      kv = (require('expo-sqlite/kv-store') as { Storage: KV }).Storage;
    } catch {
      kv = null;
    }
  }
  return kv;
}

function read(): ThemePreference {
  try {
    const v = store()?.getItemSync(KEY);
    return THEME_PREFERENCES.includes(v as ThemePreference) ? (v as ThemePreference) : 'system';
  } catch {
    return 'system';
  }
}

let current: ThemePreference | null = null;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const snapshot = () => (current ??= read());

/** Settings › Appearance value; re-renders when it changes. */
export function useThemePreference(): ThemePreference {
  return useSyncExternalStore(subscribe, snapshot);
}

/** Settings › Appearance: the whole app re-themes at once; kept across launches. */
export function setThemePreference(preference: ThemePreference): void {
  current = preference;
  try {
    store()?.setItemSync(KEY, preference);
  } catch {
    // Not stored: the choice still holds for this run.
  }
  listeners.forEach((l) => l());
}

/** App root: stored preference → ThemeProvider, plus status bar / Android navigation bar / window colour. */
export function AppThemeProvider({ children }: { children: ReactNode }) {
  const preference = useThemePreference();
  return (
    <ThemeProvider preference={preference}>
      <SystemBars />
      {children}
    </ThemeProvider>
  );
}

/**
 * System bars follow the app theme, not the phone (Dark forced on a light phone): status bar icons, Android
 * navigation-bar buttons through `modules/system-bars` (activity + every <Modal> window, A006 B-12 — check with
 * `dumpsys window windows` → `apr=`), and the window colour behind transitions and the keyboard.
 */
export function SystemBars() {
  const { dark, colors } = useTheme();
  useNavigationBarStyle(dark);
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.bg).catch(() => {});
  }, [colors.bg]);
  return <StatusBar style={dark ? 'light' : 'dark'} />;
}
