/*
 * The offline copy of the Friends data, one blob per signed-in user id (docs/screens/friends.md §8). Pure: the storage
 * behind it (a JSON file on native, `localStorage` on web) is `CacheStorage`, so tests use a Map.
 *
 * A blob that does not parse, has another version, or holds rows the wire schemas refuse is dropped row by row (a
 * damaged cache must never keep the tab from showing, and a row from an older app version may lack a field).
 * The blob holds what other people chose to show their followers: it is removed on sign-out and on deleting the account.
 */
import { CreateInviteResponse, FriendRow, LocalDay, RequestRow, UserSummary } from '@app/sync-protocol';

export interface CacheStorage {
  /** The stored text for this user, or null. Never throws. */
  read(userId: string): Promise<string | null>;
  /** Never throws (a full disk loses the offline copy, nothing else). */
  write(userId: string, text: string): Promise<void>;
  remove(userId: string): Promise<void>;
}

export type SummaryEntry = { data: UserSummary; fetchedAt: number };
export type InviteInfo = { code: string; url: string };

export type FriendsCache = {
  /** When the list was last fetched; null when only other parts (a summary, the invite) were stored so far. */
  fetchedAt: number | null;
  following: FriendRow[];
  requests: RequestRow[];
  followersCount: number;
  summaries: Record<string, SummaryEntry>;
  invite: InviteInfo | null;
  /** The handle sheet has opened by itself once on /friends/add. */
  handlePromptSeen: boolean;
  /** Friends the learner sent a nudge to, by the learner's local day of sending (ADR 0010): the button stays "sent" after a restart. */
  nudgedToday: Record<string, string>;
};

const VERSION = 1;
/** Profiles kept for offline viewing: the most recently fetched. */
export const MAX_SUMMARIES = 40;
/** Nudge marks kept (a day's worth is at most the Worker's 20 a day; older ones are dropped when a new one is stored). */
export const MAX_NUDGE_MARKS = 100;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

function rows<T>(raw: unknown, schema: { safeParse(v: unknown): { success: true; data: T } | { success: false } }): T[] {
  if (!Array.isArray(raw)) return [];
  const out: T[] = [];
  for (const item of raw) {
    const parsed = schema.safeParse(item);
    if (parsed.success) out.push(parsed.data);
  }
  return out;
}

export function serializeCache(cache: FriendsCache): string {
  const kept = Object.entries(cache.summaries)
    .sort((a, b) => b[1].fetchedAt - a[1].fetchedAt)
    .slice(0, MAX_SUMMARIES);
  return JSON.stringify({ v: VERSION, ...cache, summaries: Object.fromEntries(kept) });
}

/** Null when there is nothing usable. */
export function parseCache(text: string | null): FriendsCache | null {
  if (!text) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(raw) || raw['v'] !== VERSION) return null;

  const summaries: Record<string, SummaryEntry> = {};
  if (isObject(raw['summaries'])) {
    for (const [key, value] of Object.entries(raw['summaries'])) {
      if (!isObject(value) || !isTime(value['fetchedAt'])) continue;
      const data = UserSummary.safeParse(value['data']);
      if (data.success && data.data.id === key) summaries[key] = { data: data.data, fetchedAt: value['fetchedAt'] };
    }
  }
  const nudgedToday: Record<string, string> = {};
  if (isObject(raw['nudgedToday'])) {
    for (const [key, value] of Object.entries(raw['nudgedToday']).slice(0, MAX_NUDGE_MARKS)) {
      const day = LocalDay.safeParse(value);
      if (day.success) nudgedToday[key] = day.data;
    }
  }
  const invite = CreateInviteResponse.safeParse(raw['invite']);
  const followersCount = raw['followersCount'];
  return {
    fetchedAt: isTime(raw['fetchedAt']) ? raw['fetchedAt'] : null,
    following: rows(raw['following'], FriendRow),
    requests: rows(raw['requests'], RequestRow),
    followersCount: typeof followersCount === 'number' && Number.isInteger(followersCount) && followersCount >= 0 ? followersCount : 0,
    summaries,
    invite: invite.success ? { code: invite.data.code, url: invite.data.url } : null,
    handlePromptSeen: raw['handlePromptSeen'] === true,
    nudgedToday,
  };
}

/** A storage key / file name part for a user id: user ids are UUIDs, anything else is made harmless. */
export const safeUserKey = (userId: string): string => userId.replace(/[^a-zA-Z0-9_-]/g, '_');
