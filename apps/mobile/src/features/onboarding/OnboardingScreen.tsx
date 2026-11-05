import { heG } from "@app/core";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Platform, ScrollView, TextInput, View } from "react-native";

import { appVersion, defaultPrefs, useAppStore, type UserPrefs } from "@/data";
import { AppText, Button, Screen, useTheme } from "@/ui";
import { CharacterArt } from "@/features/characters/CharacterArt";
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
  { id: "none", title: "עוד לא {קורא|קוראת}", subtitle: "נתחיל מהאותיות, בערך שעתיים, בעזרת הדמיון לעברית" },
  { id: "some", title: "{קורא|קוראת} קצת", subtitle: "נתחיל מהאותיות, ואפשר לדלג קדימה בכל שיעור" },
  { id: "good", title: "{קורא|קוראת} טוב", subtitle: "נתחיל ישר מהמשפטים. האותיות יחכו בתרגול" },
];
const GOALS: { minutes: UserPrefs["dailyGoalMinutes"]; label: string }[] = [
  { minutes: 5, label: "קליל" },
  { minutes: 10, label: "רגיל" },
  { minutes: 15, label: "רציני" },
  { minutes: 20, label: "אינטנסיבי" },
];
const STEP_COUNT = 5;
const TIME_NOTES: Record<string, string> = {
  "08:00": "בוקר",
  "13:00": "צהריים",
  "18:00": "אחר הצהריים",
  "20:00": "ערב",
  "22:00": "לילה",
};

