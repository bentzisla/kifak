import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { heG } from '@app/core';
import { useAppStore } from '@/data';
import { AppText, ArchFrame, Card, Icon, ListRow, Screen, StatRow, useTheme } from '@/ui';

import { AccountCard } from '@/features/account/AccountCard';
import { LevelCard } from '@/features/learn/LevelCard';

import { KnowledgeCard } from './KnowledgeCard';
import { LearningReportCard } from './LearningReportCard';
import { PracticeCalendar } from './PracticeCalendar';
import { ProgressHistory } from './ProgressHistory';
import { ProgressSummary } from './ProgressSummary';
import { streakMilestoneLine } from './streakMilestone';
import { useProfileMeasures } from './useProfileMeasures';
import { VoiceCard } from './VoiceCard';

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
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.border,
      }}
    />
  );
}

/** The arch with the learner's initial, the name field and the gear that opens Settings. */
function ProfileHeader({ onSettings }: { onSettings: () => void }) {
  const { theme } = useTheme();
  const name = useAppStore((s) => s.prefs.name);
  const initial = name?.trim().charAt(0);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s4 }}>
      <ArchFrame width={56} initial={initial || undefined} testID="profile-avatar">
        {initial ? undefined : <Icon name="user" size={28} color="onPrimarySoft" />}
      </ArchFrame>
      <View style={{ flex: 1 }}>
        <NameField />
      </View>
      <Pressable
        testID="profile-settings"
        onPress={onSettings}
        accessibilityRole="button"
        accessibilityLabel="הגדרות"
        hitSlop={8}
        style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
      >
        <Icon name="settings" size={24} color="textSecondary" />
      </Pressable>
    </View>
  );
}

export function ProfileScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const streak = useAppStore((s) => s.displayedStreak());
  const longest = useAppStore((s) => s.streak.longest);
  const todayXp = useAppStore((s) => s.todayXp);
  const totalXp = useAppStore((s) => s.totalXp);
  const lessons = useAppStore((s) => Object.keys(s.lessonProgress).length);
  const measures = useProfileMeasures();
  const openSettings = () => router.push('/settings');

  return (
    <Screen scroll>
      <View style={{ gap: theme.space.s5 }}>
        <ProfileHeader onSettings={openSettings} />

        {/* Language measures first (ADR 0016 §3): the weekly report, then what the learner knows and can do. */}
        <LearningReportCard />

        <KnowledgeCard data={measures} />

        <AccountCard />

        <ProgressHistory />

        <Card variant="outlined" style={{ gap: 0 }} testID="profile-stats">
          <StatRow
            stats={[
              { value: String(streak), label: 'ימים ברצף', icon: 'flame', color: 'streakText', testID: 'profile-stat-streak' },
              { value: String(longest), label: 'הרצף הארוך ביותר', icon: 'trophy', color: 'streakText' },
              { value: String(lessons), label: 'שיעורים', icon: 'book' },
            ]}
          />
          <View style={{ height: 1, backgroundColor: theme.colors.border }} />
          <StatRow
            stats={[
              { value: String(totalXp), label: 'סה״כ XP', icon: 'star', color: 'xpText' },
              { value: String(todayXp), label: 'XP היום', icon: 'target', color: 'xpText' },
            ]}
          />
          <AppText variant="heSmall" color="textSecondary" testID="streak-milestone" style={{ textAlign: 'center', paddingTop: theme.space.s2 }}>
            {streakMilestoneLine(streak)}
          </AppText>
        </Card>

        {/* Beside the streak: on which days the learner practised (ADR 0016 §4). */}
        <PracticeCalendar data={measures} />
        <VoiceCard />

        <ProgressSummary />
        <LevelCard testID="profile-level-map" />

        <Card style={{ paddingHorizontal: 0, paddingVertical: 0, overflow: 'hidden' }}>
          <ListRow testID="profile-settings-row" icon="settings" title="הגדרות" subtitle="יעד יומי, שמע ודיבור, תצוגה, תזכורת ועוד" onPress={openSettings} />
        </Card>
      </View>
    </Screen>
  );
}
