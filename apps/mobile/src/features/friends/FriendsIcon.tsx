import { Ban, CloudOff, Copy, Ellipsis, Search, Settings, Share2, UserCheck, UserPlus, Users, type LucideIcon } from 'lucide-react-native';

import { useTheme, type Theme } from '@/ui';

/**
 * The Lucide icons the friends screens need that `ui/Icon` does not have yet (docs/screens/friends.md header). Same
 * stroke and theme colour handling as `Icon` and `AccountIcon`; they can move into `ICONS` there when that file is
 * next touched.
 */
const ICONS = {
  friends: Users,
  userPlus: UserPlus,
  userCheck: UserCheck,
  cloudOff: CloudOff,
  more: Ellipsis,
  ban: Ban,
  search: Search,
  share: Share2,
  copy: Copy,
  settings: Settings,
} satisfies Record<string, LucideIcon>;

export type FriendsIconName = keyof typeof ICONS;

export function FriendsIcon({
  name,
  size = 24,
  color = 'text',
  strokeWidth = 2.25,
}: {
  name: FriendsIconName;
  size?: number;
  color?: keyof Theme['colors'] | (string & {});
  strokeWidth?: number;
}) {
  const { theme } = useTheme();
  const c = (theme.colors as Record<string, string>)[color] ?? color;
  const Cmp = ICONS[name];
  return <Cmp size={size} color={c} strokeWidth={strokeWidth} />;
}
