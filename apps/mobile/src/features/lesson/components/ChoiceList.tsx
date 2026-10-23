import type { ArText } from '@app/content-schema';
import { ReactNode, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useArabicAudio } from '@/features/audio';
import { FocusPressable, Icon, radius, space, useTheme } from '@/ui';

import { AudioButton } from './AudioButton';
import { rowFromRight } from './layout';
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
}

/**
 * Column of selectable OptionCards (radio semantics). testIDs `option-<index>`. A tap anywhere on a card selects it;
 * glossable words inside open their gloss on long-press only (GlossOnLongPress).
 */
export function ChoiceList({ items, disabled, onChange, correctIndex, wrongIndexes }: Props) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [selected, setSelected] = useState<number | undefined>();
  const { play, enabled } = useArabicAudio();
  const choose = (i: number) => {
    setSelected(i);
    onChange(i);
  };

  return (
    <View style={styles.list} accessibilityRole="radiogroup">
      {items.map((item, i) => {
        const revealed = correctIndex !== undefined;
        const isSel = selected === i;
        const isCorrect = revealed && i === correctIndex;
        const missed = !!wrongIndexes?.includes(i);
        const isWrongPick = missed || (revealed && isSel && i !== correctIndex);
        const locked = disabled || missed;
        const bg = isCorrect ? c.successSoft : isWrongPick ? c.errorSoft : isSel ? c.primarySoft : c.surface;
        const border = isCorrect ? c.success : isWrongPick ? c.error : isSel ? c.primary : c.border;
        // State is never colour alone (docs/03 §2.5): a revealed card also carries its ✓ / ✕.
        const mark = isCorrect ? 'check' : isWrongPick ? 'close' : undefined;
        return (
          <View key={item.key} style={styles.row}>
            <FocusPressable
              ringRadius={radius.md}
              testID={`option-${i}`}
              accessibilityRole="radio"
              accessibilityState={{ selected: isSel, disabled: locked }}
              accessibilityLabel={item.a11y}
              disabled={locked}
              onPress={() => choose(i)}
              style={({ pressed }) => [
                styles.card,
                { backgroundColor: bg, borderColor: border, transform: [{ scale: pressed && !locked ? 0.98 : 1 }] },
              ]}
            >
              <GlossOnLongPress onTap={locked ? undefined : () => choose(i)}>{item.node}</GlossOnLongPress>
              {mark ? (
                <View style={styles.mark} pointerEvents="none">
                  <Icon name={mark} size={18} color={isCorrect ? 'success' : 'error'} strokeWidth={3} />
                </View>
              ) : null}
            </FocusPressable>
            {item.audio !== undefined && (
              <AudioButton size="md" muted={!enabled} onPress={() => play(item.audio!)} testID={`option-audio-${i}`} />
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.s2, alignSelf: 'stretch' },
  row: { flexDirection: rowFromRight, alignItems: 'center', gap: space.s3 },
  card: {
    flex: 1,
    minWidth: 0,
    minHeight: 54,
    borderWidth: 2,
    borderRadius: radius.md,
    paddingHorizontal: space.s8,
    paddingVertical: space.s1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  // At the end (left) edge, clear of the centred text.
  mark: { position: 'absolute', end: space.s4, top: 0, bottom: 0, justifyContent: 'center' },
});
