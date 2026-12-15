import { Platform, type TextProps, type TextStyle } from 'react-native';

/**
 * Headline wrapping without a lone last word (review of 1.10.99: "…ולהציג את / עצמך" on Today's goal card). Spread
 * `balancedProps` on a <Text> and add `balancedStyle` to its style: iOS pushes a word down to avoid an orphan, Android
 * balances the lines, the web uses CSS `text-wrap: balance`. Only for short titles of two or three lines.
 */
export const balancedProps: Partial<TextProps> = Platform.select<Partial<TextProps>>({
  ios: { lineBreakStrategyIOS: 'push-out' },
  android: { textBreakStrategy: 'balanced' },
  default: {},
});

export const balancedStyle: TextStyle | undefined = Platform.OS === 'web' ? ({ textWrap: 'balance' } as unknown as TextStyle) : undefined;
