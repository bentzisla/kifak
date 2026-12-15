import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { Divider } from '@/features/profile/parts';
import { startEdge } from '@/features/lesson/components/layout';
import { mkFont, mkLine,  AppText, Button, Card, Icon, fonts, mk, useTheme, type IconName } from '@/ui';

import { AccountIcon, type AccountIconName } from './AccountIcon';
import { copy } from './copy';

/** The "back" row of the account screens: no built-in header, like WordsScreen. */
export function BackRow({ onPress, testID, title }: { onPress: () => void; testID?: string; title?: string }) {
  const { theme } = useTheme();
  if (title) {
    // The mockup's sub-screen header: the name centred in heavy type, the back mark at the right edge pointing right (I56).
    return (
      <View style={{ height: mk(44), justifyContent: 'center', alignItems: 'center' }}>
        <AppText accessibilityRole="header" style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(14), lineHeight: mkLine(20) }}>
          {title}
        </AppText>
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={copy.back}
          testID={testID}
          hitSlop={10}
          style={{ position: 'absolute', [startEdge]: 0, top: 0, bottom: 0, justifyContent: 'center', minWidth: 44 }}
        >
          <Icon name="back" size={22} color="textSecondary" />
        </Pressable>
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={copy.back}
      testID={testID}
      style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s2, minHeight: 48 }}
    >
      <View style={{ transform: [{ rotate: '-90deg' }] }}>
        <Icon name="chevronDown" size={22} color="primary" />
      </View>
      <AppText variant="heBodyStrong" color="primary">
        {copy.back}
      </AppText>
    </Pressable>
  );
}

function Benefit({ icon, title, body }: { icon: AccountIconName; title: string; body: string }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: theme.space.s4, alignItems: 'flex-start' }} accessible accessibilityLabel={`${title}. ${body}`}>
      <View style={{ paddingTop: 2 }}>
        <AccountIcon name={icon} size={24} color="primary" />
      </View>
      <View style={{ flex: 1 }}>
        <AppText variant="heBodyStrong">{title}</AppText>
        <AppText variant="heSmall" color="textSecondary">
          {body}
        </AppText>
      </View>
    </View>
  );
}

/** The three benefits of an account: backup, several devices, friends (one accessibility group). */
export function Benefits() {
  const { theme } = useTheme();
  return (
    <Card variant="flat" style={{ gap: theme.space.s4 }} accessibilityLabel={copy.benefit.group} testID="account-benefits">
      <Benefit icon="cloud" title={copy.benefit.backupTitle} body={copy.benefit.backupBody} />
      <Divider />
      <Benefit icon="phone" title={copy.benefit.devicesTitle} body={copy.benefit.devicesBody} />
      <Divider />
      <Benefit icon="friends" title={copy.benefit.friendsTitle} body={copy.benefit.friendsBody} />
    </Card>
  );
}

/** A soft card with an info icon: errors and notes. A live region, so a screen reader announces it when it appears. */
export function InfoCard({
  title,
  body,
  icon = 'info',
  actionTitle,
  onAction,
  testID,
  children,
}: {
  title?: string;
  body: string;
  icon?: IconName;
  actionTitle?: string;
  onAction?: () => void;
  testID?: string;
  children?: ReactNode;
}) {
  const { theme } = useTheme();
  return (
    <Card variant="soft" accessibilityLiveRegion="polite" testID={testID} style={{ gap: theme.space.s3 }}>
      <View style={{ flexDirection: 'row', gap: theme.space.s3, alignItems: 'flex-start' }}>
        <View style={{ paddingTop: 3 }}>
          <Icon name={icon} size={20} color="textSecondary" />
        </View>
        <View style={{ flex: 1 }}>
          {title ? <AppText variant="heBodyStrong">{title}</AppText> : null}
          <AppText variant="heBody">{body}</AppText>
        </View>
      </View>
      {children}
      {actionTitle && onAction ? <Button title={actionTitle} size="sm" variant="secondary" onPress={onAction} /> : null}
    </Card>
  );
}
