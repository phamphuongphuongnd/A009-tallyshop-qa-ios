import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useShopFeeSummary } from '@/features/fees/logic/hooks';
import { GUIDE } from '@/features/guide/articles';
import { leaveFirstShop } from '@/features/onboarding';
import { t } from '@/i18n';
import { parseId, routes } from '@/routes';
import { router } from '@/services/router';
import { useShopAndPeriod } from '@/state';
import { useTheme } from '@/theme';
import {
  Button,
  ConfirmDialog,
  DateField,
  IconArchive,
  IconCheck,
  IconTrash,
  ListGroup,
  Overline,
  TextButton,
  ListRow,
  MoneyField,
  SegmentedControl,
  showSnackbar,
  Switch,
  TextField,
  Txt,
} from '@/ui';

import { errText } from '../components/errors';
import { SignedMoneyField } from '../components/fields';
import { FormHeader, FormScreen, Pair, useFieldScroll, useLeaveAfterSave } from '../components/layout';
import { themeShopColor } from '@/features/shell';
import { formatShortDate, sameForm, type FieldError } from '../logic/common';
import { shopActions, useShopDeleteInfo, useShopInitialForm } from '../logic/hooks';
import { deleteNameMatches, SHOP_COLORS, SHOP_NAME_MAX, type OffsiteChoice, type ShopField, type ShopForm } from '../logic/shopService';

const FIELD_ORDER: readonly ShopField[] = ['name', 'trackFrom', 'openingBalanceCents', 'laborRateCents'];

/**
 * S-02 Shop editor (F-02, F-14). New shop: full screen with "Create shop" at the bottom (`?first=1` right after
 * onboarding → Overview after create). Edit: ✕ + "Save" in the header, labor, fee schedule, archive, delete.
 */
export default function ShopEditorScreen() {
  const params = useLocalSearchParams<{ id?: string; first?: string }>();
  const id = parseId(params.id) ?? undefined;
  const initial = useShopInitialForm(id);
  if (!initial) return null;
  return <ShopEditor key={id ?? 'new'} id={id} first={params.first === '1'} initial={initial} />;
}

