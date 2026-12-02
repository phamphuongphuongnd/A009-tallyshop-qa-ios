import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { t } from '@/i18n';
import { router } from '@/services/router';
import { useTheme } from '@/theme';
import { Content, IconBack, IconButton, IconClose, Txt } from '@/ui';

/** Leaves the whole import flow (back to the tab it was opened from). */
export function leaveImport() {
  if (router.canDismiss()) router.dismissAll();
  else if (router.canGoBack()) router.back();
}

/**
 * S-14 frame (mockup 09-import-csv): X (first and last step) or ‹ back, title, 4-segment progress, scrolling body and a
 * sticky footer. The screen wraps it in `ScreenFrame` (safe areas, root id) + `DataBoundary`.
 */
export function ImportFrame({
  title,
  step,
  close,
  onBack,
  footer,
  children,
}: {
  title: string;
  /** 1 … 4 */
  step: number;
  /** X instead of ‹ (S-14a, S-14d). */
  close?: boolean;
  onBack?: () => void;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <IconButton
          icon={close ? IconClose : IconBack}
          accessibilityLabel={close ? t('common:actions.close') : t('common:actions.back')}
          onPress={close ? leaveImport : (onBack ?? (() => router.back()))}
        />
        <Txt variant="title" accessibilityRole="header" style={styles.grow} numberOfLines={2}>
          {title}
        </Txt>
      </View>
      <View style={styles.progress} accessible accessibilityRole="progressbar" accessibilityLabel={t('orders:s14a.step', { step, total: 4 })}>
        {[1, 2, 3, 4].map((i) => (
          <View key={i} style={[styles.seg, { backgroundColor: i <= step ? colors.primary : colors.border }]} />
        ))}
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
        <Content gap={12}>{children}</Content>
      </ScrollView>
      {footer ? (
        <View style={[styles.footer, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
          <Content>{footer}</Content>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 4, paddingRight: 16, minHeight: 52 },
  grow: { flex: 1, minWidth: 0 },
  progress: { flexDirection: 'row', gap: 6, paddingHorizontal: 16, paddingBottom: 12 },
  seg: { flex: 1, height: 4, borderRadius: 2 },
  scroll: { paddingTop: 4, paddingBottom: 24 },
  footer: { borderTopWidth: 1, paddingVertical: 10 },
});
