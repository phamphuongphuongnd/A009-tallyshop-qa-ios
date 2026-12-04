import { FlashList } from '@shopify/flash-list';
import { useLocalSearchParams } from 'expo-router';
import { ArrowDownUp } from 'lucide-react-native';
import { memo, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { t } from '@/i18n';
import { routes, type ListingFilter as RouteFilter } from '@/routes';
import { router } from '@/services/router';
import { font, useTheme } from '@/theme';
import {
  Content,
  EmptyState,
  IconButton,
  IconCheck,
  IconListings,
  IconSearch,
  IconWarning,
  ListGroup,
  ListRow,
  ListingCard,
  Sheet,
  Txt,
  showSnackbar,
  useLayoutInfo,
} from '@/ui';

import { ChipRow, DataBoundary, ScreenFrame } from '../../profit/components/bits';
import { SwipeRow } from '../../profit/components/SwipeRow';
import { useAfterFrame, usePeriodViewReady } from '@/state';

import { AddMenu, FAB_SPACE, FabClear, TabLoading, TabScreenHeader, useSnackbarAboveFab } from '../../shell';
import { LISTING_FILTERS, LISTING_SORTS, type ListingFilter, type ListingRow, type ListingSort } from '../../profit/listingTable';
import { useListingMeta, useListingTable, type ListingMeta } from '../../profit/useProfit';
import { listingActions } from '../logic/hooks';

const FROM_ROUTE: Record<RouteFilter, ListingFilter> = {
  all: 'all',
  losing: 'losing',
  below_break_even: 'belowBreakEven',
  no_ads: 'noAds',
  archived: 'archived',
  needs_cost: 'needsCost',
};

/** S-06 Listings (tab 2) — product.md §5 S-06, mockup 04-listings. Profit table of the period (2C) + archive (2A). */
export default function ListingsScreen() {
  return (
    <ScreenFrame id="S-06">
      <DataBoundary>
        <Listings />
      </DataBoundary>
    </ScreenFrame>
  );
}

/** Perf round 2: header + skeleton on the first frame of a new (shops, period); the numbers one frame later. */
function Listings() {
  const { ready, sp } = usePeriodViewReady();
  return ready ? <ListingsBody /> : <TabLoading sp={sp} cards={3} />;
}

function ListingsBody() {
  const params = useLocalSearchParams<{ filter?: string }>();
  const routeFilter = params.filter && params.filter in FROM_ROUTE ? FROM_ROUTE[params.filter as RouteFilter] : 'all';
  const [filter, setFilter] = useState<ListingFilter>(routeFilter);
  const [seenParam, setSeenParam] = useState(params.filter);
  // "See all" from Overview opens the tab again with ?filter=losing: follow a new param.
  if (params.filter !== seenParam) {
    setSeenParam(params.filter);
    setFilter(routeFilter);
  }
  const [sort, setSort] = useState<ListingSort>('netAsc');
  const [query, setQuery] = useState('');
  const [sortOpen, setSortOpen] = useState(false);
  const { table, sp } = useListingTable({ filter, sort, query });
  const meta = useListingMeta();
  // First frame: the rows on screen only; the rest of the list one frame later (render in batches).
  const allRows = useAfterFrame('s06-rows');
  const { colors, radius } = useTheme();
  // B-114: at the largest text sizes the search / chips / caption scroll with the list (see headerScrollsWithList).
  const { headerInList } = useLayoutInfo();
  useSnackbarAboveFab();

  const archive = (r: ListingRow) => {
    const id = Number(r.listingId);
    if (r.archived) {
      listingActions.unarchive(id);
      showSnackbar({ message: t('profit:s06.unarchived', { name: r.name }) });
      return;
    }
    listingActions.archive(id);
    showSnackbar({ message: t('profit:s06.archived', { name: r.name }), actionLabel: t('common:actions.undo'), onAction: () => listingActions.undoArchive(id) });
  };

  const header = (
    <View style={styles.top}>
      <Content gap={8}>
        <View style={styles.searchRow}>
          <View style={[styles.search, { borderColor: colors.borderStrong, backgroundColor: colors.surface, borderRadius: radius.btn }]}>
            <IconSearch color={colors.inkMuted} size={18} strokeWidth={2} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t('profit:s06.search')}
              placeholderTextColor={colors.inkMuted}
              accessibilityLabel={t('profit:s06.search')}
              returnKeyType="search"
              autoCorrect={false}
              style={[font(400, 16, 22), styles.input, { color: colors.ink }]}
            />
          </View>
          <IconButton icon={ArrowDownUp} accessibilityLabel={t('profit:s06.sortA11y')} onPress={() => setSortOpen(true)} />
        </View>
      </Content>
      <ChipRow
        items={LISTING_FILTERS.filter((f) => f !== 'needsCost' || filter === 'needsCost' || table.counts.needsCost > 0).map((f) => ({ key: f, label: t(`profit:s06.filters.${f}`) }))}
        selected={filter}
        onSelect={setFilter}
      />
      <Content>
        <Txt variant="caption" color="inkMuted">
          {t('profit:s06.sortedBy', { sort: t(`profit:s06.sorts.${sort}`) })}
        </Txt>
      </Content>
    </View>
  );

  return (
    <View style={styles.flex}>
      <TabScreenHeader sp={sp} />
      {headerInList && !table.empty ? null : header}
      {table.empty ? (
        <Content>
          {table.empty === 'noListings' ? (
            <FabClear>
              <EmptyState
                icon={IconListings}
                title={t('profit:s06.empty.title')}
                body={t('profit:s06.empty.body')}
                primary={{ label: t('profit:s06.empty.import'), onPress: () => router.push(routes.importStart({ shopId: sp.shop?.id })) }}
                secondary={{ label: t('profit:s06.empty.newListing'), onPress: () => router.push(routes.listingNew({ shopId: sp.shop?.id })) }}
              />
            </FabClear>
          ) : (
            <FabClear>
              <EmptyState
                icon={IconSearch}
                title={t('profit:s06.nothingHere')}
                body={table.emptyText ?? undefined}
                secondary={{
                  label: t('profit:s06.clearFilter'),
                  onPress: () => {
                    setFilter('all');
                    setQuery('');
                  },
                }}
              />
            </FabClear>
          )}
        </Content>
      ) : (
        <FlashList
          data={allRows ? table.rows : table.rows.slice(0, 6)}
          keyExtractor={(r) => r.key}
          // B-21: lay out less off screen on the first open (default 250 dp); rows are short.
          drawDistance={120}
          ListHeaderComponent={headerInList ? header : undefined}
          // Rows with and without a photo recycle separately (the thumbnail swaps Image ↔ initial).
          getItemType={(r) => (meta.get(Number(r.listingId))?.photoPath ? 'photo' : 'initial')}
          contentContainerStyle={{ paddingBottom: FAB_SPACE }}
          renderItem={({ item: r }) => <ListingItem r={r} m={meta.get(Number(r.listingId))} showShop={sp.isAll} onArchive={archive} />}
        />
      )}
      <AddMenu sp={sp} />
      <Sheet visible={sortOpen} onClose={() => setSortOpen(false)} title={t('profit:s06.sortTitle')}>
        <ListGroup>
          {LISTING_SORTS.map((s) => (
            <ListRow
              key={s}
              title={t(`profit:s06.sorts.${s}`)}
              selected={sort === s}
              value={sort === s ? <IconCheck color={colors.primary} size={20} strokeWidth={2.4} /> : undefined}
              onPress={() => {
                setSort(s);
                setSortOpen(false);
              }}
            />
          ))}
        </ListGroup>
      </Sheet>
    </View>
  );
}

