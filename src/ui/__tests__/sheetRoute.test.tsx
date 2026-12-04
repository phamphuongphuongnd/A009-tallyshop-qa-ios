import { act } from 'react';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { createRoot } from 'test-renderer';

import { ThemeProvider } from '@/theme';

import { KeyboardDoneBar } from '../keyboardBar';
import { sheetRouteOptions } from '../sheetOptions';
import { SheetRoute } from '../SheetRoute';

/**
 * B-107 / B-108 (iOS, iPhone SE 375 × 667, AX3 ≈ ×3.1): native sheet routes cut off Save / Done / Manage shops.
 * Jest has no layout engine — this checks what keeps them reachable: full-height detent at large text, a shrinking
 * root + scroll, and Cancel + Save in the header (above the content and the keyboard).
 */
jest.mock('lucide-react-native', () => new Proxy({ __esModule: true }, { get: (t, k) => (k in t ? t[k as '__esModule'] : () => null) }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 375, height: 667, scale: 2, fontScale: 3.1 }),
}));

const SE = { frame: { x: 0, y: 0, width: 375, height: 667 }, insets: { top: 20, left: 0, right: 0, bottom: 0 } };

type Json = { type?: string; props?: Record<string, unknown>; children?: unknown[] } | string | null;
const texts = (n: Json): string => (typeof n === 'string' ? n : !n ? '' : (n.children ?? []).map((c) => texts(c as Json)).join(''));
function find(n: Json, testID: string): Exclude<Json, string | null> | null {
  if (!n || typeof n === 'string') return null;
  if (n.props?.testID === testID) return n;
  for (const c of n.children ?? []) {
    const hit = find(c as Json, testID);
    if (hit) return hit;
  }
  return null;
}
const flat = (style: unknown): Record<string, unknown> =>
  Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : style && typeof style === 'object' ? (style as Record<string, unknown>) : {};

it('sheet routes open full height from 130 % text, fit their content below', () => {
  expect(sheetRouteOptions(3.1)).toEqual({ presentation: 'formSheet', sheetAllowedDetents: [1.0], sheetGrabberVisible: true });
  expect(sheetRouteOptions(1.2999999523)).toMatchObject({ sheetAllowedDetents: [1.0] });
  expect(sheetRouteOptions(1)).toEqual({ presentation: 'formSheet', sheetAllowedDetents: 'fitToContents' });
});

it('SheetRoute at 375 × 667, ×3.1: Cancel + Save in the header above the title, root and scroll shrink', async () => {
  const root = createRoot();
  await act(async () => {
    root.render(
      <SafeAreaProvider initialMetrics={SE}>
        <ThemeProvider preference="light">
          <SheetRoute id="S-18" title="Deposit" onCancel={() => {}} primary={{ label: 'Save', onPress: () => {} }}>
            {Array.from({ length: 30 }, (_, i) => (
              <Text key={i}>{`Field ${i}`}</Text>
            ))}
          </SheetRoute>
          <KeyboardDoneBar />
        </ThemeProvider>
      </SafeAreaProvider>,
    );
  });
  const json = root.container.toJSON() as Json;
  const header = find(json, 'sheet-header')!;
  const route = find(json, 'sheet-route')!;
  const scroll = find(json, 'sheet-route-scroll')!;
  expect(texts(header)).toContain('Cancel');
  expect(texts(header)).toContain('Save');
  expect(texts(header)).toContain('Deposit');
  // Large text: the buttons row comes first, the title under it.
  expect(texts(header).indexOf('Save')).toBeLessThan(texts(header).indexOf('Deposit'));
  // B-115: the stacked title must not be `flex: 1` (zero height in an auto-height column): it vanished at AX3.
  const titleText = (n: Json): Exclude<Json, string | null> | null => {
    if (!n || typeof n === 'string') return null;
    if (n.type === 'Text' && texts(n) === 'Deposit') return n;
    for (const c of n.children ?? []) {
      const hit = titleText(c as Json);
      if (hit) return hit;
    }
    return null;
  };
  expect(flat(titleText(header)!.props!.style).flex).toBeUndefined();
  expect(texts(scroll)).toContain('Field 29');
  expect(texts(scroll)).not.toContain('Save');
  expect(flat(route.props!.style).flexShrink).toBe(1);
  expect(flat(scroll.props!.style)).toMatchObject({ flexGrow: 0, flexShrink: 1 });
  // iOS number keypad gets a Done bar (jest-expo runs as iOS).
  expect(texts(find(json, 'keyboard-done-bar'))).toContain('Done');
  await act(async () => root.unmount());
});
