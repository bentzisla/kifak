import { describe, expect, it } from 'vitest';

import { MAX_SUMMARIES, parseCache, safeUserKey, serializeCache, type FriendsCache } from './cache';
import { failureOf } from './errors';
import { ApiRequestError } from '../account/api';
import { friendRow, fullSummary, requestRow, uid } from './testing/harness';

const base = (over: Partial<FriendsCache> = {}): FriendsCache => ({
  fetchedAt: 1_000,
  following: [friendRow(1)],
  requests: [requestRow(7)],
  followersCount: 2,
  summaries: { [uid(2)]: { data: fullSummary(2), fetchedAt: 900 } },
  invite: { code: 'ABCDEFGHJK', url: 'https://x.example/i/ABCDEFGHJK' },
  handlePromptSeen: true,
  nudgedToday: { u1: '2026-10-14' },
  ...over,
});

describe('the offline copy', () => {
  it('round-trips', () => {
    expect(parseCache(serializeCache(base()))).toEqual(base());
  });

  it('has no email, no XP in a row, and nothing but what the wire carries', () => {
    const text = serializeCache(base());
    expect(text).not.toMatch(/@example|email/);
    expect(JSON.stringify(parseCache(text)!.following)).not.toMatch(/[Xx]p/);
  });

  it('is nothing for no text, bad JSON, another version or another shape', () => {
    expect(parseCache(null)).toBeNull();
    expect(parseCache('')).toBeNull();
    expect(parseCache('{oops')).toBeNull();
    expect(parseCache('[]')).toBeNull();
    expect(parseCache(JSON.stringify({ v: 2, following: [] }))).toBeNull();
  });

  it('drops a damaged row instead of the whole copy', () => {
    const raw = JSON.parse(serializeCache(base()));
    raw.following.push({ id: 'broken' }, 7);
    raw.requests.push(null);
    raw.summaries['not-matching'] = { data: fullSummary(3), fetchedAt: 1 };
    raw.followersCount = -4;
    const parsed = parseCache(JSON.stringify(raw))!;
    expect(parsed.following.map((r) => r.id)).toEqual([uid(1)]);
    expect(parsed.requests).toHaveLength(1);
    expect(Object.keys(parsed.summaries)).toEqual([uid(2)]);
    expect(parsed.followersCount).toBe(0);
  });

  it('reads the nudge marks, drops bad days, and reads an old copy without them as none', () => {
    const raw = JSON.parse(serializeCache(base()));
    raw.nudgedToday = { good: '2026-10-14', bad: 'yesterday', worse: 5 };
    expect(parseCache(JSON.stringify(raw))!.nudgedToday).toEqual({ good: '2026-10-14' });
    delete raw.nudgedToday;
    expect(parseCache(JSON.stringify(raw))!.nudgedToday).toEqual({});
  });

  it('keeps the most recently fetched profiles only', () => {
    const summaries: FriendsCache['summaries'] = {};
    for (let i = 0; i < MAX_SUMMARIES + 5; i++) summaries[uid(100 + i)] = { data: fullSummary(100 + i), fetchedAt: i };
    const kept = Object.keys(parseCache(serializeCache(base({ summaries })))!.summaries);
    expect(kept).toHaveLength(MAX_SUMMARIES);
    expect(kept).not.toContain(uid(100));
    expect(kept).toContain(uid(100 + MAX_SUMMARIES + 4));
  });

  it('makes a user id safe for a file name or a storage key', () => {
    expect(safeUserKey(uid(1))).toBe(uid(1));
    expect(safeUserKey('../../etc/passwd')).toBe('______etc_passwd');
  });
});

describe('failureOf', () => {
  const e = (kind: ConstructorParameters<typeof ApiRequestError>[0], status: number | null = null, code: string | null = null) => new ApiRequestError(kind, status, code);
  it('classifies what the client throws', () => {
    expect(failureOf(e('network'))).toBe('offline');
    expect(failureOf(e('timeout'))).toBe('offline');
    expect(failureOf(e('server', 500))).toBe('server');
    expect(failureOf(e('server', 429))).toBe('rate');
    expect(failureOf(e('bad-response', 200))).toBe('server');
    expect(failureOf(e('session-lost'))).toBe('expired');
    expect(failureOf(e('signed-out'))).toBe('expired');
    expect(failureOf(e('unauthorized', 401))).toBe('expired');
    expect(failureOf(e('client', 404))).toBe('not_found');
    expect(failureOf(e('client', 409, 'handle_required'))).toBe('handle_required');
    expect(failureOf(e('client', 409, 'handle_taken'))).toBe('handle_taken');
    expect(failureOf(e('client', 400, 'handle_invalid'))).toBe('handle_invalid');
    expect(failureOf(e('client', 422, 'handle_blocked'))).toBe('handle_invalid');
    expect(failureOf(e('client', 409, 'following_limit'))).toBe('following_limit');
    expect(failureOf(e('client', 409, 'block_limit'))).toBe('block_limit');
    expect(failureOf(e('client', 400, 'self_follow'))).toBe('self');
    expect(failureOf(e('client', 400))).toBe('other');
    expect(failureOf(new Error('x'))).toBe('other');
  });
});
