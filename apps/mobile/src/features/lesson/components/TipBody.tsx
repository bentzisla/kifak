import { StyleSheet, View } from 'react-native';

import { AppText, space } from '@/ui';

import { rowFromRight } from './layout';

/**
 * Tip body text: one paragraph per line; a line starting with "- " is a list item (bullet on the right edge).
 * Arabic inside is marked `{ar:…}` so each run keeps its own direction.
 */
export function TipBody({ text }: { text: string }) {
  return (
    <View style={styles.wrap}>
      {text.split('\n').map((raw, i) => {
        const item = raw.startsWith('- ');
        const line = item ? raw.slice(2) : raw;
        if (!item) {
          return (
            <AppText key={i} variant="heBody" style={styles.text}>
              {line}
            </AppText>
          );
        }
        return (
          <View key={i} style={styles.item}>
            <AppText variant="heBody" color="primary">
              •
            </AppText>
            <AppText variant="heBody" style={[styles.text, { flex: 1 }]}>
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
