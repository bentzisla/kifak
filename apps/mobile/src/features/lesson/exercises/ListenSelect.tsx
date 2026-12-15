import { resolveGender } from '@app/core';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, PixelRatio, Pressable, StyleSheet, Text, View } from 'react-native';

import { lexicon } from '@/data';
import { useArabicAudio, useAutoPlayOnce } from '@/features/audio';
import { mkFont, mkLine, mkRadius, AppText, fonts, mk, mockBg2, space, useReduceMotion, useTheme } from '@/ui';

import { GlossableHebrew, HINT_COST_HE, useGloss } from '../components/WordGloss';

import { ArabicBlock } from '../components/ArabicBlock';
import { CantListenButton } from '../components/CantListenButton';
import { ChoiceList } from '../components/ChoiceList';
import { ListenControls } from '../components/ListenControls';
import { Prompt } from '../components/Prompt';
import type { ExerciseProps } from '../types';
import { textAlignStart } from '../components/layout';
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

export function ReadSelect(props: ExerciseProps<'read_select'>) {
  const { exercise, gender, showTranslit, onAnswerChange, disabled, result, readingDrill } = props;
  if (readingDrill) return <ReadingSelect {...props} />;
  return (
    <View style={styles.wrap}>
      <Prompt>מה זה אומר?</Prompt>
      <ArabicBlock text={exercise.prompt} gender={gender} showTranslit={showTranslit} size="XL" glossable bothForms />
      <ChoiceList
        items={exercise.options.map((o, i) => ({ key: String(i), node: <GlossableHebrew text={o} variant="heBody" style={OPTION_HE} asPhrase /> }))}
        disabled={disabled}
        correctIndex={result ? exercise.answer : undefined}
        onChange={(index) => onAnswerChange({ kind: 'choice', index })}
      />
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

const RWORD_SIZE = mk(72);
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
});

/** A reading in a `.ropts` tile: 17 pt bold, centred. */
const OPTION_READ = { textAlign: 'center', fontFamily: fonts.fontUi[700], fontSize: mkFont(17), lineHeight: mkLine(24) } as const;

/** The mockup's `.gopt` text: 14 pt bold, at the start edge. */
const OPTION_HE = { textAlign: textAlignStart, fontFamily: fonts.fontUi[700], fontSize: mkFont(14), lineHeight: mkLine(20) } as const;