function ShopEditor({ id, first, initial }: { id?: number; first: boolean; initial: ShopForm }) {
  const { colors } = useTheme();
  const { setShop } = useShopAndPeriod();
  const [form, setForm] = useState(initial);
  // Latest values for blur checks (onBlur can run before the re-render of the last keystroke).
  const latest = useRef(initial);
  const [errors, setErrors] = useState<Partial<Record<string, FieldError>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { saved, leave } = useLeaveAfterSave();
  const scroll = useFieldScroll();
  const isNew = id === undefined;
  const dirty = !sameForm(initial, form) && !saved;

  const set = <K extends keyof ShopForm>(k: K, v: ShopForm[K]) => {
    latest.current = { ...latest.current, [k]: v };
    setForm(latest.current);
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };
  const checkField = (k: ShopField) => {
    const e = shopActions.validate(latest.current, id)[k];
    setErrors((cur) => ({ ...cur, [k]: e }));
  };

  const save = () => {
    const r = shopActions.save(latest.current, id);
    if (!r.ok) {
      setErrors(r.errors);
      setFormError(errText(r.errors.form));
      scroll.scrollToFirst(r.errors, FIELD_ORDER);
      return;
    }
    if (isNew) {
      setShop(r.value.shop.id);
      leave(() => (first ? router.replace(routes.overview()) : router.back()));
      return;
    }
    if (r.value.feeVersionFrom) showSnackbar({ message: t('listings:s02.offsiteNewVersion', { date: formatShortDate(r.value.feeVersionFrom) }) });
    leave(() => router.back());
  };

  const archive = () => {
    if (id === undefined) return;
    const r = shopActions.archive(id);
    if (!r.ok) {
      setFormError(errText(r.errors.form));
      return;
    }
    const undo = r.value;
    showSnackbar({
      message: t('listings:s02.archived', { name: initial.name }),
      actionLabel: t('common:actions.undo'),
      onAction: () => shopActions.undoArchive(undo),
    });
    leave(() => router.back());
  };

  const offsiteSegments: { value: OffsiteChoice; label: string }[] = [
    { value: 'under10k', label: t('listings:s02.offsiteUnder10k') },
    { value: 'over10k', label: t('listings:s02.offsiteOver10k') },
    { value: 'optedOut', label: t('listings:s02.offsiteOptedOut') },
  ];

  return (
    <FormScreen
      id="S-02"
      dirty={dirty}
      scrollRef={scroll.scrollRef}
      header={
        <FormHeader
          title={isNew ? t('listings:s02.createTitle') : t('listings:s02.editTitle')}
          close={isNew ? 'back' : 'close'}
          onClose={first ? () => router.replace(leaveFirstShop()) : () => router.back()}
          action={isNew ? undefined : t('listings:s02.save')}
          onAction={save}
        />
      }
      footer={isNew ? <Button label={t('listings:s02.create')} onPress={save} /> : undefined}
    >
      <View onLayout={scroll.at('name')}>
        <TextField
          label={t('listings:s02.name')}
          value={form.name}
          onChangeText={(v) => set('name', v)}
          onBlur={() => checkField('name')}
          maxLength={SHOP_NAME_MAX + 10}
          autoCapitalize="words"
          error={errText(errors.name)}
        />
      </View>
      <TextField
        label={t('listings:s02.etsyShop')}
        optional
        value={form.etsyShop}
        onChangeText={(v) => set('etsyShop', v)}
        placeholder={t('listings:s02.etsyShopPlaceholder')}
        autoCapitalize="none"
        autoCorrect={false}
        help={t('listings:s02.etsyShopHelp')}
      />
      <View style={styles.block}>
        <Txt variant="label">{t('listings:s02.color')}</Txt>
        <View style={styles.dots} accessibilityRole="radiogroup">
          {SHOP_COLORS.map((c) => {
            const on = form.color === c;
            return (
              <Pressable
                key={c}
                onPress={() => set('color', c)}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={t('listings:s02.colorA11y', { color: t(`listings:s02.colors.${c}`) })}
                style={styles.dotFrame}
              >
                <View style={[styles.dotRing, { borderColor: on ? colors[themeShopColor(c)] : 'transparent' }]}>
                  <View style={[styles.dot, { backgroundColor: colors[themeShopColor(c)] }]}>
                    {on ? <IconCheck color="#ffffff" size={18} strokeWidth={3} /> : null}
                  </View>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>
      <View style={styles.block}>
        <Txt variant="label">{t('listings:s02.offsite')}</Txt>
        <SegmentedControl segments={offsiteSegments} value={form.offsite} onChange={(v) => set('offsite', v)} accessibilityLabel={t('listings:s02.offsite')} />
        <Txt variant="caption" color="inkMuted">
          {t('listings:s02.optedOutHelp')}
        </Txt>
        <GuideLink label={t('listings:s02.guideOffsite')} slug={GUIDE.offsiteAds} />
      </View>
      <View onLayout={scroll.at('trackFrom')}>
        <Pair>
          <DateField label={t('listings:s02.trackFrom')} value={form.trackFrom} onChange={(v) => v && set('trackFrom', v)} error={errText(errors.trackFrom)} />
          <SignedMoneyField
            label={t('listings:s02.openingBalance')}
            cents={form.openingBalanceCents}
            onChangeCents={(c) => set('openingBalanceCents', c)}
          />
        </Pair>
        <Txt variant="caption" color="inkMuted" style={styles.help}>
          {t('listings:s02.openingBalanceHelp')}
        </Txt>
      </View>
      <View onLayout={scroll.at('laborRateCents')}>
        <ListGroup>
          <ListRow
            title={t('listings:s02.labor')}
            subtitle={t('listings:s02.laborHelp')}
            value={<Switch value={form.laborOn} onValueChange={(v) => set('laborOn', v)} accessibilityLabel={t('listings:s02.labor')} />}
          />
          {!isNew ? <FeeScheduleRow shopId={id!} /> : null}
        </ListGroup>
        {form.laborOn ? (
          <View style={[styles.rateRow, styles.help]}>
            <MoneyField
              label={t('listings:s02.laborRate')}
              cents={form.laborRateCents}
              onChangeCents={(c) => set('laborRateCents', c)}
              error={errText(errors.laborRateCents)}
              style={styles.flex}
            />
            <Txt color="inkMuted" style={styles.rateSuffix} importantForAccessibility="no">
              {t('listings:s02.laborRateSuffix')}
            </Txt>
          </View>
        ) : null}
        <GuideLink label={t('listings:s02.guideLabor')} slug={GUIDE.labor} />
      </View>
      {formError ? (
        <Txt color="loss" accessibilityLiveRegion="assertive" accessibilityRole="alert">
          {formError}
        </Txt>
      ) : null}
      {!isNew ? (
        <>
          <Overline>{t('listings:s02.dangerZone')}</Overline>
          <ListGroup>
            <ListRow icon={IconArchive} title={t('listings:s02.archive')} subtitle={t('listings:s02.archiveHelp')} onPress={archive} />
          </ListGroup>
          <DeleteShop id={id!} name={initial.name} open={deleting} setOpen={setDeleting} onDeleted={() => leave(() => router.back())} />
        </>
      ) : null}
    </FormScreen>
  );
}

/** Link straight to the Guide article that explains a setting (S-25: "other screens link to the article"). */
function GuideLink({ label, slug }: { label: string; slug: string }) {
  return (
    <View style={styles.guide}>
      <TextButton size="sm" label={label} onPress={() => router.push(routes.guideArticle(slug))} />
    </View>
  );
}

/** "Fee schedule · US standard · since the beginning" → S-20. */
function FeeScheduleRow({ shopId }: { shopId: number }) {
  const summary = useShopFeeSummary(shopId);
  const sub = summary
    ? summary.fromText
      ? t('listings:s02.feeScheduleSince', { label: summary.label, date: summary.fromText })
      : t('listings:s02.feeScheduleSinceBeginning', { label: summary.label })
    : undefined;
  return <ListRow title={t('listings:s02.feeSchedule')} subtitle={sub} chevron onPress={() => router.push(routes.feeSchedules(shopId))} />;
}

/** "Delete shop" → typed-name confirmation; the only shop: disabled + "You need at least one shop.". */
function DeleteShop({ id, name, open, setOpen, onDeleted }: { id: number; name: string; open: boolean; setOpen: (v: boolean) => void; onDeleted: () => void }) {
  const info = useShopDeleteInfo(id);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  if (!info) return null;
  const close = () => {
    setOpen(false);
    setTyped('');
    setError(null);
  };
  return (
    <View style={styles.block}>
      <Button variant="destructive" icon={IconTrash} label={t('listings:s02.delete')} disabled={!info.canDelete} onPress={() => setOpen(true)} />
      {!info.canDelete ? (
        <Txt variant="caption" color="inkMuted" align="center">
          {t('listings:s02.needOneShop')}
        </Txt>
      ) : null}
      <ConfirmDialog
        visible={open}
        title={t('listings:s02.deleteTitle', { name: info.name })}
        body={t('listings:s02.deleteBody', {
          name: info.name,
          orders: t('listings:s02.deleteOrders', { count: info.orders }),
          listings: t('listings:s02.deleteListings', { count: info.listings }),
        })}
        confirmLabel={t('listings:s02.deleteConfirm')}
        destructive
        confirmDisabled={!deleteNameMatches(name, typed)}
        onCancel={close}
        onConfirm={() => {
          const r = shopActions.delete(id, typed);
          if (!r.ok) {
            setError(errText(r.errors.confirm ?? r.errors.form));
            return;
          }
          close();
          showSnackbar({ message: t('listings:s02.deleted', { name: info.name }) });
          onDeleted();
        }}
      >
        <TextField label={t('listings:s02.deleteTypeName')} value={typed} onChangeText={setTyped} autoCapitalize="none" autoCorrect={false} error={error} />
      </ConfirmDialog>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 8 },
  help: { marginTop: 6 },
  flex: { flex: 1 },
  rateRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  rateSuffix: { paddingBottom: 14 },
  guide: { alignItems: 'flex-start', marginLeft: -8 },
  dots: { flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  dotFrame: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  dotRing: { width: 42, height: 42, borderRadius: 21, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
