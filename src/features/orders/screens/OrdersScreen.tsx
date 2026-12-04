import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { formatPeriod } from '@/features/period/format';
import { AddMenu, FAB_SPACE, FabClear, TabScreenHeader, useSnackbarAboveFab } from '@/features/shell';
import { DataBoundary, ScreenFrame } from '@/features/profit/components/bits';
import { t } from '@/i18n';
import { parseId, routes } from '@/routes';
import { router } from '@/services/router';
import { useShopAndPeriod } from '@/state';
import { useTheme } from '@/theme';
import { Content, EmptyState, IconButton, IconClose, IconImport, IconOrders, IconSearch, Overline, Txt, useLayoutInfo } from '@/ui';

import { OrderRowView } from '../components/OrderRowView';
import { useOrdersList } from '../hooks';
import { ORDER_FILTERS, filterFromRoute, type OrderFilter, type OrderListItem } from '../ordersList';

/** S-10 Orders (tab 3) — product.md §5 S-10, mockup 07-orders. */
export default function OrdersScreen() {
  return (
    <ScreenFrame id="S-10">
      <DataBoundary>
        <OrdersScreenBody />
      </DataBoundary>
    </ScreenFrame>
  );
}

function OrdersScreenBody() {
  'use no memo';
  const params = useLocalSearchParams<{ filter?: string; listingId?: string }>();
  const sp = useShopAndPeriod();
  const periodLabel = formatPeriod(sp.period);
  // S-07 "See all" opens the tab on one listing's orders; the chip's ✕ clears it (a new param sets it again).
  const [listingId, setListingId] = useState(parseId(params.listingId));
  const [seenListing, setSeenListing] = useState(params.listingId);
  if (params.listingId !== seenListing) {
    setSeenListing(params.listingId);
    setListingId(parseId(params.listingId));
  }
  const list = useOrdersList({ periodLabel, initialFilter: filterFromRoute(params.filter), listingId });
  const { setFilter } = list;
  // Opened again with another filter (Overview / Listing detail links) while the tab is already mounted.
  useEffect(() => {
    if (params.filter) setFilter(filterFromRoute(params.filter));
  }, [params.filter, setFilter]);
  // Snackbars ("Order deleted." Undo) sit above the "+" button (A006 B-27).
  useSnackbarAboveFab();
  const { colors } = useTheme();
  // B-114: at the largest text sizes the search / chips scroll with the list (see headerScrollsWithList).
  const { headerInList } = useLayoutInfo();
  const openImport = () => router.push(routes.importStart({ shopId: list.addShopId ?? undefined }));
  const openAdd = () => router.push(routes.orderNew({ shopId: list.addShopId ?? undefined }));

  const top = (
    <>
      <Content gap={10}>
        <View style={styles.searchRow}>
          <SearchBox value={list.query} onChange={list.setQuery} />
          <IconButton icon={IconImport} soft accessibilityLabel={t('orders:s10.importCsv')} onPress={openImport} />
        </View>
      </Content>
      {list.listingName ? <ListingChip name={list.listingName} onClear={() => setListingId(null)} /> : null}
      <FilterChips value={list.filter} onChange={list.setFilter} />
    </>
  );

  return (
    <View style={styles.root}>
      <TabScreenHeader sp={sp} />
      {headerInList ? null : top}
      <FlatList<OrderListItem>
        ListHeaderComponent={headerInList ? top : undefined}
        data={list.items}
        keyExtractor={(it) => it.key}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.listPad, { paddingBottom: FAB_SPACE }]}
        // B-19: one screenful first, then small batches (rows are flat now — see flattenGroups).
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        windowSize={7}
        onEndReached={list.loadMore}
        onEndReachedThreshold={1.5}
        renderItem={({ item }) =>
          item.kind === 'day' ? (
            <Content style={styles.dayHead}>
              <Overline>{item.label}</Overline>
            </Content>
          ) : (
            <Content>
              <View
                style={[
                  styles.cardSide,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                  item.first && styles.cardTop,
                  item.last && styles.cardBottom,
                ]}
              >
                <OrderRowView row={item.row} first={item.first} showShop={list.showShop} onPress={() => router.push(routes.order(item.row.orderId))} />
              </View>
            </Content>
          )
        }
        ListEmptyComponent={
          list.totalInPeriod === 0 ? (
            // B-101: the buttons end left of the "+" FAB column (iPhone SE, 320–414 dp).
            <FabClear>
              <EmptyState
                icon={IconOrders}
                title={list.empty ?? ''}
                body={t('orders:s10.emptyBody')}
                primary={{ label: t('orders:s10.importCsv'), onPress: openImport }}
                secondary={{ label: t('orders:s10.addOrder'), onPress: openAdd }}
              />
            </FabClear>
          ) : (
            <Content>
              <Txt color="inkMuted" align="center" style={styles.noMatch}>
                {list.empty}
              </Txt>
            </Content>
          )
        }
      />
      <AddMenu sp={sp} />
    </View>
  );
}

