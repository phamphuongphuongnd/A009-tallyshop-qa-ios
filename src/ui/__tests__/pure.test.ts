import {
  cleanDecimalTyping,
  editHundredths,
  formatMoneyField,
  formatPercentField,
  parseMoney,
  parsePercent,
} from '../fieldInput';
import { clampIso, dateToIso, isoToDate, rangeOrderError } from '../dates';
import { WORD_JOINER, formatDate, glueSign, formatMoney, formatMonth, formatPercent, formatRoas, moneyA11y } from '../format';
import { atLeastScale, headerScrollsWithList, segmentsStacked, stackRows, statColumns } from '../layout';
import { roasScale } from '../RoasBar';
import { TAB_LABEL_MIN, TAB_LABEL_SIDE, estimateWidestAtBase, tabBarHeight, tabLabelFont } from '../tabLabel';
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
  // B-39: "After labor −" / "$1.59" — a line break must not separate the minus from the amount.
  it('glueSign keeps the minus on the number (word joiner), leaves plain amounts alone', () => {
    expect(glueSign(formatMoney(-159))).toBe(`−${WORD_JOINER}$1.59`);
    expect(glueSign(formatPercent(-4.2))).toBe(`−${WORD_JOINER}4.2%`);
    expect(glueSign(formatMoney(159))).toBe('$1.59');
    expect(glueSign('After labor − tax')).toBe('After labor − tax');
    expect(glueSign(formatMoney(-159)).replace(WORD_JOINER, '')).toBe(formatMoney(-159));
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

  it('B-114: list headers scroll with the list from 200 % text on iOS only', () => {
    expect(headerScrollsWithList(2.35, 'ios')).toBe(true);
    expect(headerScrollsWithList(2, 'ios')).toBe(true);
    expect(headerScrollsWithList(1.64, 'ios')).toBe(false);
    expect(headerScrollsWithList(2, 'android')).toBe(false);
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
  /**
   * Advance widths at 11 px from node_modules/@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf (fontTools,
   * hmtx sum / unitsPerEm × 11): the real font the app draws the labels with.
   */
  const INTER_600_AT_11: Record<string, number> = { Overview: 50.85, Listings: 41.56, Orders: 36.6, Ads: 20.91, Payouts: 43.24 };
  const WIDEST = Math.max(...Object.values(INTER_600_AT_11));
  /** Room a label really has: tab = window / 5, minus react-navigation's button padding 5 + 5 and our 2 + 2. */
  const room = (dp: number) => dp / 5 - 14;
  const drawn = (dp: number, scale: number, widest: number) => (WIDEST * tabLabelFont(dp / 5, scale, widest).fontSize) / 11;

  it('B-30 cause: "Overview" at 11 px is wider than a 320 dp tab leaves', () => {
    expect(INTER_600_AT_11.Overview).toBeGreaterThan(room(320));
  });

  it('every label fits at 320 / 360 / 411 dp × 100 / 130 / 200 % — measured width or the pre-measure estimate', () => {
    expect(estimateWidestAtBase(LABELS)).toBeGreaterThanOrEqual(WIDEST);
    for (const dp of [320, 360, 1080 / 2.625, 600, 800]) {
      for (const scale of [0.8, 1, 1.3, 2]) {
        expect(drawn(dp, scale, WIDEST)).toBeLessThanOrEqual(room(dp));
        expect(drawn(dp, scale, estimateWidestAtBase(LABELS))).toBeLessThanOrEqual(room(dp));
        expect(tabLabelFont(dp / 5, scale, WIDEST).fontSize).toBeGreaterThanOrEqual(TAB_LABEL_MIN);
      }
    }
    expect(TAB_LABEL_SIDE).toBeGreaterThan(14);
  });

  it('follows the text size up to ×1.3 when there is room, smaller on 320 dp', () => {
    expect(tabLabelFont(1080 / 2.625 / 5, 1, WIDEST).fontSize).toBe(11);
    expect(tabLabelFont(1080 / 2.625 / 5, 2, WIDEST).fontSize).toBeGreaterThan(13.5);
    expect(tabLabelFont(600 / 5, 2, WIDEST).fontSize).toBe(14.3);
    const small = tabLabelFont(320 / 5, 1, WIDEST).fontSize;
    expect(small).toBeLessThan(11);
    expect(small).toBeGreaterThanOrEqual(10);
  });

  it('the bar grows with the label line', () => {
    expect(tabBarHeight(tabLabelFont(1080 / 2.625 / 5, 1, WIDEST).lineHeight, 62)).toBe(62);
    expect(tabBarHeight(18, 62)).toBe(66);
    expect(tabBarHeight(13, 62)).toBe(62);
  });
});

