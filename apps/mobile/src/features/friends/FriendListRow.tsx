import type { FriendRow } from '@app/sync-protocol';
import { Pressable, Text, View } from 'react-native';

import { mkFont, mkLine,  fonts, mk, space, useTheme } from '@/ui';
import { endPadding, rowFromRight, startPadding, textAlignStart } from '@/features/lesson/components/layout';

import { ltr } from '../account/format';
import { PersonAvatar } from '../account/PersonAvatar';
import { copy, lastActiveLabel, strengthenedLabel, unitLabel } from './copy';
import { friendLevel, friendStreakNow, friendWeek, hasPersonName, lastActiveKind, personInitialSource, personName, unitInfoOf } from './display';
import type { CourseView } from './hooks';
import { NudgeButton } from './NudgeButton';
import type { NudgeState } from './nudgeRules';
import { WeekDots } from './WeekDots';

/**
 * One person the account follows (docs/screens/friends.md §3.1): avatar, name, streak, the week's seven dots, words
 * strengthened this week, the current unit, the level and when they were last active. No XP anywhere, and nothing
 * here compares the person with the learner. The whole row is one button with one spoken label.
 */
export function FriendListRow({
  row,
  today,
  view,
  onPress,
  nudge,
}: {
  row: FriendRow;
  today: string;
  view: CourseView;
  onPress: () => void;
  /** The nudge button (ADR 0010): its state and what it opens. Without it the row has no button. */
  nudge?: { state: NudgeState; onPress: () => void };
}) {
  const c = useTheme().theme.colors;
  const week = friendWeek(row, today);
  const streak = friendStreakNow(row, today);
  const last = lastActiveLabel(lastActiveKind(row, today));
  const unit = unitLabel(row.currentStepId, unitInfoOf(row.currentStepId, view.index));
  const level = friendLevel(row.completedLessons, view.sections).level;
  const strengthened = strengthenedLabel(week.strengthened);
  const idle = row.lastActiveDay === null;
  const name = personName(row);

  const label = [
    name + (row.handle && hasPersonName(row) ? `, ${copy.row.handleA11y(row.handle)}` : ''),
    copy.row.streakA11y(streak),
    copy.row.weekA11y(week.activeCount),
    strengthened,
    unit,
    copy.row.levelA11y(level),
    last,
    copy.row.open,
  ]
    .filter(Boolean)
    .join('. ');

  const sub = [unit ?? copy.row.unitNone, streak > 0 ? (streak === 1 ? 'יום אחד ברצף' : `${streak} ימים ברצף`) : week.days.some((d) => d.today && d.state === 'active') ? null : 'עוד לא היום']
    .filter(Boolean)
    .join(' · ');
  const canNudge = !!nudge && (nudge.state === 'can' || nudge.state === 'sent');

  // The mockup's `.frow`: a round avatar, the name over "יחידה 5 · 23 ימים ברצף", and at the far end the week's dots,
  // or "עידוד" for a friend who has not studied today. A hairline under each row. The row's details (the level, the last
  // activity, the words strengthened) stay in its spoken label and on the friend's page.
  return (
    <View style={{ flexDirection: rowFromRight, alignItems: 'center', borderBottomWidth: 1, borderBottomColor: c.border }}>
      <Pressable
        testID={`friend-row-${row.id}`}
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        style={({ pressed }) => ({ flex: 1, flexDirection: rowFromRight, alignItems: 'center', gap: mk(10), paddingVertical: mk(8), [startPadding]: space.gutter, opacity: pressed ? 0.7 : 1 })}
      >
        <PersonAvatar name={personInitialSource(row)} userId={row.id} size="md" photoUrl={row.avatarUrl} showPhoto />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ fontFamily: fonts.fontUi[700], fontSize: mkFont(14), lineHeight: mkLine(20), color: c.text, textAlign: textAlignStart }}>
            {name}
          </Text>
          <Text numberOfLines={1} testID={`friend-streak-${row.id}`} style={{ fontFamily: fonts.fontUi[400], fontSize: mkFont(11.5), lineHeight: mkLine(16), color: c.textSecondary, textAlign: textAlignStart }}>
            {sub}
          </Text>
          <View style={{ display: 'none' }}>
            <Text testID={`friend-level-${row.id}`}>{ltr(level)}</Text>
            <Text testID={`friend-last-${row.id}`}>{idle ? copy.row.noActivity : last}</Text>
          </View>
        </View>
        {canNudge ? null : <WeekDots week={week} decorative testID={`friend-week-${row.id}`} />}
      </Pressable>
      {canNudge ? (
        <View style={{ [endPadding]: space.gutter, [startPadding]: mk(8) }}>
          <NudgeButton userId={row.id} state={nudge!.state} name={name} onPress={nudge!.onPress} />
        </View>
      ) : (
        <View style={{ width: space.gutter }} />
      )}
    </View>
  );
}
