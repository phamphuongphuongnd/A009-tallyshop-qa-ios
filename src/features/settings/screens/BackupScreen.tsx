import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  BackupError,
  MIN_PASSWORD_LENGTH,
  getBackupActions,
  backupErrorText,
  backupReminderText,
  backupStepText,
  formatBytes,
  formatDay,
  restoreConfirmText,
  useBackupReminder,
  useBackupStatus,
  validateBackupPassword,
  type BackupStep,
  type MadeBackup,
  type OpenedBackup,
} from '@/backup';
import { registerBackupTask } from '@/backup/backgroundTask';
import { nowMs, trace } from '@/backup/trace';
import { t } from '@/i18n';
import { useTheme } from '@/theme';
import { Button, Card, ConfirmDialog, ErrorCard, ListGroup, ListRow, ReminderCard, Sheet, Switch, TextField, Txt, haptics, showSnackbar, IconShieldCheck } from '@/ui';

import { Page } from './Page';

type Pending = { kind: 'backup' } | { kind: 'auto' };
type PasswordAsk = { mode: 'set'; then: Pending } | { mode: 'enter'; file: Uint8Array };

/**
 * S-23 Backup & restore (product.md S-23, mockup "S-23 · Backup & restore"). One encrypted file of all data + listing
 * photos; the password is set once (typed twice) and kept on this phone so weekly backups run on their own.
 * A008 lessons: share sheet can't tell saved from cancelled → ask (B-68); password sheet starts empty every time and
 * passes values explicitly, never through a stale closure (B-67, B-72); no auto-capitalise on passwords.
 */
