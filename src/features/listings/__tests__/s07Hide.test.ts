import { parseS07Hide } from '../s07Hide';

describe('S-07 bisect switch (trace builds only)', () => {
  it('does nothing when the trace is off or the param is empty', () => {
    expect(parseS07Hide('waterfall,ads', false).active).toBe(false);
    expect(parseS07Hide('waterfall,ads', false).waterfall).toBe(false);
    expect(parseS07Hide(undefined, true).active).toBe(false);
    expect(parseS07Hide('', true).active).toBe(false);
  });

  it('hides the named blocks, ignores unknown words, accepts , + and space', () => {
    const h = parseS07Hide('Waterfall, ads+nonsense photo', true);
    expect([h.waterfall, h.ads, h.photo]).toEqual([true, true, true]);
    expect([h.orders, h.costs, h.hero, h.rows, h.lower]).toEqual([false, false, false, false, false]);
    expect(h.active).toBe(true);
    expect(h.label).toBe('photo+waterfall+ads');
    expect(parseS07Hide('nonsense', true).active).toBe(false);
  });

  it('all hides every block; an array param (repeated ?hide=) joins', () => {
    const a = parseS07Hide('all', true);
    expect(a.label).toBe('photo+hero+roas+moneywent+waterfall+orders+ads+costs+rows+lower');
    expect(parseS07Hide(['ads', 'costs'], true).label).toBe('ads+costs');
  });
});
