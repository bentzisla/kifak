import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';

import { heG } from '@app/core';
import { appVersion, contentDownloadsEnabled, whatsNew, WHATS_NEW_SETTINGS_VERSIONS, useAppStore, type ArabicScale, type DailyGoalMinutes, type ThemePref } from '@/data';
import type { AudioSpeed } from '@/data/deviceState';
import { voiceStore } from '@/data/voice';
import { AppText, Button, Icon, Screen, SegmentedControl, mk, useTheme } from '@/ui';

import { AccountCard } from '@/features/account/AccountCard';

import { useAccountStore } from '@/features/account';
import { privacyPolicyUrl, termsUrl } from '@/features/account/runtime';
import { CollapseControl } from '@/features/whatsNew/CollapseControl';
import { useSessionOpen } from '@/features/whatsNew/sessionOpen';

import { scheduleDailyReminder } from '@/features/reminder/reminder';
import { REMINDER_TIMES } from '@/features/reminder/reminderLogic';
import { downloadArabicModel, getSpeechStatus, resolveEngine, type SpeechStatus } from '@/features/speech';

import { lightHaptic } from '@/features/lesson/haptics';
import { showToast, ToastHost } from '@/features/friends/toast';
import { copy as reportCopy } from '@/features/reports/copy';
import { GoalPaceNote } from '@/features/learn/GoalPaceNote';
import { openSettingsScreenReport } from '@/features/reports/store';
import { useReportsAvailable } from '@/features/reports/useReportsAvailable';
import { usageCopy } from '@/features/usage/copy';
import { usageSendingAvailable } from '@/features/usage/usage';

import { EGG_HINT_COUNTS, initialTapState, nextProverbIndex, registerTap, type TapState } from './egg';
import { DisclosureRow, Divider, Group, SegmentedRow, SwitchRow } from './parts';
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
      {/* The mockup's last row of "עוד": an action that cannot be undone, in red; the confirmation opens under it. */}
      <DisclosureRow testID="settings-recordings-delete" title="מחיקת ההקלטות שלי" tone="danger" open={confirming} onPress={() => setConfirming((v) => !v)}>
        <AppText variant="heSmall" color="textSecondary">
          הקלטות מהתרגילים נשמרות רק במכשיר הזה, ולא נשלחות לשום מקום.
        </AppText>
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
      </DisclosureRow>
    </>
  );
}