/**
 * One S-06 row. Memoised: a chip / sort / search change re-renders only rows whose data changed (the row objects are
 * reused across tables, `listingTableFor`).
 */
const ListingItem = memo(function ListingItem({ r, m, showShop, onArchive }: { r: ListingRow; m: ListingMeta | undefined; showShop: boolean; onArchive: (r: ListingRow) => void }) {
  const { radius } = useTheme();
  return (
    <View style={styles.item}>
      <SwipeRow actionLabel={r.archived ? t('profit:s06.unarchive') : t('profit:s06.archive')} onAction={() => onArchive(r)} radius={radius.card}>
        <ListingCard
          name={r.name}
          photoUri={m?.photoUri}
          shopName={r.shopName ?? ''}
          shopColor={m?.shopColor ?? 'shopMoss'}
          showShop={showShop}
          sold={r.units}
          revenueCents={r.revenueCents}
          netCents={r.netCents}
          marginPct={r.marginPct}
          roas={r.roas}
          breakEven={r.breakEven}
          status={r.status}
          onPress={() => router.push(routes.listing(r.listingId))}
        />
      </SwipeRow>
      {r.needsCost ? <NeedsCostTag /> : null}
    </View>
  );
});

/** "Needs unit cost" under the card (S-06): profit looks higher until the cost is entered. */
function NeedsCostTag() {
  const { colors, radius } = useTheme();
  return (
    <View style={[styles.tag, { backgroundColor: colors.warnSoft, borderRadius: radius.pill }]}>
      <IconWarning color={colors.warnInk} size={14} strokeWidth={2} />
      <Txt style={[font(600, 12.5, 16), { color: colors.warnInk }]}>{t('profit:s06.needsCost')}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { gap: 4, paddingBottom: 6 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  search: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, borderWidth: 1.5, paddingHorizontal: 14 },
  input: { flex: 1, paddingVertical: 10 },
  chips: { gap: 8, paddingHorizontal: 16 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 3, marginTop: 6 },
  item: { paddingHorizontal: 16, paddingBottom: 10, width: '100%', maxWidth: 640, alignSelf: 'center' },
});
