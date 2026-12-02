
import { legalParagraphs } from '@/features/settings/about';
import { Page } from '@/features/settings/screens/Page';
import { t } from '@/i18n';
import { routes } from '@/routes';
import { router } from '@/services/router';
import { Card, ListGroup, ListRow, Overline, TextField, Txt, IconGuide } from '@/ui';

import { useGuideSearch } from '../index';

/** S-25 Guide (mockup "S-25 · Guide + S-26"): title search, the 8 articles, then the Legal & privacy card. */
export default function GuideScreen() {
  const g = useGuideSearch();
  const [first, ...rest] = legalParagraphs();
  return (
    <Page id="S-25" title={t('guide:s25.title')}>
      <TextField
        label={t('guide:s25.search')}
        value={g.query}
        onChangeText={g.setQuery}
        placeholder={t('guide:s25.search')}
        autoCorrect={false}
        returnKeyType="search"
        clearButtonMode="while-editing"
      />
      {g.results.length ? (
        <ListGroup>
          {g.results.map((a) => (
            <ListRow key={a.slug} icon={IconGuide} title={a.title} chevron onPress={() => router.push(routes.guideArticle(a.slug))} accessibilityHint={a.summary} />
          ))}
        </ListGroup>
      ) : (
        <Txt variant="body" color="inkMuted">
          {t('guide:s25.noResults', { query: g.query.trim() })}
        </Txt>
      )}
      <Overline>{t('system:s26.title')}</Overline>
      <Card>
        <Txt variant="body" weight={500}>
          {first}
        </Txt>
        {rest.map((p) => (
          <Txt key={p} variant="caption" color="inkMuted" style={{ marginTop: 8 }}>
            {p}
          </Txt>
        ))}
      </Card>
    </Page>
  );
}
