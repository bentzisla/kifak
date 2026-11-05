import type { LexiconItem } from '@app/content-schema';
import { resolveGender, type FirstTryDot } from '@app/core';
import { Modal, Pressable, ScrollView, View } from 'react-native';

import { useAppStore } from '@/data';
import { AppText, ArabicText, Button, useTheme } from '@/ui';

function dotsLabel(dots: readonly FirstTryDot[]): string {
  const n = (k: FirstTryDot) => dots.filter((d) => d === k).length;
  return [`${n('correct')} נכונות`, n('almost') ? `${n('almost')} כמעט` : '', n('hinted') ? `${n('hinted')} עם רמז` : '', n('wrong') ? `${n('wrong')} שגויות` : '']
    .filter(Boolean)
    .join(', ');
}

/**
 * What the accuracy at the end of a lesson means (docs/plans/2026-11-redesign.md, "למה לא 100%"): opened by a tap on the
 * percentage. How many exercises were right on the first try, the rule in one sentence (as the engine counts it:
 * first tries only, "almost" counts as right, a hint does not lower it), and the words that were missed.
 */
export function AccuracySheet({
  visible,
  onClose,
  graded,
  firstTryCorrect,
  missed,
  showTranslit,
  firstTries,
}: {
  visible: boolean;
  onClose: () => void;
  graded: number;
  firstTryCorrect: number;
  missed: readonly LexiconItem[];
  showTranslit: boolean;
  /** One dot per graded first try, in order (the mockup's row of dots); none when the summary has no list. */
  firstTries?: readonly FirstTryDot[];
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const gender = useAppStore((s) => s.prefs.addressGender);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessibilityLabel="סגירה" onPress={onClose} style={{ flex: 1, backgroundColor: c.scrim }} />
      <View testID="accuracy-sheet" style={{ backgroundColor: c.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: theme.space.s5, paddingBottom: theme.space.s7, gap: theme.space.s4, maxHeight: '80%' }}>
        <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: c.border }} />
        <AppText variant="heH2" accessibilityRole="header" testID="accuracy-sheet-title">
          {`${firstTryCorrect} מתוך ${graded} נכונות בניסיון הראשון`}
        </AppText>
        {firstTries && firstTries.length > 0 ? (
          <View testID="accuracy-dots" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }} accessible accessibilityLabel={dotsLabel(firstTries)}>
            {firstTries.map((d, i) => (
              <View
                key={i}
                testID={`accuracy-dot-${i}`}
                style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: d === 'wrong' ? c.error : d === 'correct' ? c.success : c.warning }}
              />
            ))}
          </View>
        ) : null}
        <AppText variant="heBody" color="textSecondary">
          {'האחוז סופר רק את הניסיון הראשון בכל תרגיל. "כמעט" (טעות כתיב קטנה) נחשב נכון, ורמז לא מוריד אחוזים.'}
        </AppText>
        {missed.length > 0 ? (
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: theme.space.s2 }}>
            <AppText variant="heSmall" color="textSecondary">
              {missed.length === 1 ? 'כאן הלך החלק החסר:' : 'כאן הלכו החלקים החסרים:'}
            </AppText>
            {missed.map((w) => (
              <View key={w.id} testID={`accuracy-missed-${w.id}`} style={{ borderRadius: 16, backgroundColor: c.bgSunken, paddingHorizontal: theme.space.s4, paddingVertical: theme.space.s2 }}>
                <ArabicText text={w.text} gender={gender} tier="T0" size="M" />
                <AppText variant="heSmall" color="textSecondary">
                  {[showTranslit ? resolveGender(w.text, gender ?? 'm').heTranslit : undefined, w.he.join(' / ')].filter(Boolean).join(' · ')}
                </AppText>
              </View>
            ))}
            <AppText variant="heSmall" color="textSecondary">
              הן יחזרו בחזרה הבאה, מוקדם יותר מהשאר.
            </AppText>
          </ScrollView>
        ) : null}
        <Button title="הבנתי" fullWidth testID="accuracy-sheet-close" onPress={onClose} />
      </View>
    </Modal>
  );
}
