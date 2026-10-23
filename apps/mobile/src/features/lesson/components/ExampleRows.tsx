import type { ArText, Gender } from '@app/content-schema';
import { Fragment } from 'react';
import { StyleSheet, View } from 'react-native';

import { useArabicAudio } from '@/features/audio';
import { Card, space, useTheme } from '@/ui';

import { ArabicBlock } from './ArabicBlock';
import { AudioButton } from './AudioButton';

/**
 * The examples of a tip card: one card with a hairline between the rows instead of a bordered box per example (R7). Each
 * row has its audio at the start and the Arabic (with the transliteration the example carries) centred.
 */
export function ExampleRows({ examples, gender }: { examples: ArText[]; gender: Gender }) {
  const { theme } = useTheme();
  const { play, enabled } = useArabicAudio();
  if (examples.length === 0) return null;
  return (
    <Card variant="flat" style={styles.card} testID="tip-examples">
      {examples.map((ex, i) => (
        <Fragment key={i}>
          {i > 0 ? <View style={[styles.divider, { backgroundColor: theme.colors.border }]} /> : null}
          <View style={styles.row}>
            <AudioButton size="sm" muted={!enabled} onPress={() => play(ex)} testID="example-audio" />
            <View style={{ flex: 1, minWidth: 0, alignItems: 'center' }}>
              <ArabicBlock text={ex} gender={gender} showTranslit size="M" glossable />
            </View>
          </View>
        </Fragment>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: space.s2, gap: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s4, paddingVertical: space.s3 },
  divider: { height: 1 },
});
