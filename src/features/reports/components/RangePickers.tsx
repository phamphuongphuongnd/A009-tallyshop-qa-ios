/**
 * S-21 pickers in bottom sheets: shop (All shops + each active shop) and year (list, newest first). The month uses
 * the UI kit's MonthField.
 */
import { StyleSheet, View } from 'react-native';

import { t } from '@/i18n';
import { useTheme, type ShopColor } from '@/theme';
import { IconAllShops, IconCheck, ListGroup, ListRow, Sheet } from '@/ui';

export type ShopChoice = number | 'all';

export function ShopPickerSheet({
  visible,
  onClose,
  value,
  shops,
  allEnabled,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  value: ShopChoice;
  shops: { id: number; name: string; color: ShopColor }[];
  allEnabled: boolean;
  onPick: (v: ShopChoice) => void;
}) {
  const { colors } = useTheme();
  const pick = (v: ShopChoice) => {
    onPick(v);
    onClose();
  };
  const check = (on: boolean) => (on ? <IconCheck color={colors.primary} size={20} strokeWidth={2.2} /> : undefined);
  return (
    <Sheet visible={visible} onClose={onClose} title={t('payouts:s21.chooseShop')}>
      <ListGroup>
        {allEnabled ? (
          <ListRow
            leading={<IconAllShops color={colors.inkMuted} size={18} strokeWidth={2} />}
            title={t('common:allShops')}
            selected={value === 'all'}
            value={check(value === 'all')}
            onPress={() => pick('all')}
          />
        ) : null}
        {shops.map((s) => (
          <ListRow
            key={s.id}
            leading={<View style={[styles.dot, { backgroundColor: colors[s.color] }]} />}
            title={s.name}
            selected={value === s.id}
            value={check(value === s.id)}
            onPress={() => pick(s.id)}
          />
        ))}
      </ListGroup>
    </Sheet>
  );
}

export function YearPickerSheet({
  visible,
  onClose,
  value,
  years,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  value: number;
  /** Newest first. */
  years: number[];
  onPick: (y: number) => void;
}) {
  const { colors } = useTheme();
  return (
    <Sheet visible={visible} onClose={onClose} title={t('payouts:s21.chooseYear')}>
      <ListGroup>
        {years.map((y) => (
          <ListRow
            key={y}
            title={String(y)}
            selected={y === value}
            value={y === value ? <IconCheck color={colors.primary} size={20} strokeWidth={2.2} /> : undefined}
            onPress={() => {
              onPick(y);
              onClose();
            }}
          />
        ))}
      </ListGroup>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  dot: { width: 10, height: 10, borderRadius: 5 },
});
