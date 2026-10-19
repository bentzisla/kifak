import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, TextInput, View } from 'react-native';

import { heG, type ChallengeMode } from '@app/core';
import { appVersion, changelog, useAppStore, contentDownloadsEnabled, type ArabicScale, type DailyGoalMinutes, type ThemePref } from '@/data';
import { AppText, Button, Card, Icon, Screen, useTheme, type IconName } from '@/ui';

import { AccountCard } from '@/features/account/AccountCard';
import { useAccountStore } from '@/features/account';
import { LevelCard } from '@/features/learn/LevelCard';
import { CollapseControl } from '@/features/whatsNew/CollapseControl';
import { useSessionOpen } from '@/features/whatsNew/sessionOpen';

import { scheduleDailyReminder } from '@/features/reminder/reminder';
import { downloadArabicModel, getSpeechStatus, resolveEngine, type SpeechStatus } from '@/features/speech';

import { lightHaptic } from '@/features/lesson/haptics';
import { showToast, ToastHost } from '@/features/friends/toast';
import { copy as reportCopy } from '@/features/reports/copy';
import { openSettingsScreenReport } from '@/features/reports/store';
import { useReportsAvailable } from '@/features/reports/useReportsAvailable';

import { EGG_HINT_COUNTS, initialTapState, nextProverbIndex, registerTap, type TapState } from './egg';
import { ArabicFaceSetting } from './ArabicFaceSetting';
import { Divider, SectionTitle, SegmentedRow, SwitchRow } from './parts';
import { ProverbCard } from './ProverbCard';
import { proverbs, type Proverb } from './proverbs';
import { KnowledgeCard } from './KnowledgeCard';
import { LearningReportCard } from './LearningReportCard';
import { PracticeCalendar } from './PracticeCalendar';
import { ProgressHistory } from './ProgressHistory';
import { ProgressSummary } from './ProgressSummary';
import { ResetProgress } from './ResetProgress';
import { streakMilestoneLine } from './streakMilestone';
import { useProfileMeasures } from './useProfileMeasures';
import { VoiceCard } from './VoiceCard';

