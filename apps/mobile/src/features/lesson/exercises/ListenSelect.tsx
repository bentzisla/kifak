import { bothGenders, resolveGender } from '@app/core';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, PixelRatio, Pressable, StyleSheet, Text, View } from 'react-native';

import { lexicon } from '@/data';
import { useArabicAudio, useAutoPlayOnce } from '@/features/audio';
import { mkFont, mkLine, mkRadius, AppText, Icon, fonts, mk, mockBg2, space, useReduceMotion, useTheme } from '@/ui';

import { GlossableHebrew, HINT_COST_HE, useGloss } from '../components/WordGloss';

import { ArabicBlock } from '../components/ArabicBlock';
import { useTranslitFade } from '../components/useTranslitFade';
import { CantListenButton } from '../components/CantListenButton';
import { ChoiceList } from '../components/ChoiceList';
import { ListenControls } from '../components/ListenControls';
import { Prompt } from '../components/Prompt';
import type { ExerciseProps } from '../types';
import { answerCardSize } from '../answerCardSize';
import { rowFromRight, textAlignStart } from '../components/layout';
import { apartEms, fitSize, joinedEms } from './readingFit';

/** listen_select (audio -> Hebrew option) and read_select (Arabic text -> Hebrew option). */
export function ListenSelect({ exercise, gender, showTranslit, onAnswerChange, disabled, result, onCantListen, hideSlowAudio }: ExerciseProps<'listen_select'>) {
  const { play, playing, enabled, hasClip } = useArabicAudio();
  const hintFill = useTheme().theme.colors.primarySoft;
  useAutoPlayOnce(exercise.prompt);
  const promptText = typeof exercise.prompt === 'string' ? lexicon[exercise.prompt]?.text : exercise.prompt;
  // No clip on this device for what is said (a unit whose audio has not been downloaded, a line still waiting for its take):
  // the play button did nothing and the question could not be answered (Ben's reports on review and u30.l3, 1.10.1 and
  // 1.10.24). The text is then shown from the start, with a line that says why.
  const silent = !!promptText && !hasClip(exercise.prompt);
  // ADR 0020 §2: the text of what was said is a hint before the answer (its words can then be tapped); after it, it is shown.
  const gloss = useGloss();
  const textShown = !!promptText && (!!result || !!gloss?.hinted || silent);
  return (
    <View style={styles.wrap}>
      <Prompt>מה שמעת?</Prompt>
      <View style={styles.audio}>
        <ListenControls
          muted={!enabled}
          playing={playing}
          onPlay={() => play(exercise.prompt)}
          onSlow={hideSlowAudio ? undefined : () => play(exercise.prompt, { slow: true })}
        />
        {textShown ? <ArabicBlock text={promptText!} gender={gender} showTranslit={showTranslit} size="M" glossable bothForms /> : null}
        {!textShown && promptText && gloss?.takeHint && !disabled ? (
          <Pressable
            onPress={gloss.takeHint}
            accessibilityRole="button"
            accessibilityLabel={`רמז: הצגת הטקסט. ${HINT_COST_HE}`}
            testID="listen-show-text"
            hitSlop={8}
            style={[styles.hint, { backgroundColor: hintFill }]}
          >
            {/* A soft pill in the unit colour, as the "×0.7" beside the play button: an underlined 11 pt link under the big
                disc was hard to see and to hit. */}
            <AppText variant="heSmall" color="primary" style={{ fontFamily: fonts.fontUi[700], fontSize: 14, lineHeight: 20 }}>
              רמז: הצגת הטקסט
            </AppText>
          </Pressable>
        ) : null}
        {silent && !result ? (
          <AppText variant="heCaption" color="textSecondary" style={{ textAlign: 'center' }} testID="listen-no-clip">
            ההקלטה של המשפט הזה עוד לא במכשיר, אז הוא מוצג כתוב.
          </AppText>
        ) : null}
        {gloss?.hinted && !result && !silent ? (
          <AppText variant="heCaption" color="textSecondary" style={{ textAlign: 'center' }}>
            {HINT_COST_HE}
          </AppText>
        ) : null}
      </View>
      <ChoiceList
        items={exercise.options.map((o, i) => ({
          key: String(i),
          node: <GlossableHebrew text={o} variant="heBody" style={OPTION_HE} asPhrase />,
        }))}
        disabled={disabled}
        correctIndex={result ? exercise.answer : undefined}
        onChange={(index) => onAnswerChange({ kind: 'choice', index })}
      />
      <CantListenButton onPress={onCantListen} disabled={disabled} />
    </View>
  );
}

