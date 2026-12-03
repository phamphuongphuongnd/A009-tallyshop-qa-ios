import {
  cleanDecimalTyping,
  editHundredths,
  formatMoneyField,
  formatPercentField,
  parseMoney,
  parsePercent,
} from '../fieldInput';
import { clampIso, dateToIso, isoToDate, rangeOrderError } from '../dates';
import { formatDate, formatMoney, formatMonth, formatPercent, formatRoas, moneyA11y } from '../format';
import { atLeastScale, segmentsStacked, stackRows, statColumns } from '../layout';
import { roasScale } from '../RoasBar';
import { TAB_LABEL_MIN, tabBarHeight, tabLabelFont } from '../tabLabel';
import { waterfallBars } from '../Waterfall';

describe('format (Money.md)', () => {
  it('money with $, commas, 2 decimals, true minus', () => {
    expect(formatMoney(123456)).toBe('$1,234.56');
    expect(formatMoney(-5021)).toBe('−$50.21');
    expect(formatMoney(0)).toBe('$0.00');
    expect(formatMoney(5)).toBe('$0.05');
    expect(formatMoney(19417)).toBe('$194.17');
    expect(moneyA11y(-5021)).toBe('minus $50.21');
  });
  it('ROAS two decimals with ×, — when missing', () => {
    expect(formatRoas(1.9)).toBe('1.90×');
    expect(formatRoas(3.5411)).toBe('3.54×');
    expect(formatRoas(null)).toBe('—');
    expect(formatRoas(Infinity)).toBe('—');
  });
  it('percent', () => {
    expect(formatPercent(-21.4)).toBe('−21.4%');
    expect(formatPercent(8)).toBe('8.0%');
  });
});

describe('field input (Field.md)', () => {
  it('cleans typing to one dot and two decimals', () => {
    expect(cleanDecimalTyping('1,650.509')).toBe('1650.50');
    expect(cleanDecimalTyping('$12')).toBe('12');
    expect(cleanDecimalTyping('1.2.3')).toBe('1.23');
    expect(cleanDecimalTyping('007')).toBe('7');
    expect(cleanDecimalTyping('-5')).toBe('5');
  });
  it('money ⇄ cents', () => {
    expect(parseMoney('11.5')).toEqual({ value: 1150 });
    expect(parseMoney('')).toEqual({ value: null });
    expect(parseMoney('1,650.00')).toEqual({ value: 165000 });
    expect(parseMoney('100000000').error).toBe('tooLarge');
    expect(formatMoneyField(165000)).toBe('1,650.00');
    expect(formatMoneyField(null)).toBe('');
    expect(editHundredths(165050)).toBe('1650.50');
    expect(editHundredths(165000)).toBe('1650');
  });
  it('percent ⇄ basis points, 0–100', () => {
    expect(parsePercent('6.5')).toEqual({ value: 650 });
    expect(parsePercent('100')).toEqual({ value: 10000 });
    expect(parsePercent('100.01').error).toBe('tooLarge');
    expect(formatPercentField(650)).toBe('6.50');
  });
});

describe('layout by text size', () => {
  it('stacks rows from 130 % with Android float tolerance', () => {
    expect(stackRows(1.2999999523)).toBe(true);
    expect(stackRows(1.15)).toBe(false);
    expect(atLeastScale(2, 1.3)).toBe(true);
  });
  it('stat tiles: 2 per row on a phone at 100 %, 1 at 200 %', () => {
    expect(statColumns(328, 1)).toBe(2);
    expect(statColumns(328, 2)).toBe(1);
    expect(statColumns(288, 1.3)).toBe(1);
  });
  it('segments stack when too narrow', () => {
    expect(segmentsStacked(3, 328, 1)).toBe(false);
    expect(segmentsStacked(3, 288, 2)).toBe(true);
  });
});

