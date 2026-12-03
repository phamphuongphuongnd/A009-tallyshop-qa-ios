import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { IS_IOS } from '@/ui/platform';

import { db } from '@/db/client';
import { listAdEntries } from '@/db/repos/entries';
import { listListings } from '@/db/repos/listings';
import type { AdEntry as DbAdEntry } from '@/db/types';
import { useLive } from '@/db/useLive';
import { isIsoDate } from '@/engine';
import { t } from '@/i18n';
import { parseId } from '@/routes';
import { router } from '@/services/router';
import { todayIso } from '@/state/today';
import { useShopAndPeriod } from '@/state/useShopAndPeriod';
import { font, useTheme } from '@/theme';
import {
  Button,
  Card,
  ConfirmDialog,
  Content,
  DateRangeField,
  EmptyState,
  FieldShell,
  IconAds,
  IconButton,
  IconChevronDown,
  IconClose,
  KeyValue,
  ListGroup,
  ListRow,
  MoneyField,
  SegmentedControl,
  Sheet,
  TextButton,
  TextField,
  Txt,
  showSnackbar,
  useDiscardGuard,
} from '@/ui';

import { DataBoundary, ScreenFrame } from '../../profit/components/bits';
import { money } from '../../profit/format';
import { MAX_AD_RANGE_DAYS, addRow, deleteAdEntries, draftFromEntries, newAdDraft, removeRow, restoreAdEntries, type AdDraft, type AdMode, type OverlapWarning } from '../adDraft';
import { useAdEditor } from '../useAds';

/**
 * S-16 Ad spend editor — product.md §5 S-16, mockup 10-ads. New: `/ads/new?shopId&listingId` (+ `from`/`to` when the
 * gap reminder passes them); edit: `/ads/{entryId}/edit` opens the entry's whole group (same shop, dates and kind).
 */
export default function AdSpendEditorScreen() {
  return (
    <ScreenFrame id="S-16" bottom>
      <DataBoundary>
        <Gate />
      </DataBoundary>
    </ScreenFrame>
  );
}

type Params = { id?: string; shopId?: string; listingId?: string; from?: string; to?: string };

/** Entries edited together with `id`: same shop, same dates, both by listing or both whole shop. */
function groupOf(id: number): DbAdEntry[] | null {
  const all = listAdEntries(db);
  const e = all.find((x) => x.id === id);
  if (!e) return null;
  return all.filter((x) => x.shopId === e.shopId && x.fromDate === e.fromDate && x.toDate === e.toDate && (x.listingId === null) === (e.listingId === null));
}

function Gate() {
  const p = useLocalSearchParams<Params>();
  const sp = useShopAndPeriod();
  const editId = parseId(p.id);
  // Read once: later writes (our own Save) must not reset the form.
  const group = useLive(() => (editId === null ? null : groupOf(editId)), [editId], []);
  const [pickedShop, setPickedShop] = useState<number | null>(null);

  if (editId !== null) {
    if (!group) return <Missing />;
    return <Editor initial={() => draftFromEntries(group)} editing />;
  }
  const shopId = parseId(p.shopId) ?? pickedShop ?? (!sp.isAll && sp.shop ? sp.shop.id : sp.activeShops.length === 1 ? sp.activeShops[0].id : null);
  if (shopId === null) {
    return (
      <View style={styles.flex}>
        <Bar title={t('profit:s16.title')} />
        <Content>
          <Txt variant="headline">{t('profit:addMenu.whichShop')}</Txt>
          <ListGroup>
            {sp.activeShops.map((s) => (
              <ListRow key={s.id} title={s.name} chevron onPress={() => setPickedShop(s.id)} />
            ))}
          </ListGroup>
        </Content>
      </View>
    );
  }
  const today = todayIso();
  return (
    <Editor
      key={shopId}
      initial={() =>
        newAdDraft({
          shopId,
          today,
          listingId: parseId(p.listingId),
          from: p.from && isIsoDate(p.from) ? p.from : undefined,
          to: p.to && isIsoDate(p.to) ? p.to : undefined,
        })
      }
    />
  );
}

/** Largest text scale for the S-16 title bar (title 20 → 30 at most, still a heading at AX sizes). */
const TITLE_MAX_SCALE = 1.5;

function Bar({ title, onSave }: { title: string; onSave?: () => void }) {
  return (
    <View style={styles.bar}>
      <IconButton icon={IconClose} accessibilityLabel={t('common:actions.close')} onPress={() => router.back()} />
      {/* B-109: at AX3 the title squeezed between ✕ and Save broke inside words ("Ad / spe / nd") — capped scale, 2 lines. */}
      <Txt variant="title" accessibilityRole="header" style={styles.barTitle} maxFontSizeMultiplier={TITLE_MAX_SCALE} numberOfLines={2}>
        {title}
      </Txt>
      {onSave ? <TextButton label={t('common:actions.save')} onPress={onSave} /> : null}
    </View>
  );
}