function ChangelogEntry({ version, date, items }: { version: string; date: string; items: string[] }) {
  const [open, toggle] = useSessionOpen(`whats-new-${version}`, false);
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

/** "מה חדש" as a row of the "עוד" group, the version beside it; the last five learner-facing entries open under it, collapsed (D9). */
function WhatsNewRow() {
  const [open, toggle] = useSessionOpen('whats-new-list', false);
  return (
    <DisclosureRow testID="whats-new-list-toggle" title="מה חדש" value={appVersion.split('.').slice(0, 2).join('.')} open={open} onPress={toggle}>
      <View style={{ gap: 16, paddingTop: 4 }} testID="whats-new-list">
        {whatsNew.slice(0, WHATS_NEW_SETTINGS_VERSIONS).map((entry) => (
          <ChangelogEntry key={entry.version} version={entry.version} date={entry.date} items={entry.items} />
        ))}
      </View>
    </DisclosureRow>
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
  const { theme } = useTheme();
  const router = useRouter();
  const prefs = useAppStore((s) => s.prefs);
  const signedIn = useAccountStore((s) => s.status === 'signed-in');
  const updatePrefs = useAppStore((s) => s.updatePrefs);
  const audioSpeed = useAppStore((s) => s.audioSpeed);
  const setAudioSpeed = useAppStore((s) => s.setAudioSpeed);
  // ADR 0029 §4: the switch exists only in a build that sends usage data (a release build with a backend).
  const usageOn = usageSendingAvailable();
  const usageConsent = useAppStore((s) => s.usageConsent);
  const setUsageConsent = useAppStore((s) => s.setUsageConsent);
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
  // One row with choices open at a time (the mockup opens a choice under its row).
  const [openRow, setOpenRow] = useState<'translit' | 'goal' | 'time' | null>(null);
  const toggleRow = (row: 'translit' | 'goal' | 'time') => setOpenRow((cur) => (cur === row ? null : row));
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
          <AccountCard compact />

          <Group title="לימוד">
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
            <DisclosureRow
              testID="settings-translit-row"
              title="תעתיק עברי"
              note="מתחת לכל משפט בערבית"
              value={prefs.translit === true ? 'מופעל' : prefs.translit === false ? 'כבוי' : 'לפי השלב'}
              open={openRow === 'translit'}
              onPress={() => toggleRow('translit')}
            >
              <SegmentedControl<boolean | null>
                compact
                label="תעתיק עברי"
                value={prefs.translit}
                onChange={(v) => void updatePrefs({ translit: v })}
                options={[
                  { value: true, label: 'מופעל', testID: 'settings-translit-on' },
                  { value: false, label: 'כבוי', testID: 'settings-translit-off' },
                  { value: null, label: 'לפי השלב', testID: 'settings-translit-auto' },
                ]}
              />
            </DisclosureRow>
            <Divider />
            <DisclosureRow
              testID="settings-goal-row"
              title="יעד יומי"
              value={`${prefs.dailyGoalMinutes} דקות`}
              open={openRow === 'goal'}
              onPress={() => toggleRow('goal')}
            >
              <SegmentedControl<number>
                compact
                label="יעד יומי (דקות)"
                value={prefs.dailyGoalMinutes}
                onChange={(v) => void updatePrefs({ dailyGoalMinutes: v as DailyGoalMinutes })}
                options={GOALS.map((n) => ({ value: n, label: String(n), testID: `settings-goal-${n}` }))}
              />
              <GoalPaceNote testID="settings-goal-pace" minutes={prefs.dailyGoalMinutes} />
              <AppText testID="settings-goal-today" variant="heSmall" color="textSecondary">
                {`היעד מתעדכן לפי הקצב שלך בימים האחרונים. היום: ${goalXp} XP`}
              </AppText>
            </DisclosureRow>
            <Divider />
            <DisclosureRow
              testID="settings-challenge-row"
              title="רמת אתגר"
              value={prefs.challenge === 'gentle' ? 'עדינה' : 'מותאמת'}
              onPress={() => router.push('/settings/challenge')}
            />
            <Divider />
            <SwitchRow
              testID="settings-reading-track"
              title="יחידות קריאה במסלול"
              note="יחידות האותיות לפני יחידה 1. כבוי, הן נשארות בתרגול."
              value={prefs.includeSection0}
              onChange={(v) => void updatePrefs({ includeSection0: v })}
            />
          </Group>

          <Group title="תצוגה">
            <SegmentedRow<ArabicScale>
              title="גודל הערבית"
              value={prefs.arabicScale}
              onChange={(v) => void updatePrefs({ arabicScale: v })}
              options={SCALES.map((n) => ({ value: n, label: SCALE_LABELS[n], testID: `settings-arsize-${n}` }))}
            />
            <Divider />
            <SegmentedRow<ThemePref>
              title="מצב תצוגה"
              value={prefs.theme}
              onChange={(v) => void updatePrefs({ theme: v })}
              options={[
                { value: 'light', label: 'בהיר', testID: 'settings-theme-light' },
                { value: 'dark', label: 'כהה', testID: 'settings-theme-dark' },
                { value: 'system', label: 'אוטומטי', testID: 'settings-theme-system' },
              ]}
            />
          </Group>

          <Group title="שמע ודיבור">
            <SwitchRow testID="settings-audio" title="שמע" value={prefs.audioOn} onChange={(v) => void updatePrefs({ audioOn: v })} />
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
            <Divider />
            <SwitchRow testID="settings-mic" title="תרגילי מיקרופון" value={prefs.micOn} onChange={(v) => void updatePrefs({ micOn: v })} />
            <Divider />
            <SwitchRow
              testID="settings-speech-check"
              title="בדיקת דיבור אוטומטית"
              note="בזיהוי הדיבור של הטלפון. אם הוא לא עובד, אפשר לבדוק לבד. כשאין בטלפון זיהוי ערבית מובנה, הדיבור נשלח לזיהוי בשירות של Google (באתר: בשירות הדיבור של הדפדפן)."
              value={prefs.speechCheck}
              onChange={(v) => void updatePrefs({ speechCheck: v })}
            />
            {prefs.speechCheck && Platform.OS !== 'web' && (
              <AppText testID="speech-status" variant="heSmall" color={speechStatus?.ok ? 'success' : 'textSecondary'} style={{ paddingBottom: 8 }}>
                {speechStatus ? `מצב: ${speechStatus.label}` : 'בודקים את זיהוי הדיבור…'}
              </AppText>
            )}
            {prefs.speechCheck && speechStatus?.canDownload && (
              <View style={{ paddingBottom: 10 }}>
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
              </View>
            )}
          </Group>

          <Group title="תזכורת">
            <SwitchRow
              testID="settings-reminder"
              title="תזכורת יומית"
              note={reminderDenied ? 'ההתראות חסומות. אפשר לאפשר אותן בהגדרות המכשיר.' : undefined}
              value={prefs.reminderEnabled}
              onChange={(v) => void toggleReminder(v)}
            />
            {prefs.reminderEnabled ? (
              <>
                <Divider />
                <DisclosureRow testID="settings-reminder-row" title="שעה" value={prefs.reminderTime} open={openRow === 'time'} onPress={() => toggleRow('time')}>
                  <SegmentedControl<string>
                    compact
                    label="שעת התזכורת"
                    value={prefs.reminderTime}
                    onChange={(v) => void updatePrefs({ reminderTime: v })}
                    options={REMINDER_TIMES.map((t) => ({ value: t, label: t, testID: `settings-reminder-${t.replace(':', '')}` }))}
                  />
                </DisclosureRow>
              </>
            ) : null}
          </Group>

          <Group title="עוד">
            {contentDownloadsEnabled() ? (
              <>
                <DisclosureRow testID="settings-storage" title="אחסון ואופליין" onPress={() => router.push('/settings/storage')} />
                <Divider />
              </>
            ) : null}
            {reportsOn ? (
              <>
                <DisclosureRow testID="settings-report-problem" title={reportCopy.settingsRow} note={reportCopy.settingsNote} onPress={openSettingsScreenReport} />
                <Divider />
              </>
            ) : null}
            <WhatsNewRow />
            {usageOn ? (
              <>
                <Divider />
                <SwitchRow testID="settings-usage" title={usageCopy.settingsTitle} note={usageCopy.settingsNote} value={usageConsent} onChange={(v) => void setUsageConsent(v)} />
              </>
            ) : null}
            <DeleteRecordingsRow />
          </Group>

          <Group title="אודות">
            <AppText variant="heSmall" color="textSecondary" style={{ paddingVertical: 12 }}>
              {`${signedIn ? 'ההתקדמות נשמרת במכשיר ומגובה בחשבון שלך.' : 'ההתקדמות נשמרת רק במכשיר הזה, והחשבון אופציונלי.'} ${usageCopy.about(usageOn && usageConsent)}`}
            </AppText>
            {privacyPolicyUrl ? (
              <>
                <Divider />
                <DisclosureRow testID="settings-privacy" title="מדיניות פרטיות" onPress={() => void Linking.openURL(privacyPolicyUrl)} />
              </>
            ) : null}
            {termsUrl ? (
              <>
                <Divider />
                <DisclosureRow testID="settings-terms" title="תנאי שימוש" onPress={() => void Linking.openURL(termsUrl)} />
              </>
            ) : null}
          </Group>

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
