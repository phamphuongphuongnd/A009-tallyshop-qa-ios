import { REMINDERS_AFTER_HERO_SCALE, remindersAfterHero } from '../overview';

describe('B-109: S-04 at very large text', () => {
  it('reminders stay on top up to large text, go below the hero + tiles from the AX sizes', () => {
    expect(remindersAfterHero(1)).toBe(false);
    expect(remindersAfterHero(1.35)).toBe(false); // iOS xxxLarge / Android 130 %
    expect(remindersAfterHero(REMINDERS_AFTER_HERO_SCALE)).toBe(true);
    expect(remindersAfterHero(2.35)).toBe(true); // AX3
  });
});
