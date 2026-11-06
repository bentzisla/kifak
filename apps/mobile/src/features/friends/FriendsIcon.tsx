// One module per icon (audit PERF-03): the package's index pulls in all of its ~1,900 icons.
import Ban from 'lucide-react-native/icons/ban';
import CloudOff from 'lucide-react-native/icons/cloud-off';
import Copy from 'lucide-react-native/icons/copy';
import Ellipsis from 'lucide-react-native/icons/ellipsis';
import Search from 'lucide-react-native/icons/search';
import Settings from 'lucide-react-native/icons/settings';
import Link from 'lucide-react-native/icons/link';
import Share2 from 'lucide-react-native/icons/share-2';
import UserCheck from 'lucide-react-native/icons/user-check';
import UserPlus from 'lucide-react-native/icons/user-plus';
import Users from 'lucide-react-native/icons/users';
import type { LucideIcon } from 'lucide-react-native';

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
  link: Link,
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
