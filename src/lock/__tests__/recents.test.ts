import { privacyCoverVisible } from '../lock';
import { applyRecentsHiding, type RecentsPort } from '../recents';

describe('B-03 app switcher while App lock is on', () => {
  it('Android: the Recents thumbnail follows the App lock setting', async () => {
    const calls: boolean[] = [];
    const port: RecentsPort = { setHideInRecents: async (hide) => void calls.push(hide) };
    expect(await applyRecentsHiding(port, true)).toBe(true);
    expect(await applyRecentsHiding(port, false)).toBe(true);
    expect(calls).toEqual([true, false]);
  });

  it('no module (iOS / old build) or a native failure: nothing thrown, the cover stays the fallback', async () => {
    expect(await applyRecentsHiding(null, true)).toBe(false);
    const failing: RecentsPort = { setHideInRecents: () => Promise.reject(new Error('no activity')) };
    expect(await applyRecentsHiding(failing, true)).toBe(false);
  });

  it('iOS cover: shown while inactive / background with the lock on only', () => {
    expect(privacyCoverVisible(true, 'inactive')).toBe(true);
    expect(privacyCoverVisible(true, 'background')).toBe(true);
    expect(privacyCoverVisible(true, 'active')).toBe(false);
    expect(privacyCoverVisible(false, 'inactive')).toBe(false);
  });
});
