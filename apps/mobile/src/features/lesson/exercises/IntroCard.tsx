import { introExample, resolveGender, type IntroExample } from '@app/core';
import type { ArText, Gender } from '@app/content-schema';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import { getLesson, lexicon, metOf, useAppStore } from '@/data';
import { useArabicAudio, useAutoPlayOnce } from '@/features/audio';
import { mkFont, mkLine, mkRadius,  AppText, Card, Icon, fonts, mk, space, type, useReduceMotion, useTheme } from '@/ui';

import { ArabicBlock } from '../components/ArabicBlock';
import { alignStart, rowFromRight, startEdge } from '../components/layout';
import { GlossOnLongPress } from '../components/WordGloss';
import { TipBody } from '../components/TipBody';
import { exampleRowGloss, splitExamples } from '../introExamples';
import type { ExerciseProps } from '../types';
import { useSectionTranslit, useTranslitFade } from '../components/useTranslitFade';

/*
 * intro_card, built from the 2026-11 mockup's "מסך 3 · מילה חדשה" (docs/plans/2026-11-redesign.md; the mockup is a 284 pt
 * screen, so its sizes go through `mk`): the "מילה חדשה" tag, the word filling the screen in heavy ink with the highlighter
 * drawn under it from right to left, the transliteration bold under it and the meaning in grey, one big play button in
 * the unit colour between "×0.7" and "שוב", and a "במשפט" box with a sentence of this lesson that uses the word.
 * No answer: the shell shows "הבנתי" at once.
 */

/** The headword's size: as big as fits one line of the screen (68 pt in the mockup for a short word). */
function headSize(ar: string): number {
  const letters = ar.replace(/[ً-ْٰ\s؟?!.،]/g, '').length;
  if (letters <= 5) return mk(68);
  if (letters <= 8) return 72;
  if (letters <= 12) return 58;
  return 46;
}

