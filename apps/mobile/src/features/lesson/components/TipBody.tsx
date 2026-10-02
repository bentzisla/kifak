import { StyleSheet, View } from 'react-native';

import { AppText, space } from '@/ui';

import { rowFromRight } from './layout';

/** Right-to-left mark: forces the paragraph direction to RTL even when the line starts with Arabic. */
export const RLM = '‏';

const MARKER = /(\{(?:ar|b):[^}]*\})/;
const ARABIC_RUN = /[؀-ۿ]+(?:[ ]+[؀-ۿ]+)*/g;

/** Wraps bare Arabic runs in `{ar:…}` so each keeps its own direction; existing markers are left alone. */
export function markArabic(s: string): string {
  return s
    .split(MARKER)
    .map((part) => (part.startsWith('{') && MARKER.test(part) ? part : part.replace(ARABIC_RUN, (m) => `{ar:${m}}`)))
    .join('');
}

/** Hand-written lines stay as they are; a long one-paragraph body is split into one sentence per line. */
export function tipLines(text: string): string[] {
  const lines = text.includes('\n') ? text.split('\n') : text.split(/(?<=[.?!])\s+(?=\S)/);
  return lines.map((l) => l.trim()).filter(Boolean);
}

/**
 * Tip body text: one line per sentence; a line starting with "- " is a list item (bullet on the right edge).
 * Arabic is marked `{ar:…}` (added automatically when missing) so each run keeps its own direction.
 */
export function TipBody({ text, variant = 'heBody', color }: { text: string; variant?: 'heBody' | 'heSmall'; color?: string }) {
  return (
    <View style={styles.wrap}>
      {tipLines(text).map((raw, i) => {
        const item = raw.startsWith('- ');
        const line = RLM + markArabic(item ? raw.slice(2) : raw);
        if (!item) {
          return (
            <AppText key={i} variant={variant} color={color} style={styles.text}>
              {line}
            </AppText>
          );
        }
        return (
          <View key={i} style={styles.item}>
            <AppText variant={variant} color="primary">
              •
            </AppText>
            <AppText variant={variant} color={color} style={[styles.text, { flex: 1 }]}>
              {line}
            </AppText>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s2, alignSelf: 'stretch' },
  item: { flexDirection: rowFromRight, alignItems: 'flex-start', gap: space.s2 },
  text: { textAlign: 'right' },
});
