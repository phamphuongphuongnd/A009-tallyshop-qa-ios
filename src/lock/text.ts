/**
 * S-24 / lock screen wording (pure, unit-tested). The switch names what the phone really asks for (A008 B-103: never
 * "Face ID" when the prompt will ask for a fingerprint).
 */
import { t } from '@/i18n';

import type { AuthCapability, LockAfter } from './lock';

/** S-24 switch: "Require Face ID / fingerprint to open" (mockup); "Require app PIN to open" without biometrics. */
export function lockSwitchLabel(cap: AuthCapability | null): string {
  if (cap && !cap.biometric) return t('system:s24.switchPin');
  return t('system:s24.switch');
}

/** "Immediately" · "1 min" · "5 min". */
export function lockAfterLabel(v: LockAfter): string {
  return t(`system:s24.lockAfter.${v}`);
}

/** S-22 row "App lock": "Off" · "On · 1 min". */
export function lockRowSubtitle(s: { appLock: boolean; lockAfter: LockAfter }): string {
  return s.appLock ? t('system:s22.rows.lockOn', { after: lockAfterLabel(s.lockAfter) }) : t('system:s22.rows.off');
}

/** Lock screen line under "Tallyshop is locked": "Use Face ID to see your numbers." / "… your fingerprint …" / PIN. */
export function unlockHint(cap: AuthCapability | null): string {
  if (!cap?.biometric) return t('system:lock.hint.pin');
  return t(`system:lock.hint.${cap.biometric}`);
}
