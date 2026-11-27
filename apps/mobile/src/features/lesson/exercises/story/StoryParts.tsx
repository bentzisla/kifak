import type { ArText, Character } from '@app/content-schema';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, FocusPressable, Icon, elevation, fonts, mk, mockBg2, radius, space, surfaceShadow, useTheme } from '@/ui';

import { alignStart, bottomCorner, rowFromRight, startMargin, textAlignStart } from '../../components/layout';
import { AudioButton } from '../../components/AudioButton';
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
    </View>
  );
}

/**
 * A line of the story as a chat message (the story chat, "E2" on the redesign canvas, Ben 2026-10-21): the first character
 * on the start side in a white card, the second on the other side in a deep sea bubble, each with their face and name at
 * the start of a run of their lines; every line at full strength (a chat does not fade older messages). The newest line
 * gets the play and slow buttons under it; older lines keep a small replay icon. The narrator is centred plain text.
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
  /** The first line of a run by this speaker: the name above the bubble and the face beside it. */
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

  if (!speaker) {
    return (
      <View style={styles.narrator} testID={`story-line-${index}`} accessibilityLabel="קריינות">
        {hidden ? (
          <AppText variant="heBody" color="textSecondary" testID={`story-hidden-${index}`}>
            {hiddenLabel}
          </AppText>
        ) : (
          <StoryText text={text} phrases={phrases} showTranslit={showTranslit} size="S" align="center" activePhrase={activePhrase} onPhrase={onPhrase} />
        )}
        {onReplay && current ? <AudioPair onPlay={onReplay} onSlow={onReplaySlow} index={index} playing={playing} /> : null}
      </View>
    );
  }

  const mine = speaker.atEnd; // the second speaker: the other side, the deep sea bubble
  const side = mine ? (alignStart === 'flex-end' ? 'flex-start' : 'flex-end') : alignStart;
  const face = first ? (
    <Avatar id={speaker.id} label={speaker.nameHe} size={32} tint={speaker.tint} talking={playing} />
  ) : (
    <View style={{ width: 32 }} />
  );
  const bubble = hidden ? (
    // The line is heard, not read: a dashed outline in the speaker's place, with the clip to play again.
    <View style={[styles.bubble, styles.hidden, { borderColor: c.primary, [bottomCorner(mine ? 'left' : 'right')]: radius.sm / 2 }]}>
      <AppText variant="heBodyStrong" color="primary" testID={`story-hidden-${index}`}>
        {hiddenLabel}
      </AppText>
    </View>
  ) : (
    <View
      style={[
        styles.bubble,
        // The mockup's chat (as the dialogue): the first speaker on the sunken paper, the second on a soft tint of the unit
        // colour, both in ink, no shadow.
        { backgroundColor: mine ? c.primarySoft : mockBg2(c, colorScheme) },
        { [bottomCorner(mine ? 'left' : 'right')]: mk(4) },
      ]}
    >
      <StoryText text={text} phrases={phrases} showTranslit={showTranslit} size="S" align="start" activePhrase={activePhrase} onPhrase={onPhrase} />
      {mark ? (
        <AppText variant="heSmall" style={{ color: mark === 'wrong' ? c.textSecondary : c.success, fontFamily: fonts.fontUi[600] }}>
          {mark === 'wrong' ? 'כך אומרים את זה' : '✓ נכון!'}
        </AppText>
      ) : null}
      {onReplay && !current ? (
        <Pressable
          onPress={onReplay}
          accessibilityRole="button"
          accessibilityLabel={`השמעה, ${speaker.nameHe}`}
          hitSlop={12}
          testID={`story-replay-${index}`}
          style={{ alignSelf: 'flex-start', paddingTop: space.s1 }}
        >
          <Icon name="speaker" size={16} color="textTertiary" />
        </Pressable>
      ) : null}
    </View>
  );
  return (
    <View style={[styles.turn, { alignSelf: side, marginTop: first ? space.s3 : 0 }]} testID={`story-line-${index}`} accessibilityLabel={speaker.nameHe}>
      {first ? (
        <AppText variant="heCaption" style={{ color: speaker.tint, fontFamily: fonts.fontUi[700], textAlign: mine ? 'left' : textAlignStart, marginHorizontal: 40 }}>
          {speaker.nameHe}
        </AppText>
      ) : null}
      <View style={[styles.row, { flexDirection: mine ? (rowFromRight === 'row' ? 'row-reverse' : 'row') : rowFromRight }]}>
        {face}
        {bubble}
      </View>
      {/* A hidden line (a `build` check) is there to be heard: it keeps its play and slow buttons too. */}
      {onReplay && current ? (
        <View style={{ alignSelf: mine ? (alignStart === 'flex-end' ? 'flex-start' : 'flex-end') : alignStart, marginHorizontal: 40, marginTop: space.s2 }}>
          <AudioPair onPlay={onReplay} onSlow={onReplaySlow} index={index} playing={playing} />
        </View>
      ) : null}
    </View>
  );
}

/** The newest line's play and slow buttons (the app's audio discs). */
function AudioPair({ onPlay, onSlow, index, playing }: { onPlay: () => void; onSlow?: () => void; index: number; playing: boolean }) {
  return (
    <View style={{ flexDirection: rowFromRight, gap: space.s3, alignItems: 'center' }}>
      <AudioButton size="sm" strong playing={playing} onPress={onPlay} testID={`story-replay-${index}`} label="השמעה" />
      {onSlow ? <AudioButton size="sm" slow onPress={onSlow} testID={`story-replay-slow-${index}`} /> : null}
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
              { backgroundColor: m === 'right' ? c.successSoft : m === 'wrong' ? c.errorSoft : c.bg, borderColor: m === 'right' ? c.success : m === 'wrong' ? c.error : c.border },
            ]}
          >
            {node}
          </FocusPressable>
        );
      })}
    </View>
  );
}

/** The frame of a check, in place under the lines. */
export function CheckFrame({ line, prompt, children, note }: { line: number; prompt: string; children: ReactNode; note?: { text: string; ok: boolean } }) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  return (
    <View style={[styles.check, { backgroundColor: c.surface, ...(colorScheme === 'dark' ? { borderWidth: 1, borderColor: c.border } : surfaceShadow(elevation.shadowSm, colorScheme)) }]} testID={`story-check-${line}`}>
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
  narrator: { alignSelf: 'stretch', alignItems: 'center', gap: space.s2, paddingVertical: space.s3, paddingHorizontal: space.s6 },
  turn: { maxWidth: '88%', minWidth: 0, gap: 3 },
  row: { flexDirection: rowFromRight, alignItems: 'flex-end', gap: space.s2, maxWidth: '100%', minWidth: 0 },
  bubble: {
    flexShrink: 1,
    minWidth: 0,
    maxWidth: '100%',
    borderRadius: mk(18),
    paddingHorizontal: mk(12),
    paddingVertical: mk(7),
    gap: 2,
  },
  hidden: { borderWidth: 2, borderStyle: 'dashed', backgroundColor: 'transparent' },
  replay: { flexDirection: rowFromRight, alignItems: 'center', gap: space.s2, alignSelf: 'flex-start', minHeight: 44 },
  check: { borderRadius: 20, padding: space.s4, gap: space.s3, alignSelf: 'stretch', marginTop: space.s3 },
  options: { gap: space.s2, alignSelf: 'stretch' },
  option: {
    minHeight: 52,
    borderWidth: 1.5,
    borderRadius: 16,
    paddingHorizontal: space.s4,
    paddingVertical: space.s2,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
