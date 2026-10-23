import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Clock,
  CloudOff,
  Download,
  EqualApproximately,
  Flag,
  Flame,
  Hand,
  Info,
  Lightbulb,
  Lock,
  MapPin,
  MessageCircle,
  Mic,
  Play,
  Rabbit,
  Repeat,
  Route,
  Search,
  Settings,
  Snail,
  Sparkles,
  Star,
  Target,
  Trophy,
  Trash,
  User,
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
  // "Back" in a right-to-left screen points right.
  back: ChevronRight,
  chevronDown: ChevronDown,
  checkCircle: CircleCheck,
  clock: Clock,
  cloudOff: CloudOff,
  download: Download,
  almost: EqualApproximately,
  flag: Flag,
  pin: MapPin,
  repeat: Repeat,
  route: Route,
  search: Search,
  settings: Settings,
  user: User,
  close: X,
  flame: Flame,
  hand: Hand,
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
  trash: Trash,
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
