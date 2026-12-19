import type { ArText, Character } from '@app/content-schema';
import { Image } from 'expo-image';
import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import { characterImages } from '@/features/characters/art';
import { AppText, FocusPressable, Icon, fonts, useReduceMotion, useTheme } from '@/ui';

import { alignStart, rowFromRight, startEdge, startMargin, textAlignStart } from '../../components/layout';
import { StoryText } from './StoryText';

/**
 * The story screen (redesign 2026-12-14, Ben: "from scratch", after Duolingo Stories). One column read from the start
 * (right) edge: every character line is the speaker's portrait and a bordered bubble beside it, narration is plain text in
 * the same column, and a check sits under the line it asks about as a prompt and a stack of answer tiles. Every size is
 * on the 4 dp grid and comes from `S` below, so lines, checks and tiles share one rhythm.
 */
export const S = {
  /** Between two lines. */
  line: 16,
  /** Before and after a check: a little more than between lines, so a question reads as its own step. */
  check: 24,
  face: 48,
  faceGap: 12,
  bubblePadV: 12,
  bubblePadH: 12,
  bubbleRadius: 16,
  border: 2,
  /** The play and slow discs in a line. */
  disc: 32,
  discGap: 8,
  tile: 56,
  tileGap: 8,
  tileRadius: 16,
  tileDepth: 4,
  mark: 24,
} as const;

type Phrase = { ar: string; he: string };

/** One of the characters of a story. */
export interface StoryCast {
  id: string;
  nameHe: string;
  descriptionHe: string;
  gender: Character['gender'];
}

/** The first sentence of a description (the rest is for the team: "מופיעה באונבורדינג"). */
function firstSentence(s: string): string {
  return s.split(/[.;]/)[0]?.trim() ?? s;
}

/** Skip kunya prefixes so אבו סמיר is ס. */
function initialOf(name: string): string {
  return name.trim().replace(/^(אבו|אם)\s+/, '').charAt(0) || '?';
}

/** A line, a check or the opening card coming in: a short rise and fade (none with "reduce motion"). */
export function Enter({ children, style }: { children: ReactNode; style?: object }) {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce === null) return;
    if (reduce) v.setValue(1);
    else Animated.timing(v, { toValue: 1, duration: 220, useNativeDriver: true }).start();
  }, [reduce, v]);
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

