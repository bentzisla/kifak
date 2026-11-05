import { resolveGender } from '@app/core';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { useArabicAudio } from '@/features/audio';
import { Card, space } from '@/ui';

import { ArabicBlock } from '../components/ArabicBlock';
import { GlossableHebrew } from '../components/WordGloss';
import { AudioButton } from '../components/AudioButton';
import { Prompt } from '../components/Prompt';
import { TileBuilder, type TileSpec } from '../components/TileBuilder';
import { seededShuffle, translitByWord, words } from '../text';
import type { ExerciseProps } from '../types';
import { useSectionTranslit } from '../components/useTranslitFade';

/** tile_build: Hebrew sentence -> Arabic tiles (answer words + distractors, fixed shuffle). */
export function TileBuild({ exercise, gender, showTranslit, onAnswerChange, disabled, result }: ExerciseProps<'tile_build'>) {
  const target = resolveGender(exercise.answer, gender);
  const tilesTranslit = useSectionTranslit(showTranslit);
  const tiles = useMemo<TileSpec[]>(() => {
    const trMap = translitByWord(target, gender, exercise.distractors);
    const all = [...words(target.ar), ...exercise.distractors];
    return seededShuffle(all, target.ar).map((text) => ({ text, translit: tilesTranslit ? trMap.get(text) : undefined }));
  }, [target, gender, exercise.distractors, tilesTranslit]);

  return (
    <View style={styles.wrap}>
      <Prompt>{'{תרגם|תרגמי} לערבית'}</Prompt>
      <Card variant="soft">
        <GlossableHebrew text={exercise.promptHe} variant="heH2" style={{ textAlign: 'auto' }} />
      </Card>
      <TileBuilder
        tiles={tiles}
        script="ar"
        disabled={disabled}
        verdict={result?.verdict}
        onChange={(placed) => onAnswerChange(placed ? { kind: 'tiles', tiles: placed } : undefined)}
      />
    </View>
  );
}

/** tile_build_he: Arabic sentence (with audio) -> Hebrew tiles. */
export function TileBuildHe({ exercise, gender, showTranslit, onAnswerChange, disabled, result, readingDrill }: ExerciseProps<'tile_build_he'>) {
  const { play, enabled } = useArabicAudio();
  const tiles = useMemo<TileSpec[]>(
    () => seededShuffle([...words(exercise.answerHe), ...exercise.distractorsHe], exercise.answerHe).map((text) => ({ text })),
    [exercise.answerHe, exercise.distractorsHe],
  );
  return (
    <View style={styles.wrap}>
      <Prompt>{readingDrill ? '{בנה|בני} את הקריאה' : '{תרגם|תרגמי} לעברית'}</Prompt>
      <View style={styles.row}>
        {/* A reading drill asks how the Arabic is read: its audio would give the answer away until it is given. */}
        {readingDrill && !result ? null : <AudioButton size="md" muted={!enabled} onPress={() => play(exercise.prompt)} testID="audio" />}
        <View style={styles.prompt}>
          <ArabicBlock text={exercise.prompt} gender={gender} showTranslit={showTranslit} size="L" glossable />
        </View>
      </View>
      <TileBuilder
        tiles={tiles}
        script="he"
        disabled={disabled}
        verdict={result?.verdict}
        onChange={(placed) => onAnswerChange(placed ? { kind: 'tiles', tiles: placed } : undefined)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s5, alignSelf: 'stretch' },
  row: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', gap: space.s4 },
  prompt: { flex: 1, minWidth: 0 },
});
