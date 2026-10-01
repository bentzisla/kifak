import { normalizeArabic, resolveGender } from '@app/core';
import { StyleSheet, Text, View } from 'react-native';

import { lexicon } from '@/data';
import { useArabicAudio, useAutoPlayOnce } from '@/features/audio';
import { AppText, Card, Icon, space, type, useTheme } from '@/ui';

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

  const spoken = resolveGender(item.text, gender).ar;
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
        <Card variant="soft" style={styles.msa} testID="msa-contrast">
          <View style={styles.msaHead}>
            <Icon name="info" size={18} color="textSecondary" />
            <AppText variant="heSmall" color="textSecondary">
              בספרותית אומרים אחרת
            </AppText>
          </View>
          <View style={styles.msaRow}>
            <AppText variant="heCaption" color="textSecondary">
              בספרותית
            </AppText>
            <DiffLine text={item.msaContrast.ar} other={spoken} bg={c.errorSoft} fg={c.onErrorSoft} accent={c.error} base={c.textSecondary} />
          </View>
          <View style={styles.msaRow}>
            <AppText variant="heCaption" color="textSecondary">
              בדיבור
            </AppText>
            <DiffLine text={spoken} other={item.msaContrast.ar} bg={c.successSoft} fg={c.onSuccessSoft} accent={c.success} base={c.text} />
          </View>
          {!!item.msaContrast.note && (
            <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'center' }}>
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
  card: { alignItems: 'center', gap: space.s4, paddingTop: space.s7 },
  chip: { position: 'absolute', top: space.s4, end: space.s4, paddingHorizontal: space.s4, borderRadius: 999 },
  audioRow: { flexDirection: 'row', alignItems: 'center', gap: space.s5 },
  genderRow: { flexDirection: 'row', gap: space.s6 },
  msa: { alignItems: 'stretch', gap: space.s3 },
  msaHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s2 },
  msaRow: { alignItems: 'center', gap: 2 },
  ar: { fontFamily: type.arM.fontFamily, fontSize: type.arM.fontSize, lineHeight: type.arM.lineHeight, writingDirection: 'rtl', textAlign: 'center' },
});

const words = (t: string) => t.split(/s+/).filter(Boolean);
const norm = (w: string) => normalizeArabic(w);

/** Arabic line where the words that do not appear in `other` are bold, tinted and dotted-underlined. */
function DiffLine({ text, other, bg, fg, accent, base }: { text: string; other: string; bg: string; fg: string; accent: string; base: string }) {
  const otherSet = new Set(words(other).map(norm));
  const ws = words(text);
  return (
    <Text style={[styles.ar, { color: base }]}>
      {ws.map((w, i) => {
        const diff = !otherSet.has(norm(w));
        return (
          <Text key={i}>
            {diff ? (
              <Text style={{ fontWeight: '800', color: fg, backgroundColor: bg, textDecorationLine: 'underline', textDecorationStyle: 'dotted', textDecorationColor: accent }}>
                {w}
              </Text>
            ) : (
              w
            )}
            {i < ws.length - 1 ? ' ' : ''}
          </Text>
        );
      })}
    </Text>
  );
}
