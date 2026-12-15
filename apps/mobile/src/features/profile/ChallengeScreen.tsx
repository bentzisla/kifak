import { SKILLS, levelsOf, MAX_CHALLENGE_LEVEL, type ChallengeMode, type Skill } from '@app/core';
import { useRouter } from 'expo-router';
import { Text, View } from 'react-native';

import { useAppStore } from '@/data';
import { BackRow } from '@/features/account/AccountParts';
import { rowFromRight, textAlignStart } from '@/features/lesson/components/layout';
import { Choice } from '@/features/onboarding/Choice';
import { mkFont, mkLine, mkRadius,  AppText, Screen, fonts, mk, mockBg2, useTheme } from '@/ui';

const SKILL_NAMES: Record<Skill, string> = { recognition: 'זיהוי', production: 'כתיבה', listening: 'שמיעה', speaking: 'דיבור' };

/** What the adaptive mode turns an exercise into once it is easy (ADR 0008 §4), the mockup's `.gchg` rows. */
const CHANGES: readonly [string, string][] = [
  ['בחירה מתוך אפשרויות', 'הקלדה'],
  ['שמיעה ובחירה', 'שמיעה והקלדה'],
  ['בניית משפט מאריחים', 'הקלדה, ופחות אריחים מטעים'],
];

/**
 * /settings/challenge (the mockup's "רמת אתגר"): the two modes as option cards, what changes when something is easy, and
 * where the learner stands in each skill (the controller's level, 0 to 3, as three bars).
 */
export function ChallengeScreen() {
  const router = useRouter();
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const mode = useAppStore((s) => s.prefs.challenge);
  const state = useAppStore((s) => s.challengeState);
  const updatePrefs = useAppStore((s) => s.updatePrefs);
  const levels = levelsOf(state);
  const pick = (v: ChallengeMode) => void updatePrefs({ challenge: v });
  const back = () => (router.canGoBack() ? router.back() : router.replace('/settings'));

  return (
    <Screen scroll>
      <View style={{ gap: mk(10) }} testID="challenge-screen">
        <BackRow onPress={back} testID="challenge-back" title="רמת אתגר" />
        <View style={{ gap: mk(8) }} accessibilityRole="radiogroup">
          <Choice
            testID="settings-challenge-adaptive"
            title="מותאמת · מומלץ"
            subtitle="התרגילים מתאימים את עצמם אליך: כשמשהו קל לך, הוא נעשה קשה יותר. כשקשה, הוא חוזר להיות קל."
            selected={mode === 'adaptive'}
            onPress={() => pick('adaptive')}
          />
          <Choice
            testID="settings-challenge-gentle"
            title="עדינה"
            subtitle="התרגילים נשארים בדיוק כמו שנכתבו. בלי הקשחה."
            selected={mode === 'gentle'}
            onPress={() => pick('gentle')}
          />
        </View>

        <View style={{ marginTop: mk(4), borderRadius: mkRadius(18), backgroundColor: mockBg2(c, colorScheme), paddingHorizontal: mk(14), paddingVertical: mk(12), gap: mk(6) }} testID="challenge-changes">
          <Text style={{ fontFamily: fonts.fontUi[900], fontSize: mkFont(13.5), lineHeight: mkLine(19), color: c.text, textAlign: textAlignStart }}>מה משתנה כשקל לך</Text>
          {CHANGES.map(([from, to]) => (
            <View key={from} style={{ flexDirection: rowFromRight, alignItems: 'center', gap: mk(6) }} accessible accessibilityLabel={`${from}, הופך ל${to}`}>
              <ChangeBox text={from} />
              <Text style={{ fontFamily: fonts.fontUi[900], fontSize: mkFont(16), lineHeight: mkLine(18), color: c.primary }}>←</Text>
              <ChangeBox text={to} />
            </View>
          ))}
          <AppText style={{ fontFamily: fonts.fontUi[500], fontSize: mkFont(11), lineHeight: mkLine(16), color: c.textSecondary, textAlign: textAlignStart }}>
            משפט ארוך שומר על האריחים. כשקשה לך, הכול חוזר אחורה וכרטיס ההסבר מופיע שוב.
          </AppText>
        </View>

        <View style={{ marginTop: mk(4), paddingHorizontal: mk(6), gap: mk(4) }} testID="challenge-skills">
          <AppText style={{ fontFamily: fonts.fontUi[500], fontSize: mkFont(11), lineHeight: mkLine(16), color: c.textSecondary, textAlign: textAlignStart, marginBottom: mk(4) }}>
            {'איפה {אתה|את} עכשיו'}
          </AppText>
          {SKILLS.map((skill) => (
            <View key={skill} style={{ flexDirection: rowFromRight, justifyContent: 'space-between', alignItems: 'center' }} accessible accessibilityLabel={`${SKILL_NAMES[skill]}: ${levels[skill]} מתוך ${MAX_CHALLENGE_LEVEL}`}>
              <Text style={{ fontFamily: fonts.fontUi[700], fontSize: mkFont(12), lineHeight: mkLine(18), color: c.text }}>{SKILL_NAMES[skill]}</Text>
              <View style={{ flexDirection: rowFromRight, gap: mk(3) }}>
                {Array.from({ length: MAX_CHALLENGE_LEVEL }, (_, i) => (
                  <View key={i} style={{ width: mk(22), height: mk(6), borderRadius: mkRadius(3), backgroundColor: i < levels[skill] ? c.primary : c.border }} />
                ))}
              </View>
            </View>
          ))}
        </View>
      </View>
    </Screen>
  );
}

function ChangeBox({ text }: { text: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, borderRadius: mkRadius(10), paddingHorizontal: mk(8), paddingVertical: mk(4) }}>
      <Text style={{ fontFamily: fonts.fontUi[700], fontSize: mkFont(11.5), lineHeight: mkLine(16), color: c.text, textAlign: 'center' }}>{text}</Text>
    </View>
  );
}
