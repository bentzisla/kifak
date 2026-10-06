import type { RequestRow } from '@app/sync-protocol';
import { View } from 'react-native';

import { AppText, Button, Card, useTheme } from '@/ui';
import { Divider } from '@/features/profile/parts';

import { ltr } from '../account/format';
import { PersonAvatar } from '../account/PersonAvatar';
import { copy } from './copy';
import { hasPersonName, personInitialSource, personName } from './display';

/**
 * Incoming follow requests (docs/screens/friends.md §3.1; only a private account has them). Approve and decline act
 * in place, with no navigation and no message to the other person. Both are disabled while there is no network.
 */
export function RequestsCard({
  requests,
  disabled,
  onApprove,
  onDecline,
}: {
  requests: readonly RequestRow[];
  disabled: boolean;
  onApprove: (row: RequestRow) => void;
  onDecline: (row: RequestRow) => void;
}) {
  const { theme } = useTheme();
  return (
    <Card variant="soft" style={{ gap: theme.space.s4 }} testID="friends-requests">
      <AppText variant="heH3" accessibilityRole="header">
        {copy.requests.title(requests.length)}
      </AppText>
      {requests.map((row, i) => (
        <View key={row.id} style={{ gap: theme.space.s4 }} testID={`request-${row.id}`}>
          {i > 0 ? <Divider /> : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s4 }}>
            <PersonAvatar name={personInitialSource(row)} userId={row.id} size="sm" />
            <View style={{ flex: 1 }}>
              <AppText variant="heBodyStrong" numberOfLines={1}>
                {personName(row)}
              </AppText>
              {row.handle && hasPersonName(row) ? (
                <AppText variant="heCaption" color="textTertiary">
                  {ltr(`@${row.handle}`)}
                </AppText>
              ) : null}
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: theme.space.s4 }}>
            <View style={{ flex: 1 }}>
              <Button
                testID={`request-approve-${row.id}`}
                title={copy.requests.approve}
                size="sm"
                fullWidth
                disabled={disabled}
                accessibilityLabel={copy.requests.approveA11y(personName(row))}
                onPress={() => onApprove(row)}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                testID={`request-decline-${row.id}`}
                title={copy.requests.decline}
                variant="secondary"
                size="sm"
                fullWidth
                disabled={disabled}
                accessibilityLabel={copy.requests.declineA11y(personName(row))}
                onPress={() => onDecline(row)}
              />
            </View>
          </View>
        </View>
      ))}
      {disabled ? (
        <AppText variant="heSmall" color="textSecondary">
          {copy.offlineActions}
        </AppText>
      ) : null}
    </Card>
  );
}