/**
 * read_select: the design Ben picked on 2026-12-19 (option C, without letters beside the options). A small question at
 * the start edge, the sentence under it at the start edge in a size that fits its length (one size for every length
 * drew a long sentence in three huge centred lines and pushed the last option under the check button: his report on
 * u34.l14), no underline under every word (a new word keeps its colour and line), play / slow / transliteration as
 * pills under it, and flat option cards. testIDs `read-sentence`, `audio`, `audio-slow`, `read-translit-toggle`.
 */
export function ReadSelect(props: ExerciseProps<'read_select'>) {
  const { exercise, gender, showTranslit, onAnswerChange, disabled, result, readingDrill, hideSlowAudio } = props;
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const { play, playing, enabled, hasClip } = useArabicAudio();
  // The sentence's transliteration starts as everywhere else (the setting, faded on "auto" from section 3 on, ADR 0008
  // §4); the "תעתיק" pill then shows or hides it, the one control for it on this screen.
  const fade = useTranslitFade(exercise.prompt, gender, showTranslit);
  const [toggled, setToggled] = useState<boolean | undefined>();
  const translit = toggled ?? (showTranslit && !fade.hidden);
  if (readingDrill) return <ReadingSelect {...props} />;
  const shown = bothGenders(exercise.prompt);
  const audible = hasClip(exercise.prompt);
  const pill = (label: string, onPress: () => void, testID: string, a11y: string, active = false) => (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={active ? { selected: true } : undefined}
      hitSlop={6}
      style={({ pressed }) => [
        styles.readPill,
        { backgroundColor: active ? c.primarySoft : mockBg2(c, colorScheme), transform: [{ scale: pressed ? 0.95 : 1 }] },
      ]}
    >
      <Text style={[styles.readPillText, { color: active ? c.onPrimarySoft : c.text }]}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ alignSelf: 'stretch' }}>
      <AppText accessibilityRole="header" color="textSecondary" style={styles.readAsk}>
        מה זה אומר?
      </AppText>
      <View testID="read-sentence" style={styles.readSentence}>
        <ArabicBlock text={exercise.prompt} gender={gender} showTranslit={translit} size={answerCardSize(shown.ar)} align="start" glossable bothForms quiet translitControlled />
      </View>
      <View style={styles.readControls}>
        {audible ? (
          <Pressable
            testID="audio"
            onPress={enabled ? () => play(exercise.prompt) : undefined}
            accessibilityRole="button"
            accessibilityLabel="השמעה"
            style={({ pressed }) => [
              styles.readPlay,
              { backgroundColor: playing ? c.primaryDepth : c.primaryFill, opacity: enabled ? 1 : 0.45, transform: [{ scale: pressed && enabled ? 0.95 : 1 }] },
            ]}
          >
            <View style={{ marginLeft: 2 }}>
              <Icon name={enabled ? 'play' : 'muted'} size={18} color="onPrimaryFill" fill={enabled ? c.onPrimaryFill : undefined} />
            </View>
          </Pressable>
        ) : null}
        {audible && enabled && !hideSlowAudio ? pill('לאט', () => play(exercise.prompt, { slow: true }), 'audio-slow', 'השמעה איטית') : null}
        {shown.heTranslit ? pill('תעתיק', () => setToggled(!translit), 'read-translit-toggle', translit ? 'הסתרת התעתיק' : 'הצגת התעתיק', translit) : null}
      </View>
      <View style={{ marginTop: mk(22) }}>
        <ChoiceList
          flat
          items={exercise.options.map((o, i) => ({ key: String(i), node: <GlossableHebrew text={o} variant="heBody" style={OPTION_FLAT_HE} asPhrase /> }))}
          disabled={disabled}
          correctIndex={result ? exercise.answer : undefined}
          onChange={(index) => onAnswerChange({ kind: 'choice', index })}
        />
      </View>
    </View>
  );
}

