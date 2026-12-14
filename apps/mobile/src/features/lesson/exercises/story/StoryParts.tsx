import type { ArText, Character } from '@app/content-schema';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, FocusPressable, Icon, fonts, mk, mockBg2, radius, space, useTheme } from '@/ui';

import Svg, { Path } from 'react-native-svg';

import { alignStart, endEdge, rowFromRight, startEdge, startMargin, textAlignStart, topCorner } from '../../components/layout';
import { Avatar } from '../dialogue/parts';
import { StoryText } from './StoryText';

type Phrase = { ar: string; he: string };

/** One of the two characters of a story: who they are and the colour of their avatar and bubble. */
export interface StoryCast {
  id: string;
  nameHe: string;
  descriptionHe: string;
  gender: Character['gender'];
  tint: string;
  /** The first character speaks from the start side (right in RTL), the second from the other. */
  atEnd: boolean;
}

/** The first sentence of a description (the rest is for the team: "מופיעה באונבורדינג"). */
function firstSentence(s: string): string {
  return s.split(/[.;]/)[0]?.trim() ?? s;
}

/** The opening card: where we are, and who talks. No Arabic is played until "מתחילים". */
export function StoryIntro({ titleHe, sceneHe, cast }: { titleHe: string; sceneHe: string; cast: StoryCast[] }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]} testID="story-intro">
      <AppText variant="heH2" testID="story-title" style={{ textAlign: textAlignStart }}>
        {titleHe}
      </AppText>
      <AppText variant="heBody" color="textSecondary" testID="story-scene" style={{ textAlign: textAlignStart }}>
        {sceneHe}
      </AppText>
      <View style={styles.cast}>
        {cast.map((ch) => (
          <View key={ch.id} style={styles.castRow} testID={`story-cast-${ch.id}`}>
            <Avatar id={ch.id} label={ch.nameHe} size={44} tint={ch.tint} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <AppText variant="heBodyStrong" style={{ color: ch.tint }}>
                {ch.nameHe}
              </AppText>
              <AppText variant="heSmall" color="textSecondary">
                {firstSentence(ch.descriptionHe)}
              </AppText>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

/**
 * The story chat's header (after "מתחילים"): both faces, the story's title and who is talking; the scene below it as a
 * soft chip, like a chat's opening notice. testIDs `story-title` and `story-scene` stay.
 */
export function StoryChatHeader({ titleHe, sceneHe, cast }: { titleHe: string; sceneHe: string; cast: StoryCast[] }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={{ gap: space.s3, alignSelf: 'stretch' }}>
      <View style={{ flexDirection: rowFromRight, alignItems: 'center', gap: space.s3, paddingBottom: space.s3, borderBottomWidth: 1, borderBottomColor: c.border }}>
        <View style={{ flexDirection: rowFromRight }}>
          {cast.map((ch, i) => (
            <View key={ch.id} style={i > 0 ? { [startMargin]: -8 } : undefined}>
              <Avatar id={ch.id} label={ch.nameHe} size={34} tint={ch.tint} />
            </View>
          ))}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText variant="heBodyStrong" testID="story-title" style={{ textAlign: textAlignStart }}>
            {titleHe}
          </AppText>
          <AppText variant="heSmall" color="textSecondary" style={{ textAlign: textAlignStart }}>
            {cast.length > 2 ? `${cast.slice(0, -1).map((ch) => ch.nameHe).join(', ')} ו${cast[cast.length - 1]!.nameHe}` : cast.map((ch) => ch.nameHe).join(' ו')}
          </AppText>
        </View>
      </View>
      {/* The mockup's story: the scene is a quiet grey line, not a coloured chip. */}
      <AppText variant="heSmall" color="textSecondary" testID="story-scene" style={{ textAlign: 'center', alignSelf: 'center', maxWidth: '92%' }}>
        {sceneHe}
      </AppText>
      <AppText variant="heCaption" color="textTertiary" testID="story-tap-hint" style={{ textAlign: 'center', alignSelf: 'center' }}>
        לחיצה על מילה בערבית מציגה את התרגום
      </AppText>
    </View>
  );
}

/**
 * A line of the story as a chat message, drawn as a messaging app draws a group chat (Ben, 2026-12-14: "more like
 * WhatsApp messages", in the app's own colours): the lines sit on a tinted chat wall (`StoryChatWall`), the first
 * character on the start side in a white bubble and the second on the other side in a soft tint of the unit colour. The
 * first bubble of a run has a tail at its top corner, pointing at the speaker's round face, and the speaker's name in
 * their colour inside it; the bubbles after it in the run stack under it without face or tail. Every bubble ends with
 * its replay controls in its bottom corner, where a messaging app puts the time: the newest line has play and slow,
 * older lines a small replay. The narrator is a centred notice, as a chat's system message.
 */
export function StoryLineRow({
  index,
  speaker,
  current,
  first,
  text,
  phrases,
  hidden,
  hiddenLabel = 'הקשיבו ובנו את המשפט…',
  mark,
  playing,
  showTranslit,
  activePhrase,
  onPhrase,
  onReplay,
  onReplaySlow,
}: {
  index: number;
  speaker: StoryCast | undefined;
  current: boolean;
  /** The first line of a run by this speaker: the name, the face and the tail. */
  first: boolean;
  text: ArText;
  phrases: readonly Phrase[];
  /** A `build` check is open: the line has been played and its text is hidden. */
  hidden: boolean;
  /** What a hidden line says in its place (a check of the "straight to the questions" pass asks about it). */
  hiddenLabel?: string;
  /** After a `build` check: the right order was built first try (`right`) or is shown as the answer (`wrong`). */
  mark?: 'right' | 'wrong';
  playing: boolean;
  showTranslit: boolean;
  activePhrase: number | null;
  onPhrase: (phraseIndex: number) => void;
  /** Absent when sound is off. */
  onReplay?: () => void;
  onReplaySlow?: () => void;
}) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const controls = onReplay ? (
    <LineAudio index={index} current={current} playing={playing} onPlay={onReplay} onSlow={onReplaySlow} label={speaker?.nameHe} />
  ) : null;

  if (!speaker) {
    return (
      <View style={[styles.notice, { backgroundColor: colorScheme === 'dark' ? c.surfaceRaised : c.warningSoft }]} testID={`story-line-${index}`} accessibilityLabel="קריינות">
        {hidden ? (
          <AppText variant="heBodyStrong" color="primary" testID={`story-hidden-${index}`} style={{ textAlign: 'center' }}>
            {hiddenLabel}
          </AppText>
        ) : (
          <StoryText text={text} phrases={phrases} showTranslit={showTranslit} size="S" align="center" activePhrase={activePhrase} onPhrase={onPhrase} />
        )}
        {controls ? <View style={{ alignSelf: 'center' }}>{controls}</View> : null}
      </View>
    );
  }

  const mine = speaker.atEnd; // the second speaker: the other side, the tinted bubble
  const physical: 'right' | 'left' = mine ? 'left' : 'right';
  const fill = hidden ? 'transparent' : mine ? c.primarySoft : colorScheme === 'dark' ? c.surfaceRaised : c.surface;
  const side = mine ? (alignStart === 'flex-end' ? 'flex-start' : 'flex-end') : alignStart;
  const endOfBubble = alignStart === 'flex-start' ? 'flex-end' : 'flex-start';
  return (
    <View style={[styles.turn, { alignSelf: side, marginTop: first ? space.s3 : 0 }]} testID={`story-line-${index}`} accessibilityLabel={speaker.nameHe}>
      <View style={[styles.row, { flexDirection: mine ? (rowFromRight === 'row' ? 'row-reverse' : 'row') : rowFromRight }]}>
        {first ? <Avatar id={speaker.id} label={speaker.nameHe} size={FACE} tint={speaker.tint} talking={playing} round /> : <View style={{ width: FACE }} />}
        <View
          style={[
            styles.bubble,
            { backgroundColor: fill },
            !mine && !hidden && colorScheme !== 'dark' ? styles.lifted : null,
            hidden ? [styles.hidden, { borderColor: c.primary }] : null,
            first ? { [topCorner(physical)]: 0 } : null,
          ]}
        >
          {first && !hidden ? <Tail side={physical} color={fill} /> : null}
          {first ? (
            <AppText variant="heSmall" style={{ color: speaker.tint, fontFamily: fonts.fontUi[700], fontSize: 13, lineHeight: 18, textAlign: textAlignStart }}>
              {speaker.nameHe}
            </AppText>
          ) : null}
          {hidden ? (
            <AppText variant="heBodyStrong" color="primary" testID={`story-hidden-${index}`} style={{ paddingVertical: space.s2 }}>
              {hiddenLabel}
            </AppText>
          ) : (
            <StoryText text={text} phrases={phrases} showTranslit={showTranslit} size="S" align="start" activePhrase={activePhrase} onPhrase={onPhrase} />
          )}
          {mark || controls ? (
            <View style={styles.meta}>
              {mark ? (
                <AppText variant="heSmall" style={{ color: mark === 'wrong' ? c.textSecondary : c.success, fontFamily: fonts.fontUi[700], fontSize: 13, lineHeight: 18 }}>
                  {mark === 'wrong' ? 'כך אומרים את זה' : '✓ נכון!'}
                </AppText>
              ) : <View />}
              <View style={{ alignSelf: endOfBubble }}>{controls}</View>
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

/** The round face beside the first bubble of a run. */
const FACE = 30;

/** A bubble's tail: a small wedge at its top corner, on the speaker's side, in the bubble's own fill. */
function Tail({ side, color }: { side: 'right' | 'left'; color: string }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, [side === 'right' ? startEdge : endEdge]: -7, width: 8, height: 12 }}>
      <Svg width={8} height={12} viewBox="0 0 8 12">
        <Path d={side === 'right' ? 'M0 0 H6.5 Q8 0 7.2 1.2 L0 12 Z' : 'M8 0 H1.5 Q0 0 0.8 1.2 L8 12 Z'} fill={color} />
      </Svg>
    </View>
  );
}

/**
 * A line's sound, in the bubble's bottom corner: the newest line plays at normal speed and slowed (a speaker and "×0.7"),
 * an older line has the speaker alone. The speaker is in the unit colour while its line plays.
 */
function LineAudio({ index, current, playing, onPlay, onSlow, label }: { index: number; current: boolean; playing: boolean; onPlay: () => void; onSlow?: () => void; label?: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={{ flexDirection: rowFromRight, alignItems: 'center', gap: 2 }}>
      <Pressable
        onPress={onPlay}
        accessibilityRole="button"
        accessibilityLabel={label ? `השמעה, ${label}` : 'השמעה'}
        hitSlop={8}
        testID={`story-replay-${index}`}
        style={({ pressed }) => [styles.audio, { opacity: pressed ? 0.6 : 1 }]}
      >
        <Icon name="speaker" size={20} color={playing ? 'primary' : current ? 'text' : 'textTertiary'} strokeWidth={2.2} />
      </Pressable>
      {current && onSlow ? (
        <Pressable
          onPress={onSlow}
          accessibilityRole="button"
          accessibilityLabel="השמעה איטית"
          hitSlop={8}
          testID={`story-replay-slow-${index}`}
          style={({ pressed }) => [styles.audio, { opacity: pressed ? 0.6 : 1 }]}
        >
          <AppText style={{ fontFamily: fonts.fontUi[800], fontSize: 13, lineHeight: 16, color: c.textSecondary, writingDirection: 'ltr' }}>×0.7</AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

/** The chat's wall: the tinted ground the bubbles sit on (a messaging app's wallpaper, in the app's grey). */
export function StoryChatWall({ children }: { children: ReactNode }) {
  const { theme, colorScheme } = useTheme();
  return <View style={[styles.wall, { backgroundColor: colorScheme === 'dark' ? theme.colors.bgSunken : mockBg2(theme.colors, colorScheme) }]}>{children}</View>;
}

export type OptionMark = 'right' | 'wrong' | undefined;

/** The answer cards of a `meaning` or `reply` check. Marks come from the player; `locked` once the check is solved. */
export function StoryOptions({
  nodes,
  marks,
  locked,
  onPick,
}: {
  nodes: ReactNode[];
  marks: OptionMark[];
  locked: boolean;
  onPick: (index: number) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={styles.options} accessibilityRole="radiogroup">
      {nodes.map((node, i) => {
        const m = marks[i];
        return (
          <FocusPressable
            ringRadius={16}
            ringInset={3}
            key={i}
            testID={`story-option-${i}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: m !== undefined, disabled: locked }}
            disabled={locked}
            onPress={() => onPick(i)}
            style={[
              styles.option,
              m ? styles.optionMarked : null,
              { backgroundColor: m === 'right' ? c.successSoft : m === 'wrong' ? c.errorSoft : c.bg, borderColor: m === 'right' ? c.success : m === 'wrong' ? c.error : c.border },
            ]}
          >
            <View style={styles.optionInner}>
              <View style={{ flex: 1, minWidth: 0, alignItems: alignStart }}>{node}</View>
              {m ? <Icon name={m === 'right' ? 'check' : 'close'} size={18} color={m === 'right' ? 'success' : 'error'} strokeWidth={3} /> : null}
            </View>
          </FocusPressable>
        );
      })}
    </View>
  );
}

/** The frame of a check, in place under the lines. */
export function CheckFrame({ line, prompt, children, note }: { line: number; prompt: string; children: ReactNode; note?: { text: string; ok: boolean } }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={[styles.check, { borderTopColor: c.border }]} testID={`story-check-${line}`}>
      <AppText variant="heH3" testID={`story-check-prompt-${line}`} style={{ textAlign: textAlignStart, fontFamily: fonts.fontUi[800], fontSize: mk(15), lineHeight: mk(21) }}>
        {prompt}
      </AppText>
      {children}
      {note ? (
        <AppText variant="heSmall" testID={`story-check-note-${line}`} style={{ color: note.ok ? c.success : c.error, textAlign: textAlignStart }}>
          {note.text}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.md, padding: space.s4, gap: space.s3, alignSelf: 'stretch' },
  cast: { gap: space.s3 },
  castRow: { flexDirection: rowFromRight, alignItems: 'center', gap: space.s3 },
  notice: { alignSelf: 'center', alignItems: 'center', maxWidth: '92%', borderRadius: 12, paddingHorizontal: space.s4, paddingTop: space.s1, paddingBottom: space.s2, marginVertical: space.s2, gap: 0 },
  turn: { maxWidth: '86%', minWidth: 0 },
  row: { flexDirection: rowFromRight, alignItems: 'flex-start', gap: 8, maxWidth: '100%', minWidth: 0 },
  bubble: {
    flexShrink: 1,
    minWidth: 0,
    maxWidth: '100%',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 4,
  },
  // A white bubble on the grey wall: the faint lower edge of a messaging app's bubble.
  lifted: { shadowColor: '#0B1220', shadowOpacity: 0.08, shadowRadius: 1, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  hidden: { borderWidth: 2, borderStyle: 'dashed' },
  meta: { flexDirection: rowFromRight, alignItems: 'center', justifyContent: 'space-between', gap: space.s3, marginTop: -4 },
  audio: { minWidth: 26, height: 24, alignItems: 'center', justifyContent: 'center' },
  wall: { alignSelf: 'stretch', borderRadius: 20, paddingHorizontal: space.s3, paddingVertical: space.s3, gap: 4 },
  check: { borderTopWidth: 1, paddingTop: space.s5, gap: space.s4, alignSelf: 'stretch', marginTop: space.s5 },
  options: { gap: space.s2, alignSelf: 'stretch' },
  // The lesson's answer card (ChoiceList): a 1.5 line with a deeper one under it, text at the start, the mark at the end.
  option: {
    minHeight: 54,
    borderWidth: 1.5,
    borderBottomWidth: 3.5,
    borderRadius: mk(16),
    paddingHorizontal: mk(14),
    paddingVertical: mk(10) - 1,
    justifyContent: 'center',
  },
  optionMarked: { borderWidth: 2, borderBottomWidth: 2, paddingVertical: mk(10) },
  optionInner: { flexDirection: rowFromRight, alignItems: 'center', gap: mk(10) },
});
