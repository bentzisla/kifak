import type { CardJson, LocalDay, PathState, StepId, StreakState, SyncEvent, XpLogEntry } from '@app/core';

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

/** First completion time (ISO UTC) and best accuracy (0..1) of one path step. */
export type CompletedStep = { completedAt: string; bestAccuracy: number };

export type ListEventsOptions = {
  /** Only events the server has not acknowledged (`markSynced`). */
  unsyncedOnly?: boolean;
  /** At most this many, oldest first. */
  limit?: number;
  /** Only these event types (`'session'`, `'baseline'`, `'prefs'`). */
  types?: readonly string[];
};

/** Sync bookkeeping of this device. `deviceId` is created once and never changes (not even on reset). */
export type SyncState = { deviceId: string; cursor: string | null; lastSyncAt: string | null };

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

  /**
   * Runs `fn` as ONE atomic unit: every repo write made inside it is committed together, or none is when `fn`
   * throws or rejects. Transactions never overlap (a second call waits for the first), so do not call
   * `transaction` from inside `fn`. Returns what `fn` returns.
   */
  transaction<T>(fn: () => Promise<T> | T): Promise<T>;

  /** Appends an immutable event, unsynced. An event with an id that is already stored is ignored (set union by id). */
  appendEvent(event: SyncEvent): Promise<void>;
  /** Stored events ordered by (createdAt, id), the order the server and every device replay them in. */
  listEvents(opts?: ListEventsOptions): Promise<SyncEvent[]>;
  /** Marks events as acknowledged by the server. Unknown ids are ignored. */
  markSynced(ids: readonly string[]): Promise<void>;
  countEvents(): Promise<number>;

  /** The path as a set of completed steps (`stepIdOf`), with first completion time and best accuracy. */
  getCompletedSteps(): Promise<Map<StepId, CompletedStep>>;
  /** Keeps the earliest `completedAt` and the highest accuracy, so completing a step again changes nothing. */
  upsertCompletedStep(stepId: StepId, completedAt: string, accuracy: number): Promise<void>;

  /** Creates the device id on first use. */
  getSyncState(): Promise<SyncState>;
  setSyncState(partial: Partial<Pick<SyncState, 'cursor' | 'lastSyncAt'>>): Promise<void>;

  /** Deletes all progress, events and prefs. Only `SyncState.deviceId` survives. */
  resetAll(): Promise<void>;
}
