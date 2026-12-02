import { Platform, Text, type TextProps, type TextStyle } from 'react-native';

import { interFamily, useTheme, type ColorKey, type TypeKey } from '@/theme';

export interface TxtProps extends TextProps {
  /** Type style from tokens.json (default body). */
  variant?: TypeKey;
  /** Colour token (default ink). */
  color?: ColorKey;
  /** Tabular numerals (money, ratios, counts). */
  tabular?: boolean;
  align?: TextStyle['textAlign'];
  weight?: 400 | 500 | 600 | 700;
}

/**
 * Text in the design's type scale. Scales with the phone's font size (allowFontScaling stays on).
 * Android `textBreakStrategy="simple"`: with the default "highQuality" a label measured as one line was drawn on two
 * and only the first showed (A007 B-153).
 */
export function Txt({ variant = 'body', color = 'ink', tabular, align, weight, style, ...rest }: TxtProps) {
  const t = useTheme();
  return (
    <Text
      textBreakStrategy={Platform.OS === 'android' ? 'simple' : undefined}
      {...rest}
      style={[
        t.type[variant],
        { color: t.colors[color] },
        tabular ? { fontVariant: ['tabular-nums'] } : null,
        align ? { textAlign: align } : null,
        weight ? { fontFamily: interFamily(weight) } : null,
        style,
      ]}
    />
  );
}
