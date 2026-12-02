import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { t } from '@/i18n';
import { font, useTheme } from '@/theme';

import { Button } from './Button';
import { AppMark, IconFaceId, IconFingerprint } from './icons';
import { Txt } from './Txt';

/** What unlocks the app on this device (2E decides from expo-local-authentication). */
export type UnlockMethod = 'face' | 'fingerprint' | 'pin';

/**
 * Lock screen of the mockup (UI only — 2E wires App lock): app mark 96, "Tallyshop is locked", how to unlock, the
 * biometric glyph and Unlock. Centred, never wider than 640 (A008 B-76). The host overlay must hide what is behind
 * it from screen readers (`importantForAccessibility="no-hide-descendants"` on the app tree, A008 B-70).
 */
export function LockScreen({ method = 'face', onUnlock, busy }: { method?: UnlockMethod; onUnlock: () => void; busy?: boolean }) {
  const { colors } = useTheme();
  const Glyph = method === 'fingerprint' ? IconFingerprint : IconFaceId;
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]}>
      <View style={styles.col} accessibilityViewIsModal>
        <AppMark size={96} radius={24} tile={colors.shopMoss} ink={colors.cream} />
        <Txt accessibilityRole="header" align="center" style={font(700, 26, 32)}>
          {t('ui:lock.title')}
        </Txt>
        <Txt variant="caption" color="inkMuted" align="center">
          {t(method === 'face' ? 'ui:lock.face' : method === 'fingerprint' ? 'ui:lock.fingerprint' : 'ui:lock.pin')}
        </Txt>
        {method === 'pin' ? null : (
          <View style={styles.glyph} importantForAccessibility="no-hide-descendants">
            <Glyph color={colors.primary} size={44} strokeWidth={1.8} />
          </View>
        )}
        <Button label={t('ui:lock.unlock')} onPress={onUnlock} loading={busy} style={styles.btn} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  col: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, paddingHorizontal: 24, width: '100%', maxWidth: 640, alignSelf: 'center' },
  glyph: { marginVertical: 18 },
  btn: { alignSelf: 'stretch', maxWidth: 240, width: '100%', marginHorizontal: 'auto' },
});
