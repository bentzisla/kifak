import type { CardJson, ChallengeMode, LocalDay, PathState, SessionEvent, StepId, StreakState, SyncEvent, XpLogEntry } from '@app/core';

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
  /** Last typing input mode for type_ar / listen_type (remembered across exercises); with `translit: true` fields start in 'translit'. */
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
  /**
   * Challenge engine (ADR 0008 §4): 'adaptive' (default) raises the difficulty of a skill the learner finds easy;
   * 'gentle' never goes above level 0. Switching to gentle keeps the stored accuracy windows.
   */
  challenge: ChallengeMode;
};

export const defaultPrefs: UserPrefs = {
  addressGender: 'm',
  includeSection0: false,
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
  challenge: 'adaptive',
};

export const defaultPath: StoredPath = { nextIndex: 0, includeSection0: false };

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

/** A session event found by `ProgressRepo.lastSessionFor`: when it finished and how accurate it was (0..1). */
export type SessionLookup = { createdAt: string; accuracy: number };

/** Narrows `ProgressRepo.lastSessionFor`; every bound is optional and they combine. */
export type SessionLookupOptions = {
  /** Only events created strictly AFTER this instant. */
  since?: Date;
  /** Only events created at or before this instant. */
  until?: Date;
  /** Only events with accuracy >= this (a 1e-9 slack, so exact thresholds like 0.95 never flip on rounding). */
  minAccuracy?: number;
  /** Only sessions of this kind (a section refresh is a `review` that carries the step id of the step ending its section). */
  kind?: SessionEvent['sessionKind'];
};

/**
 * Sync bookkeeping of one local store. `deviceId` is created with the store and belongs to ITS event log: it is new
 * whenever the log is cleared (`resetAll`), and no two stores share one (the server tells a device's own events from
 * other devices' by it, and leaves the own ones out of a pull).
 */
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
   * Merges a lesson's best into the stored one: the earliest `completedAt` and the highest `bestAccuracy` win, so applying
   * the same values twice, or two devices' values in any order, ends the same (what the sync cache rebuild needs).
   * `completedAt` is stored in the canonical format and must be a timestamp (throws RangeError otherwise); accuracy is clamped to 0..1.
   */
  upsertLessonProgress(progress: LessonProgress): Promise<void>;

  /**
   * Runs `fn` as ONE atomic unit: every repo write made inside it is committed together, or none is when `fn`
   * throws or rejects. Transactions never overlap (a second call waits for the first), so do not call
   * `transaction` from inside `fn`. Returns what `fn` returns.
   */
  transaction<T>(fn: () => Promise<T> | T): Promise<T>;

  /** Appends an immutable event, unsynced. An event with an id that is already stored is ignored (set union by id). */
  appendEvent(event: SyncEvent): Promise<void>;
  /**
   * Appends many events, unsynced, as ONE read and ONE write (web) or one prepared statement in one transaction (SQLite),
   * instead of a read-modify-write per event. An id that is stored already (or repeats inside `events`) is ignored.
   * Returns how many events were new.
   */
  appendEvents(events: readonly SyncEvent[]): Promise<number>;
  /** Stored events ordered by (createdAt, id), the order the server and every device replay them in. */
  listEvents(opts?: ListEventsOptions): Promise<SyncEvent[]>;
  /** Marks events as acknowledged by the server. Unknown ids are ignored. */
  markSynced(ids: readonly string[]): Promise<void>;
  /**
   * Makes every stored event unsynced again and forgets the cursor and the time of the last sync: this store is about to
   * be sent to an account that has none of it (progress kept after the account was deleted).
   */
  markAllUnsynced(): Promise<void>;
  countEvents(): Promise<number>;

  /** The path as a set of completed steps (`stepIdOf`), with first completion time and best accuracy. */
  getCompletedSteps(): Promise<Map<StepId, CompletedStep>>;
  /** Keeps the earliest `completedAt` and the highest accuracy, so completing a step again changes nothing. */
  upsertCompletedStep(stepId: StepId, completedAt: string, accuracy: number): Promise<void>;

  /**
   * The most recent `session` event of the path step `stepId` (`stepIdOf`), or undefined when there is none. With
   * `opts` it is the most recent one that also satisfies every bound, so "was this step played in the last 24 h with
   * >= 95%?" is one call. Events are ordered like `listEvents`: (createdAt, id), latest wins.
   */
  lastSessionFor(stepId: StepId, opts?: SessionLookupOptions): Promise<SessionLookup | undefined>;

  /**
   * Device-local key/value store for small JSON blobs that belong to the learner but are not part of the event log
   * (the challenge state and the latency history, see `./deviceState`). Writes made inside `transaction` commit and
   * roll back with it. `resetAll` clears every key.
   */
  getKv(key: string): Promise<string | null>;
  setKv(key: string, value: string): Promise<void>;

  /** Creates the device id on first use. */
  getSyncState(): Promise<SyncState>;
  /**
   * A new device id, and no cursor and no last sync time; the events and which of them are synced stay. For a log that
   * may exist elsewhere under the old id (a copy restored from a backup onto another phone): the server leaves a
   * device's own events out of its pulls, so two copies of one log must not share an id.
   */
  renewDeviceId(): Promise<void>;
  setSyncState(partial: Partial<Pick<SyncState, 'cursor' | 'lastSyncAt'>>): Promise<void>;

  /** Deletes all progress, events, prefs and key/value rows, and starts the sync state over with a new `deviceId` and no cursor. */
  resetAll(): Promise<void>;
}
