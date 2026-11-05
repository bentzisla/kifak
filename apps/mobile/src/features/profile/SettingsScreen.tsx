import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { heG, type ChallengeMode } from '@app/core';
import { appVersion, changelog, contentDownloadsEnabled, useAppStore, type ArabicScale, type DailyGoalMinutes, type ThemePref } from '@/data';
import type { AudioSpeed } from '@/data/deviceState';
import { voiceStore } from '@/data/voice';
import { AppText, Button, Card, Icon, ListRow, Screen, mk, useTheme } from '@/ui';

import { useAccountStore } from '@/features/account';
import { CollapseControl } from '@/features/whatsNew/CollapseControl';
import { useSessionOpen } from '@/features/whatsNew/sessionOpen';

import { scheduleDailyReminder } from '@/features/reminder/reminder';
import { REMINDER_TIMES } from '@/features/reminder/reminderLogic';
import { downloadArabicModel, getSpeechStatus, resolveEngine, type SpeechStatus } from '@/features/speech';

import { lightHaptic } from '@/features/lesson/haptics';
import { showToast, ToastHost } from '@/features/friends/toast';
import { copy as reportCopy } from '@/features/reports/copy';
import { openSettingsScreenReport } from '@/features/reports/store';
import { useReportsAvailable } from '@/features/reports/useReportsAvailable';

import { EGG_HINT_COUNTS, initialTapState, nextProverbIndex, registerTap, type TapState } from './egg';
import { Divider, SectionTitle, SegmentedRow, SwitchRow } from './parts';
import { ProverbCard } from './ProverbCard';
import { proverbs, type Proverb } from './proverbs';
import { ResetProgress } from './ResetProgress';
import { SettingsPreview } from './SettingsPreview';

/*
 * Settings, on their own screen behind the gear on Profile (docs/plans/2026-10-ui-redesign.md §9, decision 3). Everything
 * here moved from the bottom of Profile unchanged: every setting, the report row, storage, About with the version (and
 * its easter egg), What's new and the progress reset. Grouped in cards; the testIDs are the same as before.
 */

/**
 * "Delete my recordings" (audit SEC-01: the microphone permission text says the recordings stay on this device and can be
 * deleted here). Two taps: the row, then the confirmation. The progress stays; only where recordings can be kept.
 */
function DeleteRecordingsRow() {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!voiceStore.available()) return null;
  return (
    <>
      <Divider />
      <View style={{ gap: 8, paddingVertical: 8 }}>
        <AppText variant="heSmall" color="textSecondary">
          הקלטות מהתרגילים נשמרות רק במכשיר הזה, ולא נשלחות לשום מקום.
        </AppText>
        {confirming ? (
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Button
              testID="settings-recordings-delete-confirm"
              title="למחוק את כל ההקלטות"
              size="sm"
              variant="danger"
              loading={busy}
              onPress={() => {
                setBusy(true);
                void voiceStore
                  .removeAll()
                  .then(() => showToast('ההקלטות נמחקו', 'success'))
                  .catch(() => showToast('לא הצלחנו למחוק את ההקלטות'))
                  .finally(() => {
                    setBusy(false);
                    setConfirming(false);
                  });
              }}
            />
            <Button title="ביטול" size="sm" variant="ghost" disabled={busy} onPress={() => setConfirming(false)} />
          </View>
        ) : (
          <View style={{ alignItems: 'flex-start' }}>
            <Button testID="settings-recordings-delete" title="מחיקת ההקלטות שלי" size="sm" variant="secondary" onPress={() => setConfirming(true)} />
          </View>
        )}
      </View>
    </>
  );
}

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

const GOALS: DailyGoalMinutes[] = [5, 10, 15, 20, 30, 45, 60];
const SCALES: ArabicScale[] = [1, 1.15, 1.3];
const SCALE_LABELS: Record<ArabicScale, string> = { 1: 'רגיל', 1.15: 'גדול', 1.3: 'גדול מאוד' };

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

