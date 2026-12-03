/**
 * Jest helpers for 2B screen tests (test-renderer, like src/ui/__tests__/render.test.tsx). The test file mocks
 * expo-sqlite, '@/db/client', lucide-react-native, expo-router and '@/services/router' (see screens.test.tsx).
 */
import { act, type ReactElement } from 'react';
import { createRoot, type Root, type TestInstance } from 'test-renderer';

import { ThemeProvider } from '@/theme';

const mounted: Root[] = [];

export async function render(el: ReactElement): Promise<Root> {
  const root = createRoot();
  mounted.push(root);
  await act(async () => {
    root.render(<ThemeProvider preference="light">{el}</ThemeProvider>);
  });
  return root;
}

export async function unmountAll() {
  await act(async () => {
    for (const r of mounted.splice(0)) r.unmount();
  });
}

function textOf(node: unknown): string {
  if (typeof node === 'string') return node;
  if (!node || typeof node !== 'object') return '';
  const n = node as { children?: unknown[] };
  return (n.children ?? []).map(textOf).join('');
}

/** All visible text of the screen, joined by "|" per text node. */
export function screenText(root: Root): string {
  return root.container
    .queryAll((i) => i.type === 'Text')
    .map((i) => textOf(i.toJSON()))
    .join('|');
}

export function labels(root: Root): string[] {
  return root.container.queryAll((i) => typeof i.props.accessibilityLabel === 'string').map((i) => i.props.accessibilityLabel as string);
}

type Fiber = { memoizedProps?: Record<string, unknown>; return?: Fiber | null } | null;

function onPressOf(i: TestInstance): (() => unknown) | undefined {
  let f = i.unstable_fiber as Fiber;
  while (f) {
    const p = f.memoizedProps;
    if (p && typeof p.onPress === 'function') return p.onPress as () => unknown;
    f = f.return ?? null;
  }
  return undefined;
}

/** Presses the element whose accessibility label or text is `name` (first match; nth with `index`). */
export async function press(root: Root, name: string, index = 0) {
  const byLabel = root.container.queryAll((i) => i.props.accessibilityLabel === name);
  const byText = root.container.queryAll((i) => i.type === 'Text' && textOf(i.toJSON()) === name);
  const hit = [...byLabel, ...byText][index];
  if (!hit) throw new Error(`nothing to press named "${name}"`);
  const fn = onPressOf(hit);
  if (!fn) throw new Error(`"${name}" is not pressable`);
  await act(async () => {
    await fn(); // async handlers (S-14 import) finish inside act
  });
}

/** Calls a prop (onChangeText / onChangeCents / onValueChange…) of the input labelled `label`. */
export async function change(root: Root, label: string, prop: string, value: unknown) {
  const hit = root.container.queryAll((i) => i.props.accessibilityLabel === label)[0];
  if (!hit) throw new Error(`no input "${label}"`);
  let f = hit.unstable_fiber as Fiber;
  while (f) {
    const p = f.memoizedProps;
    if (p && typeof p[prop] === 'function') {
      const fn = p[prop] as (v: unknown) => void;
      await act(async () => fn(value));
      return;
    }
    f = f.return ?? null;
  }
  throw new Error(`"${label}" has no ${prop}`);
}
