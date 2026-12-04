import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { formatPeriod } from '@/features/period/format';
import { t } from '@/i18n';
import { routes } from '@/routes';
import { router } from '@/services/router';
import { useShopAndPeriod } from '@/state';
import { useTheme } from '@/theme';
import { Button, IconAllShops, IconArchive, IconCheck, IconChevronDown, IconPlus, ListGroup, ListRow, TextButton, Txt, formatMoney, showSnackbar } from '@/ui';

import { RouteSheet } from '../components/layout';
import { themeShopColor } from '@/features/shell';
import { shopActions, useShopSwitcher } from '../logic/hooks';
import type { SwitcherShopRow } from '../logic/switcher';

/**
 * S-03 Shop switcher (sheet): "All shops" + each shop with its Net profit for the app's period, ✓ on the one on
 * screen, "Archived (n)" collapsed, "Add shop" · "Manage shops". One shop → All shops dimmed + "Add another shop to
 * compare." (kept visible so people know it exists).
 */
export default function ShopSwitcherScreen() {
  const { colors } = useTheme();
  const sp = useShopAndPeriod();
  const data = useShopSwitcher();
  const [showArchived, setShowArchived] = useState(false);
  const period = formatPeriod(sp.period);
  const net = (cents: number) => t('listings:s03.netProfit', { period, amount: formatMoney(cents) });
  const pick = (selection: number | 'all') => {
    sp.setShop(selection);
    router.back();
  };

  const dot = (row: SwitcherShopRow) => <View style={[styles.dot, { backgroundColor: colors[themeShopColor(row.shop.color)] }]} />;
  const check = <IconCheck color={colors.primary} size={20} strokeWidth={2.5} />;

  return (
    <RouteSheet id="S-03" title={t('listings:s03.sheetTitle')} action={t('common:actions.done')} onAction={() => router.back()}>
      <ListGroup>
        <View style={!data.allShops.enabled && styles.dim} accessibilityState={{ disabled: !data.allShops.enabled }}>
          <ListRow
            icon={IconAllShops}
            title={t('listings:s03.allShops')}
            subtitle={net(data.allShops.netProfitCents)}
            selected={data.allShops.selected}
            value={data.allShops.selected ? check : undefined}
            onPress={data.allShops.enabled ? () => pick('all') : undefined}
          />
        </View>
        {data.shops.map((row) => (
          <ListRow
            key={row.shop.id}
            leading={dot(row)}
            title={row.shop.name}
            subtitle={net(row.netProfitCents)}
            selected={row.selected}
            value={row.selected ? check : undefined}
            onPress={() => pick(row.shop.id)}
          />
        ))}
        {data.archived.length > 0 ? (
          <ListRow
            icon={IconArchive}
            title={t('listings:s03.archived', { count: data.archived.length })}
            value={<View style={showArchived && styles.flip}><IconChevronDown color={colors.inkMuted} size={20} /></View>}
            onPress={() => setShowArchived((v) => !v)}
            accessibilityHint={undefined}
          />
        ) : null}
        {showArchived
          ? data.archived.map((row) => (
              <ListRow
                key={row.shop.id}
                leading={dot(row)}
                title={row.shop.name}
                subtitle={net(row.netProfitCents)}
                value={
                  <TextButton
                    label={t('listings:s06.unarchive')}
                    size="sm"
                    onPress={() => {
                      shopActions.unarchive(row.shop.id);
                      showSnackbar({ message: t('listings:s02a.unarchived', { name: row.shop.name }) });
                    }}
                  />
                }
              />
            ))
          : null}
      </ListGroup>
      {!data.allShops.enabled ? (
        <Txt variant="caption" color="inkMuted">
          {t('listings:s03.addAnother')}
        </Txt>
      ) : null}
      <View style={styles.buttons}>
        <View style={styles.flex}>
          <Button variant="secondary" icon={IconPlus} label={t('listings:s03.addShop')} onPress={() => router.replace(routes.shopNew())} />
        </View>
        <View style={styles.flex}>
          <Button variant="secondary" label={t('listings:s03.manageShops')} onPress={() => router.replace(routes.shops())} />
        </View>
      </View>
    </RouteSheet>
  );
}

const styles = StyleSheet.create({
  dot: { width: 10, height: 10, borderRadius: 5, marginHorizontal: 12 },
  dim: { opacity: 0.5 },
  flip: { transform: [{ rotate: '180deg' }] },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  flex: { flexGrow: 1, flexBasis: 140 },
});