export default function BackupScreen() {
  const status = useBackupStatus();
  const reminder = useBackupReminder();
  const { colors } = useTheme();
  const [step, setStep] = useState<BackupStep | 'writing' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ask, setAsk] = useState<PasswordAsk | null>(null);
  const [shared, setShared] = useState<MadeBackup | null>(null);
  const [opened, setOpened] = useState<OpenedBackup | null>(null);
  /** Rows written so far while restoring (0…1), null otherwise. */
  const [restorePct, setRestorePct] = useState<number | null>(null);
  const busy = step != null;
  /** B-17 trace: when "Open backup" was tapped → logged once the "Replace all data?" dialog has rendered. */
  const openTapAt = useRef<number | null>(null);
  useEffect(() => {
    if (opened && openTapAt.current != null) {
      trace('screen.openToDialog', { ms: nowMs() - openTapAt.current });
      openTapAt.current = null;
    }
  }, [opened]);

  const fail = (e: unknown) => {
    haptics.error();
    setError(backupErrorText(e));
  };

  const backUp = async () => {
    setError(null);
    setStep('packing');
    try {
      const r = await getBackupActions().backUpNow((s) => setStep(s));
      if (r.where === 'folder') showSnackbar({ message: t('system:s23.done') });
      else if (r.where === 'shared') setShared(r.made);
      else setError(t('system:s23.errors.noShare'));
    } catch (e) {
      fail(e);
    } finally {
      setStep(null);
    }
  };

  const turnOnAuto = async () => {
    setError(null);
    setStep('writing');
    try {
      const r = await getBackupActions().setAutomatic('weekly');
      if (r === 'failed') setError(t('system:s23.autoFailed'));
      if (r === 'done') {
        void registerBackupTask();
        showSnackbar({ message: t('system:s23.done') });
      }
    } catch (e) {
      fail(e);
    } finally {
      setStep(null);
    }
  };

  const run = (p: Pending) => (p.kind === 'backup' ? backUp() : turnOnAuto());

  const onBackUpNow = () => (status.hasPassword ? void backUp() : setAsk({ mode: 'set', then: { kind: 'backup' } }));

  const onAuto = (on: boolean) => {
    if (!on) {
      void getBackupActions().setAutomatic('off');
      return;
    }
    if (status.hasPassword) void turnOnAuto();
    else setAsk({ mode: 'set', then: { kind: 'auto' } });
  };

  const onChangeFolder = async () => {
    setError(null);
    if (await getBackupActions().changeFolder()) showSnackbar({ message: t('system:s23.folderChanged') });
  };

  const onRestore = async () => {
    setError(null);
    try {
      const pickAt = nowMs();
      const file = await getBackupActions().pickRestoreFile();
      if (file) trace('screen.pickFile', { ms: nowMs() - pickAt, fileKB: file.length / 1024 });
      if (file) setAsk({ mode: 'enter', file });
    } catch (e) {
      fail(e);
    }
  };

  /** Password sheet submit: values come in as arguments (B-67). Returns an error to show under the field, or null. */
  const submitPassword = async (password: string, again: string): Promise<string | null> => {
    if (!ask) return null;
    if (ask.mode === 'set') {
      const err = validateBackupPassword(password, again);
      if (err) return err === 'short' ? t('system:s23.errors.passwordShort', { min: MIN_PASSWORD_LENGTH }) : t('system:s23.errors.passwordMismatch');
      const then = ask.then;
      setAsk(null);
      setStep('deriving');
      try {
        await getBackupActions().setPassword(password);
      } catch (e) {
        setStep(null);
        fail(e);
        return null;
      }
      await run(then);
      return null;
    }
    const file = ask.file;
    openTapAt.current = nowMs();
    setStep('unlocking');
    try {
      const o = await getBackupActions().open(file, password, (s) => setStep(s));
      setAsk(null);
      setOpened(o);
      return null;
    } catch (e) {
      haptics.error();
      if (e instanceof BackupError && (e.code === 'wrong_password' || e.code === 'not_backup')) return backupErrorText(e);
      setAsk(null);
      fail(e);
      return null;
    } finally {
      setStep(null);
    }
  };

  const replace = async () => {
    if (!opened) return;
    const o = opened;
    setOpened(null);
    setStep('restoring');
    const startedAt = nowMs();
    try {
      await getBackupActions().restore(
        o,
        (s) => setStep(s),
        (f) => setRestorePct(f),
      );
      trace('screen.replaceToDone', { ms: nowMs() - startedAt });
      showSnackbar({ message: t('system:s23.restored') });
    } catch (e) {
      fail(e);
    } finally {
      setStep(null);
      setRestorePct(null);
    }
  };

  const last = status.last;
  return (
    <Page id="S-23" title={t('system:s23.title')}>
      <Card>
        <View style={styles.statusRow}>
          <View style={[styles.tile, { backgroundColor: colors.surface2 }]}>
            <IconShieldCheck color={colors.primary} size={22} strokeWidth={2} />
          </View>
          <View style={styles.grow}>
            <Txt variant="headline">{last ? t('system:s23.lastBackup', { date: formatDay(last.at) }) : t('system:s23.noBackup')}</Txt>
            {last ? (
              <Txt variant="caption" color="inkMuted">
                {[last.bytes != null ? formatBytes(last.bytes) : null, t('system:s23.encrypted')].filter(Boolean).join(' · ')}
              </Txt>
            ) : null}
          </View>
        </View>
      </Card>

      {reminder.show ? (
        <ReminderCard text={backupReminderText(reminder.days)} action={t('system:s23.backUpNow')} onAction={onBackUpNow} onDismiss={reminder.later} />
      ) : null}
      {status.autoFailedAt && status.autoBackup === 'weekly' ? (
        <ReminderCard text={t('system:s23.autoFailed')} action={t('system:s23.chooseFolder')} onAction={() => void onChangeFolder()} />
      ) : null}
      {error ? <ErrorCard message={error} /> : null}

      <Button block label={busy ? stepText(step, restorePct) : t('system:s23.backUpNow')} loading={busy} disabled={busy} onPress={onBackUpNow} />

      <ListGroup>
        <ListRow
          title={t('system:s23.automatic')}
          subtitle={status.autoBackup === 'weekly' && status.folderLabel ? t('system:s23.autoWeeklyTo', { folder: status.folderLabel }) : t('system:s23.autoOff')}
          value={<Switch value={status.autoBackup === 'weekly'} onValueChange={onAuto} disabled={busy} accessibilityLabel={t('system:s23.automatic')} />}
        />
        {status.folderLabel ? (
          <ListRow title={t('system:s23.folderTitle')} value={status.folderLabel} chevron onPress={() => void onChangeFolder()} accessibilityHint={t('system:s23.changeFolder')} />
        ) : null}
      </ListGroup>

      <Button variant="secondary" block label={t('system:s23.restoreButton')} disabled={busy} onPress={() => void onRestore()} />
      <Txt variant="caption" color="inkMuted">
        {t('system:s23.restoreHelp')}
      </Txt>

      <PasswordSheet ask={ask} busy={busy} stepLabel={busy ? stepText(step) : null} onClose={() => setAsk(null)} onSubmit={submitPassword} />

      <ConfirmDialog
        visible={!!shared}
        title={t('system:s23.sharedTitle')}
        body={t('system:s23.sharedBody')}
        cancelLabel={t('system:s23.sharedNo')}
        confirmLabel={t('system:s23.sharedYes')}
        destructive={false}
        onCancel={() => setShared(null)}
        onConfirm={() => {
          const made = shared;
          setShared(null);
          if (made) void getBackupActions().confirmShared(made).then(() => showSnackbar({ message: t('system:s23.done') }));
        }}
      />

      <ConfirmDialog
        visible={!!opened}
        title={t('system:s23.restore.title')}
        body={opened ? `${t('system:s23.restore.body')} ${restoreConfirmText(opened)}.` : undefined}
        confirmLabel={t('system:s23.restore.replace')}
        onCancel={() => setOpened(null)}
        onConfirm={() => void replace()}
      />
    </Page>
  );
}

