import { resolveGender } from '@app/core';
import { StyleSheet, Text, View } from 'react-native';

import { lexicon } from '@/data';
import { useArabicAudio, useAutoPlayOnce } from '@/features/audio';
import { AppText, Card, space, type, useTheme } from '@/ui';

import { ArabicBlock } from '../components/ArabicBlock';
import { alignStart } from '../components/layout';
import { AudioButton } from '../components/AudioButton';
import { TipBody } from '../components/TipBody';
import { exampleRowGloss, splitExamples } from '../introExamples';
import type { ExerciseProps } from '../types';
import { useSectionTranslit } from '../components/useTranslitFade';

/** intro_card: shows one new item with audio; no answer, the shell shows "המשך" immediately. */
export function IntroCard({ exercise, gender, showTranslit }: ExerciseProps<'intro_card'>) {
  const { theme } = useTheme();
  const joinedTranslit = useSectionTranslit(showTranslit);
  const c = theme.colors;
  const item = lexicon[exercise.item];
  const { play, playing, enabled } = useArabicAudio();
  useAutoPlayOnce(item ? exercise.item : undefined);
  if (!item) return <AppText>{`חסר פריט: ${exercise.item}`}</AppText>;

  const spoken = resolveGender(item.text, gender).ar;
  const hasGender = !!item.text.byGender?.m && !!item.text.byGender?.f;
  const grammarHe = item.kind === 'grammar';
  // A grammar item that lists several examples ("a · b · c"): the explanation first, then one row per example
  // (Arabic, transliteration, and the Hebrew meaning of that example when the item has `heExamples`).
  const examples = splitExamples(item.text, gender, item.heExamples);
  // One short line of XL Arabic (it fits the screen's width): only then does the highlighter's bar match the word.
  const highlight = !grammarHe && spoken.length <= 14;

  return (
    <View style={styles.wrap}>
      <View style={styles.card}>
        {/* "מילה חדשה" with the highlighter's dot (docs/plans/2026-11-redesign.md, screen 3). */}
        <View style={[styles.chip, { alignSelf: alignStart }]}>
          <View style={[styles.chipDot, { backgroundColor: c.mark }]} />
          <AppText variant="heSmall" style={{ fontFamily: 'Heebo_700Bold' }}>
            {grammarHe ? 'כלל חדש' : 'מילה חדשה'}
          </AppText>
        </View>
        {examples ? null : (
          <View style={styles.headword}>
            {/* The highlighter under a short headword: its own view behind one line of XL Arabic, never a text background
                (Android paints a nested text's background over the whole line box). */}
            {highlight ? <View testID="intro-highlight" style={[styles.highlight, { backgroundColor: c.mark }]} /> : null}
            <ArabicBlock text={item.text} gender={gender} showTranslit={showTranslit} size="XL" glossable />
          </View>
        )}
        {grammarHe ? (
          <TipBody text={item.he.join('\n')} />
        ) : (
          <AppText variant="heBodyStrong" style={{ textAlign: 'center' }}>
            {item.he.join(' / ')}
          </AppText>
        )}
        {examples && (
          <View style={styles.examples} testID="intro-examples">
            {examples.examples.map((example, i) => (
              <View key={i} style={[styles.example, { borderTopColor: c.border }, i === 0 && styles.exampleFirst]}>
                <ArabicBlock
                  text={example}
                  gender={gender}
                  showTranslit={showTranslit && !examples.translitJoined}
                  size="M"
                  glossable
                  rowGloss={exampleRowGloss(example, examples.he?.[i], gender, exercise.item)}
                />
                {!!examples.he?.[i] && (
                  <AppText variant="heBodyStrong" style={{ textAlign: 'center' }} testID="intro-example-he">
                    {examples.he[i]}
                  </AppText>
                )}
              </View>
            ))}
            {joinedTranslit && examples.translitJoined ? (
              <AppText variant="trM" color="textSecondary" style={{ textAlign: 'center' }}>
                {examples.translitJoined}
              </AppText>
            ) : null}
          </View>
        )}
        <View style={styles.audioRow}>
          <AudioButton size="lg" strong muted={!enabled} playing={playing} onPress={() => play(exercise.item)} testID="audio" />
          <AudioButton size="md" slow muted={!enabled} onPress={() => play(exercise.item, { slow: true })} testID="audio-slow" />
        </View>
        {hasGender && (
          <View style={styles.genderRow}>
            <AppText variant="heSmall" color="textSecondary">{`לזכר: ${resolveGender(item.text, 'm').ar}`}</AppText>
            <AppText variant="heSmall" color="textSecondary">{`לנקבה: ${resolveGender(item.text, 'f').ar}`}</AppText>
          </View>
        )}
      </View>
      {item.msaContrast && (
        <Card variant="soft" style={styles.msa} testID="msa-contrast">
          <View style={styles.msaRow}>
            <AppText variant="heCaption" color="textSecondary" style={styles.msaLabel}>
              בדיבור
            </AppText>
            <Text style={[styles.ar, { color: c.text }]}>{spoken}</Text>
          </View>
          <View style={styles.msaRow}>
            <AppText variant="heCaption" color="textSecondary" style={styles.msaLabel}>
              בספרותית
            </AppText>
            <Text style={[styles.ar, styles.arMuted, { color: c.textSecondary }]}>{item.msaContrast.ar}</Text>
          </View>
          {!!item.msaContrast.note && (
            <AppText variant="heCaption" color="textSecondary" style={{ textAlign: 'center' }}>
              {item.msaContrast.note}
            </AppText>
          )}
        </Card>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s5, alignSelf: 'stretch' },
  card: { alignItems: 'center', gap: space.s4 },
  // In the flow at the card's end corner, not absolute: an absolute chip sat over the tall XL Arabic line.
  chip: { flexDirection: 'row', alignItems: 'center', gap: space.s2, marginBottom: -space.s3 },
  chipDot: { width: 10, height: 10, borderRadius: 5 },
  headword: { alignSelf: 'center', paddingHorizontal: space.s2 },
  // On the lower half of the first line of XL Arabic (type.arXL: line height 88).
  highlight: { position: 'absolute', top: 44, height: 30, left: -4, right: -4, borderRadius: 8, opacity: 0.9 },
  examples: { alignSelf: 'stretch' },
  example: { alignSelf: 'stretch', alignItems: 'center', paddingVertical: space.s3, borderTopWidth: 1 },
  exampleFirst: { borderTopWidth: 0 },
  audioRow: { flexDirection: 'row', alignItems: 'center', gap: space.s5 },
  genderRow: { flexDirection: 'row', gap: space.s6 },
  msa: { alignItems: 'stretch', gap: space.s2, paddingVertical: space.s3 },
  msaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s3 },
  msaLabel: { minWidth: 56, textAlign: 'center' },
  arMuted: { fontSize: 20, lineHeight: 28 },
  ar: { fontFamily: type.arM.fontFamily, fontSize: type.arM.fontSize, lineHeight: type.arM.lineHeight, writingDirection: 'rtl', textAlign: 'center' },
});
