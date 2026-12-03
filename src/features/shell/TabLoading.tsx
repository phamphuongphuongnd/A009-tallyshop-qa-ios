import { ScrollView, StyleSheet, View } from 'react-native';

import type { ShopAndPeriod } from '@/state';
import { Content, SkeletonCard } from '@/ui';

import { AddMenu, FAB_SPACE } from './AddMenu';
import { TabScreenHeader } from './TabScreenHeader';

/**
 * Perf round 2: the first frame of a tab whose numbers are not computed yet (cold start, new shop / period) — the real
 * header and "+" at once, skeleton cards for the body; the numbers replace them one frame later (`usePeriodViewReady`).
 */
export function TabLoading({ sp, cards = 2 }: { sp?: ShopAndPeriod; cards?: number }) {
  return (
    <View style={styles.flex}>
      <TabScreenHeader sp={sp} />
      <ScrollView contentContainerStyle={{ paddingBottom: FAB_SPACE }} scrollEnabled={false}>
        <Content>
          {Array.from({ length: cards }, (_, i) => (
            <SkeletonCard key={i} />
          ))}
        </Content>
      </ScrollView>
      <AddMenu sp={sp} />
    </View>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 } });
