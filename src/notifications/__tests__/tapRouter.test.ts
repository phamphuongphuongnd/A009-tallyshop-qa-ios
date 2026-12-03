/**
 * B-34: every tap on a reminder opens its screen — cold start, background, app open on another screen — once, and only
 * when the app can show it (unlocked, past onboarding). Opening the app without a tap (icon, Android's group header)
 * never moves it.
 */
import { REMINDER_IDS } from '../reminders';
import { startTapRouting, tapTarget, type TapResponse } from '../tapRouter';

const BACKUP = '/settings/backup';
const ADS = '/ads/new';

function fakePhone(opts: { last?: TapResponse | null } = {}) {
  let last = opts.last ?? null;
  const responseCbs = new Set<(r: TapResponse) => void>();
  const activeCbs = new Set<() => void>();
  return {
    /** The system delivers a tap: the module stores it as the last response and tells the listener. */
    tap(r: TapResponse, listener = true) {
      last = r;
      if (listener) responseCbs.forEach((cb) => cb(r));
    },
    front: () => activeCbs.forEach((cb) => cb()),
    source: {
      lastResponse: () => last,
      onResponse(cb: (r: TapResponse) => void) {
        responseCbs.add(cb);
        return () => responseCbs.delete(cb);
      },
      onActive(cb: () => void) {
        activeCbs.add(cb);
        return () => activeCbs.delete(cb);
      },
    },
  };
}

const backupTap = (date = 1000, url: unknown = BACKUP): TapResponse => ({ id: REMINDER_IDS.backup, date, url, action: 'default' });
const adsTap = (date = 1000): TapResponse => ({ id: REMINDER_IDS.weeklyAds, date, url: ADS, action: 'default' });

/** Runs the deferred navigation. */
async function settle(ms = 10) {
  await jest.advanceTimersByTimeAsync(ms);
}

describe('notification taps → screen (B-34)', () => {
  let ready: boolean;
  let went: string[];
  const deps = () => ({ ready: () => ready, navigate: (to: string) => went.push(to) });

  beforeEach(() => {
    jest.useFakeTimers();
    ready = true;
    went = [];
  });
  afterEach(() => jest.useRealTimers());

  it('which screen: the data url when it is ours, else the reminder the id names, else none', () => {
    expect(tapTarget(backupTap())).toBe(BACKUP);
    expect(tapTarget(adsTap())).toBe(ADS);
    expect(tapTarget({ id: REMINDER_IDS.backup, date: 1 })).toBe(BACKUP);
    expect(tapTarget({ id: REMINDER_IDS.weeklyAds, date: 1, url: 42 })).toBe(ADS);
    expect(tapTarget({ id: 'someone-else', date: 1, url: '/settings/delete-all' })).toBeNull();
  });

  it('cold start from a tap: S-23 once, even though both the last response and the listener carry it', async () => {
    const phone = fakePhone({ last: backupTap() });
    const r = startTapRouting(phone.source, deps());
    phone.tap(backupTap());
    phone.front();
    await settle();
    expect(went).toEqual([BACKUP]);
    r.stop();
  });

  it('app open on Settings (listener only): S-23; the weekly reminder: S-16', async () => {
    const phone = fakePhone();
    const r = startTapRouting(phone.source, deps());
    await settle();
    phone.tap(backupTap(2000));
    await settle(1);
    expect(went).toEqual([BACKUP]);
    phone.tap(adsTap(3000));
    await settle(1);
    expect(went).toEqual([BACKUP, ADS]);
    r.stop();
  });

  it('a tap the listener missed is read when the app comes to the front', async () => {
    const phone = fakePhone();
    const r = startTapRouting(phone.source, deps());
    await settle();
    phone.tap(backupTap(2000), false);
    phone.front();
    await settle();
    expect(went).toEqual([BACKUP]);
    r.stop();
  });

  it("next week's backup reminder (same id, new time) opens S-23 again; the same tap read twice does not", async () => {
    const phone = fakePhone();
    const r = startTapRouting(phone.source, deps());
    await settle();
    phone.tap(backupTap(2000));
    phone.front();
    await settle();
    phone.tap(backupTap(2000 + 7 * 86400000));
    phone.front();
    await settle();
    expect(went).toEqual([BACKUP, BACKUP]);
    r.stop();
  });

  it('App lock on: nothing moves until the seller unlocks, then S-23', async () => {
    ready = false;
    const phone = fakePhone({ last: backupTap() });
    const r = startTapRouting(phone.source, deps());
    await settle();
    expect(went).toEqual([]);
    expect(r.pending()).toBe(BACKUP);
    ready = true;
    r.flush();
    expect(went).toEqual([BACKUP]);
    r.flush();
    expect(went).toEqual([BACKUP]);
    r.stop();
  });

  it('opening the app without a tap (icon, Android group header) never moves it', async () => {
    const phone = fakePhone();
    const r = startTapRouting(phone.source, deps());
    await settle();
    phone.front();
    await settle();
    expect(went).toEqual([]);
    expect(r.pending()).toBeNull();
    r.stop();
  });

  it('a tap already handled is not replayed when the app is opened again later', async () => {
    const phone = fakePhone();
    const r = startTapRouting(phone.source, deps());
    await settle();
    phone.tap(backupTap(2000));
    phone.front();
    await settle();
    phone.front();
    await settle();
    expect(went).toEqual([BACKUP]);
    r.stop();
  });

  it("other apps' / unknown notifications: nothing moves", async () => {
    const phone = fakePhone({ last: { id: 'x', date: 1, url: '/settings/delete-all' } });
    const r = startTapRouting(phone.source, deps());
    phone.front();
    await settle();
    expect(went).toEqual([]);
    r.stop();
  });

  it('after stop nothing fires', async () => {
    const phone = fakePhone();
    const r = startTapRouting(phone.source, deps());
    r.stop();
    phone.tap(backupTap());
    await settle();
    expect(went).toEqual([]);
  });
});
