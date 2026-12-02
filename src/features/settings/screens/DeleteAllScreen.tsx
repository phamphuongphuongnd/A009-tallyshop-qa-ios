import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { t } from '@/i18n';
import { routes } from '@/routes';
import { router } from '@/services/router';
import { useTheme } from '@/theme';
import { Button, ErrorCard, TextField, Txt, haptics, IconTrash } from '@/ui';

import { isDeleteConfirmed, settingsActions } from '../index';
import { Page } from './Page';

/**
 * S-27 Delete all data: type DELETE → every row, photo, setting, reminder and the lock go → S-01 (the root gate sees
 * `onboarded` cleared; dismissTo so Back can't return to an empty app).
 */
export default function DeleteAllScreen() {
  const { colors } = useTheme();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const ok = isDeleteConfirmed(typed);

  const run = async () => {
    if (!ok || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await settingsActions.deleteAll(typed);
      router.dismissAll();
      router.replace(routes.onboarding());
    } catch {
      haptics.error();
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <Page id="S-27" title={t('system:s27.title')}>
      <View style={styles.center}>
        <View style={[styles.disc, { backgroundColor: colors.lossSoft }]} importantForAccessibility="no-hide-descendants">
          <IconTrash color={colors.loss} size={44} strokeWidth={1.8} />
        </View>
        <Txt variant="headline" align="center" accessibilityRole="header">
          {t('system:s27.heading')}
        </Txt>
        <Txt variant="body" color="inkMuted" align="center">
          {t('system:s27.body')}
        </Txt>
      </View>
      {failed ? <ErrorCard message={t('system:s23.errors.failed')} /> : null}
      <TextField
        label={t('system:s27.typeLabel')}
        value={typed}
        onChangeText={setTyped}
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        returnKeyType="done"
        onSubmitEditing={() => void run()}
      />
      <Button variant="destructive" block label={t('system:s27.button')} disabled={!ok} loading={busy} onPress={() => void run()} />
      <Button variant="text" block label={t('common:actions.cancel')} disabled={busy} onPress={() => router.back()} />
    </Page>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', gap: 10, paddingTop: 12, paddingBottom: 8 },
  disc: { width: 112, height: 112, borderRadius: 56, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
});
