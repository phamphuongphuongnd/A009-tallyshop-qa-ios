import { View } from 'react-native';

import { getArticle, type GuideSlug } from '@/features/guide/articles';
import { t } from '@/i18n';
import { routes } from '@/routes';
import { router } from '@/services/router';
import { useTheme } from '@/theme';
import { IconGuide, TextButton } from '@/ui';

/** "Guide: Refunds and fee credits" → S-25a for that article (other screens' guide links, product.md S-25). */
export function GuideLink({ slug }: { slug: GuideSlug }) {
  const { colors } = useTheme();
  const title = getArticle(slug)?.title ?? '';
  const label = t('orders:guide', { title });
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 2, paddingLeft: 4 }}>
      <IconGuide size={18} color={colors.primary} />
      <TextButton label={label} accessibilityLabel={`${label}. ${t('guide:link.hint')}`} size="sm" onPress={() => router.push(routes.guideArticle(slug))} />
    </View>
  );
}
