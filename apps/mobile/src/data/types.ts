import type { CardJson, LocalDay, PathState, StreakState, XpLogEntry } from '@app/core';

export type DailyGoalMinutes = 5 | 10 | 15 | 20 | 30 | 45 | 60;

export type ThemePref = 'system' | 'light' | 'dark';
export type ArabicScale = 1 | 1.15 | 1.3;

export type UserPrefs = {
  name?: string;
  addressGender: 'm' | 'f';
  /** Onboarding "starting from zero" -> Section 0 on the path. Fixed after onboarding. */
  includeSection0: boolean;
  dailyGoalMinutes: DailyGoalMinutes;
  /** Hebrew transliteration under Arabic; null = not chosen (use the screen's default). */
  translit: boolean | null;
  /** Last typing input mode for type_ar / listen_type (remembered across exercises). */
  typingInputMode: 'ar' | 'translit';
  /** Automatic speech check (default on; off = record & compare only). */
  speechCheck: boolean;
  audioOn: boolean;
  micOn: boolean;
  onboarded: boolean;
  theme: ThemePref;
  arabicScale: ArabicScale;
  reminderEnabled: boolean;
  /** 'HH:MM' local time of the daily reminder. */
  reminderTime: string;
  /** App version whose "What's new" the learner has seen (unset = brand new install). */
  lastSeenVersion?: string;
};

export const defaultPrefs: UserPrefs = {
  addressGender: 'm',
  includeSection0: true,
  dailyGoalMinutes: 10,
  translit: null,
  typingInputMode: 'ar',
  speechCheck: true,
  audioOn: true,
  micOn: true,
  onboarded: false,
  theme: 'system',
  arabicScale: 1,
  reminderEnabled: false,
  reminderTime: '20:00',
};

export const defaultPath: StoredPath = { nextIndex: 0, includeSection0: true };

export type StoredPath = PathState & { includeSection0: boolean };

export type LessonProgress = { lessonId: string; bestAccuracy: number; completedAt: string };

/** Persistence for all user data. All methods are async so native (SQLite) and web (localStorage) share one shape. */
export interface ProgressRepo {
  loadPrefs(): Promise<UserPrefs>;
  savePrefs(prefs: UserPrefs): Promise<void>;

  getPath(): Promise<StoredPath>;
  setPath(path: StoredPath): Promise<void>;

  /** Append-only. */
  appendXp(entry: XpLogEntry): Promise<void>;
  xpOnDay(day: LocalDay): Promise<number>;
  /** XP per local day for every day >= `sinceDay` (days without XP are absent). */
  xpByDay(sinceDay: LocalDay): Promise<Record<LocalDay, number>>;
  /** Sum of the whole xp_log. */
  totalXp(): Promise<number>;

  getStreak(): Promise<StreakState>;
  setStreak(streak: StreakState): Promise<void>;

  /** Cards by item id: all of them, or only those of `ids` (items without a card are absent). */
  getCards(ids?: readonly string[]): Promise<Record<string, CardJson>>;
  /** Number of items with a card (without loading them). */
  countCards(): Promise<number>;
  upsertCards(cards: { itemId: string; card: CardJson }[]): Promise<void>;
  /** Number of items whose card is due at `now`. */
  countDue(now: Date): Promise<number>;

  /** Keeps the max bestAccuracy and the first completedAt. */
  recordLessonCompletion(input: { lessonId: string; accuracy: number; now: Date }): Promise<void>;
  getLessonProgress(): Promise<LessonProgress[]>;

  resetAll(): Promise<void>;
}
