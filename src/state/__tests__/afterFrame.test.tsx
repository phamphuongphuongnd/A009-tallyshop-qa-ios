import { act } from 'react';
import { createRoot } from 'test-renderer';

import { allShopsInPeriod, buildModel, listingInPeriod, type Period } from '@/engine';
import { bigData } from '@/features/profit/testing/bigData';

import { useAfterFrame } from '../afterFrame';
import { cachedListingInPeriod, cachedPeriodView, peekSharedModel, sharedEngineModel } from '../engineCache';

describe('useAfterFrame (perf round 2)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('false on the first frame, true from the next; a new key arms it again; skip = true at once', async () => {
    const seen: boolean[] = [];
    let key = 'a';
    let skip = false;
    function Probe() {
      seen.push(useAfterFrame(key, skip));
      return null;
    }
    const root = createRoot();
    await act(async () => root.render(<Probe />));
    expect(seen.at(-1)).toBe(false);
    await act(async () => {
      jest.advanceTimersByTime(50);
    });
    expect(seen.at(-1)).toBe(true);
    key = 'b';
    await act(async () => root.render(<Probe />));
    expect(seen.at(-1)).toBe(false);
    await act(async () => {
      jest.advanceTimersByTime(50);
    });
    expect(seen.at(-1)).toBe(true);
    key = 'c';
    skip = true;
    await act(async () => root.render(<Probe />));
    expect(seen.at(-1)).toBe(true);
    await act(async () => root.unmount());
  });

  it('unmounting before the frame cancels it (no state update after unmount)', async () => {
    const err = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    function Probe() {
      useAfterFrame('x');
      return null;
    }
    const root = createRoot();
    await act(async () => root.render(<Probe />));
    await act(async () => root.unmount());
    await act(async () => {
      jest.advanceTimersByTime(50);
    });
    expect(err).not.toHaveBeenCalled();
    err.mockRestore();
  });
});

describe('cachedListingInPeriod (S-07 without walking the shop again)', () => {
  const YEAR: Period = { from: '2026-01-01', to: '2026-12-31' };
  const data = bigData(1500);

  it('equals listingInPeriod, from an All-shops view, from its own shop view, and for a missing id', () => {
    const model = buildModel(data);
    for (const id of [1, 2, 3, 150]) expect(cachedListingInPeriod(model, id, YEAR)).toEqual(listingInPeriod(model, id, YEAR));
    const model2 = buildModel(data);
    const all = cachedPeriodView(model2, [1, 2, 3], YEAR);
    const hit = cachedListingInPeriod(model2, 5, YEAR);
    expect(hit).toBe(all.listings.find((l) => l.listingId === 5));
    expect(hit).toEqual(allShopsInPeriod(model2, [1, 2, 3], YEAR).listings.find((l) => l.listingId === 5));
    expect(cachedListingInPeriod(model2, 99999, YEAR)).toBeUndefined();
  });

  it('peekSharedModel never builds', () => {
    let builds = 0;
    expect(peekSharedModel('2099-12', 'pv')).toBeUndefined();
    const m = sharedEngineModel('2099-12', 'pv', () => {
      builds++;
      return data;
    });
    expect(peekSharedModel('2099-12', 'pv')).toBe(m);
    expect(builds).toBe(1);
  });
});