function stepText(step: BackupStep | 'writing' | null, restorePct: number | null = null): string {
  if (step === 'writing') return t('system:s23.steps.writing');
  if (step === 'restoring' && restorePct != null) return t('system:s23.steps.restoringPct', { pct: Math.round(restorePct * 100) });
  return step ? backupStepText(step) : '';
}

/**
 * First backup: password typed twice (≥ 8, warning "If you forget it…"). Restore: the file's password; a wrong one stays
 * in the sheet with "Wrong password or not a Tallyshop backup.". Starts empty every time it opens.
 */
function PasswordSheet({
  ask,
  busy,
  stepLabel,
  onClose,
  onSubmit,
}: {
  ask: PasswordAsk | null;
  busy: boolean;
  stepLabel: string | null;
  onClose: () => void;
  onSubmit: (password: string, again: string) => Promise<string | null>;
}) {
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [shownFor, setShownFor] = useState<PasswordAsk | null>(null);
  if (ask !== shownFor) {
    setShownFor(ask);
    setPassword('');
    setAgain('');
    setError(null);
  }
  const setMode = ask?.mode === 'set';
  const submit = async () => {
    if (busy) return;
    setError(null);
    const err = await onSubmit(password, again);
    if (err) {
      haptics.error();
      setError(err);
    }
  };
  const field = { secureTextEntry: true, autoCapitalize: 'none', autoCorrect: false, autoComplete: 'off', textContentType: 'password' } as const;

  return (
    <Sheet
      visible={!!ask}
      onClose={onClose}
      dirty={password.length > 0 || again.length > 0}
      keyboardDone={false}
      title={setMode ? t('system:s23.setPasswordTitle') : t('system:s23.enterPassword')}
      footer={<Button block label={stepLabel ?? (setMode ? t('system:s23.setPassword') : t('system:s23.openBackup'))} loading={busy} disabled={busy || !password} onPress={() => void submit()} />}
    >
      <TextField
        {...field}
        label={t('system:s23.password')}
        value={password}
        onChangeText={(v) => {
          setPassword(v);
          setError(null);
        }}
        help={setMode ? t('system:s23.passwordHint', { min: MIN_PASSWORD_LENGTH }) : undefined}
        error={setMode ? null : error}
        returnKeyType={setMode ? 'next' : 'done'}
        onSubmitEditing={setMode ? undefined : () => void submit()}
      />
      {setMode ? (
        <TextField
          {...field}
          label={t('system:s23.passwordAgain')}
          value={again}
          onChangeText={(v) => {
            setAgain(v);
            setError(null);
          }}
          error={error}
          returnKeyType="done"
          onSubmitEditing={() => void submit()}
        />
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  tile: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  grow: { flex: 1, minWidth: 0 },
});
