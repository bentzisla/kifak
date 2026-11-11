import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { heG, SCALE_LEVELS } from '@app/core';
import { useAppStore } from '@/data';
import { AccentProvider, AppText, ArchFrame, Icon, Screen, accentForUnit, useTheme } from '@/ui';
import { endEdge } from '@/features/lesson/components/layout';
import { unitIdOf, useContinueAction } from '@/features/learn/ContinuePath';
import { iso, LADDER_NAME } from '@/features/learn/levelFormat';
import { useLevel } from '@/features/learn/useLevel';


import { PracticeCalendar } from './PracticeCalendar';
import { DisclosureRow, Divider, Group } from './parts';
import { useProfileMeasures } from './useProfileMeasures';
import { voiceStore } from '@/data/voice';

/*
 * Profile (R6 of docs/plans/2026-10-ui-redesign.md): the learner, their language measures and their numbers. Settings,
 * About, What's new and the reset moved to their own screen (`SettingsScreen`, route /settings) behind the gear.
 */

function NameField() {
  const { theme } = useTheme();
  const name = useAppStore((s) => s.prefs.name);
  const updatePrefs = useAppStore((s) => s.updatePrefs);
  const gender = useAppStore((s) => s.prefs.addressGender);
  const [text, setText] = useState(name ?? '');
  const [editing, setEditing] = useState(false);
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
      onFocus={() => setEditing(true)}
      onBlur={() => {
        setEditing(false);
        save();
      }}
      onSubmitEditing={save}
      placeholder={heG('{לומד|לומדת}', gender)}
      placeholderTextColor={theme.colors.textTertiary}
      accessibilityLabel="שם"
      maxLength={30}
      returnKeyType="done"
      style={{
        fontFamily: 'Heebo_900Black',
        fontSize: theme.type.heH1.fontSize,
        color: theme.colors.text,
        textAlign: 'center',
        writingDirection: 'rtl',
        minHeight: 48,
        // The name reads as a plain heading (the mockup); its underline shows only while it is being edited, or while empty.
        borderBottomWidth: editing || !text ? 1 : 0,
        borderBottomColor: theme.colors.border,
      }}
    />
  );
}

/**
 * The top of Me (docs/plans/2026-11-redesign.md, screens 8-9): a large arch in the colour of the unit being learned with
 * the learner's initial, the name under it, and the gear that opens Settings in the corner.
 */
function ProfileHeader({ onSettings }: { onSettings: () => void }) {
  const { theme } = useTheme();
  const name = useAppStore((s) => s.prefs.name);
  const gender = useAppStore((s) => s.prefs.addressGender);
  const since = sinceOf(useAppStore((s) => s.xpHistory));
  const initial = name?.trim().charAt(0);
  const unitId = unitIdOf(useContinueAction());
  return (
    <View style={{ alignItems: 'center', gap: theme.space.s2 }}>
      <Pressable
        testID="profile-settings"
        onPress={onSettings}
        accessibilityRole="button"
        accessibilityLabel="הגדרות"
        hitSlop={8}
        style={{ position: 'absolute', top: 0, [endEdge]: 0, width: 44, height: 44, alignItems: 'center', justifyContent: 'center', zIndex: 1 }}
      >
        <Icon name="settings" size={24} color="textSecondary" />
      </Pressable>
      <AccentProvider accent={accentForUnit(unitId ?? 'u01')}>
        <Avatar initial={initial} />
      </AccentProvider>
      <View style={{ alignSelf: 'stretch', paddingHorizontal: theme.space.s9 }}>
        <NameField />
      </View>
      {since ? (
        <AppText variant="heSmall" color="textSecondary" testID="profile-since">
          {heG(`{לומד|לומדת} מ${since}`, gender)}
        </AppText>
      ) : null}
    </View>
  );
}

const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

/** "אוקטובר 2026": the month of the first day with XP, or undefined before any practice. */
function sinceOf(xpHistory: Readonly<Record<string, number>>): string | undefined {
  const first = Object.keys(xpHistory).filter((d) => (xpHistory[d] ?? 0) > 0).sort()[0];
  if (!first) return undefined;
  const [y, m] = first.split('-');
  return `${MONTHS[Number(m) - 1]} ${y}`;
}

/**
 * The mockup's level line: the learner's level on the scale and its short name ("A2 · מסתדר בחיי היום-יום"), with how far
 * the material is toward the next level, as a bar. The same estimate as the level map it opens (`useLevel`), so the two
 * never disagree (Ben's report, 2026-11-09: Me showed A2+ from the section being learned while the map showed Pre-A1).
 */
