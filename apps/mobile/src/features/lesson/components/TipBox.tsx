import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { mkFont, mkLine, mkRadius,  fonts, mk, mockBg2, useTheme } from '@/ui';

import { rowFromRight } from './layout';
import { RichLine, RLM, markArabic } from './TipBody';

/**
 * The mockup's explanation card (`.gtip`): one grey box with a "כדאי לדעת" tag (a yellow dot), the title in heavy type,
 * the explanation in quiet grey, and the examples (`ExampleRows`) inside it. Shared by `tip_card` and `grammar_tip`.
 */
export function TipBox({ tag = 'כדאי לדעת', title, children, testID }: { tag?: string; title: string; children: ReactNode; testID?: string }) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  return (
    <View style={[styles.box, { backgroundColor: mockBg2(c, colorScheme) }]} testID={testID}>
      <View style={styles.tag}>
        <View style={[styles.dot, { backgroundColor: c.mark }]} />
        <Text style={[styles.tagText, { color: c.textSecondary }]}>{tag}</Text>
      </View>
      <View accessibilityRole="header">
        <RichLine line={RLM + markArabic(title)} variant="heBody" style={styles.title} />
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: mkRadius(22), padding: mk(14), gap: mk(8), alignSelf: 'stretch' },
  tag: { flexDirection: rowFromRight, alignItems: 'center', gap: mk(6) },
  dot: { width: mk(8), height: mk(8), borderRadius: mkRadius(4), borderWidth: 1, borderColor: 'rgba(0,0,0,0.15)' },
  tagText: { fontFamily: fonts.fontUi[800], fontSize: mkFont(11), lineHeight: mkLine(15) },
  title: { fontFamily: fonts.fontUi[900], fontSize: mkFont(16), lineHeight: Math.round(mk(16) * 1.4) },
});
