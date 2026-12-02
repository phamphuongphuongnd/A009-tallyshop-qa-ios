import { View } from 'react-native';

import type { Shop } from '@/db/types';
import { t } from '@/i18n';
import { useTheme } from '@/theme';
import { ListGroup, ListRow, Txt } from '@/ui';

import { themeShopColor as toShopColor } from '@/features/shell';

/** "Which shop?" (§4: at All shops every add action asks first). One row per active shop, the chosen one ticked. */
export function ShopChoice({ shops, value, onChange, error }: { shops: readonly Shop[]; value: number | null; onChange: (id: number) => void; error?: string | null }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Txt variant="label" accessibilityRole="header">
        {t('orders:s11.whichShop')}
      </Txt>
      <ListGroup>
        {shops.map((s) => (
          <ListRow
            key={s.id}
            title={s.name}
            selected={s.id === value}
            onPress={() => onChange(s.id)}
            leading={<View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: colors[toShopColor(s.color)] }} />}
          />
        ))}
      </ListGroup>
      {error ? (
        <Txt variant="caption" color="loss" accessibilityLiveRegion="polite">
          {error}
        </Txt>
      ) : null}
    </View>
  );
}
