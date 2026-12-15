import { Pressable, Text, View } from 'react-native';

import { useAppStore } from '@/data';
import { mkFont, mkLine, mkRadius,  fonts, mk, useTheme } from '@/ui';
import { rowFromRight, textAlignStart } from '@/features/lesson/components/layout';

import { PersonAvatar } from '../account/PersonAvatar';
import { personInitialSource, personName } from './display';
import { nudgeText, otherSenders } from './nudgeCopy';
import { useFriendsStore } from './runtime';

/** The mockup's orange, mixed 12 % into the page (`.fnudge`: color-mix(#E2672A 12%, bg)). */
const TINT = { light: '#FCEDE5', dark: '#2A1E1A' } as const;

/**
 * The mockup's `.fnudge` at the top of the Friends tab: who sent the learner a nudge and what they said, and "תודה", which
 * marks the nudges seen (the same as dismissing the card on Today). Nothing while there is no nudge or nudges are off.
 * testIDs `friends-nudge`, `friends-nudge-thanks`.
 */
export function IncomingNudge() {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const incoming = useFriendsStore((s) => s.incoming);
  const enabled = useAppStore((s) => s.nudgePrefs.nudgesEnabled);
  const gender = useAppStore((s) => s.prefs.addressGender);
  const newest = incoming[0];
  if (!enabled || !newest) return null;
  const name = personName(newest.from);
  const others = otherSenders(incoming);
  const message = nudgeText(newest.template, newest.text, gender);
  const head = others > 0 ? `${name} ועוד ${others} שלחו לך עידוד` : `${name} שלח/ה לך עידוד`;
  return (
    <View
      testID="friends-nudge"
      style={{ flexDirection: rowFromRight, alignItems: 'center', gap: mk(10), borderRadius: mkRadius(18), paddingVertical: mk(10), paddingHorizontal: mk(12), backgroundColor: TINT[colorScheme] }}
    >
      <PersonAvatar name={personInitialSource(newest.from)} userId={newest.from.id} size="md" photoUrl={newest.from.avatarUrl} showPhoto />
      <View style={{ flex: 1, minWidth: 0 }} accessible accessibilityLabel={`${head}. ${message}`}>
        <Text style={{ fontFamily: fonts.fontUi[700], fontSize: mkFont(13), lineHeight: mkLine(18), color: c.text, textAlign: textAlignStart }}>{[head]}</Text>
        <Text numberOfLines={2} style={{ fontFamily: fonts.fontUi[400], fontSize: mkFont(12), lineHeight: mkLine(17), color: c.textSecondary, textAlign: textAlignStart }}>
          {[`"${message}"`]}
        </Text>
      </View>
      <Pressable
        testID="friends-nudge-thanks"
        accessibilityRole="button"
        onPress={() => void useFriendsStore.getState().dismissNudges()}
        hitSlop={8}
        style={({ pressed }) => ({ borderRadius: mkRadius(14), paddingVertical: mk(5), paddingHorizontal: mk(12), backgroundColor: c.text, transform: [{ scale: pressed ? 0.96 : 1 }] })}
      >
        <Text style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(12), lineHeight: mkLine(16), color: c.bg }}>תודה</Text>
      </Pressable>
    </View>
  );
}
