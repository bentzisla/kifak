import {
  BookOpen,
  Check,
  ChevronLeft,
  Flame,
  Info,
  Lightbulb,
  Lock,
  MessageCircle,
  Mic,
  Play,
  Rabbit,
  Snail,
  Sparkles,
  Star,
  Target,
  Trophy,
  Volume2,
  VolumeX,
  X,
  type LucideIcon,
} from 'lucide-react-native';

import { useTheme } from './theme';
import type { Theme } from './tokens';

/**
 * The app's one icon set (Lucide line icons, consistent 2px stroke). Use this instead of emoji so icons
 * match the type, scale and theme colours. Add names here as screens need them.
 */
const ICONS = {
  book: BookOpen,
  check: Check,
  chevron: ChevronLeft,
  close: X,
  flame: Flame,
  info: Info,
  lightbulb: Lightbulb,
  lock: Lock,
  chat: MessageCircle,
  mic: Mic,
  play: Play,
  fast: Rabbit,
  slow: Snail,
  sparkles: Sparkles,
  star: Star,
  target: Target,
  trophy: Trophy,
  speaker: Volume2,
  muted: VolumeX,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

export function Icon({
  name,
  size = 24,
  color = 'text',
  strokeWidth = 2.25,
}: {
  name: IconName;
  size?: number;
  /** A theme colour token, or any CSS colour. */
  color?: keyof Theme['colors'] | (string & {});
  strokeWidth?: number;
}) {
  const { theme } = useTheme();
  const c = (theme.colors as Record<string, string>)[color] ?? color;
  const Cmp = ICONS[name];
  return <Cmp size={size} color={c} strokeWidth={strokeWidth} />;
}
