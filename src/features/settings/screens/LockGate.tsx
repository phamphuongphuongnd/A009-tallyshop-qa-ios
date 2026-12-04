import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Modal, StyleSheet, View } from 'react-native';

import { useAppGate } from '@/features/onboarding';
import { t } from '@/i18n';
import { AUTO_UNLOCK_DELAY_MS } from '@/lock/autoUnlock';
import { settleModals, IOS_MODAL_SETTLE_MS } from '@/lock/settle';
import { lockTrace } from '@/lock/trace';
import { isLockVisible, lockShieldA11y, useAppLockGate, useAuthCapability, useLockScreen, usePrivacyCover, type AuthCapability, type PinOutcome } from '@/lock';
import { useTheme } from '@/theme';
import { AppMark, Button, LockScreen, Sheet, TextField, haptics, type UnlockMethod } from '@/ui';
import { IS_IOS } from '@/ui/platform';

/**
 * Root layout plug-in (app/_layout.tsx): the app's screens inside a shield + the S-24 lock screen over everything while
 * locked (a Modal, so it also covers any open sheet), and a plain logo cover while the app is not in front with App lock
 * on (app switcher). The shield hides the screens from screen readers while either is up (A008 B-70).
 */
export function LockGate({ children }: { children: ReactNode }) {
  const gate = useAppGate();
  const { locked } = useAppLockGate();
  const cover = usePrivacyCover();
  const showLock = isLockVisible(gate !== 'onboarding', locked);
  // B-43: while locked the app tree is also made invisible and untouchable, not only covered by the Modal below — a native
  // sheet route (Shops, Add…) lives in the same window as the screens, and on the A13 it stayed visible and usable over
  // a lock that had just come up. An opaque cover in the same window sits under the Modal as a second layer.
  return (
    <>
      <View testID="lock-shield" style={[styles.flex, showLock && styles.hidden]} pointerEvents={showLock ? 'none' : 'auto'} {...lockShieldA11y(showLock || cover)}>
        {children}
      </View>
      {cover || showLock ? <PrivacyCover /> : null}
      <Modal
        visible={showLock}
        animationType="none"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => {}}
        onShow={() => lockTrace('lock screen shown')}
      >
        {showLock ? <LockedScreen /> : null}
      </Modal>
    </>
  );
}

/** What the app switcher shows while App lock is on: the logo on the background colour, no numbers. */
function PrivacyCover() {
  const { colors } = useTheme();
  return (
    <View testID="lock-cover" style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: colors.bg }]} importantForAccessibility="no-hide-descendants">
      <AppMark size={96} radius={24} tile={colors.shopMoss} ink={colors.cream} />
    </View>
  );
}

/** Lock screen UI of 1D, worded by what the phone really asks for (A008 B-103: never "Face ID" for a fingerprint prompt). */
function screenMethod(cap: AuthCapability | null): UnlockMethod {
  if (!cap?.biometric) return 'pin';
  return cap.biometric === 'face' ? 'face' : 'fingerprint';
}

function LockedScreen() {
  const cap = useAuthCapability();
  const lock = useLockScreen();
  const [busy, setBusy] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const busyRef = useRef(false);
  const [appActive, setAppActive] = useState(AppState.currentState !== 'background');

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      setAppActive(s !== 'background');
      // A prompt the system dropped when the app left the front never answers: the next one must not wait for it.
      if (s === 'background') {
        busyRef.current = false;
        setBusy(false);
      }
    });
    return () => sub.remove();
  }, []);

  const unlock = async (auto = false) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const r = await lock.unlock();
      // By itself the prompt never opens the PIN pad: that waits for the button.
      if (r === 'use_pin') {
        if (!auto) setPinOpen(true);
      } else if (r === 'lockout' || r === 'failed') haptics.error();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  // B-44: the biometric prompt comes up by itself when the lock screen appears and each time the app returns to the front
  // while still locked; Unlock is for trying again after a cancel or a wrong scan.
  const due = lock.autoUnlockDue(cap, { appActive, pinOpen });
  const latestUnlock = useRef(unlock);
  useEffect(() => {
    latestUnlock.current = unlock;
  });
  useEffect(() => {
    if (!due) return;
    const id = setTimeout(() => void latestUnlock.current(true), IS_IOS ? Math.max(AUTO_UNLOCK_DELAY_MS, IOS_MODAL_SETTLE_MS) : AUTO_UNLOCK_DELAY_MS);
    return () => clearTimeout(id);
  }, [due]);

  // B-110: a right PIN first closes the PIN sheet, and only after it has left does the lock screen (also a modal) go.
  // Both leaving in one moment left iOS on an empty presented screen — blank, nothing in the accessibility tree.
  const submitPin = (pin: string) =>
    lock.submitPin(pin, async () => {
      setPinOpen(false);
      await settleModals(IS_IOS);
    });

  return (
    <>
      <LockScreen method={screenMethod(cap)} onUnlock={() => void unlock()} busy={busy} />
      <PinUnlockSheet visible={pinOpen} onClose={() => setPinOpen(false)} blockedUntil={lock.pinBlockedUntil} submit={submitPin} />
    </>
  );
}

function PinUnlockSheet({
  visible,
  onClose,
  blockedUntil,
  submit,
}: {
  visible: boolean;
  onClose: () => void;
  blockedUntil: number;
  submit: (pin: string) => Promise<PinOutcome>;
}) {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const waitS = Math.max(0, Math.ceil((blockedUntil - now) / 1000));
  useEffect(() => {
    if (!visible || blockedUntil <= Date.now()) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [visible, blockedUntil]);

  /** One check at a time (keyboard Done + button): each wrong PIN counts once (B-07). */
  const go = async () => {
    if (busy || pin.length < 4 || waitS > 0) return;
    setBusy(true);
    const r = await submit(pin);
    setBusy(false);
    if (r === 'busy') return;
    setPin('');
    setNow(Date.now());
    if (r === 'success') {
      setError(null);
      onClose();
      return;
    }
    haptics.error();
    setError(r === 'wrong' ? t('system:lock.pinWrong') : null);
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t('system:lock.title')}
      footer={<Button block label={t('system:lock.unlock')} loading={busy} disabled={busy || pin.length < 4 || waitS > 0} onPress={() => void go()} />}
    >
      <TextField
        label={t('system:s24.pin')}
        value={pin}
        onChangeText={(v) => {
          setPin(v.replace(/\D/g, '').slice(0, 6));
          setError(null);
        }}
        keyboardType="number-pad"
        secureTextEntry
        maxLength={6}
        autoFocus
        autoComplete="off"
        error={waitS > 0 ? t('system:lock.pinBlocked', { seconds: waitS }) : error}
        onSubmitEditing={() => void go()}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hidden: { opacity: 0 },
  center: { alignItems: 'center', justifyContent: 'center' },
});
