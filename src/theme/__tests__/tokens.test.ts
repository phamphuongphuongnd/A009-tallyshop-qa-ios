import raw from '../../../design/tallyshop/design-system/tokens.json';
import { contrastRatio } from '../contrast';
import { resolveScheme, THEMES, withAlpha } from '../ThemeProvider';
import {
  AA_ADJUST,
  COLOR_NAMES,
  FIXED,
  interFamily,
  palettes,
  radius,
  shadows,
  SHOP_COLORS,
  space,
  type,
  type Palette,
  type Scheme,
} from '../tokens';

describe('tokens come from tokens.json', () => {
  it('has every colour token of the JSON, both themes, unchanged except the documented AA corrections', () => {
    expect(raw.color.tokens.map((t) => t.name).sort()).toEqual([...COLOR_NAMES].sort());
    for (const t of raw.color.tokens) {
      const key = t.name.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase()) as keyof Palette;
      const name = t.name as (typeof COLOR_NAMES)[number];
      expect(palettes.light[key]).toBe(AA_ADJUST.light?.[name] ?? t.value.light);
      expect(palettes.dark[key]).toBe(AA_ADJUST.dark?.[name] ?? t.value.dark);
    }
    expect(AA_ADJUST).toEqual({ light: { profit: '#1d7b4d' } });
  });

  it('reads type, spacing, radius and shadow', () => {
    expect(type.hero).toMatchObject({ fontSize: 36, lineHeight: 40, fontFamily: 'Inter_700Bold' });
    expect(type.hero.letterSpacing).toBeCloseTo(-0.72);
    expect(type.hero.fontVariant).toEqual(['tabular-nums']);
    expect(type.title).toMatchObject({ fontSize: 20, lineHeight: 26, fontFamily: 'Inter_600SemiBold' });
    expect(type.body).toMatchObject({ fontSize: 16, lineHeight: 22, fontFamily: 'Inter_400Regular' });
    expect(type.label).toMatchObject({ fontSize: 14, lineHeight: 20, fontFamily: 'Inter_500Medium' });
    expect(type.micro).toMatchObject({ fontSize: 11, lineHeight: 14, fontFamily: 'Inter_600SemiBold' });
    expect(space).toEqual({ 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32 });
    expect(radius).toEqual({ sm: 8, img: 10, btn: 14, card: 16, sheet: 24, pill: 999 });
    expect(shadows.dark.card).toBeUndefined();
    expect(shadows.light.card).toBe('0 1px 2px rgba(31,36,32,0.06)');
    expect(shadows.light.float).toContain('6px 20px');
  });

  it('maps weights to the four linked Inter files', () => {
    expect([400, 500, 600, 700].map(interFamily)).toEqual([
      'Inter_400Regular',
      'Inter_500Medium',
      'Inter_600SemiBold',
      'Inter_700Bold',
    ]);
  });

  it('has six shop colours', () => {
    expect(SHOP_COLORS).toHaveLength(6);
    for (const k of SHOP_COLORS) expect(palettes.light[k]).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('theme', () => {
  it('follows the phone unless forced', () => {
    expect(resolveScheme('system', 'dark')).toBe('dark');
    expect(resolveScheme('system', 'light')).toBe('light');
    expect(resolveScheme('system', null)).toBe('light');
    expect(resolveScheme('light', 'dark')).toBe('light');
    expect(resolveScheme('dark', 'light')).toBe('dark');
    expect(THEMES.dark.colors.bg).toBe('#121410');
    expect(THEMES.light.colors.primary).toBe('#4f6b3a');
    expect(THEMES.light.colors.profit).toBe('#1d7b4d');
  });

  it('withAlpha', () => {
    expect(withAlpha('#4f6b3a', 0.12)).toBe('rgba(79,107,58,0.12)');
  });
});

/** WCAG AA: 4.5:1 for text, 3:1 for control edges / focus ring / marks — the pairs the design-system README uses. */
describe.each<Scheme>(['light', 'dark'])('contrast AA — %s', (scheme) => {
  const c = palettes[scheme];
  const text: [string, keyof Palette, keyof Palette][] = [
    ['text on bg', 'ink', 'bg'],
    ['text on cards', 'ink', 'surface'],
    ['text on inset rows', 'ink', 'surface2'],
    ['muted on bg', 'inkMuted', 'bg'],
    ['muted on cards', 'inkMuted', 'surface'],
    ['muted on inset / skeleton', 'inkMuted', 'surface2'],
    ['links on bg', 'primary', 'bg'],
    ['links on cards', 'primary', 'surface'],
    ['active tab / selected row', 'primary', 'primarySoft'],
    ['primary button label', 'onPrimary', 'primary'],
    ['profit on cards', 'profit', 'surface'],
    ['Profitable chip', 'profit', 'profitSoft'],
    ['loss on cards', 'loss', 'surface'],
    ['Losing money chip', 'loss', 'lossSoft'],
    ['destructive button label', 'onLoss', 'loss'],
    ['amber text on cards', 'warnInk', 'surface'],
    ['Below break-even chip / est.', 'warnInk', 'warnSoft'],
    ['text on warning card', 'ink', 'warnSoft'],
    ['text on error card', 'ink', 'lossSoft'],
  ];
  it.each(text)('%s ≥ 4.5', (_, fg, bg) => {
    expect(contrastRatio(c[fg], c[bg])).toBeGreaterThanOrEqual(4.5);
  });

  const edges: [string, keyof Palette, keyof Palette][] = [
    ['input border on cards', 'borderStrong', 'surface'],
    ['focus ring on bg', 'focus', 'bg'],
    ['focus ring on cards', 'focus', 'surface'],
    ['break-even marker on cards', 'warn', 'surface'],
  ];
  it.each(edges)('%s ≥ 3', (_, fg, bg) => {
    expect(contrastRatio(c[fg], c[bg])).toBeGreaterThanOrEqual(3);
  });
});

it('snackbar text and UNDO are readable', () => {
  expect(contrastRatio(FIXED.snackInk, FIXED.snackBg)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(FIXED.snackAction, FIXED.snackBg)).toBeGreaterThanOrEqual(4.5);
});
