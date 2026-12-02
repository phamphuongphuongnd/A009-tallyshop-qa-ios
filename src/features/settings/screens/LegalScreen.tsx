import { t } from '@/i18n';
import { Card, Txt } from '@/ui';

import { legalParagraphs } from '../index';
import { Page } from './Page';

/** S-26 Legal & privacy (product.md S-26; mockup card under the Guide list). */
export default function LegalScreen() {
  const [first, ...rest] = legalParagraphs();
  return (
    <Page id="S-26" title={t('system:s26.title')}>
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