function Missing() {
  return (
    <View style={styles.flex}>
      <Bar title={t('profit:s16.title')} />
      <Content>
        <EmptyState icon={IconAds} title={t('profit:s16.notFound')} />
      </Content>
    </View>
  );
}

function Editor({ initial, editing }: { initial: () => AdDraft; editing?: boolean }) {
  const ed = useAdEditor(initial);
  const { draft, setDraft, errors, warnings, preview, totals } = ed;
  const [snapshot] = useState(() => JSON.stringify(draft));
  const [showErrors, setShowErrors] = useState(false);
  const [overlaps, setOverlaps] = useState<OverlapWarning[] | null>(null);
  const [pickerRow, setPickerRow] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const dirty = JSON.stringify(draft) !== snapshot;
  const guard = useDiscardGuard(dirty && !done);
  const listings = useLive(() => listListings(db, { shopIds: [draft.shopId], includeArchived: true }), [draft.shopId], ['listings']);
  const nameOf = (id: number | null) => (id === null ? null : (listings.find((l) => l.id === id)?.name ?? null));

  // Leave only after the guard is off (A008 B-47: "Discard changes?" came back after Save).
  useEffect(() => {
    if (done) router.back();
  }, [done]);

  const save = (ignoreOverlap = false) => {
    const r = ed.save({ ignoreOverlap });
    if (r.status === 'invalid') return setShowErrors(true);
    if (r.status === 'overlap') return setOverlaps(r.overlaps);
    setOverlaps(null);
    showSnackbar({ message: t('profit:s16.saved') });
    setDone(true);
  };

  const remove = () => {
    const rows = deleteAdEntries(db, draft.editingIds);
    showSnackbar({ message: t('profit:s15.deleted'), actionLabel: t('common:actions.undo'), onAction: () => restoreAdEntries(db, rows) });
    setDone(true);
  };

  const err = showErrors ? errors : { rows: {} as typeof errors.rows, whole: {} as typeof errors.whole, from: undefined, to: undefined };
  const revWarn = (listingId: number | null) => warnings.revenue.find((w) => w.listingId === listingId)?.text ?? null;
  const setRow = (key: string, patch: Partial<AdDraft['rows'][number]>) => setDraft((d) => ({ ...d, rows: d.rows.map((r) => (r.key === key ? { ...r, ...patch } : r)) }));
  const intOf = (s: string) => (s.trim() === '' ? null : /^\d+$/.test(s.trim()) ? Number(s.trim()) : Number.NaN);
  const active = listings.filter((l) => !l.archivedAt);

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={IS_IOS ? 'padding' : undefined}>
      <Bar title={editing ? t('profit:s16.editTitle') : t('profit:s16.title')} onSave={() => save()} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
        <Content>
          <DateRangeField
            label={t('profit:s16.title')}
            fromLabel={t('profit:s16.from')}
            toLabel={t('profit:s16.to')}
            from={draft.from || null}
            to={draft.to || null}
            onChange={(r) => setDraft((d) => ({ ...d, from: r.from ?? '', to: r.to ?? '' }))}
            help={t('profit:s16.rangeHelp', { days: MAX_AD_RANGE_DAYS })}
            error={err.from ?? err.to ?? null}
          />
          <SegmentedControl<AdMode>
            segments={[
              { value: 'byListing', label: t('profit:s16.byListing') },
              { value: 'wholeShop', label: t('profit:s16.wholeShop') },
            ]}
            value={draft.mode}
            onChange={(mode) => setDraft((d) => ({ ...d, mode }))}
          />

          {draft.mode === 'byListing' ? (
            <>
              {draft.rows.map((r) => {
                const name = nameOf(r.listingId);
                const re = err.rows[r.key] ?? {};
                return (
                  <Card key={r.key}>
                    <View style={styles.rowHead}>
                      <FieldShell label={t('profit:s16.listing')} error={re.listing} style={styles.flex}>
                        <ListingSelect name={name} onPress={() => setPickerRow(r.key)} error={!!re.listing} />
                      </FieldShell>
                      {draft.rows.length > 1 ? (
                        <IconButton
                          icon={IconClose}
                          accessibilityLabel={name ? t('profit:s16.removeRow', { name }) : t('profit:s16.removeRowEmpty')}
                          onPress={() => setDraft((d) => removeRow(d, r.key))}
                        />
                      ) : null}
                    </View>
                    <View style={styles.fields}>
                      <MoneyField label={t('profit:s16.spend')} cents={r.spendCents} onChangeCents={(spendCents) => setRow(r.key, { spendCents })} error={re.spend} style={styles.field} />
                      <MoneyField
                        label={t('profit:s16.adRevenue')}
                        cents={r.adRevenueCents}
                        onChangeCents={(adRevenueCents) => setRow(r.key, { adRevenueCents })}
                        error={re.adRevenue}
                        warning={revWarn(r.listingId)}
                        style={styles.field}
                      />
                      <TextField
                        label={t('profit:s16.adOrders')}
                        value={r.adOrders === null || Number.isNaN(r.adOrders) ? '' : String(r.adOrders)}
                        onChangeText={(s) => setRow(r.key, { adOrders: intOf(s) })}
                        keyboardType="number-pad"
                        inputMode="numeric"
                        error={re.adOrders}
                        style={styles.fieldSmall}
                      />
                    </View>
                  </Card>
                );
              })}
              <TextButton label={`+ ${t('profit:s16.addListing')}`} onPress={() => setDraft((d) => addRow(d))} />
              <Card>
                <KeyValue first total label={t('profit:s16.total')} value={money(totals.spendCents)} />
                <KeyValue label={t('profit:s16.adRevenue')} value={money(totals.adRevenueCents)} muted />
                <KeyValue label={t('profit:s16.adOrders')} value={String(totals.adOrders)} muted />
              </Card>
            </>
          ) : (
            <>
              <View style={styles.fields}>
                <MoneyField
                  label={t('profit:s16.spend')}
                  cents={draft.whole.spendCents}
                  onChangeCents={(spendCents) => setDraft((d) => ({ ...d, whole: { ...d.whole, spendCents } }))}
                  error={err.whole.spend}
                  style={styles.field}
                />
                <MoneyField
                  label={t('profit:s16.adRevenue')}
                  cents={draft.whole.adRevenueCents}
                  onChangeCents={(adRevenueCents) => setDraft((d) => ({ ...d, whole: { ...d.whole, adRevenueCents } }))}
                  error={err.whole.adRevenue}
                  warning={revWarn(null)}
                  style={styles.field}
                />
                <TextField
                  label={t('profit:s16.adOrders')}
                  value={draft.whole.adOrders === null || Number.isNaN(draft.whole.adOrders) ? '' : String(draft.whole.adOrders)}
                  onChangeText={(s) => setDraft((d) => ({ ...d, whole: { ...d.whole, adOrders: intOf(s) } }))}
                  keyboardType="number-pad"
                  inputMode="numeric"
                  error={err.whole.adOrders}
                  style={styles.fieldSmall}
                />
              </View>
              {preview ? (
                <Card>
                  {preview.noSales ? (
                    <Txt>{preview.text}</Txt>
                  ) : (
                    <>
                      <Txt style={font(600, 14, 20)}>{t('profit:s16.splitHeading')}</Txt>
                      {preview.rows.map((row, i) => (
                        <KeyValue key={String(row.listingId)} first={i === 0} label={row.name} value={money(row.spendCents)} />
                      ))}
                    </>
                  )}
                </Card>
              ) : null}
            </>
          )}

          <Txt variant="caption" color="inkMuted">
            {t('profit:s15.help')}
          </Txt>
          {editing ? <Button label={t('profit:s16.delete')} variant="destructiveText" onPress={remove} /> : null}
          <Button label={t('common:actions.save')} block onPress={() => save()} />
        </Content>
      </ScrollView>

      <Sheet visible={pickerRow !== null} onClose={() => setPickerRow(null)} title={t('profit:s16.chooseListing')}>
        <ListGroup>
          {active.map((l) => (
            <ListRow
              key={l.id}
              title={l.name}
              selected={draft.rows.find((r) => r.key === pickerRow)?.listingId === l.id}
              onPress={() => {
                if (pickerRow) setRow(pickerRow, { listingId: l.id });
                setPickerRow(null);
              }}
            />
          ))}
        </ListGroup>
      </Sheet>

      <ConfirmDialog
        visible={!!overlaps}
        title={t('profit:s16.overlapTitle')}
        body={(overlaps ?? []).map((o) => o.text).join('\n')}
        cancelLabel={t('profit:s16.changeDates')}
        confirmLabel={t('profit:s16.saveAnyway')}
        destructive={false}
        onCancel={() => setOverlaps(null)}
        onConfirm={() => save(true)}
      />
      {guard}
    </KeyboardAvoidingView>
  );
}

function ListingSelect({ name, onPress, error }: { name: string | null; onPress: () => void; error: boolean }) {
  const { colors, radius } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={name ?? t('profit:s16.chooseListing')}
      style={({ pressed }) => [
        styles.select,
        { borderRadius: radius.btn, borderColor: error ? colors.loss : colors.borderStrong, backgroundColor: pressed ? colors.surface2 : colors.surface },
      ]}
    >
      <Txt numberOfLines={2} style={[font(name ? 500 : 400, 15, 20), styles.flex, { color: name ? colors.ink : colors.inkMuted }]}>
        {name ?? t('profit:s16.chooseListing')}
      </Txt>
      <IconChevronDown color={colors.ink} size={18} strokeWidth={2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 4, paddingRight: 8, minHeight: 52 },
  barTitle: { flex: 1, minWidth: 0 },
  scroll: { paddingBottom: 24 },
  dates: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  rowHead: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  fields: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8 },
  field: { flexGrow: 1, flexBasis: 120 },
  fieldSmall: { flexGrow: 1, flexBasis: 90 },
  select: { minHeight: 48, borderWidth: 1.5, paddingHorizontal: 14, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 8 },
});