function ChangelogEntry({ version, date, items }: { version: string; date: string; items: string[] }) {
  const [open, toggle] = useSessionOpen(`whats-new-${version}`, true);
  const gender = useAppStore((s) => s.prefs.addressGender);
  return (
    <View style={{ gap: 8 }} testID={`whats-new-entry-${version}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name="sparkles" size={16} color="primary" />
        <View style={{ flex: 1 }}>
          <CollapseControl
            title={`גרסה ${version}`}
            variant="heBodyStrong"
            open={open}
            onToggle={toggle}
            testID={`whats-new-entry-toggle-${version}`}
          />
        </View>
        <AppText variant="heSmall" color="textSecondary">
          {date}
        </AppText>
      </View>
      {open
        ? items.map((item) => (
            <View key={item} testID={`whats-new-entry-item-${version}`} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
              <View style={{ paddingTop: 5 }}>
                <Icon name="check" size={14} color="success" strokeWidth={3} />
              </View>
              <AppText variant="heSmall" style={{ flex: 1 }}>
                {heG(item, gender)}
              </AppText>
            </View>
          ))
        : null}
    </View>
  );
}

function WhatsNewList() {
  const [open, toggle] = useSessionOpen('whats-new-list', true);
  return (
    <View>
      <CollapseControl title="מה חדש" open={open} onToggle={toggle} testID="whats-new-list-toggle" />
      {open ? (
        <Card style={{ gap: 16 }} testID="whats-new-list">
          {changelog.map((entry) => (
            <ChangelogEntry key={entry.version} version={entry.version} date={entry.date} items={entry.items} />
          ))}
        </Card>
      ) : null}
    </View>
  );
}

function Stat({ value, label, icon, iconColor }: { value: number; label: string; icon: IconName; iconColor: string }) {
  return (
    <View style={{ flex: 1, minWidth: 120, gap: 2 }} accessible accessibilityLabel={`${value} ${label}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name={icon} size={24} color={iconColor} />
        <AppText variant="heH2">{String(value)}</AppText>
      </View>
      <AppText variant="heSmall" color="textSecondary">
        {label}
      </AppText>
    </View>
  );
}

function NameField() {
  const { theme } = useTheme();
  const name = useAppStore((s) => s.prefs.name);
  const updatePrefs = useAppStore((s) => s.updatePrefs);
  const gender = useAppStore((s) => s.prefs.addressGender);
  const [text, setText] = useState(name ?? '');
  useEffect(() => setText(name ?? ''), [name]);
  const save = () => {
    const trimmed = text.trim();
    if (trimmed !== (name ?? '')) void updatePrefs({ name: trimmed || undefined });
  };
  return (
    <TextInput
      testID="profile-name"
      value={text}
      onChangeText={setText}
      onBlur={save}
      onSubmitEditing={save}
      placeholder={heG('{לומד|לומדת}', gender)}
      placeholderTextColor={theme.colors.textTertiary}
      accessibilityLabel="שם"
      maxLength={30}
      returnKeyType="done"
      style={{
        fontFamily: theme.type.heH1.fontFamily,
        fontSize: theme.type.heH1.fontSize,
        color: theme.colors.text,
        textAlign: 'auto',
        writingDirection: 'rtl',
        minHeight: 48,
        borderBottomWidth: 2,
        borderBottomColor: theme.colors.border,
      }}
    />
  );
}

const GOALS: DailyGoalMinutes[] = [5, 10, 15, 20, 30, 45, 60];
const SCALES: ArabicScale[] = [1, 1.15, 1.3];
const SCALE_LABELS: Record<ArabicScale, string> = { 1: 'רגיל', 1.15: 'גדול', 1.3: 'גדול מאוד' };
const REMINDER_TIMES = ['08:00', '13:00', '18:00', '20:00', '22:00'];

/** The device speech recognizer's status, probed once per app session. */
function useSpeechStatus(enabled: boolean): SpeechStatus | undefined {
  const [status, setStatus] = useState(getSpeechStatus);
  useEffect(() => {
    if (!enabled || Platform.OS === 'web') return;
    let live = true;
    void resolveEngine().then(() => live && setStatus(getSpeechStatus()));
    return () => {
      live = false;
    };
  }, [enabled]);
  return status;
}

export function ProfileScreen() {
  const prefs = useAppStore((s) => s.prefs);
  const signedIn = useAccountStore((s) => s.status === 'signed-in');
  const updatePrefs = useAppStore((s) => s.updatePrefs);
  const streak = useAppStore((s) => s.displayedStreak());
  const longest = useAppStore((s) => s.streak.longest);
  const todayXp = useAppStore((s) => s.todayXp);
  const goalXp = useAppStore((s) => s.goalXp);
  const totalXp = useAppStore((s) => s.totalXp);
  const [reminderDenied, setReminderDenied] = useState(false);
  const speechStatus = useSpeechStatus(prefs.speechCheck);
  const [downloadNote, setDownloadNote] = useState<string | undefined>();
  const toggleReminder = async (on: boolean) => {
    if (on) {
      let ok = false;
      try {
        ok = await scheduleDailyReminder(prefs.reminderTime, { studiedToday: todayXp > 0 });
      } catch {
        ok = false;
      }
      // Web has no notifications; the switch still records the preference.
      if (!ok && Platform.OS !== 'web') {
        setReminderDenied(true);
        return;
      }
    }
    setReminderDenied(false);
    await updatePrefs({ reminderEnabled: on });
  };
  const lessons = useAppStore((s) => Object.keys(s.lessonProgress).length);
  const version = appVersion;
  const recordEggDiscovery = useAppStore((s) => s.recordEggDiscovery);
  const taps = useRef<TapState>(initialTapState);
  const [proverb, setProverb] = useState<Proverb | null>(null);
  const [firstFind, setFirstFind] = useState(false);
  const onVersionTap = () => {
    const r = registerTap(taps.current, Date.now());
    taps.current = { count: r.count, lastAt: r.lastAt };
    if (EGG_HINT_COUNTS.includes(r.count)) lightHaptic();
    if (!r.triggered) return;
    void recordEggDiscovery()
      .then((before) => {
        setFirstFind(before === 0);
        setProverb(proverbs[nextProverbIndex(before, proverbs.length)]!);
      })
      .catch(() => undefined);
  };
  const closeProverb = () => {
    setProverb(null);
    if (firstFind) showToast('מצאת ביצה 🥚', 'success');
    setFirstFind(false);
  };
  const router = useRouter();
  const reportsOn = useReportsAvailable();
  const measures = useProfileMeasures();

  return (
    <View style={{ flex: 1 }}>
      <Screen scroll>
        <View style={{ gap: 16 }}>
          <NameField />

          {/* Language measures first (ADR 0016 §3): the weekly report, then what the learner knows and can do. */}
          <LearningReportCard />

          <KnowledgeCard data={measures} />

          <AccountCard />

          <ProgressHistory />

          <Card variant="raised" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
            <Stat value={streak} label="ימים ברצף" icon="flame" iconColor="streak" />
            <Stat value={longest} label="הרצף הארוך ביותר" icon="trophy" iconColor="streak" />
            <Stat value={totalXp} label="סה״כ XP" icon="star" iconColor="xp" />
            <Stat value={todayXp} label="XP היום" icon="target" iconColor="xp" />
            <Stat value={lessons} label="שיעורים" icon="book" iconColor="primary" />
            <AppText variant="heSmall" color="textSecondary" testID="streak-milestone" style={{ width: '100%' }}>
              {streakMilestoneLine(streak)}
            </AppText>
          </Card>

          {/* Beside the streak: on which days the learner practised (ADR 0016 §4). */}
          <PracticeCalendar data={measures} />
          <VoiceCard />

          <ProgressSummary />

          <SectionTitle>הגדרות</SectionTitle>
          <LevelCard testID="profile-level-map" />
          <Card style={{ gap: 4 }}>
            <SegmentedRow
              title="מגדר פנייה"
              value={prefs.addressGender}
              onChange={(v) => void updatePrefs({ addressGender: v })}
              options={[
                { value: 'm', label: 'בלשון זכר', testID: 'settings-gender-m' },
                { value: 'f', label: 'בלשון נקבה', testID: 'settings-gender-f' },
              ]}
            />
            <Divider />
            <SegmentedRow<boolean | null>
              title="תעתיק עברי"
              value={prefs.translit}
              onChange={(v) => void updatePrefs({ translit: v })}
              options={[
                { value: true, label: 'מופעל', testID: 'settings-translit-on' },
                { value: false, label: 'כבוי', testID: 'settings-translit-off' },
                { value: null, label: 'לפי השלב', testID: 'settings-translit-auto' },
              ]}
            />
            <Divider />
            <SegmentedRow<number>
              title="יעד יומי (דקות)"
              value={prefs.dailyGoalMinutes}
              onChange={(v) => void updatePrefs({ dailyGoalMinutes: v as DailyGoalMinutes })}
              options={GOALS.map((n) => ({ value: n, label: String(n), testID: `settings-goal-${n}` }))}
            />
            <AppText testID="settings-goal-today" variant="heSmall" color="textSecondary">
              {`היעד מתעדכן לפי קצב הלמידה שלכם בימים האחרונים. היעד היום: ${goalXp} XP`}
            </AppText>
            <Divider />
            <SegmentedRow<ChallengeMode>
              title="רמת אתגר"
              value={prefs.challenge}
              onChange={(v) => void updatePrefs({ challenge: v })}
              options={[
                { value: 'adaptive', label: 'מותאמת', testID: 'settings-challenge-adaptive' },
                { value: 'gentle', label: 'עדינה', testID: 'settings-challenge-gentle' },
              ]}
            />
            <AppText testID="settings-challenge-note" variant="heSmall" color="textSecondary">
              מותאמת מעלה את הקושי במה שקל לכם; עדינה משאירה את התרגילים כפי שנכתבו.
            </AppText>
            <Divider />
            <SwitchRow
              testID="settings-audio"
              title="שמע"
              value={prefs.audioOn}
              onChange={(v) => void updatePrefs({ audioOn: v })}
            />
            <Divider />
            <SwitchRow
              testID="settings-mic"
              title="תרגילי מיקרופון"
              value={prefs.micOn}
              onChange={(v) => void updatePrefs({ micOn: v })}
            />
            <Divider />
            <SwitchRow
              testID="settings-speech-check"
              title="בדיקת דיבור אוטומטית"
              note="משתמשת בזיהוי הדיבור של הטלפון (ייתכן שצריך להוריד את חבילת השפה הערבית). אם לא עובד, אפשר לבדוק בעצמכם."
              value={prefs.speechCheck}
              onChange={(v) => void updatePrefs({ speechCheck: v })}
            />
            {prefs.speechCheck && Platform.OS !== 'web' && (
              <AppText testID="speech-status" variant="heSmall" color={speechStatus?.ok ? 'success' : 'textSecondary'}>
                {speechStatus ? `מצב: ${speechStatus.label}` : 'בודקים את זיהוי הדיבור…'}
              </AppText>
            )}
            {prefs.speechCheck && speechStatus?.canDownload && (
              <Button
                title={downloadNote ?? 'הורדת ערבית לזיהוי דיבור'}
                size="sm"
                variant="secondary"
                testID="speech-download"
                disabled={!!downloadNote}
                onPress={() =>
                  void downloadArabicModel().then((r) =>
                    setDownloadNote(r.startsWith('error') ? 'ההורדה לא הצליחה' : 'ההורדה התחילה. פתחו את האפליקציה מחדש בסיום.'),
                  )
                }
              />
            )}
            <Divider />
            <SegmentedRow<ThemePref>
              title="מצב תצוגה"
              value={prefs.theme}
              onChange={(v) => void updatePrefs({ theme: v })}
              options={[
                { value: 'system', label: 'לפי המכשיר', testID: 'settings-theme-system' },
                { value: 'light', label: 'בהיר', testID: 'settings-theme-light' },
                { value: 'dark', label: 'כהה', testID: 'settings-theme-dark' },
              ]}
            />
            <Divider />
            <SegmentedRow<ArabicScale>
              title="גודל טקסט בערבית"
              value={prefs.arabicScale}
              onChange={(v) => void updatePrefs({ arabicScale: v })}
              options={SCALES.map((n) => ({ value: n, label: SCALE_LABELS[n], testID: `settings-arsize-${n}` }))}
            />
            <Divider />
            <ArabicFaceSetting />
            <Divider />
            <SwitchRow
              testID="settings-reminder"
              title="תזכורת יומית"
              note={reminderDenied ? 'ההתראות חסומות. אפשר לאפשר אותן בהגדרות המכשיר.' : undefined}
              value={prefs.reminderEnabled}
              onChange={(v) => void toggleReminder(v)}
            />
            {prefs.reminderEnabled ? (
              <SegmentedRow<string>
                title="שעת התזכורת"
                value={prefs.reminderTime}
                onChange={(v) => void updatePrefs({ reminderTime: v })}
                options={REMINDER_TIMES.map((t) => ({ value: t, label: t, testID: `settings-reminder-${t.replace(':', '')}` }))}
              />
            ) : null}
            {contentDownloadsEnabled() && (
              <>
                <Divider />
                <Pressable
                  onPress={() => router.push('/settings/storage')}
                  accessibilityRole="button"
                  style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 }}
                >
                  <AppText variant="heBody">אחסון ואופליין</AppText>
                  <Icon name="chevron" size={20} color="textSecondary" />
                </Pressable>
              </>
            )}
            {reportsOn && (
              <>
                <Divider />
                <Pressable
                  testID="settings-report-problem"
                  onPress={openSettingsScreenReport}
                  accessibilityRole="button"
                  accessibilityHint={reportCopy.settingsNote}
                  style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 }}
                >
                  <View style={{ flex: 1 }}>
                    <AppText variant="heBody">{reportCopy.settingsRow}</AppText>
                    <AppText variant="heSmall" color="textSecondary">
                      {reportCopy.settingsNote}
                    </AppText>
                  </View>
                  <Icon name="chevron" size={20} color="textSecondary" />
                </Pressable>
              </>
            )}
          </Card>

          <SectionTitle>אודות</SectionTitle>
          <Card style={{ gap: 8 }}>
            <Pressable
              testID="version-line"
              accessible={false}
              onPress={onVersionTap}
              style={Platform.OS === 'web' ? ({ cursor: 'default' } as object) : undefined}
            >
              <AppText variant="heBody">{`גרסה ${version}`}</AppText>
            </Pressable>
            <AppText variant="heSmall" color="textSecondary">
              {signedIn
                ? 'ההתקדמות נשמרת במכשיר ומגובה בחשבון שלך. לא נאספים נתוני שימוש.'
                : 'ההתקדמות נשמרת רק במכשיר הזה. החשבון אופציונלי, ולא נאספים נתוני שימוש.'}
            </AppText>
          </Card>

          <WhatsNewList />

          <ResetProgress />
        </View>
      </Screen>
      <ProverbCard proverb={proverb} onClose={closeProverb} />
      <ToastHost />
    </View>
  );
}
