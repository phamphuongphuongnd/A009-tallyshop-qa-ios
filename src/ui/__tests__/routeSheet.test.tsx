import { act } from 'react';
import { Keyboard, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { createRoot } from 'test-renderer';

import { RouteSheet } from '@/features/shops/components/layout';
import { ThemeProvider } from '@/theme';

import { isNumericKeyboardType, setNumericKeypad } from '../keyboardBar';
import { SheetSurface } from '../Overlays';

/**
 * B-108 (S-03 "Shops" sheet) and B-113 (S-23 "Set a backup password"), iPhone SE 375 × 667, AX3 ≈ ×3.1.
 * Jest has no layout engine: this checks the structure that keeps Done reachable (a header button, outside the scroll,
 * capped ×2) and that the number-keypad Done bar is not raised for a text keyboard.
 */
jest.mock('lucide-react-native', () => new Proxy({ __esModule: true }, { get: (t, k) => (k in t ? t[k as '__esModule'] : () => null) }));
jest.mock('expo-router', () => ({ usePreventRemove: jest.fn() }));
jest.mock('@/services/router', () => ({ router: { back: jest.fn(), push: jest.fn(), navigate: jest.fn(), replace: jest.fn() } }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 375, height: 667, scale: 2, fontScale: 3.1 }),
}));

const SE = { frame: { x: 0, y: 0, width: 375, height: 667 }, insets: { top: 20, left: 0, right: 0, bottom: 0 } };

type Json = { type?: string; props?: Record<string, unknown>; children?: unknown[] } | string | null;
const texts = (n: Json): string => (typeof n === 'string' ? n : !n ? '' : (n.children ?? []).map((c) => texts(c as Json)).join(''));
const nodes = (n: Json, out: Exclude<Json, string | null>[] = []) => {
  if (!n || typeof n === 'string') return out;
  out.push(n);
  (n.children ?? []).forEach((c) => nodes(c as Json, out));
  return out;
};

describe('B-108: RouteSheet always has Done in the header', () => {
  it('no action / cancel (S-03): Done sits in the header row, outside the ScrollView, content inside it', async () => {
    const root = createRoot();
    await act(async () => {
      root.render(
        <SafeAreaProvider initialMetrics={SE}>
          <ThemeProvider preference="light">
            <RouteSheet id="S-03" title="Shops">
              <Text>Add shop</Text>
              <Text>Manage shops</Text>
            </RouteSheet>
          </ThemeProvider>
        </SafeAreaProvider>,
      );
    });
    const json = root.container.toJSON() as Json;
    const all = nodes(json);
    const scroll = all.find((n) => n.props && 'keyboardShouldPersistTaps' in n.props && n.type !== 'View' && texts(n).includes('Add shop'));
    expect(scroll).toBeTruthy();
    expect(texts(scroll as Json)).toContain('Manage shops');
    expect(texts(scroll as Json)).not.toContain('Done');
    expect(texts(json)).toContain('Done');
    // the title and the header button are both capped at ×2
    const capped = all.filter((n) => n.props?.maxFontSizeMultiplier === 2).map((n) => texts(n));
    expect(capped).toEqual(expect.arrayContaining(['Shops', 'Done']));
    await act(async () => root.unmount());
  });
});

describe('B-113: Done bar only for number keypads', () => {
  it('classifies keyboard types', () => {
    for (const k of ['decimal-pad', 'number-pad', 'numeric', 'phone-pad'] as const) expect(isNumericKeyboardType(k)).toBe(true);
    for (const k of [undefined, 'default', 'email-address', 'url'] as const) expect(isNumericKeyboardType(k)).toBe(false);
  });

  it('sheet with a footer button: text keyboard (password) → no bar under "Save"; number keypad → bar', async () => {
    const handlers: Record<string, () => void> = {};
    jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, fn: () => void) => {
      handlers[name] = fn;
      return { remove: () => {} };
    }) as never);
    const root = createRoot();
    const mount = async () =>
      act(async () => {
        root.render(
          <SafeAreaProvider initialMetrics={SE}>
            <ThemeProvider preference="light">
              <SheetSurface title="Set a backup password" footer={<Text>Save and back up</Text>}>
                <Text>body</Text>
              </SheetSurface>
            </ThemeProvider>
          </SafeAreaProvider>,
        );
      });
    await mount();
    await act(async () => {
      handlers.keyboardWillShow?.();
      handlers.keyboardDidShow?.();
    });
    setNumericKeypad(false);
    await mount();
    expect(texts(root.container.toJSON() as Json)).toContain('Save and back up');
    expect(texts(root.container.toJSON() as Json)).not.toContain('Done');
    await act(async () => setNumericKeypad(true));
    expect(texts(root.container.toJSON() as Json)).toContain('Done');
    await act(async () => {
      setNumericKeypad(false);
      root.unmount();
    });
  });
});
