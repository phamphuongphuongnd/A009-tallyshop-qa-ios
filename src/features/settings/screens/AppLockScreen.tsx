import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { t } from '@/i18n';
import { LOCK_AFTER_OPTIONS, lockAfterLabel, lockSwitchLabel, validateNewPin } from '@/lock';
import { useAppLockSettings } from '@/lock/settings';
import { useTheme } from '@/theme';
import { Button, ListGroup, ListRow, Overline, Sheet, Switch, TextField, Txt, haptics } from '@/ui';

import { Page } from './Page';

type PinAsk = 'set' | 'off' | null;

/**
 * S-24 App lock (mockup "S-24 · App lock"): "Require Face ID / fingerprint to open" (off by default), "Lock after"
 * Immediately / 1 min / 5 min. A phone without biometrics sets a 4–6 digit app PIN first; turning the lock off there asks
 * for the PIN (A008 B-145).
 */
export default function AppLockScreen() {
  const lock = useAppLockSettings();
  const [ask, setAsk] = useState<PinAsk>(null);

  const onSwitch = async (on: boolean) => {
    if (on) {
      if (lock.enable() === 'needs_pin') setAsk('set');
      return;
    }
    if ((await lock.disable()) === 'needs_pin') setAsk('off');
  };

  return (
    <Page id="S-24" title={t('system:s24.title')}>
      <ListGroup>
        <ListRow
          title={lockSwitchLabel(lock.capability)}
          value={
            <Switch
              value={lock.appLock}
              disabled={!lock.capability}
              onValueChange={(on) => void onSwitch(on)}
              accessibilityLabel={lockSwitchLabel(lock.capability)}
            />
          }
        />
      </ListGroup>

      <Overline>{t('system:s24.lockAfterTitle')}</Overline>
      <ListGroup>
        {LOCK_AFTER_OPTIONS.map((v) => (
          <ListRow key={v} title={lockAfterLabel(v)} leading={<Radio on={lock.lockAfter === v} />} selected={false} onPress={() => lock.setLockAfter(v)} accessibilityLabel={lockAfterLabel(v)} />
        ))}
      </ListGroup>

      <Txt variant="caption" color="inkMuted">
        {t('system:s24.note')}
      </Txt>

      <PinSheet
        ask={ask}
        onClose={() => setAsk(null)}
        onSet={async (pin, again) => {
          const err = await lock.setPin(pin, again, true);
          if (err) return t(`system:s24.pinErrors.${err}`);
          setAsk(null);
          return null;
        }}
        onOff={async (pin) => {
          const r = await lock.disable(pin);
          if (r === 'wrong_pin') return t('system:s24.pinErrors.wrong');
          setAsk(null);
          return null;
        }}
      />
    </Page>
  );
}

function Radio({ on }: { on: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.radio, { borderColor: on ? colors.primary : colors.borderStrong }]} accessibilityState={{ checked: on }}>
      {on ? <View style={[styles.dot, { backgroundColor: colors.primary }]} /> : null}
    </View>
  );
}

/** Set the app PIN (4–6 digits, twice) or type it to turn the lock off. Starts empty each time (A008 B-72). */
function PinSheet({
  ask,
  onClose,
  onSet,
  onOff,
}: {
  ask: PinAsk;
  onClose: () => void;
  onSet: (pin: string, again: string) => Promise<string | null>;
  onOff: (pin: string) => Promise<string | null>;
}) {
  const [pin, setPin] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [shownFor, setShownFor] = useState<PinAsk>(null);
  if (ask !== shownFor) {
    setShownFor(ask);
    setPin('');
    setAgain('');
    setError(null);
  }
  const submit = async () => {
    if (busy) return;
    if (ask === 'set') {
      const local = validateNewPin(pin, again);
      if (local) {
        haptics.error();
        setError(t(`system:s24.pinErrors.${local}`));
        return;
      }
    }
    setBusy(true);
    const err = ask === 'set' ? await onSet(pin, again) : await onOff(pin);
    setBusy(false);
    if (err) {
      haptics.error();
      setError(err);
    }
  };
  const digits = (v: string) => v.replace(/\D/g, '').slice(0, 6);
  const field = { keyboardType: 'number-pad', secureTextEntry: true, maxLength: 6, autoComplete: 'off', textContentType: 'oneTimeCode' } as const;
  return (
    <Sheet
      visible={!!ask}
      onClose={onClose}
      dirty={pin.length > 0 || again.length > 0}
      title={ask === 'set' ? t('system:s24.setPinTitle') : t('system:s24.enterPin')}
      footer={<Button block label={ask === 'set' ? t('common:actions.save') : t('system:s24.turnOff')} loading={busy} disabled={busy || pin.length < 4} onPress={() => void submit()} />}
    >
      <TextField
        {...field}
        label={t('system:s24.pin')}
        value={pin}
        onChangeText={(v) => {
          setPin(digits(v));
          setError(null);
        }}
        error={ask === 'set' ? null : error}
        onSubmitEditing={ask === 'set' ? undefined : () => void submit()}
      />
      {ask === 'set' ? (
        <TextField
          {...field}
          label={t('system:s24.pinAgain')}
          value={again}
          onChangeText={(v) => {
            setAgain(digits(v));
            setError(null);
          }}
          error={error}
          onSubmitEditing={() => void submit()}
        />
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5 },
});
