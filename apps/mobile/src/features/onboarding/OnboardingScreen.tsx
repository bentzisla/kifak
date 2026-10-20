import { heG } from "@app/core";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, TextInput, View } from "react-native";

import { appVersion, useAppStore, type UserPrefs } from "@/data";
import { AppText, ArchFrame, Button, Screen, Star8, useTheme } from "@/ui";

import { Choice } from "./Choice";

/** Section 0 has no content yet, so the first lesson is u01.l1 either way. */
const FIRST_LESSON_ID = "u01.l1";
const GOALS: { minutes: UserPrefs["dailyGoalMinutes"]; label: string }[] = [
  { minutes: 5, label: "קליל" },
  { minutes: 10, label: "רגיל" },
  { minutes: 15, label: "רציני" },
  { minutes: 20, label: "אינטנסיבי" },
];
const STEP_COUNT = 4;

export default function OnboardingScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const completeOnboarding = useAppStore((s) => s.completeOnboarding);

  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [gender, setGender] = useState<"m" | "f" | null>(null);
  const [zero, setZero] = useState<boolean | null>(null);
  const [goal, setGoal] = useState<UserPrefs["dailyGoalMinutes"]>(10);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const canNext =
    step === 1 ? gender !== null : step === 2 ? zero !== null : true;
  const last = step === STEP_COUNT - 1;
  // Step 2 comes after the gender step, so the learner's gender is known; fall back to a neutral phrasing otherwise.
  const g = (text: string) => heG(text, gender ?? "m");

  const finish = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const trimmed = name.trim();
      await completeOnboarding({
        name: trimmed.length > 0 ? trimmed : undefined,
        addressGender: gender ?? "m",
        includeSection0: zero ?? true,
        dailyGoalMinutes: goal,
        // A brand-new install has nothing "new" to see yet.
        lastSeenVersion: appVersion,
      });
      router.replace({
        pathname: "/lesson/[id]",
        params: { id: FIRST_LESSON_ID, step: "0" },
      });
    } catch {
      // A storage error must not leave the learner stuck: say so, and the same button tries again.
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const next = () => (last ? void finish() : setStep((s) => s + 1));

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
            {/* The welcome in a stone arch: the tatreez star until Samira's art is approved (R9). */}
            <View style={{ alignItems: "center", paddingVertical: theme.space.s2 }}>
              <ArchFrame width={120} testID="onb-arch">
                <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                  <Star8 size={84} />
                </View>
              </ArchFrame>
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
                fontFamily: "Rubik_400Regular",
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
            <AppText variant="heH1">
              {gender ? g("כמה ערבית {אתה קורא|את קוראת}?") : "כמה ערבית יוצא לך לקרוא?"}
            </AppText>
            <AppText color="textSecondary">
              נתחיל מהמקום שמתאים לך. אפשר תמיד לחזור על שיעורים.
            </AppText>
            <Choice
              testID="start-zero"
              title={g("{מתחיל|מתחילה} מאפס")}
              subtitle="נתחיל מהצלילים והאותיות"
              selected={zero === true}
              onPress={() => setZero(true)}
            />
            <Choice
              testID="start-letters"
              title={g("{כבר קורא|כבר קוראת} אותיות")}
              subtitle="נדלג על הכרת האותיות"
              selected={zero === false}
              onPress={() => setZero(false)}
            />
          </View>
        )}

        {step === 3 && (
          <View style={{ gap: theme.space.s4 }}>
            <AppText variant="heH1">כמה זמן ביום?</AppText>
            <AppText color="textSecondary">
              יעד קטן שמצליחים לעמוד בו עדיף על יעד גדול. אפשר לשנות אחר כך.
            </AppText>
            {GOALS.map((g) => (
              <Choice
                key={g.minutes}
                testID={`goal-${g.minutes}`}
                title={`${g.minutes} דקות ביום`}
                subtitle={g.label}
                selected={goal === g.minutes}
                onPress={() => setGoal(g.minutes)}
              />
            ))}
          </View>
        )}

      </ScrollView>

      <View style={{ gap: theme.space.s3, paddingVertical: theme.space.s4 }}>
        {failed && (
          <AppText testID="onb-error" variant="heSmall" color="error" style={{ textAlign: "center" }}>
            לא הצלחנו לשמור את ההגדרות. נסו שוב.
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
        {step > 0 && (
          <Button
            testID="onb-back"
            title="חזרה"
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
