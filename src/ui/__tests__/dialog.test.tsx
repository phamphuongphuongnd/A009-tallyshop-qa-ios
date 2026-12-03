import { act } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { createRoot } from 'test-renderer';

import { ThemeProvider } from '@/theme';

import { dialogButtonsStacked, dialogMaxHeight } from '../dialogLayout';
import { sheetRoom } from '../keyboard';
import { ConfirmDialog } from '../Overlays';

/**
 * B-106 (iOS, iPhone SE 375 × 667, largest accessibility text AX3 ≈ ×3.1): the shared ConfirmDialog with a long body
 * grew past the screen and "Not now" was off screen. Jest has no layout engine, so this checks the structure that
 * keeps the buttons on screen: a card capped to the window, the text in a ScrollView, the buttons outside it, stacked.
 */
jest.mock('lucide-react-native', () => new Proxy({ __esModule: true }, { get: (t, k) => (k in t ? t[k as '__esModule'] : () => null) }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 375, height: 667, scale: 2, fontScale: 3.1 }),
}));

const SE = { frame: { x: 0, y: 0, width: 375, height: 667 }, insets: { top: 20, left: 0, right: 0, bottom: 0 } };
const BODY =
  'Every Monday at 9:00 AM Tallyshop can remind you to add last week’s Etsy Ads spend, so your ROAS and Net profit stay right. ' +
  'You can change the day and time or turn it off in Settings › Reminders at any time.';

type Json = { type?: string; props?: Record<string, unknown>; children?: unknown[] } | string | null;
const texts = (n: Json): string => (typeof n === 'string' ? n : !n ? '' : (n.children ?? []).map((c) => texts(c as Json)).join(''));
function find(n: Json, testID: string): Json {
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

describe('B-106: dialog on iPhone SE at AX3', () => {
  it('pure rules: card fits the window, buttons stack from 130 %, sheet stays under the status bar', () => {
    expect(dialogMaxHeight(667, { top: 20, bottom: 0 })).toBe(615);
    expect(dialogButtonsStacked(3.1, 375)).toBe(true);
    expect(dialogButtonsStacked(1, 375)).toBe(false);
    expect(dialogButtonsStacked(1, 300)).toBe(true);
    const room = sheetRoom(667, 0, { top: 20, bottom: 0 });
    expect(room.maxHeight).toBeLessThanOrEqual(667 - 20);
  });

  it('ConfirmDialog with a long body: text scrolls, Not now / Allow sit outside the scroll, stacked, title capped ×2', async () => {
    const root = createRoot();
    await act(async () => {
      root.render(
        <SafeAreaProvider initialMetrics={SE}>
          <ThemeProvider preference="light">
            <ConfirmDialog
              visible
              title="Get a weekly reminder to add your Etsy Ads spend?"
              body={BODY}
              cancelLabel="Not now"
              confirmLabel="Allow"
              destructive={false}
              onCancel={() => {}}
              onConfirm={() => {}}
            />
          </ThemeProvider>
        </SafeAreaProvider>,
      );
    });
    const json = root.container.toJSON() as Json;
    const card = find(json, 'dialog-card');
    const scroll = find(json, 'dialog-scroll');
    const buttons = find(json, 'dialog-buttons');
    expect(card && scroll && buttons).toBeTruthy();

    const maxHeight = flat((card as { props: { style: unknown } }).props.style).maxHeight as number;
    expect(maxHeight).toBeLessThanOrEqual(667 - 20 - 32);

    expect(texts(scroll)).toContain('Get a weekly reminder');
    expect(texts(scroll)).toContain('Settings › Reminders');
    expect(texts(scroll)).not.toContain('Not now');
    expect(texts(buttons)).toContain('Not now');
    expect(texts(buttons)).toContain('Allow');
    expect(flat((buttons as { props: { style: unknown } }).props.style).flexDirection).not.toBe('row');

    const title = find(json, 'dialog-scroll') as { children: { props: Record<string, unknown> }[] };
    expect(JSON.stringify(title)).toContain('"maxFontSizeMultiplier":2');
    await act(async () => root.unmount());
  });
});
