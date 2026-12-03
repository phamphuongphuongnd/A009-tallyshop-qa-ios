import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/i18n';
import { router } from '@/services/router';
import { notifyInteraction, useWarmAllPeriodViews } from '@/state';
import { Button, DateRangeField, IconCheck, ListGroup, ListRow, SheetSurface, Txt } from '@/ui';
import { useTheme } from '@/theme';

import { usePeriodPicker } from '../usePeriodPicker';

/**
 * S-05 Period picker (sheet route) — product.md §5 S-05: 6 presets + "Custom range…" (2 dates, to ≥ from, at most
 * 3 years). The choice is shared by Overview / Listings / Orders / Ads and kept after closing the app.
 */
export default function PeriodPickerScreen() {
  const p = usePeriodPicker();
  // The user is choosing a period: work out the presets not done ahead yet (idle queue, paused while touching).
  useWarmAllPeriodViews();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const custom = p.rows[p.rows.length - 1];
  const [showCustom, setShowCustom] = useState(custom.selected);
  const [from, setFrom] = useState(p.period.from);
  const [to, setTo] = useState(p.period.to);
  const check = p.checkCustom(from, to);

  const close = () => router.back();

  return (
    <SheetRoot id="S-05">
      <SheetSurface title={t('profit:s05.title')} action={{ label: t('common:actions.done'), onPress: close }} style={{ paddingBottom: Math.max(insets.bottom, 12) }}>
        <ScrollView bounces={false} style={styles.scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
          <ListGroup>
            {p.rows.map((r) => (
              <ListRow
                key={r.key}
                title={r.label}
                subtitle={r.detail ?? undefined}
                selected={r.key === 'custom' ? showCustom || r.selected : r.selected && !showCustom}
                value={r.selected && (r.key !== 'custom' || !showCustom) ? <IconCheck color={colors.primary} size={20} strokeWidth={2.4} /> : undefined}
                onPress={() => {
                  if (r.choice) {
                    p.select(r.choice);
                    close();
                  } else setShowCustom(true);
                }}
              />
            ))}
          </ListGroup>
          {showCustom ? (
            <View style={styles.custom}>
              <DateRangeField
                label={t('profit:s05.custom')}
                from={from}
                to={to}
                onChange={(r) => {
                  setFrom(r.from ?? '');
                  setTo(r.to ?? '');
                }}
                max={check.maxTo ?? undefined}
                error={check.error && check.error !== 'toBeforeFrom' ? check.message : null}
              />
              <Txt variant="caption" color="inkMuted">
                {t('profit:s05.help')}
              </Txt>
              <Button
                label={t('profit:s05.apply')}
                block
                disabled={!check.choice}
                onPress={() => {
                  if (!check.choice) return;
                  p.select(check.choice);
                  close();
                }}
              />
            </View>
          ) : null}
          <Txt variant="caption" color="inkMuted" style={styles.shared}>
            {t('profit:s05.shared')}
          </Txt>
        </ScrollView>
      </SheetSurface>
    </SheetRoot>
  );
}

/** Root of a sheet route; `id` = screen code ("S-05"), its testID. */
function SheetRoot({ id, children }: { id: string; children: ReactNode }) {
  return (
    <View testID={id} onTouchStart={notifyInteraction} onTouchEnd={notifyInteraction}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  // B-107: the sheet is full height from 130 % text; the scroll area shrinks to the sheet instead of growing past it.
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { paddingHorizontal: 16, paddingBottom: 8, gap: 12 },
  custom: { gap: 12 },
  shared: { textAlign: 'center' },
  dates: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
});