export function IntroCard({ exercise, gender, showTranslit, lessonId }: ExerciseProps<'intro_card'>) {
  const { theme } = useTheme();
  const joinedTranslit = useSectionTranslit(showTranslit);
  const c = theme.colors;
  const item = lexicon[exercise.item];
  const { play, playing, enabled } = useArabicAudio();
  useAutoPlayOnce(item ? exercise.item : undefined);
  const lessonExercises = lessonId ? getLesson(lessonId)?.exercises : undefined;
  const example = useMemo(() => (item && lessonExercises ? introExample(lessonExercises, item, gender) : undefined), [item, lessonExercises, gender]);
  const fade = useTranslitFade(item?.text ?? { ar: '', heTranslit: '' }, gender, showTranslit);
  // A card the learner already saw (a review re-teaching a word they keep missing, a replayed lesson) is a reminder, not
  // a new word (Ben's report on مرحبا in a review, 2026-11-08). So is one already practised without its card: a catch-up
  // lesson introducing a word a later unit used (مسلسل in u12.l12 after u33, Ben's report 2026-11-10).
  // And one met in a played lesson that did not teach it (a word added to an earlier lesson after it was played, محطّة).
  const seen = useAppStore((s) => s.introduced.has(exercise.item) || s.cards[exercise.item] !== undefined || metOf(s).has(exercise.item));
  if (!item) return <AppText>{`חסר פריט: ${exercise.item}`}</AppText>;

  const resolved = resolveGender(item.text, gender);
  const spoken = resolved.ar;
  const hasGender = !!item.text.byGender?.m && !!item.text.byGender?.f;
  const grammarHe = item.kind === 'grammar';
  // A grammar item that lists several examples ("a · b · c"): the explanation first, then one row per example
  // (Arabic, transliteration, and the Hebrew meaning of that example when the item has `heExamples`).
  const examples = splitExamples(item.text, gender, item.heExamples);
  // Every word and chunk gets the same headword layout (Ben, 2026-11-06: long chunks still showed the older underlined
  // style); only one short line of big Arabic gets the highlighter's bar, which would cover a block of two lines.
  const highlight = !grammarHe && spoken.length <= 14;
  const multiWord = spoken.trim().includes(' ');

  return (
    <View style={styles.wrap}>
      <View style={styles.card}>
        <View style={[styles.tag, { alignSelf: alignStart }]}>
          <View style={[styles.tagDot, { backgroundColor: c.mark }]} />
          <AppText variant="heCaption" color="textSecondary" style={styles.tagText}>
            {seen ? 'תזכורת' : grammarHe ? 'כלל חדש' : 'מילה חדשה'}
          </AppText>
        </View>
        {examples ? null : grammarHe ? (
          <View style={styles.headword}>
            <ArabicBlock text={item.text} gender={gender} showTranslit={showTranslit} size="XL" glossable />
          </View>
        ) : (
          <View style={styles.word}>
            <Headword ar={spoken} glossText={multiWord ? item.text : undefined} gender={gender} bar={highlight} />
            {showTranslit && !fade.hidden ? (
              <Text style={[styles.t1, { color: c.text }]}>{resolved.heTranslit}</Text>
            ) : fade.hidden ? (
              <Pressable testID="translit-reveal" accessibilityRole="button" accessibilityLabel="הצגת התעתיק" hitSlop={12} onPress={fade.reveal}>
                <AppText variant="heCaption" color="primary" style={{ textDecorationLine: 'underline' }}>
                  הצגת התעתיק
                </AppText>
              </Pressable>
            ) : null}
            <Text style={[styles.t2, { color: c.textSecondary }]}>{item.he.join(' / ')}</Text>
          </View>
        )}
        {grammarHe ? (
          <TipBody text={item.he.join('\n')} />
        ) : examples ? (
          <AppText variant="heBodyStrong" style={{ textAlign: 'center' }}>
            {item.he.join(' / ')}
          </AppText>
        ) : null}
        {examples && (
          <View style={styles.examples} testID="intro-examples">
            {examples.examples.map((ex, i) => (
              <View key={i} style={[styles.example, { borderTopColor: c.border }, i === 0 && styles.exampleFirst]}>
                <ArabicBlock
                  text={ex}
                  gender={gender}
                  showTranslit={showTranslit && !examples.translitJoined}
                  size="M"
                  glossable
                  rowGloss={exampleRowGloss(ex, examples.he?.[i], gender, exercise.item)}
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
        <View style={[styles.aud, { flexDirection: rowFromRight }]}>
          <Pill label={'×0.7'} a11y="השמעה איטית" testID="audio-slow" muted={!enabled} onPress={() => play(exercise.item, { slow: true })} ltr />
          <BigPlay playing={playing} muted={!enabled} onPress={() => play(exercise.item)} />
          <Pill label="שוב" a11y="השמעה שוב" testID="audio-again" muted={!enabled} onPress={() => play(exercise.item)} />
        </View>
        {hasGender && (
          <View style={styles.genderRow}>
            <AppText variant="heSmall" color="textTertiary">{`לזכר: ${resolveGender(item.text, 'm').ar}`}</AppText>
            <AppText variant="heSmall" color="textTertiary">{`לנקבה: ${resolveGender(item.text, 'f').ar}`}</AppText>
          </View>
        )}
      </View>
      {example ? <InSentence example={example} gender={gender} showTranslit={showTranslit} /> : null}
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

/**
 * The word, heavy and large, with the highlighter drawn under its lower half from right to left as it appears (its own
 * view behind the text, never a text background: Android paints a nested text's background over the whole line box).
 * A multi-word chunk keeps the tap-a-word gloss.
 */
function Headword({ ar, glossText, gender, bar = true }: { ar: string; glossText?: ArText; gender: Gender; bar?: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const scale = useAppStore((s) => s.prefs.arabicScale);
  const reduceMotion = useReduceMotion();
  const grow = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  useEffect(() => {
    if (reduceMotion) return;
    grow.setValue(0);
    Animated.timing(grow, { toValue: 1, duration: 500, delay: 150, useNativeDriver: false }).start();
  }, [ar, grow, reduceMotion]);
  const size = Math.min(headSize(ar) * scale, 104);
  const line = Math.round(size * 1.35);
  // The bar is drawn from the word's measured box (a chunk renders through ArabicBlock at its own size), so it sits under
  // the lower half of the letters on every platform (learner reports 2026-11-06: it started mid-word and ran off the screen).
  const [box, setBox] = useState<{ w: number; h: number } | undefined>();
  const h = box?.h ?? line;
  return (
    <View style={styles.hl}>
      <View onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} style={styles.hlWord}>
        {bar ? <Animated.View
          testID="intro-highlight"
          pointerEvents="none"
          style={[
            styles.hlBar,
            {
              [startEdge]: -mk(6),
              top: h * 0.5,
              bottom: h * 0.1,
              backgroundColor: c.mark,
              width: grow.interpolate({ inputRange: [0, 1], outputRange: [0, (box?.w ?? 0) + mk(12)] }),
            },
          ]}
        /> : null}
        {glossText ? (
          // Ink like the single word, no underline: a long press still opens a word's meaning.
          <GlossOnLongPress>
            <ArabicBlock text={glossText} gender={gender} showTranslit={false} size="XL" glossable color={c.text} />
          </GlossOnLongPress>
        ) : (
          <Text
            accessibilityLanguage="ar"
            style={{ fontFamily: fonts.fontAr[700], fontSize: size, lineHeight: line, color: c.text, writingDirection: 'rtl', textAlign: 'center' }}
          >
            {ar}
          </Text>
        )}
      </View>
    </View>
  );
}

/** The big play disc in the unit colour, with its soft shadow (the mockup's `.bigplay`). */
function BigPlay({ playing, muted, onPress }: { playing: boolean; muted: boolean; onPress: () => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const d = mk(60);
  return (
    <Pressable
      testID="audio"
      onPress={muted ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel="השמעה"
      style={({ pressed }) => ({
        width: d,
        height: d,
        borderRadius: d / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: playing ? c.primaryDepth : c.primaryFill,
        opacity: muted ? 0.45 : 1,
        transform: [{ scale: pressed && !muted ? 0.95 : 1 }],
        shadowColor: c.primaryFill,
        shadowOpacity: 0.5,
        shadowRadius: mk(14),
        shadowOffset: { width: 0, height: mk(8) },
        elevation: 6,
      })}
    >
      {muted ? (
        <Icon name="muted" size={30} color="onPrimaryFill" />
      ) : (
        // A solid play triangle (the mockup's), pointing right as on every player, nudged right to look centred.
        <View style={{ width: 0, height: 0, marginLeft: mk(3), borderTopWidth: mk(9), borderBottomWidth: mk(9), borderLeftWidth: mk(14), borderTopColor: 'transparent', borderBottomColor: 'transparent', borderLeftColor: c.onPrimaryFill }} />
      )}
    </Pressable>
  );
}

/** A soft grey pill beside the play disc: "×0.7" (slow) or "שוב" (again). */
function Pill({ label, a11y, testID, muted, onPress, ltr }: { label: string; a11y: string; testID: string; muted: boolean; onPress: () => void; ltr?: boolean }) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      testID={testID}
      onPress={muted ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      hitSlop={6}
      style={({ pressed }) => ({
        height: mk(36),
        borderRadius: mkRadius(18),
        paddingHorizontal: mk(14),
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colorScheme === 'dark' ? c.surface : c.bgSunken,
        opacity: muted ? 0.45 : 1,
        transform: [{ scale: pressed && !muted ? 0.95 : 1 }],
      })}
    >
      <Text style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(12), color: c.text, writingDirection: ltr ? 'ltr' : 'rtl' }}>{label}</Text>
    </Pressable>
  );
}

/** "במשפט": a sentence of this lesson that uses the word, the word marked, with its transliteration and meaning. */
/** How many words of a line are lit: 0 at first, then one more every 520 ms from 1.15 s (all at once when motion is reduced). */
export function useKaraoke(total: number, key: string, startMs = 1150, stepMs = 520): number {
  const reduceMotion = useReduceMotion();
  const [lit, setLit] = useState(reduceMotion ? total : 0);
  useEffect(() => {
    if (reduceMotion) {
      setLit(total);
      return;
    }
    setLit(0);
    const timers: ReturnType<typeof setTimeout>[] = [];
    for (let i = 1; i <= total; i++) timers.push(setTimeout(() => setLit(i), startMs + (i - 1) * stepMs));
    return () => timers.forEach(clearTimeout);
  }, [total, key, startMs, stepMs, reduceMotion]);
  return lit;
}

function InSentence({ example, gender, showTranslit }: { example: IntroExample; gender: Gender; showTranslit: boolean }) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const scale = useAppStore((s) => s.prefs.arabicScale);
  const resolved = resolveGender(example.text, gender);
  const ar = resolved.ar;
  const [from, to] = example.mark;
  const size = Math.round(mk(24) * scale);
  const line = Math.round(size * 1.6);
  const arStyle = { fontFamily: fonts.fontAr[500], fontSize: size, lineHeight: line, color: c.text, writingDirection: 'rtl' as const };
  const parts = [ar.slice(0, from).trim(), ar.slice(from, to), ar.slice(to).trim()];
  // The mockup's karaoke (`.kar w`): the sentence starts in faint ink and lights up word by word, right to left, after
  // the highlighter under the new word has been drawn.
  const words = parts.map((p) => (p ? p.split(/\s+/) : []));
  const total = words[0]!.length + words[1]!.length + words[2]!.length;
  const lit = useKaraoke(total, ar);
  let n = 0;
  const word = (w: string, key: string) => {
    const on = n++ < lit;
    return (
      <Text key={key} style={[arStyle, { color: on ? c.text : c.textTertiary }]}>
        {w}
      </Text>
    );
  };
  return (
    <View testID="intro-sentence" style={[styles.ex, { backgroundColor: colorScheme === 'dark' ? c.surface : c.bgSunken }]}>
      <AppText variant="heCaption" color="textTertiary" style={styles.exLabel}>
        במשפט
      </AppText>
      <View style={{ flexDirection: rowFromRight, flexWrap: 'wrap', alignItems: 'center', columnGap: size * 0.28, alignSelf: alignStart }}>
        {words[0]!.map((w, i) => word(w, `a${i}`))}
        <View style={{ flexDirection: rowFromRight, columnGap: size * 0.28 }}>
          <View style={{ position: 'absolute', left: -2, right: -2, top: line * 0.55, bottom: line * 0.1, backgroundColor: c.mark, borderRadius: 4 }} />
          {words[1]!.map((w, i) => word(w, `b${i}`))}
        </View>
        {words[2]!.map((w, i) => word(w, `c${i}`))}
      </View>
      <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'auto', fontSize: mkFont(11.5), lineHeight: mkLine(17) }}>
        {[showTranslit ? resolved.heTranslit : undefined, example.he].filter(Boolean).join(' · ')}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 24, alignSelf: 'stretch', flexGrow: 1, justifyContent: 'center', paddingBottom: 32 },
  card: { alignItems: 'center', gap: mk(12) },
  tag: { flexDirection: 'row', alignItems: 'center', gap: mk(6), marginTop: mk(8) },
  tagDot: { width: mk(8), height: mk(8), borderRadius: mkRadius(4) },
  tagText: { fontFamily: fonts.fontUi[700], fontSize: 14, lineHeight: 20 },
  word: { alignItems: 'center', alignSelf: 'stretch', marginTop: mk(6) },
  headword: { alignSelf: 'center', paddingHorizontal: space.s2 },
  hl: { alignSelf: 'center', paddingHorizontal: mk(12), maxWidth: '100%' },
  hlWord: { alignSelf: 'center', maxWidth: '100%' },
  // The mockup's `.hl::before`: on the lower half of the line, anchored right (it grows the way Arabic is written).
  hlBar: { position: 'absolute', borderTopLeftRadius: 8, borderTopRightRadius: 18, borderBottomRightRadius: 10, borderBottomLeftRadius: 16 },
  t1: { fontFamily: fonts.fontUi[700], fontSize: 24, lineHeight: 32, marginTop: 0, textAlign: 'center', writingDirection: 'rtl' },
  t2: { fontFamily: fonts.fontUi[400], fontSize: 18, lineHeight: 24, textAlign: 'center', writingDirection: 'rtl' },
  examples: { alignSelf: 'stretch' },
  example: { alignSelf: 'stretch', alignItems: 'center', paddingVertical: space.s3, borderTopWidth: 1 },
  exampleFirst: { borderTopWidth: 0 },
  aud: { alignItems: 'center', justifyContent: 'center', gap: mk(10), marginTop: mk(4) },
  genderRow: { flexDirection: 'row', gap: space.s6 },
  ex: { borderRadius: 16, paddingVertical: 16, paddingHorizontal: 16, gap: 4 },
  exLabel: { fontFamily: fonts.fontUi[700], fontSize: 14, lineHeight: 20 },
  msa: { alignItems: 'stretch', gap: space.s2, paddingVertical: space.s3 },
  msaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s3 },
  msaLabel: { minWidth: 56, textAlign: 'center' },
  arMuted: { fontSize: 20, lineHeight: 28 },
  ar: { fontFamily: type.arM.fontFamily, fontSize: type.arM.fontSize, lineHeight: type.arM.lineHeight, writingDirection: 'rtl', textAlign: 'center' },
});
