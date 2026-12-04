import { act, type ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { createRoot } from 'test-renderer';

import { ThemeProvider, palettes, type ThemePreference } from '@/theme';

import {
  AppHeader,
  Button,
  Card,
  DateField,
  DateRangeField,
  DialogCard,
  EmptyState,
  ErrorCard,
  Fab,
  Footer,
  IconOrders,
  IconPlus,
  KeyValue,
  ListGroup,
  ListingCard,
  ListRow,
  LockScreen,
  Money,
  MoneyField,
  MonthField,
  MonthGrid,
  NavBar,
  PercentField,
  ReminderCard,
  RoasBar,
  SegmentedControl,
  SheetSurface,
  SkeletonCard,
  SnackbarView,
  StatGrid,
  StatTile,
  StatusChip,
  SuccessCard,
  TabBarPreview,
  Waterfall,
  type ChipKind,
} from '..';

/**
 * Basic render of every UI kit component in both themes (test-renderer, ships with jest-expo). lucide-react-native is
 * ESM-only (.mjs, not transformed by the jest-expo preset) → icons are stubbed here; they are checked on the device.
 */
jest.mock('lucide-react-native', () => {
  const stub = () => null;
  return new Proxy({ __esModule: true }, { get: (target, key) => (key in target ? target[key as '__esModule'] : stub) });
});

const METRICS = { frame: { x: 0, y: 0, width: 360, height: 800 }, insets: { top: 24, left: 0, right: 0, bottom: 16 } };
const mounted: ReturnType<typeof createRoot>[] = [];
afterEach(async () => {
  // Unmount so the skeleton pulse (Animated.loop) stops.
  await act(async () => {
    for (const r of mounted.splice(0)) r.unmount();
  });
});

async function render(el: ReactElement, preference: ThemePreference = 'light') {
  const root = createRoot();
  mounted.push(root);
  await act(async () => {
    root.render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <ThemeProvider preference={preference}>{el}</ThemeProvider>
      </SafeAreaProvider>,
    );
  });
  return root;
}

function texts(node: unknown): string {
  if (typeof node === 'string') return node;
  if (!node || typeof node !== 'object') return '';
  const n = node as { children?: unknown[] };
  return (n.children ?? []).map(texts).join('');
}

function labels(node: unknown, out: string[] = []): string[] {
  if (!node || typeof node !== 'object') return out;
  const n = node as { props?: { accessibilityLabel?: string }; children?: unknown[] };
  if (n.props?.accessibilityLabel) out.push(n.props.accessibilityLabel);
  for (const c of n.children ?? []) labels(c, out);
  return out;
}

const KINDS: ChipKind[] = [
  'profitable',
  'belowBreakEven',
  'losingMoney',
  'noSales',
  'noAds',
  'losesBeforeAds',
  'offsite',
  'refunded',
  'estLabel',
  'paidOut',
  'partlyPaidOut',
  'held',
  'est',
];