export function SettingsScreen() {
  const { theme, colorScheme } = useTheme();
  const router = useRouter();
  // The groups sit on sunken paper in light; in dark the sunken tone is darker than the page, so they take the surface.
  const groupBg = colorScheme === 'dark' ? { backgroundColor: theme.colors.surface } : null;
  const prefs = useAppStore((s) => s.prefs);
  const signedIn = useAccountStore((s) => s.status === 'signed-in');
  const updatePrefs = useAppStore((s) => s.updatePrefs);
  const audioSpeed = useAppStore((s) => s.audioSpeed);
  const setAudioSpeed = useAppStore((s) => s.setAudioSpeed);
  const todayXp = useAppStore((s) => s.todayXp);
  const goalXp = useAppStore((s) => s.goalXp);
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
  const reportsOn = useReportsAvailable();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/profile'));

  return (
    <View style={{ flex: 1 }}>
      <Screen scroll>
        <View style={{ gap: theme.space.s5 }} testID="app-settings-screen">
          {/* The mockup's `.sethead h4`: a back chevron and the title on one line. */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: mk(8) }}>
            <Pressable onPress={back} testID="app-settings-back" accessibilityRole="button" accessibilityLabel="אחורה" hitSlop={10} style={{ minWidth: 32, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ transform: [{ rotate: '-90deg' }] }}>
                <Icon name="chevronDown" size={mk(20)} color="text" />
              </View>
            </Pressable>
            <AppText variant="heDisplay" accessibilityRole="header" style={{ fontFamily: 'Heebo_900Black', fontSize: mk(24), lineHeight: mk(32), letterSpacing: -0.5 }}>
              הגדרות
            </AppText>
          </View>
          <SettingsPreview />

          <SectionTitle>לימוד</SectionTitle>
          <Card variant="soft" style={{ ...groupBg, gap: 4, borderRadius: 18 }}>
            <SegmentedRow
              title="פנייה אליי"
              value={prefs.addressGender}
              onChange={(v) => void updatePrefs({ addressGender: v })}
              options={[
                { value: 'm', label: 'זכר', testID: 'settings-gender-m' },
                { value: 'f', label: 'נקבה', testID: 'settings-gender-f' },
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
              {`היעד מתעדכן לפי הקצב שלך בימים האחרונים. היום: ${goalXp} XP`}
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
              {prefs.challenge === 'gentle'
                ? 'עדינה: כל תרגיל מגיע כמו שנכתב, עם האריחים והאפשרויות שלו.'
                : 'מותאמת: במה שכבר קל לך, התרגיל נהיה קשה יותר. למשל {תקליד|תקלידי} את התשובה במקום לבחור אריחים, או {תשמע|תשמעי} ו{תכתוב|תכתבי} במקום לבחור. במה שעוד קשה, הוא נשאר כמו שנכתב.'}
            </AppText>
            <Divider />
            <SwitchRow
              testID="settings-reading-track"
              title="מסלול הקריאה במסך הלמידה"
              value={prefs.includeSection0}
              onChange={(v) => void updatePrefs({ includeSection0: v })}
            />
            <AppText testID="settings-reading-note" variant="heSmall" color="textSecondary">
              שיעורי האותיות לפני יחידה 1. כבוי, הם נשארים בתרגול. ההתקדמות נשמרת בשני המצבים.
            </AppText>
          </Card>

          <SectionTitle>שמע ודיבור</SectionTitle>
          <Card variant="soft" style={{ ...groupBg, gap: 4, borderRadius: 18 }}>
            <SwitchRow
              testID="settings-audio"
              title="שמע"
              value={prefs.audioOn}
              onChange={(v) => void updatePrefs({ audioOn: v })}
            />
            <Divider />
            <SegmentedRow<AudioSpeed>
              title="מהירות השמע"
              value={audioSpeed}
              onChange={(v) => void setAudioSpeed(v)}
              options={[
                { value: 'slow', label: 'איטי', testID: 'settings-speed-slow' },
                { value: 'normal', label: 'רגיל', testID: 'settings-speed-normal' },
                { value: 'fast', label: 'מהיר', testID: 'settings-speed-fast' },
              ]}
            />
            <AppText variant="heSmall" color="textSecondary">
              "מהיר" מרגיל את האוזן לקצב של דיבור אמיתי. כפתור החילזון (השמעה איטית) עובד בכל מהירות.
            </AppText>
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
              note="בזיהוי הדיבור של הטלפון. אם הוא לא עובד, אפשר לבדוק לבד. כשאין בטלפון זיהוי ערבית מובנה, הדיבור נשלח לזיהוי בשירות של Google (באתר: בשירות הדיבור של הדפדפן)."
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
                    setDownloadNote(r.startsWith('error') ? 'ההורדה לא הצליחה' : 'ההורדה התחילה. {פתח|פתחי} את האפליקציה מחדש בסיום.'),
                  )
                }
              />
            )}
            <DeleteRecordingsRow />
          </Card>

          <SectionTitle>תצוגה ותזכורת</SectionTitle>
          <Card variant="soft" style={{ ...groupBg, gap: 4, borderRadius: 18 }}>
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
          </Card>

          {contentDownloadsEnabled() || reportsOn ? (
            <Card variant="soft" style={{ ...groupBg, paddingHorizontal: 0, paddingVertical: 0, overflow: 'hidden', borderRadius: 18 }}>
              {contentDownloadsEnabled() ? (
                <ListRow icon="download" title="אחסון ואופליין" onPress={() => router.push('/settings/storage')} divider={reportsOn} />
              ) : null}
              {reportsOn ? (
                <ListRow
                  testID="settings-report-problem"
                  icon="flag"
                  title={reportCopy.settingsRow}
                  subtitle={reportCopy.settingsNote}
                  onPress={openSettingsScreenReport}
                />
              ) : null}
            </Card>
          ) : null}

          <SectionTitle>אודות</SectionTitle>
          <Card variant="soft" style={{ ...groupBg, gap: 8, borderRadius: 18 }}>
            <AppText variant="heSmall" color="textSecondary">
              {signedIn
                ? 'ההתקדמות נשמרת במכשיר ומגובה בחשבון שלך. לא נאספים נתוני שימוש.'
                : 'ההתקדמות נשמרת רק במכשיר הזה. החשבון אופציונלי, ולא נאספים נתוני שימוש.'}
            </AppText>
          </Card>

          <WhatsNewList />

          <ResetProgress />

          {/* The version, small and centred at the very bottom (the mockup); 7 quick taps still open a proverb. */}
          <Pressable
            testID="version-line"
            accessible={false}
            onPress={onVersionTap}
            style={[{ alignSelf: 'center', paddingVertical: theme.space.s2 }, Platform.OS === 'web' ? ({ cursor: 'default' } as object) : null]}
          >
            <AppText variant="heCaption" color="textTertiary">{`כיפכ ${appVersion}`}</AppText>
          </Pressable>
        </View>
      </Screen>
      <ProverbCard proverb={proverb} onClose={closeProverb} />
      <ToastHost />
    </View>
  );
}