describe('waterfall bars (Waterfall.md, mockup Overview Nov 2026)', () => {
  const bars = waterfallBars(
    { label: 'Revenue', cents: 58255 },
    [
      { label: 'Etsy fees', cents: 8234 },
      { label: 'Labels', cents: 9960 },
      { label: 'Unit costs', cents: 15770 },
      { label: 'Refunds', cents: 748 },
      { label: 'Etsy Ads', cents: 14200 },
    ],
    { label: 'Net profit', cents: 9343 },
  );
  const pct = (x: number) => Math.round(x * 1000) / 10;
  it('places each cost where the mockup draws it', () => {
    expect(bars.map((b) => [pct(b.left), pct(b.width)])).toEqual([
      [0, 100],
      [85.9, 14.1],
      [68.8, 17.1],
      [41.7, 27.1],
      [40.4, 1.3],
      [16, 24.4],
      [0, 16],
    ]);
  });
  it('clamps at 0 once costs pass revenue (Cedar & Smoke −$50.21)', () => {
    const c = waterfallBars(
      { label: 'Revenue', cents: 23460 },
      [
        { label: 'Etsy fees', cents: 3612 },
        { label: 'Labels', cents: 5180 },
        { label: 'Unit costs', cents: 8050 },
        { label: 'Etsy Ads', cents: 11639 },
      ],
      { label: 'Net profit', cents: -5021 },
    );
    expect([pct(c[4]!.left), pct(c[4]!.width)]).toEqual([0, 28.2]);
    expect([pct(c[5]!.left), pct(c[5]!.width)]).toEqual([0, 21.4]);
  });
});

describe('ROAS bar scale', () => {
  it('0–5× like the mockup (break-even 3.54× at 70.8 %), wider past 4.2×', () => {
    expect(roasScale(1.9, 3.54)).toBe(5);
    expect((3.54 / roasScale(1.9, 3.54)) * 100).toBeCloseTo(70.8);
    expect(roasScale(null, 12.48)).toBe(15);
    expect(roasScale(null, null)).toBe(5);
  });
});

describe('dates', () => {
  it('formats ISO dates and months the mockup way', () => {
    expect(formatDate('2026-11-24')).toBe('Nov 24, 2026');
    expect(formatDate('2027-01-05')).toBe('Jan 5, 2027');
    expect(formatMonth('2026-11')).toBe('Nov 2026');
  });
  it('ISO ⇄ local Date without a day shift', () => {
    expect(dateToIso(isoToDate('2026-03-08'))).toBe('2026-03-08');
    expect(dateToIso(isoToDate('2026-11-01'))).toBe('2026-11-01');
  });
  it('clamps to min / max and checks range order', () => {
    expect(clampIso('2026-12-15', undefined, '2026-11-30')).toBe('2026-11-30');
    expect(clampIso('2026-01-01', '2026-02-01')).toBe('2026-02-01');
    expect(rangeOrderError('2026-11-30', '2026-11-01')).toBe(true);
    expect(rangeOrderError('2026-11-01', '2026-11-01')).toBe(false);
    expect(rangeOrderError(null, '2026-11-01')).toBe(false);
  });
});

describe('tab labels (B-08, B-30)', () => {
  const LABELS = ['Overview', 'Listings', 'Orders', 'Ads', 'Payouts'];
  const A13 = 1080 / 2.625; // 411 dp
  /** The longest label at a measured ~0.59 em per character fits its tab (tab = bar / 5, 2 px padding each side). */
  const fits = (bar: number, scale: number) => 8 * 0.59 * tabLabelFont(bar, scale, LABELS).fontSize <= bar / 5 - 4;

  it('follows the text size up to ×1.3 when there is room', () => {
    expect(tabLabelFont(A13 - 8, 1, LABELS).fontSize).toBe(11);
    expect(tabLabelFont(A13 - 8, 0.8, LABELS).fontSize).toBe(11);
    expect(tabLabelFont(A13 - 8, 2, LABELS).fontSize).toBe(14.3);
  });

  it('320 dp at 200 %: capped so "Overview" fits instead of "Overvie" (B-30), never below the floor', () => {
    const f = tabLabelFont(320 - 8, 2, LABELS);
    expect(f.fontSize).toBeLessThanOrEqual(11);
    expect(f.fontSize).toBeGreaterThanOrEqual(TAB_LABEL_MIN);
    for (const [bar, scale] of [
      [312, 2],
      [312, 1],
      [352, 1.3],
      [A13 - 8, 2],
      [632, 2],
    ] as const) {
      expect(fits(bar, scale)).toBe(true);
    }
  });

  it('the bar grows with the label line', () => {
    expect(tabBarHeight(tabLabelFont(A13 - 8, 1, LABELS).lineHeight, 62)).toBe(62);
    expect(tabBarHeight(19, 62)).toBe(67);
    expect(tabBarHeight(12, 62)).toBe(62);
  });
});

