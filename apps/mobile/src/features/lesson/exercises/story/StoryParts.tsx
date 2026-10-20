import type { ArText, Character } from '@app/content-schema';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, Icon, radius, space, useTheme } from '@/ui';

import { alignStart, bottomCorner, rowFromRight, textAlignStart } from '../../components/layout';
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

/** A line of the story: a bubble with an avatar, or, for the narrator (no `speaker`), centred plain text. */
export function StoryLineRow({
  index,
  speaker,
  current,
  text,
  phrases,
  hidden,
  mark,
  playing,
  showTranslit,
  activePhrase,
  onPhrase,
  onReplay,
}: {
  index: number;
  speaker: StoryCast | undefined;
  current: boolean;
  text: ArText;
  phrases: readonly Phrase[];
  /** A `build` check is open: the line has been played and its text is hidden. */
  hidden: boolean;
  /** After a `build` check: the right order was built first try (`right`) or is shown as the answer (`wrong`). */
  mark?: 'right' | 'wrong';
  playing: boolean;
  showTranslit: boolean;
  activePhrase: number | null;
  onPhrase: (phraseIndex: number) => void;
  /** Absent when sound is off. */
  onReplay?: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const size = current ? 'M' : 'S';
  const replay = onReplay ? (
    <Pressable
      onPress={onReplay}
      accessibilityRole="button"
      accessibilityLabel={`השמעה${speaker ? `, ${speaker.nameHe}` : ''}`}
      hitSlop={10}
      testID={`story-replay-${index}`}
      style={styles.replay}
    >
      <Icon name="speaker" size={current ? 22 : 18} color={playing ? 'primary' : (speaker?.tint ?? 'textSecondary')} />
      <AppText variant="heCaption" color="textSecondary">
        השמעה
      </AppText>
    </Pressable>
  ) : null;

  if (!speaker) {
    return (
      <View style={[styles.narrator, { opacity: current ? 1 : 0.6 }]} testID={`story-line-${index}`} accessibilityLabel="קריינות">
        {hidden ? (
          <AppText variant="heBody" color="textSecondary" testID={`story-hidden-${index}`}>
            הקשיבו ובנו את המשפט…
          </AppText>
        ) : (
          <StoryText text={text} phrases={phrases} showTranslit={showTranslit} size={size} align="center" activePhrase={activePhrase} onPhrase={onPhrase} />
        )}
        {replay}
      </View>
    );
  }

  // A hairline edge, coloured only for a state; the corner next to the portrait is the tail (R7: no coloured side bar).
  const border = mark === 'wrong' ? c.error : mark === 'right' ? c.success : playing ? c.primary : c.border;
  const avatar = <Avatar id={speaker.id} label={speaker.nameHe} size={current ? 36 : 28} tint={speaker.tint} talking={playing} />;
  const bubble = (
    <View
      style={[
        styles.bubble,
        { backgroundColor: playing ? c.primarySoft : c.surface, borderColor: border, borderWidth: mark || playing ? 1.5 : 1, [bottomCorner(speaker.atEnd ? 'left' : 'right')]: radius.sm / 2 },
      ]}
    >
      <AppText variant="heCaption" style={{ color: speaker.tint, fontWeight: '700' }}>
        {speaker.nameHe}
      </AppText>
      {hidden ? (
        <AppText variant="heBody" color="textSecondary" testID={`story-hidden-${index}`}>
          הקשיבו ובנו את המשפט…
        </AppText>
      ) : (
        <StoryText text={text} phrases={phrases} showTranslit={showTranslit} size={size} align="start" activePhrase={activePhrase} onPhrase={onPhrase} />
      )}
      {replay}
      {mark ? (
        <AppText variant="heSmall" style={{ color: mark === 'wrong' ? c.error : c.success }}>
          {mark === 'wrong' ? '✕ זו התשובה הנכונה' : '✓ נכון!'}
        </AppText>
      ) : null}
    </View>
  );
  return (
    <View
      style={[styles.turn, { alignSelf: speaker.atEnd ? (alignStart === 'flex-end' ? 'flex-start' : 'flex-end') : alignStart, opacity: current ? 1 : 0.6 }]}
      testID={`story-line-${index}`}
      accessibilityLabel={speaker.nameHe}
    >
      <View style={styles.row}>
        {!speaker.atEnd && avatar}
        {bubble}
        {speaker.atEnd && avatar}
      </View>
    </View>
  );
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
          <Pressable
            key={i}
            testID={`story-option-${i}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: m !== undefined, disabled: locked }}
            disabled={locked}
            onPress={() => onPick(i)}
            style={[
              styles.option,
              { backgroundColor: m === 'right' ? c.successSoft : m === 'wrong' ? c.errorSoft : c.surface, borderColor: m === 'right' ? c.success : m === 'wrong' ? c.error : c.border },
            ]}
          >
            {node}
          </Pressable>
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
    <View style={[styles.check, { backgroundColor: c.bgSunken, borderColor: c.border }]} testID={`story-check-${line}`}>
      <AppText variant="heBodyStrong" testID={`story-check-prompt-${line}`} style={{ textAlign: textAlignStart }}>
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
  narrator: { alignSelf: 'stretch', alignItems: 'center', gap: space.s1, paddingVertical: space.s2, paddingHorizontal: space.s4 },
  turn: { maxWidth: '92%', minWidth: 0 },
  row: { flexDirection: rowFromRight, alignItems: 'flex-end', gap: space.s2, maxWidth: '100%', minWidth: 0 },
  bubble: {
    flexShrink: 1,
    minWidth: 0,
    maxWidth: '100%',
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.s4,
    paddingVertical: space.s3,
    gap: space.s2,
  },
  replay: { flexDirection: rowFromRight, alignItems: 'center', gap: space.s2, alignSelf: 'flex-start', minHeight: 44 },
  check: { borderWidth: 1, borderRadius: radius.md, padding: space.s4, gap: space.s3, alignSelf: 'stretch' },
  options: { gap: space.s2, alignSelf: 'stretch' },
  option: {
    minHeight: 52,
    borderWidth: 2,
    borderRadius: 16,
    paddingHorizontal: space.s4,
    paddingVertical: space.s2,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
