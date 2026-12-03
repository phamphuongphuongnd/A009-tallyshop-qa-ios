import { size } from '@/theme/tokens';

import { FAB_MARGIN, snackOffsetAboveFab } from '../snackOffset';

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
