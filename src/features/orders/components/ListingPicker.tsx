import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { t } from '@/i18n';
import { routes } from '@/routes';
import { router } from '@/services/router';
import { useTheme, type ShopColor } from '@/theme';
import { IconChevronDown, IconPlus, IconSearch, ListGroup, ListingThumb, ListRow, Sheet, TextField, Txt } from '@/ui';

import type { ListingChoice } from '../orderSave';

/**
 * S-11 item "Listing (bộ chọn có tìm + New listing…)": a button showing the chosen listing, opening a searchable sheet.
 * "New listing…" opens S-08 for the shop (2A); the new listing shows up here when the seller comes back.
 */
export function ListingPicker({
  label,
  value,
  choices,
  shopId,
  shopColor,
  error,
  onChange,
}: {
  label: string;
  value: ListingChoice | null;
  choices: (query: string) => ListingChoice[];
  shopId: number;
  shopColor: ShopColor;
  error?: string | null;
  onChange: (l: ListingChoice) => void;
}) {
  const { colors, radius } = useTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const list = open ? choices(query) : [];
  return (
    <View style={{ gap: 6 }}>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${value?.name ?? t('orders:s11.chooseListing')}`}
        accessibilityHint={error ?? undefined}
        style={({ pressed }) => [
          styles.btn,
          {
            borderRadius: radius.btn,
            borderWidth: error ? 2 : 1,
            borderColor: error ? colors.loss : colors.borderStrong,
            backgroundColor: pressed ? colors.surface2 : colors.surface,
          },
        ]}
      >
        {value ? <ListingThumb name={value.name} shopColor={shopColor} size={32} /> : null}
        <Txt numberOfLines={2} style={styles.grow} color={value ? 'ink' : 'inkMuted'}>
          {value?.name ?? t('orders:s11.chooseListing')}
        </Txt>
        <IconChevronDown color={colors.ink} size={20} />
      </Pressable>
      {error ? (
        <Txt variant="caption" color="loss">
          {error}
        </Txt>
      ) : null}
      <Sheet
        visible={open}
        onClose={() => {
          setOpen(false);
          setQuery('');
        }}
        title={label}
      >
        <TextField label={t('orders:s11.searchListings')} value={query} onChangeText={setQuery} prefix="" autoCorrect={false} returnKeyType="search" />
        <ListGroup>
          {list.map((l) => (
            <ListRow
              key={l.id}
              title={l.name}
              subtitle={l.archived ? t('orders:s11.archived') : l.needsCost ? t('orders:s10.chips.needsCost') : undefined}
              selected={l.id === value?.id}
              leading={<ListingThumb name={l.name} shopColor={shopColor} size={32} />}
              onPress={() => {
                onChange(l);
                setOpen(false);
                setQuery('');
              }}
            />
          ))}
          <ListRow
            title={t('orders:s11.fields.newListing')}
            icon={IconPlus}
            onPress={() => {
              setOpen(false);
              router.push(routes.listingNew({ shopId }));
            }}
          />
        </ListGroup>
        {list.length === 0 && query.trim() !== '' ? (
          <View style={styles.none}>
            <IconSearch color={colors.inkMuted} size={18} />
            <Txt color="inkMuted">{t('orders:s11.noListingMatch', { query: query.trim() })}</Txt>
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: 12, paddingVertical: 8 },
  grow: { flex: 1, minWidth: 0 },
  none: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
});
