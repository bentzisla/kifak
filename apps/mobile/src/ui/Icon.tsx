// One module per icon (audit PERF-03): the package's index pulls in all of its ~1,900 icons.
import BookOpen from 'lucide-react-native/icons/book-open';
import BookText from 'lucide-react-native/icons/book-text';
import Check from 'lucide-react-native/icons/check';
import ChevronDown from 'lucide-react-native/icons/chevron-down';
import ChevronLeft from 'lucide-react-native/icons/chevron-left';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import CircleCheck from 'lucide-react-native/icons/circle-check';
import Clock from 'lucide-react-native/icons/clock';
import CloudOff from 'lucide-react-native/icons/cloud-off';
import Download from 'lucide-react-native/icons/download';
import ArrowUpDown from 'lucide-react-native/icons/arrow-up-down';
import EqualApproximately from 'lucide-react-native/icons/equal-approximately';
import EyeOff from 'lucide-react-native/icons/eye-off';
import Flag from 'lucide-react-native/icons/flag';
import Flame from 'lucide-react-native/icons/flame';
import Hand from 'lucide-react-native/icons/hand';
import Info from 'lucide-react-native/icons/info';
import Lightbulb from 'lucide-react-native/icons/lightbulb';
import Lock from 'lucide-react-native/icons/lock';
import MapPin from 'lucide-react-native/icons/map-pin';
import MessageCircle from 'lucide-react-native/icons/message-circle';
import Mic from 'lucide-react-native/icons/mic';
import Play from 'lucide-react-native/icons/play';
import Plus from 'lucide-react-native/icons/plus';
import Rabbit from 'lucide-react-native/icons/rabbit';
import Repeat from 'lucide-react-native/icons/repeat';
import Route from 'lucide-react-native/icons/route';
import Search from 'lucide-react-native/icons/search';
import Settings from 'lucide-react-native/icons/settings';
import Snail from 'lucide-react-native/icons/snail';
import Sparkles from 'lucide-react-native/icons/sparkles';
import Star from 'lucide-react-native/icons/star';
import Sun from 'lucide-react-native/icons/sun';
import Target from 'lucide-react-native/icons/target';
import Trophy from 'lucide-react-native/icons/trophy';
import Trash from 'lucide-react-native/icons/trash';
import User from 'lucide-react-native/icons/user';
import Volume2 from 'lucide-react-native/icons/volume-2';
import VolumeX from 'lucide-react-native/icons/volume-x';
import X from 'lucide-react-native/icons/x';
import type { LucideIcon } from 'lucide-react-native';

import { useTheme } from './theme';
import type { Theme } from './tokens';

/**
 * The app's one icon set (Lucide line icons, consistent 2px stroke). Use this instead of emoji so icons
 * match the type, scale and theme colours. Add names here as screens need them.
 */
const ICONS = {
  book: BookOpen,
  bookText: BookText,
  check: Check,
  chevron: ChevronLeft,
  // "Back" in a right-to-left screen points right.
  back: ChevronRight,
  chevronDown: ChevronDown,
  checkCircle: CircleCheck,
  clock: Clock,
  cloudOff: CloudOff,
  download: Download,
  eyeOff: EyeOff,
  swap: ArrowUpDown,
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
  plus: Plus,
  fast: Rabbit,
  slow: Snail,
  sparkles: Sparkles,
  star: Star,
  target: Target,
  sun: Sun,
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
  fill,
}: {
  name: IconName;
  size?: number;
  /** A theme colour token, or any CSS colour. */
  color?: keyof Theme['colors'] | (string & {});
  strokeWidth?: number;
  /** A solid shape (the mockup's filled play triangle); any CSS colour. */
  fill?: string;
}) {
  const { theme } = useTheme();
  const c = (theme.colors as Record<string, string>)[color] ?? color;
  const Cmp = ICONS[name];
  return <Cmp size={size} color={c} strokeWidth={strokeWidth} {...(fill ? { fill } : null)} />;
}
