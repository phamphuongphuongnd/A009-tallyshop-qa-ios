import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { errText } from '@/features/shops/components/errors';
import { FormHeader, FormScreen, Pair, useFieldScroll, useLeaveAfterSave } from '@/features/shops/components/layout';
import { themeShopColor } from '@/features/shell';
import { sameForm, type FieldError } from '@/features/shops/logic/common';
import { files } from '@/files';
import { t } from '@/i18n';
import { withLockSuspended } from '@/lock/controller';
import { openOutsideApp } from '@/lock/external';
import { parseId, routes } from '@/routes';
import { router } from '@/services/router';
import { useShopAndPeriod } from '@/state';
import { useTheme } from '@/theme';
import {
  Button,
  ConfirmDialog,
  DateField,
  IconArchive,
  IconCamera,
  IconCheck,
  IconEyeOff,
  IconPlus,
  IconTrash,
  ListGroup,
  ListingThumb,
  ListRow,
  MoneyField,
  Sheet,
  showSnackbar,
  Switch,
  TextButton,
  TextField,
  Txt,
  formatMoney,
} from '@/ui';

import {
  addVariationDraft,
  costSnapshotOf,
  rebaseCosts,
  LABOR_MINUTES_MAX,
  LISTING_NAME_MAX,
  listingWarnings,
  removeVariationDraft,
  undoRemoveVariation,
  updateVariationDraft,
  type ListingForm,
  type VariationDraft,
} from '../logic/listingForm';
import { listingActions, useListing, useListingCostSnapshot, useListingDeleteInfo, useListingInitialForm } from '../logic/hooks';
import type { CostApply } from '../logic/listingService';

const FIELD_ORDER = ['shop', 'name', 'etsyListingId', 'unitCostCents', 'costFrom', 'variations', 'defaultLabelCents', 'laborMinutes'] as const;

/**
 * S-08 Listing editor (F-04, F-14): photo, name, Etsy ID + SKU, price, unit cost ($0 warns) + "Cost applies from",
 * variations (edit in a sheet; with orders only rename / hide), default label, labor minutes (shop counts labor),
 * archive / delete. A cost change on a listing with orders asks "Apply the new cost to: Orders from today / All orders".
 */
export default function ListingEditorScreen() {
  const params = useLocalSearchParams<{ id?: string; shopId?: string }>();
  const id = parseId(params.id) ?? undefined;
  const sp = useShopAndPeriod();
  const listing = useListing(id);
  const preset = parseId(params.shopId) ?? sp.shop?.id ?? sp.activeShops[0]?.id ?? null;
  const [newShopId, setNewShopId] = useState<number | null>(preset);
  const shopId = id !== undefined ? (listing?.shopId ?? null) : newShopId;
  const initial = useListingInitialForm(shopId ?? 0, id);
  if (shopId === null || !initial || (id !== undefined && !listing)) return null;
  return (
    <ListingEditor
      key={id ?? 'new'}
      id={id}
      shopId={shopId}
      initial={initial.form}
      showLabor={initial.showLabor}
      photoPath={listing?.photoPath ?? null}
      needsCost={!!listing?.needsCost}
      shopColor={sp.shops.find((s) => s.id === shopId)?.color ?? 'moss'}
      shopPicker={id === undefined && sp.isAll && sp.activeShops.length > 1 ? { shops: sp.activeShops, set: setNewShopId } : null}
    />
  );
}

type ShopPick = { shops: { id: number; name: string; color: Parameters<typeof themeShopColor>[0] }[]; set: (id: number) => void };

