/**
 * S-24 / lock screen wording (pure, unit-tested). The switch names what the phone really asks for (A008 B-103: never
 * "Face ID" when the prompt will ask for a fingerprint).
 */
import { Platform } from 'react-native';

import { t } from '@/i18n';

import type { AuthCapability, LockAfter } from './lock';

export type LockPlatform = 'ios' | 'android';
const here = (): LockPlatform => (Platform.OS === 'ios' ? 'ios' : 'android');

/**
 * S-24 switch, named by platform and the biometric the phone really has (B-16): iOS "Face ID" / "Touch ID"; Android
 * "fingerprint" / "face unlock" (never Apple's names). "Require app PIN to open" without biometrics. Before the phone
 * has answered (cap null): the platform's neutral wording.
 */
export function lockSwitchLabel(cap: AuthCapability | null, platform: LockPlatform = here()): string {
  if (cap && !cap.biometric) return t('system:s24.switchPin');
  const kind = cap?.biometric;
  if (platform === 'ios') return t(`system:s24.switchBy.ios.${kind === 'face' || kind === 'fingerprint' ? kind : 'other'}`);
  return t(`system:s24.switchBy.android.${kind && kind !== 'biometric' ? kind : 'other'}`);
}

/** "Immediately" · "1 min" · "5 min". */
export function lockAfterLabel(v: LockAfter): string {
  return t(`system:s24.lockAfter.${v}`);
}

/** S-22 row "App lock": "Off" · "On · 1 min". */
export function lockRowSubtitle(s: { appLock: boolean; lockAfter: LockAfter }): string {
  return s.appLock ? t('system:s22.rows.lockOn', { after: lockAfterLabel(s.lockAfter) }) : t('system:s22.rows.off');
}

/** Lock screen line under "Tallyshop is locked": iOS "Use Face ID / Touch ID …", Android "… your fingerprint …" / PIN. */
export function unlockHint(cap: AuthCapability | null, platform: LockPlatform = here()): string {
  if (!cap?.biometric) return t('system:lock.hint.pin');
  if (cap.biometric === 'face' && platform === 'android') return t('system:lock.hint.faceAndroid');
  if (cap.biometric === 'fingerprint' && platform === 'ios') return t('system:lock.hint.fingerprintIos');
  return t(`system:lock.hint.${cap.biometric}`);
}
