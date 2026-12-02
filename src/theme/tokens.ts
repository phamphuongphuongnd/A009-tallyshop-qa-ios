import type { TextStyle } from 'react-native';

import raw from '../../design/tallyshop/design-system/tokens.json';

/**
 * Design tokens of the Tallyshop Hi-Fi mockup, read from `design/tallyshop/design-system/tokens.json` at build time —
 * never typed in by hand. Token names become camelCase keys (`surface-2` → `surface2`, `warn-ink` → `warnInk`).
 * A token missing from the JSON fails at import (and in __tests__/tokens.test.ts).
 */

export type Scheme = 'light' | 'dark';

/** Colour token names as in tokens.json (usage notes there). `stage` is design-review only — never used in the app. */
export const COLOR_NAMES = [
  'primary',
  'on-primary',
  'primary-soft',
  'bg',
  'surface',
  'surface-2',
  'stage',
  'ink',
  'ink-muted',
  'border',
  'border-strong',
  'profit',
  'profit-soft',
  'loss',
  'loss-soft',
  'on-loss',
  'warn',
  'warn-ink',
  'warn-soft',
  'focus',
  'cream',
  'shop-moss',
  'shop-clay',
  'shop-lake',
  'shop-plum',
  'shop-mustard',
  'shop-slate',
] as const;
export type ColorName = (typeof COLOR_NAMES)[number];

type Camel<S extends string> = S extends `${infer A}-${infer B}` ? `${A}${Camel<Capitalize<B>>}` : S;
export type ColorKey = Camel<ColorName>;
/** One theme's colours: `colors.surface2`, `colors.inkMuted`, `colors.warnInk`… */
export type Palette = Record<ColorKey, string>;

export const camel = (name: string) => name.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());
const px = (v: string) => {
  const n = parseFloat(v);
  if (!Number.isFinite(n)) throw new Error(`tokens.json: "${v}" is not a px value`);
  return n;
};

/**
 * WCAG AA corrections on top of tokens.json (product.md §10 requires AA; tokens.json itself stays the designer's).
 * - light `profit` #1e7f4f → #1d7b4d (3 % darker): the "Profitable" chip (12/600 `profit` on `profit-soft`) was 4.32:1,
 *   now 4.54:1; on white 5.26:1. Visually the same green. Keep each entry as small as possible and tested
 *   (__tests__/tokens.test.ts) — drop it when the mockup's tokens are fixed.
 */
export const AA_ADJUST: Partial<Record<Scheme, Partial<Record<ColorName, string>>>> = {
  light: { profit: '#1d7b4d' },
};

function buildPalettes(): Record<Scheme, Palette> {
  const light = {} as Palette;
  const dark = {} as Palette;
  for (const name of COLOR_NAMES) {
    const tok = raw.color.tokens.find((t) => t.name === name);
    if (!tok) throw new Error(`tokens.json: colour "${name}" missing`);
    const key = camel(name) as ColorKey;
    light[key] = AA_ADJUST.light?.[name] ?? tok.value.light;
    dark[key] = AA_ADJUST.dark?.[name] ?? tok.value.dark;
  }
  return { light, dark };
}

export const palettes: Record<Scheme, Palette> = buildPalettes();

/** Shop identity colours (dot in the shop pill, initial tile of a listing without photo) — never for data. */
export const SHOP_COLORS = ['shopMoss', 'shopClay', 'shopLake', 'shopPlum', 'shopMustard', 'shopSlate'] as const;
export type ShopColor = (typeof SHOP_COLORS)[number];

/**
 * Colours the mockup draws the same in both themes (ui-kit.css, not tokens): the sheet / dialog scrim and the dark
 * snackbar with its moss "UNDO".
 */
export const FIXED = {
  scrim: 'rgba(12,14,11,0.48)',
  snackBg: '#262a24',
  snackInk: '#f2f3ee',
  snackAction: '#b9d99b',
  /** Initial letter on a shop-colour tile (ui-kit .lc .img: #fff). */
  onShop: '#ffffff',
} as const;

// ---------- type ----------

