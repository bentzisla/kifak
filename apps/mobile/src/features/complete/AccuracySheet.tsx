import type { LexiconItem } from '@app/content-schema';
import { resolveGender, type FirstTryDot } from '@app/core';
import { Modal, Pressable, ScrollView, View } from 'react-native';

import { useAppStore } from '@/data';
import { mkFont, mkLine, mkRadius,  AppText, ArabicText, Button, mk, useTheme } from '@/ui';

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
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const gender = useAppStore((s) => s.prefs.addressGender);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessibilityLabel="סגירה" onPress={onClose} style={{ flex: 1, backgroundColor: c.scrim }} />
      <View testID="accuracy-sheet" style={{ backgroundColor: colorScheme === 'dark' ? c.surface : c.bg, borderTopLeftRadius: mkRadius(30), borderTopRightRadius: mkRadius(30), paddingTop: mk(12), paddingHorizontal: mk(16), paddingBottom: mk(22), gap: mk(8), maxHeight: '80%' }}>
        <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: c.border }} />
        <AppText variant="heH2" accessibilityRole="header" testID="accuracy-sheet-title" style={{ fontFamily: 'Heebo_800ExtraBold', fontSize: mkFont(18), lineHeight: mkLine(25) }}>
          {`${firstTryCorrect} מתוך ${graded} נכונות בניסיון הראשון`}
        </AppText>
        {firstTries && firstTries.length > 0 ? (
          <View testID="accuracy-dots" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: mk(3) }} accessible accessibilityLabel={dotsLabel(firstTries)}>
            {firstTries.map((d, i) => (
              <View
                key={i}
                testID={`accuracy-dot-${i}`}
                style={{ width: mk(12), height: mk(12), borderRadius: mkRadius(6), backgroundColor: d === 'wrong' ? c.errorFill : d === 'correct' ? c.success : '#C99A10' }}
              />
            ))}
          </View>
        ) : null}
        <AppText variant="heBody" color="textSecondary" style={{ fontSize: mkFont(12), lineHeight: mkLine(17.5) }}>
          {'האחוז סופר רק את הניסיון הראשון בכל תרגיל. "כמעט" (טעות כתיב קטנה) נחשב נכון, ורמז לא מוריד אחוזים.'}
        </AppText>
        {missed.length > 0 ? (
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: theme.space.s2 }}>
            <AppText variant="heSmall" color="textSecondary">
              {missed.length === 1 ? 'כאן הלך החלק החסר:' : 'כאן הלכו החלקים החסרים:'}
            </AppText>
            {missed.map((w) => (
              <View key={w.id} testID={`accuracy-missed-${w.id}`} style={{ borderRadius: mkRadius(18), backgroundColor: colorScheme === 'dark' ? c.bg : c.bgSunken, paddingHorizontal: mk(12), paddingVertical: mk(10) }}>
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
