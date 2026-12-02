import { ScrollView, StyleSheet, View } from 'react-native';

import { t } from '@/i18n';
import { routes } from '@/routes';
import { router } from '@/services/router';
import { useTheme } from '@/theme';
import { Button, Content, IconButton, IconChevronDown, IconPlus, ListGroup, ListRow, NavBar, Overline, TextButton, showSnackbar } from '@/ui';

import { ScreenRoot } from '../components/layout';
import { themeShopColor } from '@/features/shell';
import { shopActions, useShops } from '../logic/hooks';

/**
 * S-02a Manage shops (S-03 "Manage shops", Settings › Shops): tap a shop to edit it (S-02), change the order with
 * the ↑ / ↓ buttons (an accessible stand-in for drag to sort), archived shops below with "Unarchive", "Add shop".
 */
export default function ManageShopsScreen() {
  const { colors } = useTheme();
  const all = useShops({ includeArchived: true });
  const active = all.filter((s) => s.archivedAt === null);
  const archived = all.filter((s) => s.archivedAt !== null);
  const move = (i: number, by: -1 | 1) => {
    const ids = active.map((s) => s.id);
    const j = i + by;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    shopActions.reorder(ids);
  };
  const dot = (c: (typeof all)[number]['color']) => <View style={[styles.dot, { backgroundColor: colors[themeShopColor(c)] }]} />;

  return (
    <ScreenRoot id="S-02a">
      <NavBar title={t('listings:s02a.title')} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Content gap={12}>
          <ListGroup>
            {active.map((s, i) => (
              <View key={s.id} style={styles.row}>
                <View style={styles.flex}>
                  <ListRow leading={dot(s.color)} title={s.name} chevron onPress={() => router.push(routes.shopEdit(s.id))} />
                </View>
                {active.length > 1 ? (
                  <View style={styles.moves}>
                    <IconButton
                      icon={IconChevronUp}
                      accessibilityLabel={t('listings:s02a.moveUp', { name: s.name })}
                      disabled={i === 0}
                      onPress={() => move(i, -1)}
                    />
                    <IconButton
                      icon={IconChevronDown}
                      accessibilityLabel={t('listings:s02a.moveDown', { name: s.name })}
                      disabled={i === active.length - 1}
                      onPress={() => move(i, 1)}
                    />
                  </View>
                ) : null}
              </View>
            ))}
          </ListGroup>
          {archived.length > 0 ? (
            <>
              <Overline>{t('listings:s02a.archivedSection')}</Overline>
              <ListGroup>
                {archived.map((s) => (
                  <ListRow
                    key={s.id}
                    leading={dot(s.color)}
                    title={s.name}
                    subtitle={t('listings:s02a.archivedSub')}
                    value={
                      <TextButton
                        size="sm"
                        label={t('listings:s06.unarchive')}
                        onPress={() => {
                          shopActions.unarchive(s.id);
                          showSnackbar({ message: t('listings:s02a.unarchived', { name: s.name }) });
                        }}
                      />
                    }
                  />
                ))}
              </ListGroup>
            </>
          ) : null}
          <Button variant="secondary" icon={IconPlus} label={t('listings:s02a.addShop')} onPress={() => router.push(routes.shopNew())} />
        </Content>
      </ScrollView>
    </ScreenRoot>
  );
}

/** ↑ = the kit's chevron turned over (1D has no up chevron). */
function IconChevronUp(p: { color?: string; size?: number; strokeWidth?: number }) {
  return (
    <View style={styles.flip}>
      <IconChevronDown {...p} />
    </View>
  );
}

const styles = StyleSheet.create({
  flip: { transform: [{ rotate: '180deg' }] },
  scroll: { paddingBottom: 24 },
  row: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1, minWidth: 0 },
  moves: { flexDirection: 'row', paddingRight: 4 },
  dot: { width: 10, height: 10, borderRadius: 5, marginHorizontal: 12 },
});
