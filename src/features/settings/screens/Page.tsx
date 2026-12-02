import type { ReactNode } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { router } from '@/services/router';
import { useTheme } from '@/theme';
import { Content, NavBar } from '@/ui';

/**
 * Pushed-screen frame for the 2E screens (S-22 … S-27, Guide): back + title bar, scrolling content capped at 640.
 * `keyboardShouldPersistTaps` so a tap on a button under a focused field works the first time.
 */
export function Page({
  id,
  title,
  children,
  gap = 12,
  action,
  footer,
}: {
  /** Screen code (S-22…) as the root view's id (nativeID) — tests and UI automation find the screen by it. */
  id: string;
  title: string;
  children: ReactNode;
  gap?: number;
  action?: { label: string; onPress: () => void; disabled?: boolean };
  /** Sticky content under the scroll (none by default). */
  footer?: ReactNode;
}) {
  const { colors } = useTheme();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <SafeAreaView id={id} edges={['top', 'left', 'right']} style={[styles.root, { backgroundColor: colors.bg }]}>
      <NavBar title={title} onBack={back} action={action?.label} onAction={action?.onPress} actionDisabled={action?.disabled} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
        <Content gap={gap}>{children}</Content>
      </ScrollView>
      {footer}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { paddingBottom: 40 },
});
