import DateTimePicker, { DateTimePickerAndroid, type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { Percent } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { themeShopColor } from '@/features/shell';
import { t } from '@/i18n';
import { WEEKDAYS, formatTime12, toHhmm, useReminderSettings, weekdayName, type Reminders } from '@/notifications';
import { routes } from '@/routes';
import { router } from '@/services/router';
import { useShopAndPeriod } from '@/state';
import { useTheme } from '@/theme';
import { IS_ANDROID } from '@/ui/platform';
import { Button, ConfirmDialog, ListGroup, ListRow, Overline, ReminderCard, Sheet, Switch, Txt, showSnackbar, IconCheck, IconAllShops, IconAppearance, IconArchive, IconBell, IconClock, IconDownload, IconFile, IconGuide, IconInfo, IconLock, IconShieldCheck, IconShop } from '@/ui';

import {
  APPEARANCE_OPTIONS,
  aboutInfo,
  appearanceLabel,
  settingsActions,
  shopSettingsRoute,
  useAppearance,
  useSettingsSummary,
  type Appearance,
  type ShopSettingsRow,
} from '../index';
import { Page } from './Page';

/** S-22 Settings (mockup "S-22 · Settings"): Shop · App · Help groups, Delete all data alone at the bottom. */
export default function SettingsScreen() {
  const summary = useSettingsSummary();
  const appearance = useAppearance();
  const reminders = useReminderSettings();
  const { colors } = useTheme();
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [weeklyOpen, setWeeklyOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [pickFor, setPickFor] = useState<ShopSettingsRow | null>(null);
  const sp = useShopAndPeriod();
  const about = aboutInfo();
  const r = reminders.reminders;

  const saveReminders = async (next: Reminders) => {
    await reminders.save(next);
  };

  const sample = () => {
    if (summary.sample === 'remove') {
      setConfirmRemove(true);
      return;
    }
    settingsActions.loadSamples();
    showSnackbar({ message: t('system:s22.sampleLoaded') });
  };

  /** Fee schedule / Overheads / Labor: the shop on screen, or "Which shop?" first at All shops (§4). */
  const openShopRow = (row: ShopSettingsRow) => {
    if (summary.shopId != null) router.push(shopSettingsRoute(row, summary.shopId));
    else if (summary.askShop) setPickFor(row);
  };
  const hasShop = summary.shopId != null || summary.askShop;
  const shopSubtitle = (v: string | null) => (summary.askShop ? t('system:s22.chooseShop') : (v ?? undefined));

  return (
    <Page id="S-22" title={t('system:s22.title')}>
      <Overline>{t('system:s22.sections.shop')}</Overline>
      <ListGroup>
        <ListRow icon={IconShop} title={t('system:s22.shops')} subtitle={summary.shops} chevron onPress={() => router.push(routes.shops())} />
        {hasShop ? (
          <ListRow icon={Percent} title={t('system:s22.feeSchedule')} subtitle={shopSubtitle(summary.feeSchedule)} chevron onPress={() => openShopRow('feeSchedule')} />
        ) : null}
        {hasShop ? (
          <ListRow icon={IconArchive} title={t('system:s22.overheads')} subtitle={shopSubtitle(summary.overheads)} chevron onPress={() => openShopRow('overheads')} />
        ) : null}
        {hasShop ? <ListRow icon={IconClock} title={t('system:s22.labor')} subtitle={shopSubtitle(summary.labor)} chevron onPress={() => openShopRow('labor')} /> : null}
        <ListRow icon={IconDownload} title={t('system:s22.reports')} chevron onPress={() => router.push(routes.reports())} />
      </ListGroup>

      <Overline>{t('system:s22.sections.app')}</Overline>
      {reminders.blocked ? (
        <ReminderCard
          icon={IconBell}
          text={t('system:s22.notificationsOff')}
          action={reminders.canAsk ? t('system:s22.allowNotifications') : t('system:s22.openPhoneSettings')}
          onAction={() => void reminders.allow()}
        />
      ) : null}
      <ListGroup>
        <ListRow
          icon={IconBell}
          title={t('system:s22.weeklyAds')}
          subtitle={summary.weeklyAds}
          onPress={r.weeklyAds ? () => setWeeklyOpen(true) : undefined}
          accessibilityHint={r.weeklyAds ? t('system:s22.weeklyAdsHint') : undefined}
          value={
            <Switch
              value={r.weeklyAds}
              onValueChange={(on) => void saveReminders({ ...r, weeklyAds: on })}
              accessibilityLabel={t('system:s22.weeklyAds')}
            />
          }
        />
        <ListRow
          icon={IconBell}
          title={t('system:s22.backupReminder')}
          value={
            <Switch value={r.backup} onValueChange={(on) => void saveReminders({ ...r, backup: on })} accessibilityLabel={t('system:s22.backupReminder')} />
          }
        />
        <ListRow icon={IconAppearance} title={t('system:s22.appearanceTitle')} subtitle={appearanceLabel(appearance)} chevron onPress={() => setAppearanceOpen(true)} />
        <ListRow icon={IconLock} title={t('system:s22.appLock')} subtitle={summary.appLock} chevron onPress={() => router.push(routes.appLock())} />
        <ListRow icon={IconShieldCheck} title={t('system:s22.backup')} subtitle={summary.backup} chevron onPress={() => router.push(routes.backup())} />
      </ListGroup>

      <Overline>{t('system:s22.sections.help')}</Overline>
      <ListGroup>
        <ListRow
          icon={IconAllShops}
          title={t('system:s22.sampleData')}
          subtitle={summary.sample === 'remove' ? t('system:s22.removeSample') : t('system:s22.loadSample')}
          chevron
          onPress={sample}
        />
        <ListRow icon={IconGuide} title={t('system:s22.guide')} chevron onPress={() => router.push(routes.guide())} />
        <ListRow icon={IconFile} title={t('system:s22.legal')} chevron onPress={() => router.push(routes.legal())} />
        <ListRow icon={IconInfo} title={t('system:s22.about')} subtitle={about.line} />
      </ListGroup>

      <View style={styles.danger}>
        <Button variant="destructiveText" block label={t('system:s22.deleteAll')} onPress={() => router.push(routes.deleteAll())} />
      </View>

      <Sheet visible={appearanceOpen} onClose={() => setAppearanceOpen(false)} title={t('system:s22.appearanceTitle')}>
        <ListGroup>
          {APPEARANCE_OPTIONS.map((v: Appearance) => (
            <ListRow
              key={v}
              title={appearanceLabel(v)}
              selected={v === appearance}
              value={v === appearance ? <IconCheck color={colors.primary} size={20} /> : undefined}
              onPress={() => {
                settingsActions.setAppearance(v);
                setAppearanceOpen(false);
              }}
            />
          ))}
        </ListGroup>
      </Sheet>

      <Sheet visible={pickFor != null} onClose={() => setPickFor(null)} title={t('system:s22.whichShop')}>
        <ListGroup>
          {sp.activeShops.map((shop) => (
            <ListRow
              key={shop.id}
              leading={<View style={[styles.dot, { backgroundColor: colors[themeShopColor(shop.color)] }]} />}
              title={shop.name}
              chevron
              onPress={() => {
                const row = pickFor;
                setPickFor(null);
                if (row) router.push(shopSettingsRoute(row, shop.id));
              }}
            />
          ))}
        </ListGroup>
      </Sheet>

      <WeeklyReminderSheet visible={weeklyOpen} reminders={r} onClose={() => setWeeklyOpen(false)} onSave={saveReminders} />

      <ConfirmDialog
        visible={confirmRemove}
        title={t('system:s22.removeSampleTitle')}
        body={t('system:s22.removeSampleBody')}
        confirmLabel={t('system:s22.removeSampleConfirm')}
        onCancel={() => setConfirmRemove(false)}
        onConfirm={() => {
          setConfirmRemove(false);
          settingsActions.removeSamples();
          showSnackbar({ message: t('system:s22.sampleRemoved') });
        }}
      />
    </Page>
  );
}

/** Day + time of the weekly ad spend reminder (default Sunday 7:00 PM). Saved on Save; Cancel keeps the old one. */
function WeeklyReminderSheet({
  visible,
  reminders,
  onClose,
  onSave,
}: {
  visible: boolean;
  reminders: Reminders;
  onClose: () => void;
  onSave: (r: Reminders) => Promise<void>;
}) {
  const { colors } = useTheme();
  const [day, setDay] = useState(reminders.weeklyAdsDay);
  const [time, setTime] = useState(reminders.weeklyAdsTime);
  const [open, setOpen] = useState(visible);
  // Fresh values every time the sheet opens (A008 B-72: no state left over from a discarded edit).
  if (visible !== open) {
    setOpen(visible);
    if (visible) {
      setDay(reminders.weeklyAdsDay);
      setTime(reminders.weeklyAdsTime);
    }
  }
  const dirty = day !== reminders.weeklyAdsDay || time !== reminders.weeklyAdsTime;
  const [h, m] = time.split(':').map(Number);
  const asDate = new Date(2026, 0, 4, h, m);
  const pick = (e: DateTimePickerEvent, d?: Date) => {
    if (e.type === 'set' && d) setTime(toHhmm(d.getHours(), d.getMinutes()));
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      dirty={dirty}
      title={t('system:s22.weeklyAds')}
      action={{
        label: t('common:actions.save'),
        onPress: () => {
          void onSave({ ...reminders, weeklyAdsDay: day, weeklyAdsTime: time }).then(onClose);
        },
      }}
    >
      <Txt variant="label">{t('system:s22.weeklyAdsDay')}</Txt>
      <ListGroup>
        {WEEKDAYS.map((d) => (
          <ListRow
            key={d}
            title={weekdayName(d)}
            selected={d === day}
            value={d === day ? <IconCheck color={colors.primary} size={20} /> : undefined}
            onPress={() => setDay(d)}
          />
        ))}
      </ListGroup>
      <Txt variant="label">{t('system:s22.weeklyAdsTime')}</Txt>
      {IS_ANDROID ? (
        <Button
          variant="secondary"
          block
          label={formatTime12(time)}
          accessibilityHint={t('system:s22.changeTime')}
          onPress={() => DateTimePickerAndroid.open({ value: asDate, mode: 'time', onChange: pick })}
        />
      ) : (
        <DateTimePicker value={asDate} mode="time" display="spinner" onChange={pick} />
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  danger: { marginTop: 8 },
  dot: { width: 12, height: 12, borderRadius: 6 },
});
