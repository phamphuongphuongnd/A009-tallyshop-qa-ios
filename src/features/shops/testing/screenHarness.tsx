/**
 * Render harness for the 2A screens (test-renderer from jest-expo): the app database is an in-memory test DB
 * (`@/db/client` mocked), expo-router / files / date picker are stubbed. Import this file FIRST in a test file.
 */
import { act, type ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { createRoot, type Root, type TestInstance } from 'test-renderer';

import { TABLE_NAMES } from '@/db/repos/data';
import type { AppDb } from '@/db/types';
import { markTablesChanged } from '@/db/useLive';
import { ThemeProvider, type ThemePreference } from '@/theme';
import { SnackbarHost, hideSnackbar } from '@/ui';

jest.mock('react-native-gesture-handler/lib/module/RNGestureHandlerModule', () =>
  jest.requireActual('react-native-gesture-handler/lib/module/mocks/module'),
);
jest.mock('lucide-react-native', () => {
  const stub = () => null;
  return new Proxy({ __esModule: true }, { get: (target, key) => (key in target ? target[key as '__esModule'] : stub) });
});
jest.mock('expo-sqlite', () => ({ addDatabaseChangeListener: jest.fn() }));
jest.mock('@/db/client', () => {
  const { makeTestDb } = jest.requireActual('@/db/testing/testDb') as typeof import('@/db/testing/testDb');
  return { db: makeTestDb(), expoDb: {}, sqlite: {} };
});
jest.mock('@/files', () => {
  const stored = new Set<string>();
  const files = {
    saveListingPhoto: async (id: number) => {
      stored.add(`listings/${id}.jpg`);
      return { path: `listings/${id}.jpg`, width: 512, height: 512 };
    },
    deleteFile: (p: string) => void stored.delete(p),
    uri: (p: string) => `file:///docs/${p}`,
  };
  return { files, fileStore: { deleteFile: files.deleteFile, deleteDir: () => {} }, stored };
});
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: () => null,
  DateTimePickerAndroid: { open: jest.fn() },
}));
jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: false, assets: [{ uri: 'file:///cache/pick.jpg' }] })),
  launchCameraAsync: jest.fn(async () => ({ canceled: true, assets: null })),
}));

export const mockNav = {
  params: {} as Record<string, string | undefined>,
  back: jest.fn(),
  push: jest.fn(),
  replace: jest.fn(),
  dismiss: jest.fn(),
  canGoBack: () => true,
};
jest.mock('expo-router', () => {
  const router = {
    back: (...a: unknown[]) => mockNav.back(...a),
    push: (...a: unknown[]) => mockNav.push(...a),
    replace: (...a: unknown[]) => mockNav.replace(...a),
    dismiss: (...a: unknown[]) => mockNav.dismiss(...a),
    navigate: (...a: unknown[]) => mockNav.push(...a),
    canGoBack: () => true,
  };
  return {
    router,
    useRouter: () => router,
    useLocalSearchParams: () => mockNav.params,
    useGlobalSearchParams: () => mockNav.params,
    usePreventRemove: jest.fn(),
    useFocusEffect: jest.fn(),
    Link: () => null,
    Redirect: () => null,
  };
});

// eslint-disable-next-line import/first
import { db as clientDb } from '@/db/client';

export const db = clientDb as AppDb;

/** Wipes every table (fresh state per test; ids keep growing, which is fine). */
export function resetDb() {
  const { deleteAllData } = jest.requireActual('@/db/repos/data') as typeof import('@/db/repos/data');
  deleteAllData(db, { deleteFile: () => {}, deleteDir: () => {} });
}

const roots: Root[] = [];

export function render(el: ReactElement, scheme: ThemePreference = 'light'): Root {
  const root = createRoot();
  roots.push(root);
  act(() => {
    root.render(
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 360, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <ThemeProvider preference={scheme}>
          {el}
          <SnackbarHost />
        </ThemeProvider>
      </SafeAreaProvider>,
    );
  });
  return root;
}

export function cleanup() {
  act(() => {
    for (const r of roots.splice(0)) r.unmount();
    hideSnackbar();
  });
  mockNav.back.mockReset();
  mockNav.push.mockReset();
  mockNav.replace.mockReset();
  mockNav.params = {};
}

/** A DB write → live queries re-run (the real change listener is mocked out). */
export function flush() {
  act(() => {
    markTablesChanged(TABLE_NAMES);
    jest.advanceTimersByTime(20);
  });
}

export function text(root: Root): string {
  const out: string[] = [];
  const walk = (n: unknown) => {
    if (typeof n === 'string') out.push(n);
    else if (n && typeof n === 'object') for (const c of (n as { children?: unknown[] }).children ?? []) walk(c);
  };
  walk(root.container.toJSON());
  return out.join(' ');
}

/** Host node whose accessibilityLabel (or text) matches. */
export function byLabel(root: Root, label: string | RegExp): TestInstance {
  const hit = (s: unknown) => typeof s === 'string' && (typeof label === 'string' ? s === label : label.test(s));
  const active = (n: TestInstance) =>
    ['onClick', 'onPress', 'onValueChange', 'onChange'].some((k) => typeof n.props[k] === 'function') || n.type === 'TextInput';
  const all = root.container.queryAll((n) => hit(n.props.accessibilityLabel) && active(n));
  if (all.length === 0) throw new Error(`no pressable / input labelled ${String(label)}`);
  return all[0];
}

/** Pressable host whose text content matches (buttons without an explicit label). */
export function byText(root: Root, label: string | RegExp): TestInstance {
  const own = (n: TestInstance): string =>
    n.children.map((c) => (typeof c === 'string' ? c : own(c))).join('');
  const match = (s: string) => (typeof label === 'string' ? s === label : label.test(s));
  const all = root.container.queryAll((n) => (typeof n.props.onClick === 'function' || typeof n.props.onPress === 'function') && match(own(n)), {
    matchDeepestOnly: true,
  });
  if (all.length === 0) throw new Error(`no pressable with text ${String(label)}`);
  return all[0];
}

export function press(node: TestInstance) {
  act(() => {
    const p = node.props;
    if (typeof p.onValueChange === 'function') p.onValueChange(!p.value);
    else if (typeof p.onClick !== 'function' && typeof p.onPress !== 'function' && typeof p.onChange === 'function') {
      p.onChange({ nativeEvent: { value: !p.value } });
    } else (p.onClick ?? p.onPress)?.({ nativeEvent: {}, persist: () => {} });
  });
}

export function type(node: TestInstance, value: string) {
  act(() => {
    node.props.onFocus?.({ nativeEvent: {} });
    node.props.onChangeText?.(value);
    node.props.onBlur?.({ nativeEvent: {} });
  });
}

/** TextInput by its accessibilityLabel (the field label). */
export function input(root: Root, label: string): TestInstance {
  const all = root.container.queryAll((n) => n.type === 'TextInput' && n.props.accessibilityLabel === label);
  if (all.length === 0) throw new Error(`no input labelled ${label}`);
  return all[0];
}
