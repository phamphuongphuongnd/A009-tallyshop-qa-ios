import { Redirect } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { db } from '@/db/client';
import { ListingPicker } from '@/features/orders/components/ListingPicker';
import { themeShopColor as toShopColor } from '@/features/shell';
import { listingChoices, type ListingChoice } from '@/features/orders/orderSave';
import { DataBoundary, ScreenFrame } from '@/features/profit/components/bits';
import { t } from '@/i18n';
import { routes } from '@/routes';
import { router } from '@/services/router';
import { useShopAndPeriod } from '@/state';
import { Button, Card, SegmentedControl, Txt, formatMoney } from '@/ui';

import { ImportFrame } from '../components/ImportFrame';
import { importActions, useImportSession } from '../hooks';

type Mode = 'create' | 'match';

/** S-14c Match listings — product.md §5 S-14c, mockup 09-import-csv (3rd phone). */
export default function ImportMatchScreen() {
  return (
    <ScreenFrame id="S-14c" bottom>
      <DataBoundary>
        <ImportMatchScreenBody />
      </DataBoundary>
    </ScreenFrame>
  );
}

function ImportMatchScreenBody() {
  'use no memo';
  const s = useImportSession();
  const sp = useShopAndPeriod();
  // "Match to…" chosen but no listing picked yet (the choice is saved once a listing is picked).
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const p = s.preview;
  if (!p || p.kind !== 'orderItems' || s.shopId === null) return <Redirect href={routes.importStart()} />;
  const shopId = s.shopId;
  const shopColor = toShopColor(sp.shops.find((x) => x.id === shopId)?.color);
  const all = listingChoices(db, shopId);

  const setMode = (key: string, mode: Mode) => {
    if (mode === 'create') {
      importActions.setChoice(key, { kind: 'create' });
      setPending((x) => {
        const n = new Set(x);
        n.delete(key);
        return n;
      });
    } else if (s.choices[key]?.kind !== 'match') setPending((x) => new Set(x).add(key));
  };
  const pick = (key: string, l: ListingChoice) => {
    importActions.setChoice(key, { kind: 'match', listingId: l.id });
    setPending((x) => {
      const n = new Set(x);
      n.delete(key);
      return n;
    });
  };
  const run = async () => {
    if (await importActions.doImport()) router.replace(routes.importDone());
  };

  return (
    <ImportFrame title={t('orders:s14c.title')}
      step={3}
      footer={<Button label={t('orders:s14c.import')} block loading={s.busy} disabled={pending.size > 0} onPress={run} />}
    >
      <Txt variant="caption" color="inkMuted">
        {t('orders:s14c.intro', { count: p.unmatched.length })}
      </Txt>
      {p.unmatched.map((u) => {
        const choice = s.choices[u.key];
        const mode: Mode = pending.has(u.key) || choice?.kind === 'match' ? 'match' : 'create';
        const chosen = choice?.kind === 'match' ? (all.find((l) => l.id === choice.listingId) ?? null) : null;
        return (
          <Card key={u.key}>
            <View style={styles.body}>
              <Txt variant="headline">{`“${u.itemName}”`}</Txt>
              <Txt variant="caption" color="inkMuted">
                {t('orders:s14c.orders', { count: u.orderCount })}
                {u.variationNames.length ? ` · ${u.variationNames.join(', ')}` : ''}
              </Txt>
              <SegmentedControl<Mode>
                accessibilityLabel={u.itemName}
                segments={[
                  { value: 'create', label: t('orders:s14c.createNew') },
                  { value: 'match', label: t('orders:s14c.matchTo') },
                ]}
                value={mode}
                onChange={(m) => setMode(u.key, m)}
              />
              {mode === 'match' ? (
                <ListingPicker
                  label={t('orders:s14c.matchTo')}
                  value={chosen}
                  choices={(q) => listingChoices(db, shopId, { query: q })}
                  shopId={shopId}
                  shopColor={shopColor}
                  onChange={(l) => pick(u.key, l)}
                />
              ) : (
                <Txt variant="caption" color="inkMuted">
                  {t('orders:s14c.priceFromCsv', { price: formatMoney(u.priceCents) })}
                  <Txt variant="caption" color="warnInk">{` · ${t('orders:s14c.needsCosts')}`}</Txt>
                </Txt>
              )}
            </View>
          </Card>
        );
      })}
      {s.saveError ? (
        <Txt color="loss" accessibilityLiveRegion="polite">
          {s.saveError}
        </Txt>
      ) : null}
    </ImportFrame>
  );
}

const styles = StyleSheet.create({
  body: { gap: 10 },
});
