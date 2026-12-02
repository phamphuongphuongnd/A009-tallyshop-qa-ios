import { Link } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { t } from '@/i18n';
import { routes } from '@/routes';
import { useTheme } from '@/theme';

/** Unknown deep link (tallyshop://…) — never a blank screen. */
export default function NotFound() {
  const { colors } = useTheme();
  const c = { bg: colors.bg, text: colors.ink, accent: colors.primary };
  return (
    <View style={[styles.root, { backgroundColor: c.bg }]}>
      <Text style={[styles.title, { color: c.text }]}>{t('common:notFound.title')}</Text>
      <Link href={routes.overview()} replace style={[styles.link, { color: c.accent }]}>
        {t('common:notFound.goHome')}
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  title: { fontFamily: 'Inter_600SemiBold', fontSize: 17, textAlign: 'center' },
  link: { fontFamily: 'Inter_600SemiBold', fontSize: 15, padding: 12 },
});