function ListingEditor({
  id,
  shopId,
  initial,
  showLabor,
  photoPath,
  needsCost,
  shopColor,
  shopPicker,
}: {
  id?: number;
  shopId: number;
  initial: ListingForm;
  showLabor: boolean;
  photoPath: string | null;
  /** CSV listing flagged "Needs unit cost". */
  needsCost: boolean;
  shopColor: Parameters<typeof themeShopColor>[0];
  shopPicker: ShopPick | null;
}) {
  const { colors } = useTheme();
  const [form, setForm] = useState(initial);
  const latest = useRef(initial);
  // What the form started from (B-32): cost fields count as changed only against this, never against the database.
  const [baseline, setBaseline] = useState(initial);
  const baseRef = useRef(initial);
  const snapshot = useListingCostSnapshot(id);
  const snapshotKey = snapshot ? JSON.stringify(snapshot) : null;
  useEffect(() => {
    // S-09 (opened from this editor) saved a cost row: untouched cost fields follow the database, edited ones stay.
    if (!snapshot || snapshotKey === JSON.stringify(costSnapshotOf(baseRef.current))) return;
    const r = rebaseCosts(latest.current, baseRef.current, snapshot);
    latest.current = r.form;
    baseRef.current = r.baseline;
    setForm(r.form);
    setBaseline(r.baseline);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the snapshot's content
  }, [snapshotKey]);
  const [errors, setErrors] = useState<Partial<Record<string, FieldError>>>({});
  const [busy, setBusy] = useState(false);
  const [costAsk, setCostAsk] = useState<{ orders: number; choice: CostApply } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { saved, leave } = useLeaveAfterSave();
  const scroll = useFieldScroll();
  const isNew = id === undefined;
  const dirty = !sameForm(baseline, form) && !saved;

  const update = (next: ListingForm) => {
    latest.current = next;
    setForm(next);
  };
  const set = <K extends keyof ListingForm>(k: K, v: ListingForm[K]) => {
    update({ ...latest.current, [k]: v });
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };
  const check = (k: string) => setErrors((e) => ({ ...e, [k]: (listingActions.validate(shopId, latest.current, id) as Partial<Record<string, FieldError>>)[k] }));

  const finish = async (costApply?: CostApply) => {
    setBusy(true);
    const r = await listingActions.save(shopId, latest.current, { id, costApply, baseline: baseRef.current });
    setBusy(false);
    if (!r.ok) {
      setErrors(r.errors);
      scroll.scrollToFirst(r.errors, FIELD_ORDER);
      return;
    }
    if (r.value.photoFailed) showSnackbar({ message: t('listings:s08.photoFailed') });
    else if (r.value.recalculated > 0) showSnackbar({ message: t('listings:s08.recalculated', { count: r.value.recalculated }) });
    leave(() => router.back());
  };

  const save = () => {
    const e = listingActions.validate(shopId, latest.current, id);
    if (Object.keys(e).length) {
      setErrors(e);
      scroll.scrollToFirst(Object.keys(e).some((k) => k.startsWith('variation.')) ? { ...e, variations: true } : e, FIELD_ORDER);
      return;
    }
    if (id !== undefined) {
      const plan = listingActions.plan(id, latest.current, baseRef.current);
      if (plan.needsCostChoice) {
        setCostAsk({ orders: plan.orders, choice: 'fromToday' });
        return;
      }
    }
    void finish();
  };

  const pickPhoto = (camera: boolean) =>
    // The permission dialog, camera and photo picker are system screens: App lock stays off while they are open (B-41).
    withLockSuspended(async () => {
      const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        // B-38: never silent. Refused once or blocked for good (Android stops asking after the 2nd refusal), the way out
        // is the phone's Settings page for this app.
        showSnackbar({
          message: t(camera ? 'listings:s08.cameraOff' : 'listings:s08.libraryOff'),
          actionLabel: t('listings:s08.openSettings'),
          onAction: () => void openOutsideApp(() => Linking.openSettings()).catch(() => {}),
          duration: 8000,
        });
        return;
      }
      const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, allowsEditing: true, aspect: [1, 1] };
      const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      if (!res.canceled && res.assets?.[0]) set('photo', { uri: res.assets[0].uri });
    });
  const photoUri = form.photo === 'remove' ? null : form.photo ? form.photo.uri : photoPath ? files.uri(photoPath) : null;

  const removeVariation = (key: string) => {
    const r = removeVariationDraft(latest.current, key);
    if (!r.ok) {
      setErrors((e) => ({ ...e, [`variation.${key}.name`]: r.error }));
      return;
    }
    update(r.form);
    setEditing(null);
    const removed = r.removed;
    showSnackbar({ message: t('listings:s08.variationRemoved'), actionLabel: t('common:actions.undo'), onAction: () => update(undoRemoveVariation(latest.current, removed)) });
  };

  /** Closing the sheet of a new, still empty variation drops it (A008 B-62: no empty rows left behind). */
  const closeVariation = () => {
    const d = latest.current.variations.find((v) => v.key === editing);
    if (d && d.id === null && !d.name.trim() && d.unitCostCents === null) {
      update({ ...latest.current, variations: latest.current.variations.filter((v) => v.key !== d.key) });
    }
    setEditing(null);
  };

  const warn = listingWarnings(form, { needsCost });
  const editingDraft = editing ? form.variations.find((v) => v.key === editing) : undefined;

  return (
    <FormScreen
      id="S-08"
      dirty={dirty}
      scrollRef={scroll.scrollRef}
      header={
        <FormHeader
          title={isNew ? t('listings:s08.newTitle') : t('listings:s08.title')}
          close="close"
          onClose={() => router.back()}
          action={t('listings:s08.save')}
          onAction={busy ? undefined : save}
          actionDisabled={busy}
        />
      }
    >
      {shopPicker ? (
        <View style={styles.block} onLayout={scroll.at('shop')}>
          <Txt variant="label">{t('listings:s08.shop')}</Txt>
          <ListGroup>
            {shopPicker.shops.map((s) => (
              <ListRow
                key={s.id}
                leading={<View style={[styles.dot, { backgroundColor: colors[themeShopColor(s.color)] }]} />}
                title={s.name}
                selected={s.id === shopId}
                value={s.id === shopId ? <IconCheck color={colors.primary} size={20} /> : undefined}
                onPress={() => shopPicker.set(s.id)}
              />
            ))}
          </ListGroup>
        </View>
      ) : null}

      <View style={styles.photoRow}>
        <View accessibilityLabel={t('listings:s08.photoA11y')}>
          <ListingThumb name={form.name || '?'} photoUri={photoUri} shopColor={themeShopColor(shopColor)} size={72} />
        </View>
        {photoUri ? (
          <>
            <Button variant="secondary" size="sm" icon={IconCamera} label={t('listings:s08.photoChange')} onPress={() => pickPhoto(false)} />
            <TextButton tone="loss" label={t('listings:s08.photoRemove')} onPress={() => set('photo', photoPath ? 'remove' : null)} />
          </>
        ) : (
          <View style={styles.photoBtns}>
            <Button variant="secondary" size="sm" label={t('listings:s08.photoChoose')} onPress={() => pickPhoto(false)} />
            <Button variant="secondary" size="sm" icon={IconCamera} label={t('listings:s08.photoTake')} onPress={() => pickPhoto(true)} />
          </View>
        )}
      </View>

      <View onLayout={scroll.at('name')}>
        <TextField
          label={t('listings:s08.name')}
          value={form.name}
          onChangeText={(v) => set('name', v)}
          onBlur={() => check('name')}
          maxLength={LISTING_NAME_MAX + 20}
          error={errText(errors.name)}
        />
      </View>
      <View onLayout={scroll.at('etsyListingId')}>
        <Pair>
          <TextField
            label={t('listings:s08.etsyId')}
            optional
            value={form.etsyListingId}
            onChangeText={(v) => set('etsyListingId', v)}
            onBlur={() => check('etsyListingId')}
            keyboardType="number-pad"
            error={errText(errors.etsyListingId)}
            help={t('listings:s08.etsyIdHelp')}
          />
          <TextField label={t('listings:s08.sku')} optional value={form.sku} onChangeText={(v) => set('sku', v)} autoCapitalize="characters" autoCorrect={false} />
        </Pair>
      </View>
      <MoneyField
        label={t('listings:s08.price')}
        optional
        cents={form.priceCents}
        onChangeCents={(c) => set('priceCents', c)}
        error={errText(errors.priceCents)}
      />
      <View onLayout={scroll.at('unitCostCents')}>
        <MoneyField
          label={t('listings:s08.unitCost')}
          cents={form.unitCostCents}
          onChangeCents={(c) => set('unitCostCents', c)}
          onBlur={() => check('unitCostCents')}
          error={errText(errors.unitCostCents)}
          warning={errText(warn.unitCostCents)}
          help={t('listings:s08.unitCostHelp')}
        />
      </View>
      <View style={styles.block} onLayout={scroll.at('costFrom')}>
        <DateField
          label={t('listings:s08.costFrom')}
          value={form.costFrom}
          allowBeginning
          beginningLabel={t('listings:s08.fromBeginning')}
          onChange={(v) => set('costFrom', v)}
          error={errText(errors.costFrom)}
        />
      </View>
      {!isNew ? (
        <ListGroup>
          <ListRow title={t('listings:s08.history')} subtitle={t('listings:s08.historySub')} chevron onPress={() => router.push(routes.unitCosts(id!))} />
        </ListGroup>
      ) : null}

      <View style={styles.block} onLayout={scroll.at('variations')}>
        <Txt variant="label">{t('listings:s08.variations')}</Txt>
        <ListGroup>
          {form.variations.map((v) => (
            <VariationRow key={v.key} v={v} error={errText(errors[`variation.${v.key}.name`] ?? errors[`variation.${v.key}.unitCostCents`])} onPress={() => setEditing(v.key)} />
          ))}
          <ListRow
            icon={IconPlus}
            title={t('listings:s08.addVariation')}
            onPress={() => {
              const next = addVariationDraft(latest.current);
              update(next);
              setEditing(next.variations[next.variations.length - 1].key);
            }}
          />
        </ListGroup>
        <Txt variant="caption" color="inkMuted">
          {t('listings:s08.variationsHelp')}
        </Txt>
      </View>

      <MoneyField
        label={t('listings:s08.defaultLabel')}
        cents={form.defaultLabelCents}
        onChangeCents={(c) => set('defaultLabelCents', c)}
        help={t('listings:s08.defaultLabelHelp')}
        error={errText(errors.defaultLabelCents)}
        warning={errText(warn.defaultLabelCents)}
      />
      {showLabor ? (
        <View onLayout={scroll.at('laborMinutes')}>
          <TextField
            label={t('listings:s08.laborMinutes')}
            value={form.laborMinutes === null ? '' : String(form.laborMinutes)}
            onChangeText={(s) => {
              const d = s.replace(/\D/g, '').slice(0, String(LABOR_MINUTES_MAX).length);
              set('laborMinutes', d ? Number(d) : null);
            }}
            keyboardType="number-pad"
            suffix={t('listings:s08.laborMinutesSuffix')}
            error={errText(errors.laborMinutes)}
          />
        </View>
      ) : null}

      {!isNew ? <ArchiveDelete id={id!} onArchived={() => leave(() => router.back())} confirm={confirmDelete} setConfirm={setConfirmDelete} /> : null}

      <ConfirmDialog
        visible={!!costAsk}
        title={t('listings:s08.costApplyTitle')}
        body={costAsk ? t('listings:s08.costApplyBody', { count: costAsk.orders }) : undefined}
        confirmLabel={t('listings:s08.apply')}
        busy={busy}
        onCancel={() => setCostAsk(null)}
        onConfirm={() => {
          const choice = costAsk?.choice ?? 'fromToday';
          setCostAsk(null);
          void finish(choice);
        }}
      >
        <ListGroup>
          {(['fromToday', 'allOrders'] as const).map((c) => (
            <Radio
              key={c}
              label={c === 'fromToday' ? t('listings:s08.costApplyFromToday') : t('listings:s08.costApplyAllOrders')}
              on={costAsk?.choice === c}
              onPress={() => setCostAsk((a) => (a ? { ...a, choice: c } : a))}
            />
          ))}
        </ListGroup>
      </ConfirmDialog>

      <Sheet visible={!!editingDraft} onClose={closeVariation} title={t('listings:s08.variationTitle')} action={{ label: t('common:actions.done'), onPress: closeVariation }}>
        {editingDraft ? (
          <VariationEditor
            v={editingDraft}
            errors={errors}
            onChange={(patch) => update(updateVariationDraft(latest.current, editingDraft.key, patch))}
            onRemove={() => removeVariation(editingDraft.key)}
          />
        ) : null}
      </Sheet>
    </FormScreen>
  );
}

