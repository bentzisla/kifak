import { resolveGender } from '@app/core';
import { StyleSheet, View } from 'react-native';

import { lexicon } from '@/data';
import { useArabicAudio, useAutoPlayOnce } from '@/features/audio';
import { AppText, Card, space, useTheme } from '@/ui';

import { ArabicBlock } from '../components/ArabicBlock';
import { AudioButton } from '../components/AudioButton';
import type { ExerciseProps } from '../types';

/** intro_card: shows one new item with audio; no answer, the shell shows "המשך" immediately. */
export function IntroCard({ exercise, gender, showTranslit }: ExerciseProps<'intro_card'>) {
  const { theme } = useTheme();
  const c = theme.colors;
  const item = lexicon[exercise.item];
  const { play, playing, enabled } = useArabicAudio();
  useAutoPlayOnce(item ? exercise.item : undefined);
  if (!item) return <AppText>{`חסר פריט: ${exercise.item}`}</AppText>;

  const hasGender = !!item.text.byGender?.m && !!item.text.byGender?.f;

  return (
    <View style={styles.wrap}>
      <Card variant="raised" style={styles.card}>
        <View style={[styles.chip, { backgroundColor: c.xp }]}>
          <AppText variant="heCaption" style={{ color: c.onXp }}>
            חדש!
          </AppText>
        </View>
        <ArabicBlock text={item.text} gender={gender} showTranslit={showTranslit} size="XL" />
        <AppText variant="heBodyStrong" style={{ textAlign: 'center' }}>
          {item.he.join(' / ')}
        </AppText>
        <View style={styles.audioRow}>
          <AudioButton size="lg" muted={!enabled} playing={playing} onPress={() => play(exercise.item)} testID="audio" />
          <AudioButton size="md" slow muted={!enabled} onPress={() => play(exercise.item, { slow: true })} testID="audio-slow" />
        </View>
        {hasGender && (
          <View style={styles.genderRow}>
            <AppText variant="heSmall" color="textSecondary">{`לזכר: ${resolveGender(item.text, 'm').ar}`}</AppText>
            <AppText variant="heSmall" color="textSecondary">{`לנקבה: ${resolveGender(item.text, 'f').ar}`}</AppText>
          </View>
        )}
      </Card>
      {item.msaContrast && (
        <Card variant="soft" style={styles.msa}>
          <AppText variant="heSmall" style={{ textAlign: 'center' }}>
            {`🚫 בספרותית אומרים ${item.msaContrast.ar}. בדיבור לא.`}
          </AppText>
        </Card>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s5, alignSelf: 'stretch' },
  card: { alignItems: 'center', gap: space.s4, paddingTop: space.s7 },
  chip: { position: 'absolute', top: space.s4, end: space.s4, paddingHorizontal: space.s4, borderRadius: 999 },
  audioRow: { flexDirection: 'row', alignItems: 'center', gap: space.s5 },
  genderRow: { flexDirection: 'row', gap: space.s6 },
  msa: { alignItems: 'center' },
});
