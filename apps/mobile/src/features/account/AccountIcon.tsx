import { Cloud, Smartphone, Trash, Users, type LucideIcon } from 'lucide-react-native';

import { useTheme, type Theme } from '@/ui';

/**
 * The Lucide icons the account screens need that `ui/Icon` does not have yet (docs/screens/account.md header).
 * Same stroke and theme colour handling as `Icon`; they can move into `ICONS` there when that file is next touched.
 */
const ICONS = {
  cloud: Cloud,
  phone: Smartphone,
  friends: Users,
  trash: Trash,
} satisfies Record<string, LucideIcon>;

export type AccountIconName = keyof typeof ICONS;

export function AccountIcon({
  name,
  size = 24,
  color = 'text',
  strokeWidth = 2.25,
}: {
  name: AccountIconName;
  size?: number;
  color?: keyof Theme['colors'] | (string & {});
  strokeWidth?: number;
}) {
  const { theme } = useTheme();
  const c = (theme.colors as Record<string, string>)[color] ?? color;
  const Cmp = ICONS[name];
  return <Cmp size={size} color={c} strokeWidth={strokeWidth} />;
}