function VariationRow({ v, error, onPress }: { v: VariationDraft; error: string | null; onPress: () => void }) {
  const { colors } = useTheme();
  const sub = error ?? (v.unitCostCents === null ? t('listings:s08.variationUsesListing') : t('listings:s08.variationUnitCost', { amount: formatMoney(v.unitCostCents) }));
  return (
    <ListRow
      title={v.name || t('listings:s08.newVariationName')}
      subtitle={sub}
      value={v.hidden ? <IconEyeOff color={colors.inkMuted} size={18} /> : undefined}
      chevron
      onPress={onPress}
      accessibilityLabel={t('listings:s08.variationMore', { name: v.name || t('listings:s08.newVariationName') })}
      accessibilityHint={v.hidden ? t('listings:s08.hidden') : undefined}
    />
  );
}

function VariationEditor({
  v,
  errors,
  onChange,
  onRemove,
}: {
  v: VariationDraft;
  errors: Partial<Record<string, FieldError>>;
  onChange: (patch: Partial<Pick<VariationDraft, 'name' | 'unitCostCents' | 'hidden'>>) => void;
  onRemove: () => void;
}) {
  return (
    <View style={styles.block}>
      <TextField label={t('listings:s08.variationName')} value={v.name} onChangeText={(name) => onChange({ name })} error={errText(errors[`variation.${v.key}.name`])} />
      <MoneyField
        label={t('listings:s08.variationCost')}
        cents={v.unitCostCents}
        onChangeCents={(unitCostCents) => onChange({ unitCostCents })}
        error={errText(errors[`variation.${v.key}.unitCostCents`])}
      />
      <ListGroup>
        <ListRow
          title={t('listings:s08.variationHide')}
          subtitle={t('listings:s08.variationHideHelp')}
          value={<Switch value={v.hidden} onValueChange={(hidden) => onChange({ hidden })} accessibilityLabel={t('listings:s08.variationHide')} />}
        />
      </ListGroup>
      {v.orders > 0 ? (
        <Txt variant="caption" color="inkMuted">
          {errText({ code: 'variationHasOrders', params: { count: v.orders } })}
        </Txt>
      ) : (
        <Button variant="destructiveText" icon={IconTrash} label={t('listings:s08.removeVariation')} onPress={onRemove} />
      )}
    </View>
  );
}

