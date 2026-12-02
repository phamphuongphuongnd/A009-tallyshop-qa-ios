import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { size } from '@/theme/tokens';

/**
 * Screen column: 16 side margin (`space-4`), centred and capped at 640 on tablets (README: widths 320–430 dp, tablets
 * cap content at 640). `gap` defaults to 12 (`space-3`, between cards).
 */
export function Content({ children, gap = 12, style }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.col, { gap }, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  col: { width: '100%', maxWidth: size.contentMax, alignSelf: 'center', paddingHorizontal: 16 },
});
