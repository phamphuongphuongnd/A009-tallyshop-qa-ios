/**
 * iOS presents one modal at a time: a view controller shown while another is still being dismissed is dropped, or the
 * dismissal is, and the window is left on an empty presented screen (B-110: blank screen after the PIN unlock; B-111:
 * no "Did you save the backup?" after the iPad share popover). Where one modal closes and another opens (or the lock
 * screen closes over a sheet), wait this long in between. Android has no such rule (and was verified without a wait).
 */
export const IOS_MODAL_SETTLE_MS = 450;

/** Resolves after `ms` on iOS, at once elsewhere. */
export function settleModals(isIos: boolean, ms: number = IOS_MODAL_SETTLE_MS): Promise<void> {
  return isIos ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve();
}
