import { View } from 'react-native';

import { useAppStore } from '@/data';
import { AppText, Button, Card, Icon, useTheme } from '@/ui';

import { PersonAvatar } from '../account/PersonAvatar';
import { personInitialSource, personName } from './display';
import { nudgeCopy, nudgeText, otherSenders } from './nudgeCopy';
import { IconButton } from './parts';
import { useFriendsStore } from './runtime';

/**
 * The nudge card at the top of the Learn screen (ADR 0010 §2): who nudged the learner and what they said, with the same
 * action as Continue. One card, once: dismissing it, going to learn, or finishing a session marks the nudges seen. With
 * several senders it names the newest and counts the others. Shows nothing for guests (the list is only ever filled for a
 * signed-in learner) and while nudges are switched off.
 */
export function NudgeCard({ onGo }: { onGo: () => void }) {
  const { theme } = useTheme();
  const incoming = useFriendsStore((s) => s.incoming);
  const enabled = useAppStore((s) => s.nudgePrefs.nudgesEnabled);
  const gender = useAppStore((s) => s.prefs.addressGender);
  const newest = incoming[0];
  if (!enabled || !newest) return null;

  const name = personName(newest.from);
  const message = nudgeText(newest.template, newest.text, gender);
  const others = otherSenders(incoming);
  const headline = others > 0 ? nudgeCopy.cardMany(name, others) : nudgeCopy.cardText(name, message);
  // Another person's words: an array child is shown as it is, never read as the app's {ar:..} / {b:..} markup.
  const plain = (text: string) => [text];

  const dismiss = () => void useFriendsStore.getState().dismissNudges();
  const go = () => {
    dismiss();
    onGo();
  };

  return (
    <Card variant="soft" testID="nudge-card" style={{ gap: theme.space.s4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s4 }}>
        <PersonAvatar name={personInitialSource(newest.from)} userId={newest.from.id} size="md" photoUrl={newest.from.avatarUrl} showPhoto />
        <View style={{ flex: 1, gap: theme.space.s1 }} accessible accessibilityLabel={others > 0 ? `${headline}. ${message}` : headline}>
          <AppText variant="heBody">{plain(headline)}</AppText>
          {others > 0 ? (
            <AppText variant="heSmall" color="textSecondary">
              {plain(nudgeCopy.cardText(name, message))}
            </AppText>
          ) : null}
        </View>
        <IconButton testID="nudge-dismiss" label={nudgeCopy.dismiss} onPress={dismiss}>
          <Icon name="close" size={22} color="textSecondary" />
        </IconButton>
      </View>
      <Button testID="nudge-go" title={nudgeCopy.go} fullWidth onPress={go} />
    </Card>
  );
}