function LevelBar() {
  const { theme } = useTheme();
  const router = useRouter();
  const unitId = unitIdOf(useContinueAction()) ?? 'u01';
  const est = useLevel();
  const top = SCALE_LEVELS.length - 1;
  const position = Math.max(0, Math.min(top, est.position));
  // Past the last level the bar is full; otherwise the share of the way to the next level.
  const ratio = position >= top ? 1 : position - Math.floor(position);
  const name = `${iso(est.level)} · ${LADDER_NAME[est.level] ?? ''}`;
  return (
    <AccentProvider accent={accentForUnit(unitId)}>
      <Pressable
        testID="profile-level"
        onPress={() => router.push('/level' as never)}
        style={({ pressed }) => ({ gap: theme.space.s2, opacity: pressed ? 0.7 : 1 })}
        accessibilityRole="button"
        accessibilityLabel={`${est.level}, ${Math.round(ratio * 100)}%. מפת הרמות`}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <AppText variant="heSmall" style={{ fontFamily: 'Heebo_800ExtraBold' }} testID="profile-level-name">{name}</AppText>
          <AppText variant="heSmall" style={{ fontFamily: 'Heebo_800ExtraBold', fontVariant: ['tabular-nums'] }}>{`${Math.round(ratio * 100)}%`}</AppText>
        </View>
        <LevelTrack ratio={ratio} />
      </Pressable>
    </AccentProvider>
  );
}

function LevelTrack({ ratio }: { ratio: number }) {
  const { theme } = useTheme();
  return (
    <View style={{ height: 12, borderRadius: 6, backgroundColor: theme.colors.bgSunken, overflow: 'hidden', flexDirection: 'row' }}>
      <View style={{ width: `${Math.max(2, ratio * 100)}%`, backgroundColor: theme.colors.primaryFill, borderRadius: 6 }} />
    </View>
  );
}

function Avatar({ initial }: { initial: string | undefined }) {
  const { theme } = useTheme();
  return (
    <ArchFrame width={96} testID="profile-avatar" style={{ backgroundColor: theme.colors.primaryFill, justifyContent: 'center' }}>
      {initial ? (
        <AppText variant="heDisplay" color="onPrimaryFill" style={{ fontSize: 44, lineHeight: 58 }}>
          {initial}
        </AppText>
      ) : (
        <Icon name="user" size={40} color="onPrimaryFill" />
      )}
    </ArchFrame>
  );
}

/** Three numbers that say something (the mockups' Me): words learned, lessons played, days in a row. */
function Kpis() {
  const { theme } = useTheme();
  const words = useAppStore((s) => s.learnedCount);
  const lessons = useAppStore((s) => Object.keys(s.lessonProgress).length);
  const streak = useAppStore((s) => s.displayedStreak());
  const tile = (value: number, label: string, testID: string) => (
    <View key={testID} testID={testID} accessible accessibilityLabel={`${label}: ${value}`} style={{ flex: 1, borderRadius: 20, backgroundColor: theme.colors.bgSunken, paddingVertical: theme.space.s4, alignItems: 'center' }}>
      <AppText variant="heNumber" style={{ fontFamily: 'Heebo_800ExtraBold', fontVariant: ['tabular-nums'] }}>
        {String(value)}
      </AppText>
      <AppText variant="heSmall" color="textSecondary">
        {label}
      </AppText>
    </View>
  );
  return (
    <View style={{ flexDirection: 'row', gap: theme.space.s3 }} testID="profile-kpis">
      {tile(words, words === 1 ? 'מילה' : 'מילים', 'kpi-words')}
      {tile(lessons, lessons === 1 ? 'שיעור' : 'שיעורים', 'kpi-lessons')}
      {tile(streak, streak === 1 ? 'יום ברצף' : 'ימים ברצף', 'kpi-streak')}
    </View>
  );
}

export function ProfileScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const voiceOn = useAppStore((s) => s.prefs.micOn) && voiceStore.available();
  const measures = useProfileMeasures();
  const continueAction = useContinueAction();
  const openSettings = () => router.push('/settings');

  return (
    <Screen scroll>
      <View style={{ gap: theme.space.s5 }}>
        <ProfileHeader onSettings={openSettings} />
        <LevelBar />
        <Kpis />
        {/* Activity: the last 15 weeks in the unit colour (the mockup's Me; ADR 0016 §4). */}
        <AccentProvider accent={accentForUnit(unitIdOf(continueAction) ?? 'u01')}>
          <PracticeCalendar data={measures} />
        </AccentProvider>

        {/* The mockup's Me: the weekly report and "my voice" as rows that open their screens; the account sits at the top of
            the settings. */}
        <Group>
          <DisclosureRow testID="profile-week-row" title="השבוע שלך" note="הדוח השבועי ומה {אתה יודע|את יודעת}" onPress={() => router.push('/week' as never)} />
          {voiceOn ? (
            <>
              <Divider />
              <DisclosureRow testID="profile-voice-row" title="הקול שלי" note="ההקלטות שלך לפי יחידה" onPress={() => router.push('/voice' as never)} />
            </>
          ) : null}
          <Divider />
          <DisclosureRow testID="profile-settings-row" title="הגדרות" onPress={openSettings} />
        </Group>
      </View>
    </Screen>
  );
}
