import { previousPeriod } from '@/engine';

import { comparisonName, formatDate, formatPeriod, formatRange, periodShape } from '../format';
import { checkCustomRange, periodOptions } from '../periodPicker';

const TODAY = '2026-12-02';

describe('period labels', () => {
  it('header button: month, quarter, year, range', () => {
    expect(formatPeriod({ from: '2026-11-01', to: '2026-11-30' })).toBe('Nov 2026');
    expect(formatPeriod({ from: '2026-10-01', to: '2026-12-31' })).toBe('Q4 2026');
    expect(formatPeriod({ from: '2026-01-01', to: '2026-12-31' })).toBe('2026');
    expect(formatPeriod({ from: '2026-11-03', to: '2026-12-02' })).toBe('Nov 3 – Dec 2, 2026');
    expect(formatPeriod({ from: '2026-11-01', to: '2026-12-31' })).toBe('Nov 1 – Dec 31, 2026');
    expect(periodShape({ from: '2026-11-01', to: '2026-11-15' })).toBe('range');
  });

  it('ranges: "Nov 17", "Nov 1–30", "Nov 16 – Dec 2", across years', () => {
    expect(formatRange('2026-11-17', '2026-11-17')).toBe('Nov 17');
    expect(formatRange('2026-11-01', '2026-11-30')).toBe('Nov 1–30');
    expect(formatRange('2026-11-16', '2026-12-02')).toBe('Nov 16 – Dec 2');
    expect(formatRange('2025-12-20', '2026-01-05')).toBe('Dec 20, 2025 – Jan 5, 2026');
    expect(formatDate('2026-11-01')).toBe('Nov 1, 2026');
  });

  it('"vs Oct" names of the comparison period', () => {
    expect(comparisonName(previousPeriod({ from: '2026-11-01', to: '2026-11-30' }))).toBe('Oct');
    expect(comparisonName(previousPeriod({ from: '2026-01-01', to: '2026-12-31' }))).toBe('2025');
    expect(comparisonName({ from: '2026-07-01', to: '2026-09-30' })).toBe('Q3');
    expect(comparisonName(previousPeriod({ from: '2026-11-03', to: '2026-12-02' }))).toBe('previous 30 days');
  });
});

describe('S-05 Period picker', () => {
  it('7 rows in order with today-based dates; the saved choice is selected', () => {
    const rows = periodOptions({ kind: 'preset', preset: 'thisMonth' }, TODAY);
    expect(rows.map((r) => [r.label, r.detail, r.selected])).toEqual([
      ['This month', 'Dec 2026', true],
      ['Last month', 'Nov 2026', false],
      ['Last 30 days', 'Nov 3 – Dec 2, 2026', false],
      ['This quarter', 'Q4 2026', false],
      ['This year', '2026', false],
      ['Last year', '2025', false],
      ['Custom range…', null, false],
    ]);
    expect(rows[1].choice).toEqual({ kind: 'preset', preset: 'lastMonth' });
    const custom = periodOptions({ kind: 'custom', from: '2026-11-16', to: '2026-11-30' }, TODAY).at(-1);
    expect(custom).toMatchObject({ detail: 'Nov 16–30, 2026', selected: true, choice: null });
  });

  it('custom range check', () => {
    expect(checkCustomRange('2026-11-16', '2026-11-30')).toEqual({ error: null, message: null, maxTo: '2029-11-15', choice: { kind: 'custom', from: '2026-11-16', to: '2026-11-30' } });
    expect(checkCustomRange('2026-11-30', '2026-11-16')).toMatchObject({ error: 'toBeforeFrom', message: "The end date can't be before the start date.", choice: null });
    expect(checkCustomRange('2020-01-01', '2026-01-01')).toMatchObject({ error: 'tooLong', message: 'Choose a range of 3 years or less.' });
    expect(checkCustomRange('', '2026-01-01')).toMatchObject({ error: 'invalidDate', maxTo: null });
  });
});
