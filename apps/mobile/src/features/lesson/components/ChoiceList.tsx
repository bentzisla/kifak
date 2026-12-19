import type { ArText } from '@app/content-schema';
import { ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useArabicAudio } from '@/features/audio';
import { mkRadius,  FocusPressable, Icon, mk, mockBg2, useTheme } from '@/ui';

import { AudioButton } from './AudioButton';
import { alignStart, endEdge, rowFromRight } from './layout';
import { GlossOnLongPress } from './WordGloss';

export interface ChoiceItem {
  key: string;
  node: ReactNode;
  /** Adds an inline play button that plays without selecting. */
  audio?: ArText | string;
  a11y?: string;
}

interface Props {
  items: ChoiceItem[];
  disabled: boolean;
  onChange: (index: number) => void;
  /** Set only after submit: marks the correct card green and a wrong pick red. */
  correctIndex?: number;
  /** Options already picked wrong while the question is still open (a dialogue line is answered again in place): red and locked. */
  wrongIndexes?: readonly number[];
  /** The mockup's `.ropts`: short options side by side in one row, centred (a reading drill's three readings). */
  grid?: boolean;
  /** Plays an option's `audio` when it is picked (a choice that is checked later; a dialogue line plays its own clip). */
  playOnPick?: boolean;
  /** The reading exercise's cards (Ben's pick of 2026-12-19): a sunken fill (the raised surface by night) and no line at rest, a 2-pt line once chosen. */
  flat?: boolean;
}

/**
 * Column of selectable OptionCards (radio semantics). testIDs `option-<index>`. A tap anywhere on a card selects it;
 * glossable words inside open their gloss on long-press only (GlossOnLongPress).
 */
export function ChoiceList({ items, disabled, onChange, correctIndex, wrongIndexes, grid = false, playOnPick = false, flat = false }: Props) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const [selected, setSelected] = useState<number | undefined>();
  const { play, enabled } = useArabicAudio();
  const choose = (i: number) => {
    setSelected(i);
    onChange(i);
    // An Arabic option is heard as it is picked, as its speaker button would play it (Ben's report on u28.l3, 2026-11-10).
    const audio = items[i]?.audio;
    if (playOnPick && audio !== undefined && i !== selected) play(audio);
  };

  return (
    <View style={grid ? styles.grid : styles.list} accessibilityRole="radiogroup">
      {items.map((item, i) => {
        const revealed = correctIndex !== undefined;
        const isSel = selected === i;
        const isCorrect = revealed && i === correctIndex;
        const missed = !!wrongIndexes?.includes(i);
        const isWrongPick = missed || (revealed && isSel && i !== correctIndex);
        const locked = disabled || missed;
        const bg = isCorrect ? c.successSoft : isWrongPick ? c.errorSoft : isSel ? c.primarySoft : flat ? mockBg2(c, colorScheme) : c.bg;
        const border = isCorrect ? c.success : isWrongPick ? c.error : isSel ? c.primary : flat ? 'transparent' : c.border;
        // State is never colour alone (docs/03 §2.5): a revealed card also carries its ✓ / ✕.
        const mark = isCorrect ? 'check' : isWrongPick ? 'close' : undefined;
        return (
          <View key={item.key} style={grid ? styles.cell : styles.row}>
            <FocusPressable
              ringRadius={mkRadius(16)}
              testID={`option-${i}`}
              accessibilityRole="radio"
              accessibilityState={{ selected: isSel, disabled: locked }}
              accessibilityLabel={item.a11y}
              disabled={locked}
              onPress={() => choose(i)}
              style={({ pressed }) => [
                styles.card,
                grid && styles.gridCard,
                flat && styles.flatCard,
                // The mockup's `.gopt`: a 1.5 line with a 2-pt line under it; a chosen card takes a 2-pt line in the unit colour.
                isSel || isCorrect || isWrongPick ? styles.chosen : null,
                { backgroundColor: bg, borderColor: border, transform: [{ scale: pressed && !locked ? 0.98 : 1 }] },
              ]}
            >
              <View style={styles.inner}>
                <View style={[styles.content, grid && styles.gridContent]}>
                  <GlossOnLongPress onTap={locked ? undefined : () => choose(i)}>{item.node}</GlossOnLongPress>
                </View>
                {/* The option's own audio, a quiet speaker inside the card at its end (the mockup's cards have no disc beside them). */}
                {/* With a speaker at the end, the ✓ / ✕ sits beside it in the row, not over it (Ben's report on u31.l2, 2026-11-12). */}
                {mark && item.audio !== undefined && !grid ? (
                  <View pointerEvents="none">
                    <Icon name={mark} size={18} color={isCorrect ? 'success' : 'error'} strokeWidth={3} />
                  </View>
                ) : null}
                {item.audio !== undefined && (
                  <AudioButton size="sm" muted={!enabled} onPress={() => play(item.audio!)} testID={`option-audio-${i}`} />
                )}
              </View>
              {mark && !(item.audio !== undefined && !grid) ? (
                <View style={grid ? styles.gridMark : styles.mark} pointerEvents="none">
                  <Icon name={mark} size={18} color={isCorrect ? 'success' : 'error'} strokeWidth={3} />
                </View>
              ) : null}
            </FocusPressable>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: mk(8), alignSelf: 'stretch' },
  row: { flexDirection: rowFromRight, alignItems: 'center' },
  card: {
    flex: 1,
    minWidth: 0,
    minHeight: 54,
    borderWidth: 1.5,
    borderBottomWidth: 3.5,
    borderRadius: mkRadius(16),
    paddingHorizontal: mk(14),
    paddingVertical: mk(10) - 1,
    justifyContent: 'center',
  },
  chosen: { borderWidth: 2, borderBottomWidth: 2, paddingVertical: mk(10) },
  flatCard: { borderWidth: 2, borderBottomWidth: 2, paddingVertical: 12, paddingHorizontal: 16 },
  inner: { flexDirection: rowFromRight, alignItems: 'center', gap: mk(10) },
  content: { flex: 1, minWidth: 0, alignItems: alignStart },
  grid: { flexDirection: rowFromRight, gap: mk(8), alignSelf: 'stretch' },
  cell: { flex: 1, minWidth: 0 },
  gridCard: { paddingHorizontal: mk(4), minHeight: mk(48) },
  gridContent: { alignItems: 'center' },
  // `endEdge`, not `end`: the web draws `end` at the right, over the option's text (seen in the UX audit, 2026-11-21).
  gridMark: { position: 'absolute', [endEdge]: mk(6), top: mk(4) },
  // At the end (left) edge.
  mark: { position: 'absolute', [endEdge]: mk(14), top: 0, bottom: 0, justifyContent: 'center' },
});
