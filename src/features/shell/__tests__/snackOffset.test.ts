import { size } from '@/theme/tokens';

import { fabClearInset } from '../FabClear';
import { FAB_MARGIN, SNACK_GAP, snackOffsetAboveFab } from '../snackOffset';

describe('snackbar above the FAB (B-05)', () => {
  it('clears tab bar + FAB margin + FAB with a gap: 144 with the design sizes', () => {
    const offset = snackOffsetAboveFab(size.tabbarH, size.fab);
    expect(offset).toBe(144);
    const fabTop = size.tabbarH + FAB_MARGIN + size.fab; // FAB top edge above the bottom safe area
    expect(offset).toBeGreaterThan(fabTop);
    // The old offset (FAB_SPACE − 16 = 80) sat inside the FAB (78…136).
    expect(80).toBeLessThan(fabTop);
  });

  it('follows the sizes it is given (tablet / other tab bar)', () => {
    expect(snackOffsetAboveFab(70, 64)).toBe(70 + 16 + 64 + 8);
  });
});

describe('fabClearInset (B-101)', () => {
  it('empty-state buttons (max 280, centred) end left of the FAB column with the design sizes', () => {
    const fab = 58;
    const inset = fabClearInset(fab);
    expect(inset).toBe(54);
    // iPhone SE (375), small Android (360), 320: the button's right edge vs the FAB's left edge minus the gap.
    for (const w of [320, 360, 375, 414]) {
      const right = Math.min(w / 2 + 140, w - 16 - 12 - inset);
      expect(right).toBeLessThanOrEqual(w - FAB_MARGIN - fab - SNACK_GAP);
    }
  });
});
