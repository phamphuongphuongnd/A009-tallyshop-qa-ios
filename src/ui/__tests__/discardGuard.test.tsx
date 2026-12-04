import { usePreventRemove } from 'expo-router';
import { act } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { createRoot } from 'test-renderer';

import { ThemeProvider } from '@/theme';

import { useDiscardGuard, type DiscardGuardOptions } from '../Overlays';

/**
 * A009 B-45 (Monkey, A13): "The screen 'payouts/deposits/[id]' was removed natively but didn't get removed from JS
 * state … Keep 'usePreventRemove' enabled until the blocked navigation attempt has completed." The prevention used to
 * follow `dirty` keystroke by keystroke (off when the value came back to the initial one), so a native dismissal that
 * began while it was off could meet it switched on. Now it is armed by the first edit and stays on until we leave.
 */
jest.mock('lucide-react-native', () => new Proxy({ __esModule: true }, { get: (t, k) => (k in t ? t[k as '__esModule'] : () => null) }));
jest.mock('expo-router', () => ({ usePreventRemove: jest.fn(), useFocusEffect: jest.fn() }));

const SE = { frame: { x: 0, y: 0, width: 375, height: 667 }, insets: { top: 20, left: 0, right: 0, bottom: 0 } };
const mock = usePreventRemove as jest.Mock;
const prevented = () => mock.mock.calls[mock.mock.calls.length - 1][0] as boolean;
type Cb = (e: { repeat: () => void }) => void;
const callback = () => mock.mock.calls[mock.mock.calls.length - 1][1] as Cb;

function Probe({ dirty, opts }: { dirty: boolean; opts?: DiscardGuardOptions }) {
  return useDiscardGuard(dirty, undefined, opts);
}

async function setup(opts: DiscardGuardOptions = { sticky: true }) {
  const root = createRoot();
  const show = (dirty: boolean, o: DiscardGuardOptions = opts) =>
    act(async () => {
      root.render(
        <SafeAreaProvider initialMetrics={SE}>
          <ThemeProvider preference="light">
            <Probe dirty={dirty} opts={o} />
          </ThemeProvider>
        </SafeAreaProvider>,
      );
    });
  return { root, show };
}

beforeEach(() => mock.mockClear());

describe('useDiscardGuard prevention (B-45)', () => {
  it('is off for a pristine form, armed by the first edit, and stays armed when the value is typed back', async () => {
    const { root, show } = await setup();
    await show(false);
    expect(prevented()).toBe(false);
    await show(true);
    expect(prevented()).toBe(true);
    await show(false); // back to the initial value
    expect(prevented()).toBe(true); // no off/on flipping for a dismissal to race with
    await show(true);
    expect(prevented()).toBe(true);
    await act(async () => root.unmount());
  });

  it('a blocked leave on a form that is clean again goes through at once; on a dirty one it asks first', async () => {
    const { root, show } = await setup();
    await show(true);
    await show(false);
    const repeat = jest.fn();
    await act(async () => callback()({ repeat }));
    expect(repeat).toHaveBeenCalledTimes(1);

    await show(true);
    const repeat2 = jest.fn();
    await act(async () => callback()({ repeat: repeat2 }));
    expect(repeat2).not.toHaveBeenCalled(); // "Discard changes?" is up, nothing leaves yet
    await act(async () => root.unmount());
  });

  it('released (saved / deleted) switches it off even while the form is dirty', async () => {
    const { root, show } = await setup();
    await show(true);
    expect(prevented()).toBe(true);
    await show(true, { sticky: true, released: true });
    expect(prevented()).toBe(false);
    await act(async () => root.unmount());
  });

  it('without `sticky` the guard follows dirty exactly as before (every other form)', async () => {
    const { root, show } = await setup({});
    await show(true);
    expect(prevented()).toBe(true);
    await show(false);
    expect(prevented()).toBe(false);
    await act(async () => root.unmount());
  });
});
