import { rowFromRight } from '@/features/lesson/components/layout';
import { heG } from "@app/core";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { appVersion, defaultPrefs, useAppStore, type UserPrefs } from "@/data";
import { AppText, Button, Icon, Screen, fonts, mk, mkFont, mkLine, mkRadius, mockBg2, useTheme } from "@/ui";
import { usageCopy } from "@/features/usage/copy";
import { usageSendingAvailable } from "@/features/usage/usage";
import { accountAvailable, useAccountStore } from "@/features/account";
import { copy as accountCopy } from "@/features/account/copy";
import { characterImages } from "@/features/characters/art";
import { GoalPaceNote } from "@/features/learn/GoalPaceNote";
import { RECOMMENDED_GOAL_MINUTES } from "@/features/learn/levelFormat";
import { DisclosureRow, Divider, Group, SwitchRow } from "@/features/profile/parts";
import { scheduleDailyReminder } from "@/features/reminder/reminder";
import { REMINDER_TIMES, reminderPrefsAfterAsk } from "@/features/reminder/reminderLogic";

import { Choice } from "./Choice";

/**
 * "How much Arabic do you read?" (ADR 0025 §3): a learner who does not read yet, or reads a little, gets the reading
 * units on the path before U01 (`includeSection0`) and starts with r01.l1; a good reader starts with u01.l1 and finds
 * the reading units in Practice.
 */
type Reading = "none" | "some" | "good";
const FIRST_LESSON_ID: Record<Reading, string> = { none: "r01.l1", some: "r01.l1", good: "u01.l1" };
const READING: { id: Reading; title: string; subtitle: string }[] = [
  { id: "none", title: "עוד לא {קורא|קוראת}", subtitle: "נתחיל מהאותיות, כ-2 שעות" },
  { id: "some", title: "{קורא|קוראת} קצת", subtitle: "מבחן קריאה קצר יגיד מאיפה להתחיל" },
  { id: "good", title: "{קורא|קוראת} טוב", subtitle: "ישר ליחידה 1" },
];
const GOALS: UserPrefs["dailyGoalMinutes"][] = [5, 10, 15, 20];
/** The mockup's four steps: name, address, reading, then the daily goal with the reminder. */
const STEP_COUNT = 4;

/**
 * Onboarding as the 2026-11 mockup draws it ("פתיחה 1–4"): segments at the top, one question per screen in heavy type,
 * the ink button at the bottom. Samira greets the learner in a warm card; the address is chosen on two cards that show
 * the difference ("شو بدّك؟" / "شو بدِّك؟"); the reading level under a large word; the goal as four tiles with the daily
 * reminder in a settings box under them.
 */