function Radio({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={label} style={styles.radioRow}>
      <View style={[styles.radio, { borderColor: on ? colors.primary : colors.borderStrong }]}>{on ? <View style={[styles.radioIn, { backgroundColor: colors.primary }]} /> : null}</View>
      <Txt style={styles.flex}>{label}</Txt>
    </Pressable>
  );
}

/** Archive (Undo) · Delete only without orders, else "Archive instead — this listing has 7 orders.". */
function ArchiveDelete({ id, onArchived, confirm, setConfirm }: { id: number; onArchived: () => void; confirm: boolean; setConfirm: (v: boolean) => void }) {
  const info = useListingDeleteInfo(id);
  if (!info) return null;
  const archive = () => {
    const r = listingActions.archive(id);
    if (!r.ok) return;
    showSnackbar({ message: t('listings:s06.archived'), actionLabel: t('common:actions.undo'), onAction: () => listingActions.undoArchive(id) });
    onArchived();
  };
  return (
    <View style={styles.block}>
      <ListGroup>
        <ListRow
          icon={IconArchive}
          title={t('listings:s08.archive')}
          subtitle={info.canDelete ? undefined : (errText({ code: 'listingHasOrders', params: { count: info.orders } }) ?? undefined)}
          onPress={archive}
        />
      </ListGroup>
      {info.canDelete ? <Button variant="destructiveText" icon={IconTrash} label={t('listings:s08.delete')} onPress={() => setConfirm(true)} /> : null}
      <ConfirmDialog
        visible={confirm}
        title={t('listings:s08.deleteTitle', { name: info.name })}
        body={t('listings:s08.deleteBody')}
        confirmLabel={t('listings:s08.delete')}
        destructive
        onCancel={() => setConfirm(false)}
        onConfirm={() => {
          const r = listingActions.delete(id);
          setConfirm(false);
          if (!r.ok) {
            showSnackbar({ message: errText(r.errors.form) ?? '' });
            return;
          }
          showSnackbar({ message: t('listings:s08.deleted') });
          onArchived();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 8 },
  flex: { flex: 1 },
  dot: { width: 10, height: 10, borderRadius: 5, marginHorizontal: 12 },
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  photoBtns: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, flexShrink: 1 },
  radioRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 14 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioIn: { width: 12, height: 12, borderRadius: 6 },
});