/**
 * The mockup's reading drill (`#ph-read`): the question centred, the word very large, two grey bars that say the
 * transliteration comes after the answer, "פרק לאותיות" that pulls the joined word apart into its letters and back, and
 * the readings as three tiles in a row. testIDs `read-word`, `read-split`, `read-translit`.
 */
function ReadingSelect({ exercise, gender, onAnswerChange, disabled, result }: ExerciseProps<'read_select'>) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const bg2 = mockBg2(c, colorScheme);
  const r = resolveGender(exercise.prompt, gender);
  const [split, setSplit] = useState(false);
  const short = exercise.options.length <= 4 && exercise.options.every((o) => o.length <= 12);
  return (
    <View style={{ alignSelf: 'stretch' }}>
      <AppText style={[styles.readQ, { color: c.text }]} accessibilityRole="header">
        איך קוראים את זה?
      </AppText>
      <SplitWord word={r.ar} split={split} color={c.text} />
      {result ? (
        <Text testID="read-translit" style={[styles.readTr, { color: c.textSecondary }]}>
          {r.heTranslit}
        </Text>
      ) : (
        <View style={styles.hideTr}>
          <View style={[styles.hideBar, { backgroundColor: bg2 }]} />
          <Text style={[styles.hideTxt, { color: c.textTertiary }]}>התעתיק יופיע אחרי שתענה</Text>
          <View style={[styles.hideBar, { backgroundColor: bg2 }]} />
        </View>
      )}
      <View style={{ alignItems: 'center', marginTop: mk(10) }}>
        <Pressable
          testID="read-split"
          accessibilityRole="button"
          onPress={() => setSplit((v) => !v)}
          hitSlop={8}
          style={({ pressed }) => [styles.splitBtn, { backgroundColor: bg2, transform: [{ scale: pressed ? 0.96 : 1 }] }]}
        >
          <Text style={[styles.splitTxt, { color: c.text }]}>{split ? 'לחבר בחזרה' : 'פרק לאותיות'}</Text>
        </Pressable>
      </View>
      <View style={{ marginTop: mk(16) }}>
        <ChoiceList
          grid={short}
          items={exercise.options.map((o, i) => ({ key: String(i), node: <Text style={[OPTION_READ, { color: c.text }]}>{o}</Text>, a11y: o }))}
          disabled={disabled}
          correctIndex={result ? exercise.answer : undefined}
          onChange={(index) => onAnswerChange({ kind: 'choice', index })}
        />
      </View>
    </View>
  );
}

/** The joined word, or its letters apart (a letter keeps its vowel marks); cross-faded in 450 ms (`.rword.split`). */
function SplitWord({ word, split, color }: { word: string; split: boolean; color: string }) {
  const reduceMotion = useReduceMotion();
  const t = useRef(new Animated.Value(0)).current;
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (reduceMotion) t.setValue(split ? 1 : 0);
    else Animated.timing(t, { toValue: split ? 1 : 0, duration: 450, easing: Easing.bezier(0.2, 0.8, 0.2, 1), useNativeDriver: true }).start();
  }, [split, t, reduceMotion]);
  const letters = letterClusters(word);
  const apart = letters.join('\u2002');
  // Both forms stay on ONE line inside the fixed box: a long word pulled apart wrapped to a second line that was drawn over
  // the question above and the buttons below (Ben's report on r03.l2, 2026-11-20). The size comes down to what fits.
  // The system font size multiplies what is set here: it is divided out, so the word keeps to its box at any setting.
  const scale = PixelRatio.getFontScale() || 1;
  const joinedSize = fitSize(RWORD_SIZE / scale, width / scale, joinedEms(letters.length));
  const apartSize = fitSize(RWORD_SIZE / scale, width / scale, apartEms(letters.length));
  const line = (size: number) => ({ fontSize: size, lineHeight: Math.round(size * 1.5) });
  return (
    <View style={styles.rword} testID="read-word" onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <Animated.Text
        numberOfLines={1}
        style={[styles.rwordAr, line(joinedSize), { color, opacity: t.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }), transform: [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [1, 0.96] }) }] }]}
      >
        {word}
      </Animated.Text>
      <Animated.Text
        numberOfLines={1}
        accessibilityElementsHidden={!split}
        importantForAccessibility={split ? 'auto' : 'no-hide-descendants'}
        style={[styles.rwordAr, line(apartSize), { color, opacity: t, transform: [{ scaleX: t.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }] }]}
      >
        {apart}
      </Animated.Text>
    </View>
  );
}