export default function OnboardingScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const completeOnboarding = useAppStore((s) => s.completeOnboarding);

  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [gender, setGender] = useState<"m" | "f" | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [goal, setGoal] = useState<UserPrefs["dailyGoalMinutes"]>(RECOMMENDED_GOAL_MINUTES);
  const [remind, setRemind] = useState(true);
  const [timesOpen, setTimesOpen] = useState(false);
  const [reminderTime, setReminderTime] = useState(defaultPrefs.reminderTime);
  const [whichOpen, setWhichOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // "יש לי כבר חשבון" (audit UX-09): a returning learner signs in before the questions and gets their own path back.
  // Hidden in a build without accounts; once signed in (a new account came back here) a line says so instead.
  const accountStatus = useAccountStore((s) => s.status);
  const accountReady = useAccountStore((s) => s.initialized);
  const signedIn = accountStatus === "signed-in";
  const offerSignIn = accountAvailable && accountReady && accountStatus !== "unavailable" && !signedIn;

  const canNext = step === 1 ? gender !== null : step === 2 ? reading !== null : true;
  const last = step === STEP_COUNT - 1;
  const g = (text: string) => heG(text, gender ?? "m");

  const finish = async (withReminder: boolean) => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const trimmed = name.trim();
      let reminder: Partial<UserPrefs> = {};
      if (withReminder) {
        // Asks for notification permission on a device. A refusal or an error only leaves the reminder off:
        // onboarding finishes either way (and on web nothing can be scheduled).
        let scheduled = false;
        try {
          scheduled = await scheduleDailyReminder(reminderTime);
        } catch {
          scheduled = false;
        }
        reminder = reminderPrefsAfterAsk(scheduled, Platform.OS === "web", reminderTime);
      }
      await completeOnboarding({
        ...reminder,
        name: trimmed.length > 0 ? trimmed : undefined,
        addressGender: gender ?? "m",
        // The reading units go on the path before U01 for a learner who does not read well yet (ADR 0025 §3).
        includeSection0: reading !== "good",
        dailyGoalMinutes: goal,
        // A brand-new install has nothing "new" to see yet.
        lastSeenVersion: appVersion,
      });
      router.replace({
        pathname: "/lesson/[id]",
        params: { id: FIRST_LESSON_ID[reading ?? "good"], step: "0" },
      });
    } catch {
      // A storage error must not leave the learner stuck: say so, and the same button tries again.
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const next = () => (last ? void finish(remind) : setStep((s) => s + 1));
  const c = theme.colors;

  return (
    <Screen>
      <View style={styles.top}>
        {step > 0 ? (
          <Pressable testID="onb-back" accessibilityRole="button" accessibilityLabel="אחורה" hitSlop={10} onPress={() => setStep((s) => s - 1)} style={styles.back}>
            <Icon name="back" size={22} color="textSecondary" />
          </Pressable>
        ) : null}
        <StepSegments step={step} count={STEP_COUNT} />
      </View>
      <ScrollView
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ flexGrow: 1, gap: mk(14), paddingTop: mk(12), paddingBottom: theme.space.s5 }}
      >
        {step === 0 && (
          <View style={{ gap: 16, flex: 1, justifyContent: "center" }}>
            <SamiraCard />
            <Text style={[styles.h, { color: c.text, textAlign: "center", marginTop: 8 }]} accessibilityRole="header">
              {"אהלן! אני סמירה.\nאיך קוראים לך?"}
            </Text>
            <TextInput
              testID="name-input"
              value={name}
              onChangeText={setName}
              placeholder="השם שלך (לא חובה)"
              placeholderTextColor={c.textTertiary}
              autoCorrect={false}
              maxLength={30}
              textAlign="right"
              style={[styles.field, { borderColor: c.border, backgroundColor: c.bg, color: c.text }]}
            />
            <Pressable testID="onb-which" accessibilityRole="button" accessibilityState={{ expanded: whichOpen }} onPress={() => setWhichOpen((v) => !v)} style={styles.skip}>
              <Text style={[styles.link, { color: c.primary }]}>איזו ערבית לומדים כאן?</Text>
            </Pressable>
            {whichOpen ? (
              <AppText variant="heSmall" color="textSecondary" style={{ textAlign: "center" }} testID="onb-which-text">
                ערבית מדוברת, כמו שמדברים בגליל ובעיר. כמה שאלות קצרות ואנחנו כבר בשיעור הראשון. בלי הרשמה.
              </AppText>
            ) : null}
            {signedIn ? (
              <AppText variant="heSmall" color="textSecondary" style={{ textAlign: "center" }} testID="onb-signed-in">
                {accountCopy.onboarding.newAccount}
              </AppText>
            ) : null}
          </View>
        )}

        {step === 1 && (
          <View style={{ gap: mk(12) }}>
            <Text style={[styles.h, { color: c.text }]} accessibilityRole="header">
              איך לפנות אליך?
            </Text>
            <Text style={[styles.sub, { color: c.textSecondary }]}>בערבית פונים אחרת לגבר ולאישה. ככה זה יישמע:</Text>
            <View style={{ flexDirection: "row", gap: 12, marginTop: 8 }}>
              <AddressCard testID="gender-m" title="אליי בזכר" ar="شو بدّك؟" tr="שוּ בִּדַּכּ?" selected={gender === "m"} onPress={() => setGender("m")} />
              <AddressCard testID="gender-f" title="אליי בנקבה" ar="شو بدِّك؟" tr="שוּ בִּדִּכּ?" selected={gender === "f"} onPress={() => setGender("f")} />
            </View>
          </View>
        )}

        {step === 2 && (
          <View style={{ gap: mk(12) }}>
            <Text style={[styles.h, { color: c.text }]} accessibilityRole="header">
              {g("מה {אתה קורא|את קוראת} כאן?")}
            </Text>
            <Text style={[styles.word, { color: c.text }]} accessibilityLabel="בֵּית">
              بيت
            </Text>
            {READING.map((o) => (
              <Choice key={o.id} testID={`reading-${o.id}`} title={g(o.title)} subtitle={o.subtitle} selected={reading === o.id} onPress={() => setReading(o.id)} />
            ))}
          </View>
        )}

        {step === 3 && (
          <View style={{ gap: mk(12) }}>
            <Text style={[styles.h, { color: c.text }]} accessibilityRole="header">
              כמה זמן ביום?
            </Text>
            <View style={{ flexDirection: "row-reverse", gap: mk(8) }} accessibilityRole="radiogroup">
              {GOALS.map((m) => {
                const on = goal === m;
                return (
                  <Pressable
                    key={m}
                    testID={`goal-${m}`}
                    accessibilityRole="radio"
                    accessibilityLabel={`${m} דקות ביום`}
                    accessibilityState={{ selected: on, checked: on }}
                    {...({ "aria-checked": on } as object)}
                    onPress={() => setGoal(m)}
                    style={({ pressed }) => [
                      styles.goal,
                      on ? { backgroundColor: c.primaryFill, borderColor: c.primaryFill } : { backgroundColor: c.bg, borderColor: c.border },
                      { transform: [{ scale: pressed ? 0.96 : 1 }] },
                    ]}
                  >
                    <Text style={[styles.goalText, { color: on ? c.onPrimaryFill : c.text }]}>{m}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={[styles.sub, { color: c.textSecondary, fontSize: 14, lineHeight: 20 }]}>דקות ביום. אפשר לשנות בכל רגע.</Text>
            <GoalPaceNote testID="onb-goal-pace" minutes={goal} />
            <Group>
              <SwitchRow testID="onb-reminder" title="תזכורת יומית" value={remind} onChange={setRemind} />
              {remind ? (
                <>
                  <Divider />
                  <DisclosureRow testID="onb-reminder-time" title="שעה" value={reminderTime} open={timesOpen} onPress={() => setTimesOpen((v) => !v)}>
                    <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: mk(6) }}>
                      {REMINDER_TIMES.map((t) => {
                        const on = reminderTime === t;
                        return (
                          <Pressable
                            key={t}
                            testID={`reminder-${t.replace(":", "")}`}
                            accessibilityRole="radio"
                            accessibilityState={{ selected: on, checked: on }}
                            onPress={() => {
                              setReminderTime(t);
                              setTimesOpen(false);
                            }}
                            style={[styles.time, { backgroundColor: on ? c.primaryFill : c.bg }]}
                          >
                            <Text style={[styles.timeText, { color: on ? c.onPrimaryFill : c.text }]}>{t}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </DisclosureRow>
                </>
              ) : null}
            </Group>
            {usageSendingAvailable() ? (
              // ADR 0029 §4: on by default, said in plain words before the first lesson; the switch is in Settings.
              <AppText testID="onb-usage-note" variant="heSmall" color="textSecondary" style={{ textAlign: "center" }}>
                {usageCopy.onboarding}
              </AppText>
            ) : null}
          </View>
        )}
      </ScrollView>

      <View style={{ gap: 8, paddingTop: 12, paddingBottom: 16 }}>
        {failed && (
          <AppText testID="onb-error" variant="heSmall" color="error" style={{ textAlign: "center" }}>
            {"לא הצלחנו לשמור את ההגדרות. {נסה|נסי} שוב."}
          </AppText>
        )}
        <Button testID="onb-next" title={last ? "יאללה, מתחילים" : "המשך"} onPress={next} disabled={!canNext} loading={busy} fullWidth />
        {step === 0 && offerSignIn && (
          <Pressable
            testID="onb-sign-in"
            accessibilityRole="button"
            onPress={() => router.replace({ pathname: "/account", params: { from: "onboarding" } })}
            hitSlop={6}
            style={styles.skip}
          >
            <Text style={[styles.skipText, { color: c.textSecondary }]}>{accountCopy.onboarding.link}</Text>
          </Pressable>
        )}
        {last && (
          <Pressable testID="onb-skip-reminder" accessibilityRole="button" onPress={() => void finish(false)} disabled={busy} hitSlop={6} style={styles.skip}>
            <Text style={[styles.skipText, { color: c.textSecondary }]}>לא עכשיו</Text>
          </Pressable>
        )}
      </View>
    </Screen>
  );
}

/** Samira, the guide, in the mockup's warm card at the top of the first step. */
function SamiraCard() {
  const art = characterImages("samira", "talking") ?? characterImages("samira", "idle");
  return (
    <View style={styles.hero} testID="onb-arch">
      {art ? <Image source={art.full} style={{ width: "100%", height: "100%" }} contentFit="cover" contentPosition="top" transition={0} accessible={false} /> : null}
    </View>
  );
}

/** One of the two address cards: who it is for, and how a question sounds to them. */
function AddressCard({ testID, title, ar, tr, selected, onPress }: { testID: string; title: string; ar: string; tr: string; selected: boolean; onPress: () => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityLabel={title}
      accessibilityState={{ selected, checked: selected }}
      {...({ "aria-checked": selected } as object)}
      style={({ pressed }) => [
        styles.card,
        selected ? { borderColor: c.primary, borderWidth: 2, backgroundColor: c.primarySoft } : { borderColor: c.border, backgroundColor: c.bg },
        { transform: [{ scale: pressed ? 0.98 : 1 }] },
      ]}
    >
      <Text style={[styles.cardTitle, { color: c.text }]}>{title}</Text>
      <Text style={[styles.cardAr, { color: c.text }]}>{ar}</Text>
      <Text style={[styles.cardTr, { color: c.textSecondary }]}>{tr}</Text>
    </Pressable>
  );
}

/** The mockup's top segments: one per step, the ones reached in the unit colour. */
function StepSegments({ step, count }: { step: number; count: number }) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  return (
    <View testID="onb-steps" accessible accessibilityLabel={`שלב ${step + 1} מתוך ${count}`} style={styles.segs}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={[styles.seg, { backgroundColor: i <= step ? c.primaryFill : colorScheme === "dark" ? c.border : mockBg2(c, colorScheme) }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: "row-reverse", alignItems: "center", gap: mk(10), paddingTop: mk(8), minHeight: mk(28) },
  back: { paddingVertical: 4 },
  // The first step at the start (right), as the lesson's progress bar fills.
  segs: { flex: 1, flexDirection: rowFromRight, gap: mk(3) },
  seg: { flex: 1, height: mk(4), borderRadius: mkRadius(2) },
  h: { fontFamily: fonts.fontUi[800], fontSize: 24, lineHeight: 32, textAlign: "auto" },
  sub: { fontFamily: fonts.fontUi[400], fontSize: 16, lineHeight: 24, textAlign: "auto" },
  hero: { height: 240, borderRadius: 24, overflow: "hidden", backgroundColor: "#F5D9A8" },
  field: { minHeight: 56, borderRadius: 16, borderWidth: 1.5, paddingHorizontal: 16, fontFamily: fonts.fontUi[500], fontSize: 18, writingDirection: "rtl" },
  link: { textAlign: "center", fontFamily: fonts.fontUi[700], fontSize: 16, lineHeight: 24 },
  card: { flex: 1, alignItems: "center", justifyContent: "center", gap: 4, minHeight: 168, borderRadius: 16, borderWidth: 1.5, paddingVertical: 20, paddingHorizontal: 12 },
  cardTitle: { fontFamily: fonts.fontUi[700], fontSize: 16, lineHeight: 24, marginBottom: 4 },
  cardAr: { fontFamily: fonts.fontAr[500], fontSize: mkFont(22), lineHeight: mkLine(36) },
  cardTr: { fontFamily: fonts.fontUi[500], fontSize: 14, lineHeight: 20 },
  word: { fontFamily: fonts.fontAr[700], fontSize: mkFont(44), lineHeight: mkLine(70), textAlign: "center" },
  goal: { flex: 1, height: 64, borderRadius: 16, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  goalText: { fontFamily: fonts.fontUi[800], fontSize: 24, lineHeight: 32 },
  time: { borderRadius: mkRadius(12), paddingHorizontal: mk(12), paddingVertical: mk(6), minHeight: 36, justifyContent: "center" },
  timeText: { fontFamily: fonts.fontUi[700], fontSize: mkFont(13), lineHeight: mkLine(18) },
  skip: { alignItems: "center", justifyContent: "center", minHeight: 48 },
  skipText: { fontFamily: fonts.fontUi[700], fontSize: 16, lineHeight: 24 },
});
