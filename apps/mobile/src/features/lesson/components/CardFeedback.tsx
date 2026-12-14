import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useAppStore, type CardRef } from '@/data';
import { AppText, fonts, space, touch, useTheme } from '@/ui';

import { rowFromRight } from './layout';

type Kind = 'helped' | 'unclear';

/** One choice per showing of a card; pressing the other one switches it (and records it) and pressing the same one again does nothing. */
function useCardChoice(cardRef: CardRef): [Kind | null, (kind: Kind) => void] {
  const rateCard = useAppStore((s) => s.rateCard);
  const [choice, setChoice] = useState<Kind | null>(null);
  const choose = useCallback(
    (kind: Kind) => {
      if (kind === choice) return;
      setChoice(kind);
      void rateCard(cardRef, kind);
    },
    [choice, rateCard, cardRef],
  );
  return [choice, choose];
}

/**
 * "עזר לי" / "לא הבנתי" under a tip card (ADR 0018 §5): two quiet buttons that never replace "המשך". "לא הבנתי" brings
 * the card back at the start of the next lesson, and says so.
 */
export function CardFeedbackButtons({ cardRef }: { cardRef: CardRef }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [choice, choose] = useCardChoice(cardRef);
  const option = (kind: Kind, label: string) => {
    const selected = choice === kind;
    return (
      <Pressable
        key={kind}
        testID={`card-${kind}`}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected }}
        onPress={() => choose(kind)}
        style={[styles.option, { borderColor: selected ? c.primary : c.outline, backgroundColor: selected ? c.primarySoft : 'transparent' }]}
      >
        <AppText variant="heSmall" style={{ color: selected ? c.onPrimarySoft : c.textSecondary }}>
          {label}
        </AppText>
      </Pressable>
    );
  };
  return (
    <View testID="card-feedback" style={styles.wrap}>
      <View style={styles.row}>
        {option('helped', 'עזר לי')}
        {option('unclear', 'לא הבנתי')}
      </View>
      {choice === 'unclear' ? (
        <AppText variant="heSmall" color="textSecondary" testID="card-unclear-note" style={{ textAlign: 'auto' }}>
          נחזור לזה בשיעור הבא
        </AppText>
      ) : null}
    </View>
  );
}

/**
 * The same two choices for the `explainHe` line of the feedback sheet, as two small labelled pills at the line's end, well
 * away from "המשך".
 */
export function ExplainFeedbackIcons({ cardRef }: { cardRef: CardRef }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [choice, choose] = useCardChoice(cardRef);
  const icon = (kind: Kind, label: string) => {
    const selected = choice === kind;
    const fg = selected ? c.onPrimarySoft : c.textSecondary;
    return (
      <Pressable
        key={kind}
        testID={`explain-${kind}`}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected }}
        // 30 + 2 × 9 = the 48 dp minimum target (audit UI-11).
        hitSlop={(touch.minHit - 30) / 2}
        onPress={() => choose(kind)}
        style={[styles.icon, { borderColor: selected ? c.primary : c.outline, backgroundColor: selected ? c.primarySoft : 'transparent' }]}
      >
        {/* Words, not a lone check and question mark: nobody could tell what the two circles were for. */}
        <AppText variant="heCaption" style={{ color: fg, fontFamily: fonts.fontUi[600], fontSize: 13, lineHeight: 18 }}>
          {label}
        </AppText>
      </Pressable>
    );
  };
  return (
    <View testID="explain-feedback" style={styles.row}>
      {icon('helped', 'עזר לי')}
      {icon('unclear', 'לא הבנתי')}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s2 },
  row: { flexDirection: rowFromRight, alignItems: 'center', gap: space.s2 },
  option: { minHeight: touch.minHit, paddingHorizontal: space.s4, borderWidth: 1, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  icon: { height: 30, paddingHorizontal: 12, borderWidth: 1, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
});
