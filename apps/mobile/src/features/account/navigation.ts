/*
 * Route parameters of /account and where the screen leads next (docs/screens/account.md §2). Pure.
 */

export type AccountFrom = 'first-lesson' | 'profile' | 'friends' | 'invite';

const FROMS: readonly AccountFrom[] = ['first-lesson', 'profile', 'friends', 'invite'];

/** The only internal routes a link may send the learner to after signing in; anything else is ignored. */
const RETURN_TO = [/^\/add\/[A-Za-z0-9_-]{1,64}$/, /^\/friends\/add$/, /^\/\(tabs\)\/friends$/];

/** `returnTo` if it is on the closed list, else undefined. Never a full URL, never a path with extra parts. */
export function safeReturnTo(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || raw.length > 128) return undefined;
  return RETURN_TO.some((re) => re.test(raw)) ? raw : undefined;
}

export type AccountEntry = { from: AccountFrom; returnTo?: string };

const first = (v: unknown): string | undefined => (Array.isArray(v) ? (typeof v[0] === 'string' ? v[0] : undefined) : typeof v === 'string' ? v : undefined);

/**
 * Reads the search params of /account; unknown values fall back to `from=profile`. Anything else is ignored (the old
 * `section=privacy` too: the privacy settings live on /friends/settings).
 */
export function parseAccountEntry(params: Record<string, unknown>): AccountEntry {
  const rawFrom = first(params['from']);
  const from = FROMS.find((f) => f === rawFrom) ?? 'profile';
  const returnTo = safeReturnTo(first(params['returnTo']));
  return { from, ...(returnTo ? { returnTo } : {}) };
}

/**
 * Where to go once the learner is signed in, or null to stay on /account (now showing the signed-in state).
 * `pendingInviteCode`: an invite link the learner opened earlier, before they could use it (`pendingInvite.ts`); it is
 * opened now, unless the sign-in was started for a place of its own (`returnTo`: the same link's landing, usually), and
 * it comes before the first lesson's "back to the path" because the learner asked for it.
 */
export function destinationAfterSignIn(entry: AccountEntry, pendingInviteCode?: string | null): string | null {
  if (entry.returnTo) return entry.returnTo;
  if (pendingInviteCode) return `/add/${pendingInviteCode}`;
  if (entry.from === 'first-lesson') return '/learn';
  return null;
}

/** What "back" / "not now" does: a route to replace with, or null for `router.back()`. */
export function destinationOnLeave(entry: AccountEntry): string | null {
  if (entry.from === 'first-lesson') return '/learn';
  if (entry.returnTo) return entry.returnTo;
  return null;
}