describe.each<'light' | 'dark'>(['light', 'dark'])('UI kit renders — %s', (scheme) => {
  it('B-08: header period never truncates, shop name has an a11y label; tab labels get a size that fits (no OS scaling on top)', async () => {
    const r = await render(
      <>
        <AppHeader shop={{ name: 'Import Test', color: 'shopMoss' }} period="Nov 2026" />
        <TabBarPreview active="index" />
      </>,
      scheme,
    );
    const nodes: { props: Record<string, unknown>; text: string }[] = [];
    const walk = (n: unknown) => {
      if (!n || typeof n !== 'object') return;
      const x = n as { type?: string; props?: Record<string, unknown>; children?: unknown[] };
      if (x.type === 'Text') nodes.push({ props: x.props ?? {}, text: texts(x) });
      (x.children ?? []).forEach(walk);
    };
    walk(r.container.toJSON());
    const period = nodes.find((n) => n.text === 'Nov 2026')!;
    expect(period.props.numberOfLines).toBeUndefined();
    // B-109: pill text stops growing at ×1.5, shop name on one line.
    expect(period.props.maxFontSizeMultiplier).toBe(1.5);
    const shop = nodes.find((n) => n.text === 'Import Test')!;
    expect(shop.props).toMatchObject({ maxFontSizeMultiplier: 1.5, numberOfLines: 1 });
    const overview = nodes.find((n) => n.text === 'Overview')!;
    expect(overview.props).toMatchObject({ allowFontScaling: false, numberOfLines: 1 });
    expect(labels(r.container.toJSON())).toEqual(expect.arrayContaining(['Shop: Import Test', 'Period: Nov 2026', 'Overview', 'Payouts']));
  });

  it('B-109/B-39: compact ReminderCard — text wraps in full (no "…"), text action under it, capped scale, full text as label', async () => {
    const r = await render(
      <>
        <ReminderCard text="No ad spend entered for Nov 17–30" action="Add ad spend" onAction={() => {}} onDismiss={() => {}} compact />
        <ReminderCard text="No ad spend entered for Nov 17–30" action="Add ad spend" onAction={() => {}} />
      </>,
      scheme,
    );
    const json = r.container.toJSON();
    const flatNodes: { type?: string; props: Record<string, unknown>; text: string }[] = [];
    const walk = (n: unknown) => {
      if (!n || typeof n !== 'object') return;
      const x = n as { type?: string; props?: Record<string, unknown>; children?: unknown[] };
      flatNodes.push({ type: x.type, props: x.props ?? {}, text: texts(x) });
      (x.children ?? []).forEach(walk);
    };
    walk(json);
    // The compact one is the Text with the capped scale; the regular one has no cap.
    const line = flatNodes.find((n) => n.type === 'Text' && n.text === 'No ad spend entered for Nov 17–30' && n.props.maxFontSizeMultiplier === 1.3)!;
    expect(line.props).toMatchObject({ maxFontSizeMultiplier: 1.3, accessibilityLabel: 'No ad spend entered for Nov 17–30' });
    // B-39: Android 200 % cut it to "No ad spend entere…" — the whole text must wrap, never be truncated.
    expect(line.props.numberOfLines).toBeUndefined();
    expect(line.props.ellipsizeMode).toBeUndefined();
    const buttons = flatNodes.filter((n) => n.props.accessibilityRole === 'button' && n.props.accessibilityLabel === 'Add ad spend');
    expect(buttons).toHaveLength(2);
  });

  it('date fields: formatted value, "From the beginning", month grid, range error under the pair', async () => {
    const r = await render(
      <>
        <DateField label="Date" value="2026-11-24" onChange={() => {}} />
        <DateField label="Applies from" value={null} onChange={() => {}} allowBeginning />
        <DateField label="Order date" value={null} onChange={() => {}} />
        <MonthField label="Month" value="2026-11" onChange={() => {}} />
        <DateRangeField label="Custom period" from="2026-11-30" to="2026-11-01" onChange={() => {}} />
        <MonthGrid year={2026} value="2026-11" max="2026-11" onYear={() => {}} onPick={() => {}} />
      </>,
      scheme,
    );
    const json = r.container.toJSON();
    const all = texts(json);
    for (const w of ['Nov 24, 2026', 'From the beginning', 'Choose a date', 'Nov 2026', 'Nov 30, 2026', 'Nov 1, 2026', 'End date is before the start date.', 'Jan', 'Dec', '2026']) {
      expect(all).toContain(w);
    }
    expect(labels(json)).toEqual(expect.arrayContaining(['Date, Nov 24, 2026', 'Month, Nov 2026', 'From, Nov 30, 2026', 'Dec 2026', 'Previous year']));
  });

  it('Money: −$50.21 with ▼ in loss, spoken "minus", est. tag', async () => {
    const r = await render(
      <>
        <Money cents={-5021} size="hero" tone="profit" label="Net profit" />
        <Money cents={740} estimated />
      </>,
      scheme,
    );
    const json = r.container.toJSON();
    expect(texts(json)).toContain('−$50.21 ▼');
    expect(texts(json)).toContain('$7.40');
    expect(texts(json)).toContain('est.');
    expect(labels(json)).toEqual(expect.arrayContaining(['Net profit, minus $50.21', '$7.40, estimated']));
    expect(JSON.stringify(json)).toContain(palettes[scheme].loss);
  });

  it('StatusChip: every kind has a word (never colour alone)', async () => {
    const r = await render(
      <>
        {KINDS.map((k) => (
          <StatusChip key={k} kind={k} cents={1000} />
        ))}
      </>,
      scheme,
    );
    const all = texts(r.container.toJSON());
    for (const w of ['Profitable', 'Below break-even', 'Losing money', 'No sales', 'No ads', 'Loses money before ads', 'Offsite', 'Refunded $10.00', 'Paid out', 'Partly paid out', 'Held']) {
      expect(all).toContain(w);
    }
  });

  it('ListingCard, Waterfall, RoasBar with the §8 sample', async () => {
    const r = await render(
      <>
        <ListingCard
          name="Cedar & Smoke Candle 12 oz"
          shopName="Willow & Wick"
          shopColor="shopMoss"
          sold={7}
          revenueCents={23460}
          netCents={-5021}
          marginPct={-21.4}
          roas={1.9}
          breakEven={3.54}
          status="losingMoney"
          onPress={() => {}}
        />
        <Waterfall revenueCents={23460} steps={[{ label: 'Etsy Ads', cents: 11639 }]} netCents={-5021} />
        <RoasBar roas={1.9} breakEven={3.54} />
        <RoasBar roas={null} breakEven={null} />
      </>,
      scheme,
    );
    const all = texts(r.container.toJSON());
    expect(all).toContain('7 sold · $234.60 revenue');
    expect(all).toContain('−$50.21');
    expect(all).toContain('−21.4%');
    expect(all).toContain('ROAS 1.90×');
    expect(all).toContain('Break-even 3.54×');
    expect(all).toContain('ROAS —');
    expect(all).toContain('Break-even n/a');
    expect(all).toContain('Losing money');
  });

  it('header, nav, tabs, buttons, fields, overlays, feedback, lock', async () => {
    const r = await render(
      <>
        <AppHeader shop={{ name: 'Willow & Wick', color: 'shopMoss' }} period="Nov 2026" />
        <AppHeader shop="all" />
        <NavBar title="Listing detail" onBack={() => {}} action="Edit" />
        <TabBarPreview active="index" />
        <Fab icon={IconPlus} accessibilityLabel="Add" />
        <Button label="Save order" />
        <Button label="Save" state="loading" />
        <Button label="Delete" variant="destructive" />
        <MoneyField label="Unit cost" cents={165000} onChangeCents={() => {}} />
        <PercentField label="Transaction fee" basisPoints={650} onChangeBasisPoints={() => {}} />
        <SegmentedControl segments={[{ value: 'a', label: '15%' }, { value: 'b', label: 'Opted out' }]} value="a" onChange={() => {}} />
        <StatGrid>
          <StatTile label="Revenue" value="$582.55" sub="22 sold" />
        </StatGrid>
        <Card>
          <KeyValue first label="Item price" value="$38.00" />
        </Card>
        <ListGroup>
          <ListRow title="Guide" chevron onPress={() => {}} />
          <ListRow title="Total" value="$194.17" total />
        </ListGroup>
        <SheetSurface title="Deposit" onCancel={() => {}}>
          <Footer />
        </SheetSurface>
        <DialogCard title="Discard changes?" confirmLabel="Discard" onCancel={() => {}} onConfirm={() => {}} />
        <SnackbarView message="Deleted order #3416" actionLabel="Undo" />
        <EmptyState icon={IconOrders} title="No orders in Nov 2026" primary={{ label: 'Import CSV', onPress: () => {} }} />
        <ReminderCard text="No ad spend entered for Nov 17–30" action="Add ad spend" onDismiss={() => {}} />
        <SuccessCard text="No listing lost money in Nov 2026." />
        <ErrorCard onRetry={() => {}} />
        <SkeletonCard />
        <LockScreen onUnlock={() => {}} />
      </>,
      scheme,
    );
    const json = r.container.toJSON();
    const all = texts(json);
    for (const w of ['Willow & Wick', 'Nov 2026', 'All shops', 'Overview', 'Payouts', 'Save order', 'Discard', 'UNDO', 'Something went wrong reading your data.', 'Try again', 'Tallyshop is locked', 'Unlock', 'Just math — not financial or tax advice.']) {
      expect(all).toContain(w);
    }
    expect(labels(json)).toEqual(expect.arrayContaining(['Settings', 'Shop: Willow & Wick', 'Period: Nov 2026', 'Back', 'Add', 'Dismiss']));
    // Money field shows commas when not focused.
    expect(JSON.stringify(json)).toContain('"value":"1,650.00"');
    expect(JSON.stringify(json)).toContain('"value":"6.50"');
    expect(JSON.stringify(json)).toContain(palettes[scheme].bg);
  });
});