/** The speaker's portrait beside a line: the head art with no frame, or the initial on a soft disc when there is no art. */
function Face({ cast, talking }: { cast: StoryCast; talking: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const art = characterImages(cast.id, talking ? 'talking' : 'idle');
  if (art) {
    return (
      <View style={styles.face} accessibilityRole="image" accessibilityLabel={cast.nameHe}>
        <Image source={art.head} style={styles.faceArt} contentFit="cover" contentPosition="top" transition={0} accessible={false} />
      </View>
    );
  }
  return (
    <View style={[styles.face, styles.faceDisc, { backgroundColor: c.primarySoft }]} accessibilityRole="image" accessibilityLabel={cast.nameHe}>
      <Text style={{ fontFamily: fonts.fontUi[700], fontSize: 20, lineHeight: 24, color: c.onPrimarySoft }}>{initialOf(cast.nameHe)}</Text>
    </View>
  );
}

/** The opening card: who is in the scene (their figures on a stage), the title and the scene. No Arabic is played yet. */
/** `speaking`: while the story plays with no text, the character whose line is playing stays bright and the others fade,
 * so the learner sees who talks (review of 1.10.99: the screen showed only a counter). The narrator dims no one. */
export function StoryIntro({ titleHe, sceneHe, cast, speaking }: { titleHe: string; sceneHe: string; cast: StoryCast[]; speaking?: string | null }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const withDescriptions = cast.length <= 2;
  return (
    <Enter style={styles.intro}>
      <View testID="story-intro" style={{ alignSelf: 'stretch' }}>
        <View style={[styles.stage, { backgroundColor: c.primarySoft }]}>
          {cast.map((ch) => {
            const art = characterImages(ch.id, 'idle');
            return (
              <View key={ch.id} style={[styles.figure, speaking && speaking !== ch.id && cast.some((x) => x.id === speaking) ? { opacity: 0.35 } : null]}>
                {art ? (
                  <Image source={art.full} style={styles.figureArt} contentFit="contain" contentPosition="bottom" transition={0} accessible={false} />
                ) : (
                  <View style={[styles.figureDisc, { backgroundColor: c.bg }]}>
                    <Text style={{ fontFamily: fonts.fontUi[700], fontSize: 32, lineHeight: 40, color: c.primary }}>{initialOf(ch.nameHe)}</Text>
                  </View>
                )}
              </View>
            );
          })}
        </View>
        <View style={styles.castRow}>
          {cast.map((ch) => (
            <View key={ch.id} style={styles.castCell} testID={`story-cast-${ch.id}`}>
              <AppText variant="heBodyStrong" style={styles.center}>
                {ch.nameHe}
              </AppText>
              {withDescriptions && ch.descriptionHe ? (
                <AppText variant="heCaption" color="textSecondary" style={styles.center} numberOfLines={2}>
                  {firstSentence(ch.descriptionHe)}
                </AppText>
              ) : null}
            </View>
          ))}
        </View>
        <AppText variant="heH1" testID="story-title" style={[styles.center, { marginTop: 24 }]}>
          {titleHe}
        </AppText>
        <AppText variant="heBody" color="textSecondary" testID="story-scene" style={[styles.center, { marginTop: 8 }]}>
          {sceneHe}
        </AppText>
      </View>
    </Enter>
  );
}

/** Above the lines once the story has started: the title and the scene. */
export function StoryTitle({ titleHe, sceneHe }: { titleHe: string; sceneHe: string }) {
  return (
    <View style={styles.title}>
      <AppText variant="heH2" testID="story-title" style={styles.center}>
        {titleHe}
      </AppText>
      <AppText variant="heSmall" color="textSecondary" testID="story-scene" style={styles.center}>
        {sceneHe}
      </AppText>
    </View>
  );
}

/** The play disc of a line (filled while it plays) and, on the newest line, the slow one under it. */
function LineAudio({
  index,
  label,
  playing,
  onPlay,
  onSlow,
  showSlow,
}: {
  index: number;
  label: string;
  playing: boolean;
  onPlay: () => void;
  onSlow?: () => void;
  showSlow: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={styles.audioCol}>
      <Pressable
        onPress={onPlay}
        accessibilityRole="button"
        accessibilityLabel={`השמעה, ${label}`}
        hitSlop={8}
        testID={`story-replay-${index}`}
        style={({ pressed }) => [styles.disc, { backgroundColor: playing ? c.primaryFill : c.primarySoft, transform: [{ scale: pressed ? 0.94 : 1 }] }]}
      >
        <Icon name="speaker" size={18} color={playing ? 'onPrimaryFill' : 'primary'} />
      </Pressable>
      {/* The slow disc's place is kept on every line, so a line does not change height when the next one arrives. */}
      {onSlow ? (
        showSlow ? (
          <Pressable
            onPress={onSlow}
            accessibilityRole="button"
            accessibilityLabel="השמעה איטית"
            hitSlop={8}
            testID={`story-replay-slow-${index}`}
            style={({ pressed }) => [styles.disc, styles.slowDisc, { borderColor: c.primarySoft, transform: [{ scale: pressed ? 0.94 : 1 }] }]}
          >
            <Text style={[styles.slowText, { color: c.primary }]} accessibilityElementsHidden importantForAccessibility="no">
              {'×0.7'}
            </Text>
          </Pressable>
        ) : (
          <View style={styles.disc} />
        )
      ) : null}
    </View>
  );
}

/**
 * One line of the story. A character's line: the portrait at the start edge and a white bubble with a border and a small
 * tail towards it; inside, the play disc and then the Arabic with its transliteration. Narration: the same column with
 * no portrait and no bubble. Every line stays at full strength; the newest one also offers the slow play.
 */
export function StoryLineRow({
  index,
  speaker,
  current,
  text,
  phrases,
  hidden,
  hiddenLabel = 'הקשיבו ובנו את המשפט',
  mark,
  playing,
  showTranslit,
  activePhrase,
  onPhrase,
  onReplay,
  onReplaySlow,
  coach,
}: {
  index: number;
  speaker: StoryCast | undefined;
  current: boolean;
  text: ArText;
  phrases: readonly Phrase[];
  /** A `build` check is open (or a check of the questions-only pass): the line is heard, not shown. */
  hidden: boolean;
  hiddenLabel?: string;
  /** After a `build` check: built right first time (`right`) or shown as the answer (`wrong`). */
  mark?: 'right' | 'wrong';
  playing: boolean;
  showTranslit: boolean;
  activePhrase: number | null;
  onPhrase: (phraseIndex: number) => void;
  /** Absent when sound is off. */
  onReplay?: () => void;
  onReplaySlow?: () => void;
  /** The first-time bubble over the line ("tap a word to see its translation"), until the learner taps a word. */
  coach?: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const tip = coach ? <CoachTip text={coach} /> : null;

  const body = (
    <View style={styles.lineBody}>
      {onReplay ? (
        <LineAudio index={index} label={speaker?.nameHe ?? 'קריין'} playing={playing} onPlay={onReplay} onSlow={onReplaySlow} showSlow={current} />
      ) : null}
      <View style={styles.textCol}>
        {hidden ? (
          // Heard, not read: two soft bars where the text will be.
          <View style={styles.hiddenBars} testID={`story-hidden-${index}`} accessibilityLabel={hiddenLabel}>
            <View style={[styles.bar, { width: '72%', backgroundColor: c.border }]} />
            <View style={[styles.bar, { width: '44%', backgroundColor: c.border }]} />
          </View>
        ) : (
          <StoryText text={text} phrases={phrases} showTranslit={showTranslit} activePhrase={activePhrase} onPhrase={onPhrase} />
        )}
        {mark ? (
          <View style={styles.markRow}>
            {mark === 'right' ? <Icon name="check" size={14} color="success" strokeWidth={3} /> : null}
            <AppText variant="heCaption" style={{ color: mark === 'right' ? c.success : c.textSecondary, fontFamily: fonts.fontUi[700] }}>
              {mark === 'right' ? 'נכון!' : 'כך אומרים את זה'}
            </AppText>
          </View>
        ) : null}
      </View>
    </View>
  );

  if (!speaker) {
    return (
      <Enter>
        <View style={styles.narration} testID={`story-line-${index}`} accessibilityLabel="קריינות">
          {tip}
          {body}
        </View>
      </Enter>
    );
  }

  return (
    <Enter>
      {/* Over the bubble, not over the portrait: the portrait stays level with its bubble. */}
      {tip ? <View style={{ [startMargin]: S.face + S.faceGap }}>{tip}</View> : null}
      <View style={styles.turn} testID={`story-line-${index}`} accessibilityLabel={speaker.nameHe}>
        <Face cast={speaker} talking={playing} />
        <View style={styles.bubbleWrap}>
          <View style={styles.bubbleBox}>
            <View style={[styles.bubble, { backgroundColor: c.surface, borderColor: c.border }]}>{body}</View>
            {/* The tail: a square turned 45°, bordered on the two sides that face the portrait, over the bubble's border. */}
            <View pointerEvents="none" style={[styles.tail, { backgroundColor: c.surface, borderColor: c.border }]} />
          </View>
        </View>
      </View>
    </Enter>
  );
}

/**
 * A small filled bubble over a line with its point down towards the text: how a learner finds out that a word can be
 * tapped (nothing marks a word at rest). Shown until the first tap on a word, then never again (`storyTapSeen`).
 */
function CoachTip({ text }: { text: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={styles.coach} testID="story-tap-coach" accessibilityLiveRegion="polite">
      <View style={[styles.coachPill, { backgroundColor: c.primaryFill }]}>
        <Icon name="hand" size={16} color="onPrimaryFill" />
        <AppText variant="heSmall" style={{ color: c.onPrimaryFill, fontFamily: fonts.fontUi[700], flexShrink: 1 }}>
          {text}
        </AppText>
      </View>
      <View style={[styles.coachPoint, { backgroundColor: c.primaryFill }]} />
    </View>
  );
}

export type OptionMark = 'right' | 'wrong' | undefined;

/**
 * The answer tiles of a `meaning` or `reply` check: full-width tiles with a 4 dp ledge that sinks when pressed, the text
 * from the start edge and a round mark at the end. A wrong pick turns red with ✕ and stays; the right one turns green
 * with ✓. Once the check is solved the other tiles fade back.
 */
export function StoryOptions({ nodes, marks, locked, onPick }: { nodes: ReactNode[]; marks: OptionMark[]; locked: boolean; onPick: (index: number) => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={styles.options} accessibilityRole="radiogroup">
      {nodes.map((node, i) => {
        const m = marks[i];
        const off = locked || m === 'wrong';
        const edge = m === 'right' ? c.success : m === 'wrong' ? c.error : c.border;
        return (
          <FocusPressable
            ringRadius={S.tileRadius + 3}
            ringInset={3}
            key={i}
            testID={`story-option-${i}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: m !== undefined, disabled: off }}
            disabled={off}
            onPress={() => onPick(i)}
            style={({ pressed }) => [
              styles.tile,
              {
                backgroundColor: m === 'right' ? c.successSoft : m === 'wrong' ? c.errorSoft : c.bg,
                borderColor: edge,
                opacity: locked && !m ? 0.5 : 1,
              },
              // Pressed: the ledge sinks (the tile moves down by the ledge it loses, so nothing under it moves).
              pressed && !off ? { borderBottomWidth: S.border, marginTop: S.tileDepth - S.border } : null,
            ]}
          >
            <View style={styles.tileInner}>
              <View style={styles.tileContent}>{node}</View>
              <View style={[styles.mark, { backgroundColor: m ? (m === 'right' ? c.successFill : c.errorFill) : 'transparent' }]}>
                {m ? <Icon name={m === 'right' ? 'check' : 'close'} size={14} color={m === 'right' ? 'onSuccessFill' : 'onErrorFill'} strokeWidth={3} /> : null}
              </View>
            </View>
          </FocusPressable>
        );
      })}
    </View>
  );
}

/** A Hebrew answer inside a tile. */
export function OptionText({ children }: { children: string }) {
  return (
    <AppText variant="heBody" style={{ textAlign: textAlignStart, alignSelf: 'stretch' }}>
      {children}
    </AppText>
  );
}

/** A check, under the line it asks about: the question, its answers, and one line on how it went. */
export function CheckFrame({ line, prompt, children, note }: { line: number; prompt: string; children: ReactNode; note?: { text: string; ok: boolean } }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Enter style={styles.check}>
      <View testID={`story-check-${line}`} style={styles.checkInner}>
        <AppText variant="heH3" testID={`story-check-prompt-${line}`} style={{ textAlign: textAlignStart }}>
          {prompt}
        </AppText>
        {children}
        {note ? (
          <View style={styles.noteRow}>
            <Icon name={note.ok ? 'check' : 'close'} size={16} color={note.ok ? 'success' : 'error'} strokeWidth={3} />
            <AppText variant="heSmall" testID={`story-check-note-${line}`} style={{ color: note.ok ? c.success : c.error, fontFamily: fonts.fontUi[700], flexShrink: 1 }}>
              {note.text}
            </AppText>
          </View>
        ) : null}
      </View>
    </Enter>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center', alignSelf: 'stretch' },
  // Opening card
  intro: { alignSelf: 'stretch' },
  stage: {
    height: 184,
    borderRadius: 24,
    overflow: 'hidden',
    flexDirection: rowFromRight,
    justifyContent: 'center',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 16,
  },
  figure: { flex: 1, maxWidth: 144, height: 168, alignItems: 'center', justifyContent: 'flex-end' },
  figureArt: { width: '100%', height: '100%' },
  figureDisc: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center', marginBottom: 40 },
  castRow: { flexDirection: rowFromRight, justifyContent: 'center', gap: 8, paddingHorizontal: 16, marginTop: 12 },
  castCell: { flex: 1, maxWidth: 144, alignItems: 'center', gap: 2 },
  // Title once started
  title: { alignSelf: 'stretch', gap: 4, paddingHorizontal: 8, marginBottom: 8 },
  // Lines
  turn: { flexDirection: rowFromRight, alignItems: 'flex-start', gap: S.faceGap, alignSelf: 'stretch' },
  face: { width: S.face, height: S.face + 4, overflow: 'hidden' },
  faceArt: { width: '100%', height: '100%' },
  faceDisc: { height: S.face, borderRadius: S.face / 2, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  bubbleWrap: { flexShrink: 1, minWidth: 0, alignItems: alignStart },
  bubbleBox: { maxWidth: '100%', minWidth: 0 },
  bubble: {
    maxWidth: '100%',
    minWidth: 0,
    borderWidth: S.border,
    borderRadius: S.bubbleRadius,
    paddingVertical: S.bubblePadV - S.border,
    paddingHorizontal: S.bubblePadH - S.border,
  },
  tail: {
    position: 'absolute',
    top: 18,
    [startEdge]: -5,
    width: 12,
    height: 12,
    borderTopWidth: S.border,
    // The side facing the portrait (the start edge): physical right on the web and an LTR first launch, `start` under RTL.
    [startEdge === 'right' ? 'borderRightWidth' : 'borderStartWidth']: S.border,
    transform: [{ rotate: '45deg' }],
  },
  narration: { alignSelf: 'stretch' },
  coach: { alignSelf: 'stretch', alignItems: alignStart, marginBottom: 8 },
  coachPill: { flexDirection: rowFromRight, alignItems: 'center', gap: 8, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 12, maxWidth: '100%' },
  // A square turned 45° under the pill, half of it showing: the point, over the first words of the line.
  coachPoint: { position: 'absolute', bottom: -5, [startEdge]: 48, width: 12, height: 12, borderRadius: 2, transform: [{ rotate: '45deg' }] },
  lineBody: { flexDirection: rowFromRight, alignItems: 'flex-start', gap: S.discGap, minWidth: 0 },
  // The first Arabic line is 40 dp tall: the 32 dp disc sits 4 dp down so it is centred on it.
  audioCol: { gap: 4, paddingTop: 4 },
  disc: { width: S.disc, height: S.disc, borderRadius: S.disc / 2, alignItems: 'center', justifyContent: 'center' },
  slowDisc: { borderWidth: S.border },
  slowText: { fontFamily: fonts.fontUi[700], fontSize: 11, lineHeight: 14, writingDirection: 'ltr' },
  textCol: { flexShrink: 1, minWidth: 0, gap: 4 },
  hiddenBars: { width: 168, height: 40, justifyContent: 'center', gap: 8, alignItems: alignStart },
  bar: { height: 10, borderRadius: 5 },
  markRow: { flexDirection: rowFromRight, alignItems: 'center', gap: 4 },
  // Checks
  check: { alignSelf: 'stretch', marginTop: S.check - S.line, marginBottom: S.check - S.line },
  checkInner: { alignSelf: 'stretch', gap: 12 },
  options: { gap: S.tileGap, alignSelf: 'stretch' },
  tile: {
    minHeight: S.tile,
    borderWidth: S.border,
    borderBottomWidth: S.tileDepth,
    borderRadius: S.tileRadius,
    paddingHorizontal: 16 - S.border,
    paddingVertical: 8,
    justifyContent: 'center',
  },
  tileInner: { flexDirection: rowFromRight, alignItems: 'center', gap: 12 },
  tileContent: { flex: 1, minWidth: 0, alignItems: alignStart },
  mark: { width: S.mark, height: S.mark, borderRadius: S.mark / 2, alignItems: 'center', justifyContent: 'center' },
  noteRow: { flexDirection: rowFromRight, alignItems: 'center', gap: 4 },
});