export default function OnboardingScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const completeOnboarding = useAppStore((s) => s.completeOnboarding);

  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [gender, setGender] = useState<"m" | "f" | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [goal, setGoal] = useState<UserPrefs["dailyGoalMinutes"]>(10);
  const [reminderTime, setReminderTime] = useState(defaultPrefs.reminderTime);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const canNext = step === 1 ? gender !== null : step === 2 ? reading !== null : true;
  const last = step === STEP_COUNT - 1;
  // The reminder step comes after the gender step, so the learner's gender is known.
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

  const next = () => (last ? void finish(true) : setStep((s) => s + 1));

  return (
    <Screen>
      <ScrollView
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          flexGrow: 1,
          gap: theme.space.s5,
          paddingTop: theme.space.s7,
          paddingBottom: theme.space.s5,
        }}
      >
        <StepDots step={step} count={STEP_COUNT} />

        {step === 0 && (
          <View style={{ gap: theme.space.s4 }}>
            {/* Samira, the guide, welcomes the learner in a stone arch (R9). */}
            <View style={{ alignItems: "center", paddingVertical: theme.space.s2 }}>
              <CharacterArt id="samira" width={120} initial="ס" testID="onb-arch" />
            </View>
            <AppText variant="heH1">יאללה, בואו נדבר ערבית</AppText>
            <AppText color="textSecondary">
              ערבית מדוברת, כמו שמדברים בגליל ובעיר. כמה שאלות קצרות ואנחנו כבר
              בשיעור הראשון. בלי הרשמה.
            </AppText>
            <AppText variant="heBodyStrong">איך קוראים לך? (לא חובה)</AppText>
            <TextInput
              testID="name-input"
              value={name}
              onChangeText={setName}
              placeholder="השם שלך"
              placeholderTextColor={theme.colors.textTertiary}
              autoCorrect={false}
              maxLength={30}
              textAlign="right"
              style={{
                minHeight: 56,
                borderRadius: theme.radius.lg,
                borderWidth: 1,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surface,
                color: theme.colors.text,
                paddingHorizontal: theme.space.s5,
                fontFamily: "Heebo_400Regular",
                fontSize: 17,
                writingDirection: "rtl",
              }}
            />
          </View>
        )}

        {step === 1 && (
          <View style={{ gap: theme.space.s4 }}>
            <AppText variant="heH1">איך לפנות אליך?</AppText>
            <AppText color="textSecondary">
              בערבית פונים אחרת לגברים ולנשים (כמו "כיפַּכּ" לגבר ו"כיפִּכּ"
              לאישה). נתאים לך את הדוגמאות והתשובות.
            </AppText>
            <Choice
              testID="gender-m"
              title="בלשון זכר"
              subtitle="פונים אליי כאל גבר"
              selected={gender === "m"}
              onPress={() => setGender("m")}
            />
            <Choice
              testID="gender-f"
              title="בלשון נקבה"
              subtitle="פונים אליי כאל אישה"
              selected={gender === "f"}
              onPress={() => setGender("f")}
            />
          </View>
        )}

        {step === 2 && (
          <View style={{ gap: theme.space.s4 }}>
            <AppText variant="heH1">{g("כמה ערבית {אתה קורא|את קוראת}?")}</AppText>
            <AppText color="textSecondary">
              באותיות ערביות. בעזרת הדמיון לעברית לומדים לקרוא בערך בשעתיים. אפשר לשנות אחר כך בהגדרות.
            </AppText>
            {READING.map((o) => (
              <Choice
                key={o.id}
                testID={`reading-${o.id}`}
                title={g(o.title)}
                subtitle={o.subtitle}
                selected={reading === o.id}
                onPress={() => setReading(o.id)}
              />
            ))}
          </View>
        )}

        {step === 3 && (
          <View style={{ gap: theme.space.s4 }}>
            <AppText variant="heH1">כמה זמן ביום?</AppText>
            <AppText color="textSecondary">
              יעד קטן שמצליחים לעמוד בו עדיף על יעד גדול. אפשר לשנות אחר כך.
            </AppText>
            {GOALS.map((o) => (
              <Choice
                key={o.minutes}
                testID={`goal-${o.minutes}`}
                title={`${o.minutes} דקות ביום`}
                subtitle={o.label}
                selected={goal === o.minutes}
                onPress={() => setGoal(o.minutes)}
              />
            ))}
          </View>
        )}

        {step === 4 && (
          <View style={{ gap: theme.space.s4 }}>
            <AppText variant="heH1">רוצה שנזכיר לך לתרגל כל יום?</AppText>
            <AppText color="textSecondary">
              {g("{בחר|בחרי} שעה, ונשלח תזכורת קצרה פעם ביום. אפשר לשנות או לכבות בכל רגע בהגדרות.")}
            </AppText>
            {REMINDER_TIMES.map((t) => (
              <Choice
                key={t}
                testID={`reminder-${t.replace(":", "")}`}
                title={t}
                subtitle={TIME_NOTES[t]}
                selected={reminderTime === t}
                onPress={() => setReminderTime(t)}
              />
            ))}
          </View>
        )}

      </ScrollView>

      <View style={{ gap: theme.space.s3, paddingVertical: theme.space.s4 }}>
        {failed && (
          <AppText testID="onb-error" variant="heSmall" color="error" style={{ textAlign: "center" }}>
            {'לא הצלחנו לשמור את ההגדרות. {נסה|נסי} שוב.'}
          </AppText>
        )}
        <Button
          testID="onb-next"
          title={last ? "יוצאים לדרך" : "המשך"}
          onPress={next}
          disabled={!canNext}
          loading={busy}
          fullWidth
        />
        {last && (
          <Button
            testID="onb-skip-reminder"
            title="לא עכשיו"
            variant="secondary"
            onPress={() => void finish(false)}
            disabled={busy}
            fullWidth
          />
        )}
        {step > 0 && (
          <Button
            testID="onb-back"
            title="אחורה"
            variant="ghost"
            onPress={() => setStep((s) => s - 1)}
            fullWidth
          />
        )}
      </View>
    </Screen>
  );
}

/** Step dots instead of a thin bar (R8): the current step is a wide sea pill, done steps sea dots, later ones hairline dots. */
function StepDots({ step, count }: { step: number; count: number }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View
      testID="onb-steps"
      accessible
      accessibilityLabel={`שלב ${step + 1} מתוך ${count}`}
      style={{ flexDirection: "row", justifyContent: "center", alignItems: "center", gap: theme.space.s2 }}
    >
      {Array.from({ length: count }, (_, i) => (
        <View
          key={i}
          style={{
            width: i === step ? 24 : 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: i <= step ? c.primary : c.border,
          }}
        />
      ))}
    </View>
  );
}