const RWORD_SIZE = mk(65);
/** The letters of a word with their marks (harakat, shadda, sukun), tatweel dropped. */
export function letterClusters(word: string): string[] {
  const out: string[] = [];
  for (const ch of word) {
    if (ch === 'ـ' || ch === ' ') continue;
    if (/[\u064B-\u065F\u0670]/.test(ch) && out.length) out[out.length - 1] += ch;
    else out.push(ch);
  }
  return out;
}

const styles = StyleSheet.create({
  wrap: { gap: space.s6, alignSelf: 'stretch' },
  audio: { alignItems: 'center', gap: space.s3 },
  hint: { height: 32, paddingHorizontal: 14, borderRadius: 16, justifyContent: 'center', alignSelf: 'center' },
  readQ: { fontFamily: fonts.fontUi[800], fontSize: mkFont(16), lineHeight: Math.round(mk(16) * 1.35), textAlign: 'center', paddingTop: mk(8) },
  rword: { height: mk(120), marginTop: mk(16), justifyContent: 'center' },
  rwordAr: { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontFamily: fonts.fontAr[500], writingDirection: 'rtl' },
  hideTr: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: mk(6) },
  hideBar: { width: mk(46), height: mk(9), borderRadius: mkRadius(5) },
  hideTxt: { fontFamily: fonts.fontUi[400], fontSize: mkFont(11.5), lineHeight: mkLine(16) },
  readTr: { fontFamily: fonts.fontUi[700], fontSize: mkFont(15), lineHeight: mkLine(20), textAlign: 'center' },
  splitBtn: { borderRadius: mkRadius(14), paddingVertical: mk(5), paddingHorizontal: mk(12) },
  splitTxt: { fontFamily: fonts.fontUi[800], fontSize: mkFont(12), lineHeight: mkLine(16) },
  // read_select (option C): the question small and quiet, the sentence the hero.
  readAsk: { fontFamily: fonts.fontUi[700], fontSize: mkFont(14), lineHeight: mkLine(18), textAlign: textAlignStart },
  readSentence: { marginTop: mk(10), alignSelf: 'stretch' },
  readControls: { flexDirection: rowFromRight, alignItems: 'center', gap: mk(8), marginTop: mk(14) },
  readPlay: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  readPill: { height: 36, borderRadius: 18, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  readPillText: { fontFamily: fonts.fontUi[700], fontSize: 13, lineHeight: 18 },
});

/** A reading in a `.ropts` tile: 17 pt bold, centred. */
const OPTION_READ = { textAlign: 'center', fontFamily: fonts.fontUi[700], fontSize: mkFont(17), lineHeight: mkLine(24) } as const;

/** An option of the reading exercise (option C): 15.5 pt medium, at the start edge. */
const OPTION_FLAT_HE = { textAlign: textAlignStart, fontFamily: fonts.fontUi[500], fontSize: mkFont(15.5), lineHeight: mkLine(23) } as const;

/** The mockup's `.gopt` text: 14 pt bold, at the start edge. */
const OPTION_HE = { textAlign: textAlignStart, fontFamily: fonts.fontUi[700], fontSize: mkFont(14), lineHeight: mkLine(20) } as const;
