/*
 * Device-local learner state that is not part of the event log (ADR 0008 §4-§5): the challenge controller's state and
 * the answer-time history behind the personal medians. Both live in the repo's key/value store (`getKv` / `setKv`) as
 * JSON, and are written by `writeSession` inside the same transaction as the session itself.
 *
 * What is stored is read back defensively: a missing, truncated or hand-edited value never throws, it falls back to
 * the empty state (or drops the bad entries), so a corrupt row cannot stop the app from starting.
 */
import {
  addSpokenAnswers,
  CHALLENGE_WINDOW_SIZE,
  LINE_CEFR_LEVELS,
  LINE_LEVELS,
  MAX_CHALLENGE_LEVEL,
  SKILLS,
  emptyChallengeState,
  type ChallengeLevel,
  type ChallengeSample,
  type ChallengeState,
  type LatencySample,
  type LineCefrLevel,
  type LineLevel,
  type LocalDay,
} from '@app/core';

import type { ProgressRepo } from './types';

/** `kv` keys. */
export const CHALLENGE_STATE_KEY = 'challenge_state';
export const LATENCY_HISTORY_KEY = 'latency_history';
export const EGG_DISCOVERIES_KEY = 'egg_discoveries';
export const NUDGE_PREFS_KEY = 'nudge_prefs';
export const SPOKEN_BY_DAY_KEY = 'spoken_by_day';
export const HINT_COST_SEEN_KEY = 'hint_cost_seen';
/** The story's "tap a word" bubble was dismissed by a tap on a word (it shows until then). Device-only. */
export const STORY_TAP_SEEN_KEY = 'story_tap_seen';
export const AUDIO_SPEED_KEY = 'audio_speed';
export const EXTRAS_IN_PATH_KEY = 'extras_in_path';
export const LEVEL_ENDS_SEEN_KEY = 'level_ends_seen';

/** The history keeps this many of the most recent samples (`medianLatenciesByKind` only looks at the last 50 per kind). */
export const LATENCY_HISTORY_MAX = 300;