/** Inter is linked at four weights (app.json expo-font on Android, useFonts on iOS). */
export function interFamily(weight: number): string {
  if (weight >= 700) return 'Inter_700Bold';
  if (weight >= 600) return 'Inter_600SemiBold';
  if (weight >= 500) return 'Inter_500Medium';
  return 'Inter_400Regular';
}

/** A text style from weight / size / line height (px) and letter spacing (em) — for one-off ui-kit.css styles. */
export function font(weight: number, size: number, lineHeight: number, letterSpacingEm = 0): TextStyle {
  const base = { fontFamily: interFamily(weight), fontSize: size, lineHeight };
  return letterSpacingEm ? { ...base, letterSpacing: Math.round(letterSpacingEm * size * 100) / 100 } : base;
}

export const TYPE_NAMES = ['hero', 'display', 'title', 'headline', 'body', 'label', 'caption', 'micro'] as const;
export type TypeKey = (typeof TYPE_NAMES)[number];

function buildType(): Record<TypeKey, TextStyle> {
  const out = {} as Record<TypeKey, TextStyle>;
  const styles = raw.type.groups.flatMap((g) => g.styles) as {
    name: string;
    fontSize: string;
    lineHeight: string;
    fontWeight: number;
    letterSpacing?: string;
  }[];
  for (const name of TYPE_NAMES) {
    const s = styles.find((x) => x.name === name);
    if (!s) throw new Error(`tokens.json: type style "${name}" missing`);
    const style = font(s.fontWeight, px(s.fontSize), px(s.lineHeight), s.letterSpacing ? parseFloat(s.letterSpacing) : 0);
    // "Tabular figures" (hero money); every Money also sets it.
    out[name] = name === 'hero' ? { ...style, fontVariant: ['tabular-nums'] } : style;
  }
  return out;
}

/** Type scale: `type.hero` 36/40 bold … `type.micro` 11/14 semibold. */
export const type: Record<TypeKey, TextStyle> = buildType();

// ---------- spacing / radius ----------

function scale<K extends string>(group: { tokens: { name: string; value: string }[] }, prefix: string, keys: readonly K[]) {
  const out = {} as Record<K, number>;
  for (const k of keys) {
    const tok = group.tokens.find((t) => t.name === `${prefix}${k}`);
    if (!tok) throw new Error(`tokens.json: "${prefix}${k}" missing`);
    out[k] = px(tok.value);
  }
  return out;
}

/** space[1] = 4 … space[8] = 32. Screen margin 4, gap between cards 3, between sections 6. */
export const space = scale(raw.spacing, 'space-', ['1', '2', '3', '4', '5', '6', '8'] as const) as Record<
  1 | 2 | 3 | 4 | 5 | 6 | 8,
  number
>;
/** radius.sm 8 · img 10 · btn 14 · card 16 · sheet 24 · pill 999. */
export const radius = scale(raw.radius, 'radius-', ['sm', 'img', 'btn', 'card', 'sheet', 'pill'] as const);

/**
 * Sizes the design-system README / ui-kit.css state in prose (not tokens): touch ≥ 48, primary 52, secondary 48,
 * tab bar 62 + bottom inset (84 in the 360 × 900 frame with a 22 home indicator), FAB 58, content max 640 on tablets.
 */
export const size = {
  touchMin: 48,
  buttonPrimaryH: 52,
  buttonSecondaryH: 48,
  tabbarH: 62,
  fab: 58,
  contentMax: 640,
} as const;

// ---------- shadow ----------

export interface Shadows {
  /** CSS box-shadow for `style.boxShadow`; undefined in dark (cards keep their `border` hairline). */
  card: string | undefined;
  /** FAB, sheets, snackbar, dialogs. */
  float: string | undefined;
}

function buildShadows(): Record<Scheme, Shadows> {
  const get = (name: string) => {
    const tok = raw.shadow.tokens.find((t) => t.name === name);
    if (!tok) throw new Error(`tokens.json: shadow "${name}" missing`);
    return tok.value;
  };
  const v = (s: string) => (s === 'none' ? undefined : s);
  const card = get('shadow-card');
  const float = get('shadow-float');
  return {
    light: { card: v(card.light), float: v(float.light) },
    dark: { card: v(card.dark), float: v(float.dark) },
  };
}

export const shadows: Record<Scheme, Shadows> = buildShadows();
