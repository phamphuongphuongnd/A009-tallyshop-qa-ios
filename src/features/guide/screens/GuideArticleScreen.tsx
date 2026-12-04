import { useLocalSearchParams } from 'expo-router';
import { ExternalLink } from 'lucide-react-native';
import { Linking } from 'react-native';

import { Page } from '@/features/settings/screens/Page';
import { t } from '@/i18n';
import { openOutsideApp } from '@/lock/external';
import { routes } from '@/routes';
import { router } from '@/services/router';
import { useTheme } from '@/theme';
import { EmptyState, Footer, ListGroup, ListRow, Overline, Txt, IconGuide } from '@/ui';

import { articleForParam } from '../index';

/** S-25a one Guide article (deep link `/guide/<slug>` from other screens): text, Sources (open in the browser). */
export default function GuideArticleScreen() {
  const { slug } = useLocalSearchParams<{ slug?: string }>();
  const { colors } = useTheme();
  const a = articleForParam(slug);
  if (!a) {
    return (
      <Page id="S-25a" title={t('guide:s25a.title')}>
        <EmptyState icon={IconGuide} title={t('guide:s25a.notFound')} primary={{ label: t('guide:s25.title'), onPress: () => router.replace(routes.guide()) }} />
      </Page>
    );
  }
  return (
    <Page id="S-25a" title={t('guide:s25.title')}>
      <Txt variant="title" accessibilityRole="header">
        {a.title}
      </Txt>
      <Txt variant="caption" color="inkMuted">
        {t('guide:s25.minutes', { count: a.minutes })}
      </Txt>
      {a.body.map((p) => (
        <Txt key={p} variant="body">
          {p}
        </Txt>
      ))}
      <Overline>{t('guide:s25a.sources')}</Overline>
      <ListGroup>
        {a.sources.map((s) => (
          <ListRow
            key={s.url}
            title={s.label}
            subtitle={s.url.replace(/^https:\/\//, '')}
            value={<ExternalLink color={colors.inkMuted} size={18} />}
            accessibilityHint={t('guide:s25a.opensBrowser')}
            onPress={() => void openOutsideApp(() => Linking.openURL(s.url)).catch(() => {})}
          />
        ))}
      </ListGroup>
      <Footer text={t('guide:s25a.footer')} />
    </Page>
  );
}