function parseJson(raw: string | null): unknown {
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function sanitizeSample(v: unknown): ChallengeSample | undefined {
  if (!isRecord(v) || typeof v.ok !== 'boolean') return undefined;
  const w = typeof v.w === 'number' && Number.isFinite(v.w) && v.w > 0 ? v.w : undefined;
  return w === undefined ? undefined : { ok: v.ok, w };
}

/** A stored `ChallengeState` (JSON text), or the empty state when it is missing or unusable; a skill that is broken starts empty. */
export function parseChallengeState(raw: string | null): ChallengeState {
  const parsed = parseJson(raw);
  const state = emptyChallengeState();
  if (!isRecord(parsed)) return state;
  for (const skill of SKILLS) {
    const entry = parsed[skill];
    if (!isRecord(entry)) continue;
    const level = entry.level;
    if (typeof level !== 'number' || !Number.isInteger(level) || level < 0 || level > MAX_CHALLENGE_LEVEL) continue;
    const window = Array.isArray(entry.window) ? entry.window.map(sanitizeSample).filter((s): s is ChallengeSample => s !== undefined) : [];
    state[skill] = { level: level as ChallengeLevel, window: window.slice(-CHALLENGE_WINDOW_SIZE) };
  }
  return state;
}

function sanitizeLatency(v: unknown): LatencySample | undefined {
  if (!isRecord(v) || typeof v.kind !== 'string' || typeof v.firstTryCorrect !== 'boolean') return undefined;
  if (typeof v.ms !== 'number' || !Number.isFinite(v.ms) || v.ms < 0) return undefined;
  return { kind: v.kind as LatencySample['kind'], ms: v.ms, firstTryCorrect: v.firstTryCorrect };
}

/** A stored latency history (JSON text), oldest first, at most `LATENCY_HISTORY_MAX` entries; bad entries are dropped. */
export function parseLatencyHistory(raw: string | null): LatencySample[] {
  const parsed = parseJson(raw);
  if (!Array.isArray(parsed)) return [];
  return parsed.map(sanitizeLatency).filter((s): s is LatencySample => s !== undefined).slice(-LATENCY_HISTORY_MAX);
}

export async function loadChallengeState(r: ProgressRepo): Promise<ChallengeState> {
  return parseChallengeState(await r.getKv(CHALLENGE_STATE_KEY));
}

export async function saveChallengeState(r: ProgressRepo, state: ChallengeState): Promise<void> {
  await r.setKv(CHALLENGE_STATE_KEY, JSON.stringify(state));
}

export async function loadLatencyHistory(r: ProgressRepo): Promise<LatencySample[]> {
  return parseLatencyHistory(await r.getKv(LATENCY_HISTORY_KEY));
}

/** Appends `added` (chronological) to the stored history, keeps the last `LATENCY_HISTORY_MAX`, and returns the new history. */
export async function appendLatencyHistory(r: ProgressRepo, added: readonly LatencySample[]): Promise<LatencySample[]> {
  const next = [...(await loadLatencyHistory(r)), ...added].slice(-LATENCY_HISTORY_MAX);
  await r.setKv(LATENCY_HISTORY_KEY, JSON.stringify(next));
  return next;
}

/** How many times the hidden proverb card was found on this device: a device-local count, never synced. Bad data reads as 0. */
export function parseEggDiscoveries(raw: string | null): number {
  const n = raw === null ? 0 : Number(raw);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

export async function loadEggDiscoveries(r: ProgressRepo): Promise<number> {
  return parseEggDiscoveries(await r.getKv(EGG_DISCOVERIES_KEY));
}

export async function saveEggDiscoveries(r: ProgressRepo, count: number): Promise<void> {
  await r.setKv(EGG_DISCOVERIES_KEY, String(count));
}

/**
 * Whether this device's learner has taken a hint after reading what it costs (ADR 0020 §2): from then on a hint opens at
 * once, without that note and its button (Ben's report 2026-10-25, u10.l8). Device-only, never synced; "1" when seen.
 */
export async function loadHintCostSeen(r: ProgressRepo): Promise<boolean> {
  return (await r.getKv(HINT_COST_SEEN_KEY)) === '1';
}

export async function saveHintCostSeen(r: ProgressRepo): Promise<void> {
  await r.setKv(HINT_COST_SEEN_KEY, '1');
}

export async function loadStoryTapSeen(r: ProgressRepo): Promise<boolean> {
  return (await r.getKv(STORY_TAP_SEEN_KEY)) === '1';
}

export async function saveStoryTapSeen(r: ProgressRepo): Promise<void> {
  await r.setKv(STORY_TAP_SEEN_KEY, '1');
}

/**
 * How fast the Arabic clips play (full scan #20, MTH-03): `normal`, `slow` for a new learner, `fast` to train the ear for
 * speech at real speed. Device-only, never synced; anything unknown reads as `normal`.
 */
export type AudioSpeed = 'slow' | 'normal' | 'fast';
export const AUDIO_SPEEDS: readonly AudioSpeed[] = ['slow', 'normal', 'fast'];

export function parseAudioSpeed(raw: string | null): AudioSpeed {
  return raw === 'slow' || raw === 'fast' ? raw : 'normal';
}

export async function loadAudioSpeed(r: ProgressRepo): Promise<AudioSpeed> {
  return parseAudioSpeed(await r.getKv(AUDIO_SPEED_KEY));
}

export async function saveAudioSpeed(r: ProgressRepo, speed: AudioSpeed): Promise<void> {
  await r.setKv(AUDIO_SPEED_KEY, speed);
}

/**
 * The two device-only switches of nudges (ADR 0010 §2), never synced: whether nudges from friends are received and shown
 * (on by default), and whether this device unlocked the free-text option (off by default; seven taps on the Friends settings
 * title). Stored as one JSON blob in the key/value store; anything unusable reads as the defaults.
 */
export type NudgePrefs = { nudgesEnabled: boolean; customNudgeUnlocked: boolean };
export const defaultNudgePrefs: NudgePrefs = { nudgesEnabled: true, customNudgeUnlocked: false };

export function parseNudgePrefs(raw: string | null): NudgePrefs {
  const parsed = parseJson(raw);
  if (!isRecord(parsed)) return { ...defaultNudgePrefs };
  return {
    nudgesEnabled: typeof parsed.nudgesEnabled === 'boolean' ? parsed.nudgesEnabled : defaultNudgePrefs.nudgesEnabled,
    customNudgeUnlocked: parsed.customNudgeUnlocked === true,
  };
}

export async function loadNudgePrefs(r: ProgressRepo): Promise<NudgePrefs> {
  return parseNudgePrefs(await r.getKv(NUDGE_PREFS_KEY));
}

export async function saveNudgePrefs(r: ProgressRepo, prefs: NudgePrefs): Promise<void> {
  await r.setKv(NUDGE_PREFS_KEY, JSON.stringify(prefs));
}

/**
 * Speaking answers said aloud per local day (ADR 0016 §2, "what you said aloud"): device-only, never synced, deleted with
 * "reset progress" like every `kv` row. Written by `writeSession` / `writeTestOut` from the summary's `spokenAnswers`;
 * entries that are not a day with a positive whole count are dropped.
 */
export function parseSpokenByDay(raw: string | null): Record<LocalDay, number> {
  const parsed = parseJson(raw);
  if (!isRecord(parsed)) return {};
  const out: Record<LocalDay, number> = {};
  for (const [day, n] of Object.entries(parsed)) if (/^\d{4}-\d{2}-\d{2}$/.test(day) && typeof n === 'number' && Number.isInteger(n) && n > 0) out[day] = n;
  return out;
}

export async function loadSpokenByDay(r: ProgressRepo): Promise<Record<LocalDay, number>> {
  return parseSpokenByDay(await r.getKv(SPOKEN_BY_DAY_KEY));
}

/** Adds `count` speaking answers to `day` (old days dropped, `addSpokenAnswers`); nothing is written for 0. */
export async function appendSpokenAnswers(r: ProgressRepo, day: LocalDay, count: number | undefined): Promise<void> {
  if (!count || count <= 0) return;
  await r.setKv(SPOKEN_BY_DAY_KEY, JSON.stringify(addSpokenAnswers(await loadSpokenByDay(r), day, count)));
}

/** A stored list of levels (JSON text): the `allowed` ones, each once, in line order; anything else reads as none. */
function parseLevels<L extends LineLevel>(raw: string | null, allowed: readonly L[]): L[] {
  const parsed = parseJson(raw);
  if (!Array.isArray(parsed)) return [];
  return allowed.filter((level) => parsed.includes(level));
}

/**
 * ADR 0036 §6: the levels whose extension lessons the learner put in the path ("בתוך המסלול שלי"); every other level keeps
 * them beside it, the default. Device-only, never synced (like the audio speed).
 */
export function parseExtrasInPath(raw: string | null): LineLevel[] {
  return parseLevels(raw, LINE_LEVELS);
}

export async function loadExtrasInPath(r: ProgressRepo): Promise<LineLevel[]> {
  return parseExtrasInPath(await r.getKv(EXTRAS_IN_PATH_KEY));
}

export async function saveExtrasInPath(r: ProgressRepo, levels: readonly LineLevel[]): Promise<void> {
  await r.setKv(EXTRAS_IN_PATH_KEY, JSON.stringify(LINE_LEVELS.filter((level) => levels.includes(level))));
}

/** ADR 0036 §7: the CEFR levels whose level end was shown (it shows once). Device-only, never synced. */
export function parseLevelEndsSeen(raw: string | null): LineCefrLevel[] {
  return parseLevels(raw, LINE_CEFR_LEVELS);
}

export async function loadLevelEndsSeen(r: ProgressRepo): Promise<LineCefrLevel[]> {
  return parseLevelEndsSeen(await r.getKv(LEVEL_ENDS_SEEN_KEY));
}

export async function saveLevelEndsSeen(r: ProgressRepo, levels: readonly LineCefrLevel[]): Promise<void> {
  await r.setKv(LEVEL_ENDS_SEEN_KEY, JSON.stringify(LINE_CEFR_LEVELS.filter((level) => levels.includes(level))));
}
