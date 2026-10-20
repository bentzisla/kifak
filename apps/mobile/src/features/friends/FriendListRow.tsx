import type { FriendRow } from '@app/sync-protocol';
import { Pressable, View } from 'react-native';

import { AppText, Icon, useTheme } from '@/ui';

import { ltr } from '../account/format';
import { PersonAvatar } from '../account/PersonAvatar';
import { copy, lastActiveLabel, strengthenedLabel, unitLabel } from './copy';
import { friendLevel, friendStreakNow, friendWeek, hasPersonName, lastActiveKind, personInitialSource, personName, unitInfoOf } from './display';
import type { CourseView } from './hooks';
import { NudgeButton } from './NudgeButton';
import type { NudgeState } from './nudgeRules';
import { Chip } from './parts';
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
  const { theme } = useTheme();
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

  const card = (
    <Pressable testID={`friend-row-${row.id}`} accessibilityRole="button" accessibilityLabel={label} onPress={onPress}>
      <View style={{ minHeight: 112, flexDirection: 'row', alignItems: 'flex-start', gap: theme.space.s4, paddingHorizontal: theme.space.s5, paddingVertical: theme.space.s4 }}>
        <PersonAvatar name={personInitialSource(row)} userId={row.id} size="md" photoUrl={row.avatarUrl} showPhoto />
        <View style={{ flex: 1, gap: theme.space.s2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s3 }}>
            <AppText variant="heBodyStrong" numberOfLines={1} style={{ flex: 1 }}>
              {name}
            </AppText>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s2 }} testID={`friend-streak-${row.id}`}>
              <Icon name="flame" size={18} color={streak > 0 ? 'streak' : 'textTertiary'} />
              <AppText variant="heBodyStrong" color={streak > 0 ? 'streakText' : 'textTertiary'} style={{ fontVariant: ['tabular-nums'] }}>
                {String(streak)}
              </AppText>
            </View>
          </View>
          {row.handle && hasPersonName(row) ? (
            <AppText variant="heCaption" color="textTertiary">
              {ltr(`@${row.handle}`)}
            </AppText>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: theme.space.s4, rowGap: theme.space.s2 }}>
            <WeekDots week={week} decorative testID={`friend-week-${row.id}`} />
            <AppText variant="heSmall" color={week.strengthened === 0 ? 'textTertiary' : 'textSecondary'} style={{ flexShrink: 1 }}>
              {strengthened}
            </AppText>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: theme.space.s3, rowGap: theme.space.s2 }}>
            {unit ? (
              <AppText variant="heCaption" color="textSecondary">
                {unit}
              </AppText>
            ) : null}
            <Chip label={ltr(level)} testID={`friend-level-${row.id}`} />
            <AppText variant="heCaption" color="textTertiary" testID={`friend-last-${row.id}`}>
              {idle ? copy.row.noActivity : last}
            </AppText>
          </View>
        </View>
      </View>
    </Pressable>
  );

  if (!nudge || (nudge.state !== 'can' && nudge.state !== 'sent')) return card;
  // The button is a sibling of the row's own button (never nested in it), at the start edge under the card.
  return (
    <View style={{ gap: theme.space.s1, paddingBottom: theme.space.s3 }}>
      {card}
      <View style={{ paddingHorizontal: theme.space.s5 }}>
        <NudgeButton userId={row.id} state={nudge.state} name={name} onPress={nudge.onPress} />
      </View>
    </View>
  );
}
