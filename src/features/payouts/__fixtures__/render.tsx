/** Render helpers for the 2D screen tests (test-renderer, ships with jest-expo). */
import { act, type ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { createRoot } from 'test-renderer';

import { ThemeProvider, type ThemePreference } from '@/theme';

type Root = ReturnType<typeof createRoot>;
const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const mounted: Root[] = [];

export async function unmountAll() {
  await act(async () => {
    for (const r of mounted.splice(0)) r.unmount();
  });
}

/** Let staged renders (useStagedRender: a frame + a macrotask per stage) finish. */
export async function settle(root?: Root) {
  for (let i = 0; i < 6; i++) await act(async () => new Promise((r) => setTimeout(r, 5)));
  return root;
}

export async function render(el: ReactElement, preference: ThemePreference = 'light', opts: { settle?: boolean } = {}): Promise<Root> {
  const root = createRoot();
  mounted.push(root);
  await act(async () => {
    root.render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <ThemeProvider preference={preference}>{el}</ThemeProvider>
      </SafeAreaProvider>,
    );
  });
  if (opts.settle !== false) await settle();
  return root;
}

export function texts(node: unknown): string {
  if (typeof node === 'string') return node;
  if (!node || typeof node !== 'object') return '';
  const n = node as { children?: unknown[] };
  return (n.children ?? []).map(texts).join('');
}

export function labels(node: unknown, out: string[] = []): string[] {
  if (!node || typeof node !== 'object') return out;
  const n = node as { props?: { accessibilityLabel?: string }; children?: unknown[] };
  if (n.props?.accessibilityLabel) out.push(n.props.accessibilityLabel);
  for (const c of n.children ?? []) labels(c, out);
  return out;
}

/** Calls the nearest `onPress` above the host element with this accessibilityLabel (or text). */
export async function press(root: Root, labelOrText: string) {
  const hits = root.container.queryAll((i) => i.props.accessibilityLabel === labelOrText || (i.children.length === 1 && i.children[0] === labelOrText));
  if (hits.length === 0) throw new Error(`nothing labelled "${labelOrText}"`);
  type F = { memoizedProps?: { onPress?: () => void }; return: F | null };
  let f = hits[0].unstable_fiber as F | null;
  while (f && !f.memoizedProps?.onPress) f = f.return;
  if (!f?.memoizedProps?.onPress) throw new Error(`"${labelOrText}" is not pressable`);
  const fn = f.memoizedProps.onPress;
  await act(async () => fn());
}

/** Sets a TextInput's text by its placeholder or accessibilityLabel. */
export async function typeInto(root: Root, match: (props: Record<string, unknown>) => boolean, text: string) {
  const hit = root.container.queryAll((i) => typeof i.props.onChangeText === 'function' && match(i.props))[0];
  if (!hit) throw new Error('no matching input');
  await act(async () => hit.props.onChangeText(text));
}