/** "Orders of: Cedar & Smoke Candle 12 oz  ✕" — the listing filter from S-07, cleared with ✕. */
function ListingChip({ name, onClear }: { name: string; onClear: () => void }) {
  const { colors, radius } = useTheme();
  return (
    <Content>
      <Pressable
        onPress={onClear}
        accessibilityRole="button"
        accessibilityLabel={t('orders:s10.clearListing', { name })}
        style={styles.chipFrame}
      >
        <View style={[styles.listingChip, { borderRadius: radius.pill, backgroundColor: colors.primarySoft, borderColor: colors.primary }]}>
          <Txt variant="label" color="primary" numberOfLines={1} style={styles.shrink}>
            {t('orders:s10.listingFilter', { name })}
          </Txt>
          <IconClose color={colors.primary} size={16} />
        </View>
      </Pressable>
    </Content>
  );
}

function SearchBox({ value, onChange }: { value: string; onChange: (s: string) => void }) {
  const { colors, radius, type } = useTheme();
  return (
    <View style={[styles.search, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.btn }]}>
      <IconSearch color={colors.inkMuted} size={18} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={t('orders:s10.search')}
        placeholderTextColor={colors.inkMuted}
        accessibilityLabel={t('orders:s10.search')}
        autoCorrect={false}
        returnKeyType="search"
        clearButtonMode="while-editing"
        selectionColor={colors.primary}
        cursorColor={colors.primary}
        style={[type.body, styles.searchInput, { color: colors.ink }]}
      />
    </View>
  );
}

function FilterChips({ value, onChange }: { value: OrderFilter; onChange: (f: OrderFilter) => void }) {
  const { colors, radius } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsScroll} contentContainerStyle={styles.chips} accessibilityRole="tablist">
      {ORDER_FILTERS.map((f) => {
        const on = f === value;
        return (
          <Pressable
            key={f}
            onPress={() => onChange(f)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={styles.chipFrame}
          >
            <View
              style={[
                styles.chip,
                { borderRadius: radius.pill, borderColor: on ? colors.primary : colors.borderStrong, backgroundColor: on ? colors.primary : colors.surface },
              ]}
            >
              <Txt variant="label" numberOfLines={1} style={{ color: on ? colors.onPrimary : colors.ink }}>
                {t(`orders:s10.filters.${f}`)}
              </Txt>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  search: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, paddingHorizontal: 12, minHeight: 48 },
  searchInput: { flex: 1, minHeight: 44, paddingVertical: 8 },
  chipsScroll: { flexGrow: 0, flexShrink: 0 },
  listingChip: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, borderWidth: 1, paddingLeft: 14, paddingRight: 10, minHeight: 36, maxWidth: '100%' },
  shrink: { flexShrink: 1 },
  chips: { gap: 8, paddingHorizontal: 16, paddingVertical: 4 },
  chipFrame: { minHeight: 48, justifyContent: 'center' },
  chip: { borderWidth: 1, paddingHorizontal: 14, minHeight: 36, justifyContent: 'center' },
  cardSide: { borderLeftWidth: 1, borderRightWidth: 1, overflow: 'hidden' },
  cardTop: { borderTopWidth: 1, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  cardBottom: { borderBottomWidth: 1, borderBottomLeftRadius: 16, borderBottomRightRadius: 16, marginBottom: 8 },
  dayHead: { paddingTop: 4, paddingBottom: 6 },
  listPad: { paddingTop: 4 },
  noMatch: { marginTop: 32 },
});
