import { describe, expect, it } from 'vitest';

import { createPendingInvite, normalizeInviteCode, PENDING_INVITE_KEY, PENDING_INVITE_TTL_MS, pendingInviteRoute, shouldRememberInvite } from './pendingInvite';
import { memoryKv } from './testing/fakes';

const CODE = 'ABCDEFGHJK';
const OTHER = '23456789AB';
const T0 = Date.parse('2026-10-14T09:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

function setup(initial: Record<string, string> = {}) {
  const kv = memoryKv(initial);
  const clock = { now: T0 };
  return { kv, clock, pending: createPendingInvite(kv, () => clock.now) };
}

describe('normalizeInviteCode', () => {
  it('upper-cases and trims a valid code, and refuses everything else', () => {
    expect(normalizeInviteCode('abcdefghjk')).toBe(CODE);
    expect(normalizeInviteCode(` ${CODE}\n`)).toBe(CODE);
    expect(normalizeInviteCode('2345678900')).toBeNull(); // 0, 1, I, L and O are not in the alphabet
    expect(normalizeInviteCode('ABCDEFGHJ')).toBeNull(); // 9 characters
    expect(normalizeInviteCode('ABCDEFGHJKM')).toBeNull(); // 11
    expect(normalizeInviteCode('../../etc/x')).toBeNull();
    expect(normalizeInviteCode('')).toBeNull();
    expect(normalizeInviteCode(undefined)).toBeNull();
    expect(normalizeInviteCode(['ABCDEFGHJK'])).toBeNull();
    expect(normalizeInviteCode(42)).toBeNull();
  });
});

describe('shouldRememberInvite', () => {
  it('keeps a link while the learner is not onboarded or not signed in, and not once both are true', () => {
    expect(shouldRememberInvite({ onboarded: false, signedIn: false })).toBe(true);
    expect(shouldRememberInvite({ onboarded: false, signedIn: true })).toBe(true);
    expect(shouldRememberInvite({ onboarded: true, signedIn: false })).toBe(true);
    expect(shouldRememberInvite({ onboarded: true, signedIn: true })).toBe(false);
  });
});

describe('pendingInviteRoute', () => {
  const ready = { code: CODE, onboarded: true, status: 'signed-in', initialized: true };
  it('opens the landing for a signed-in, onboarded learner once the account state has been read', () => {
    expect(pendingInviteRoute(ready)).toBe(`/add/${CODE}`);
  });
  it('waits for onboarding, for the sign-in and for the account state, and has nothing to open without a code', () => {
    expect(pendingInviteRoute({ ...ready, onboarded: false })).toBeNull();
    for (const status of ['signed-out', 'signing-in', 'expired', 'unavailable']) expect(pendingInviteRoute({ ...ready, status }), status).toBeNull();
    expect(pendingInviteRoute({ ...ready, initialized: false })).toBeNull();
    expect(pendingInviteRoute({ ...ready, code: null })).toBeNull();
  });
});

describe('the remembered invite', () => {
  it('is stored as the code and the time it was seen, nothing else', async () => {
    const t = setup();
    expect(await t.pending.remember('abcdefghjk')).toBe(true);
    expect(JSON.parse((await t.kv.get(PENDING_INVITE_KEY))!)).toEqual({ code: CODE, at: T0 });
    expect(t.kv.map.size).toBe(1);
  });

  it('remembers one link: a newer one replaces the older', async () => {
    const t = setup();
    await t.pending.remember(CODE);
    t.clock.now += DAY;
    await t.pending.remember(OTHER);
    expect(await t.pending.peek()).toBe(OTHER);
  });

  it('is opened once: take returns it and forgets it, peek does not', async () => {
    const t = setup();
    await t.pending.remember(CODE);
    expect(await t.pending.peek()).toBe(CODE);
    expect(await t.pending.peek()).toBe(CODE);
    expect(await t.pending.take()).toBe(CODE);
    expect(await t.pending.take()).toBeNull();
    expect(await t.pending.peek()).toBeNull();
    expect(t.kv.map.size).toBe(0);
  });

  it('expires after 7 days (and is removed when it is found expired)', async () => {
    expect(PENDING_INVITE_TTL_MS).toBe(7 * DAY);
    const t = setup();
    await t.pending.remember(CODE);
    t.clock.now += 7 * DAY - 1;
    expect(await t.pending.peek()).toBe(CODE);
    t.clock.now += 1;
    expect(await t.pending.peek()).toBeNull();
    expect(t.kv.map.size).toBe(0);
  });

  it('survives a clock set back a little, and ignores a time that is far ahead', async () => {
    const t = setup();
    await t.pending.remember(CODE);
    t.clock.now -= 2 * DAY;
    expect(await t.pending.peek()).toBe(CODE);
    t.clock.now = T0 - 8 * DAY;
    expect(await t.pending.peek()).toBeNull();
  });

  it('forgets a damaged value instead of keeping it for ever', async () => {
    for (const bad of ['not json', '{}', 'null', '[]', '{"code":"ABCDEFGHJK"}', `{"code":"nope","at":${T0}}`, `{"code":"ABCDEFGHJK","at":"${T0}"}`, `{"code":5,"at":${T0}}`]) {
      const t = setup({ [PENDING_INVITE_KEY]: bad });
      expect(await t.pending.peek(), bad).toBeNull();
      expect(t.kv.map.size, bad).toBe(0);
    }
  });

  it('clearIf forgets only the link the learner is looking at', async () => {
    const t = setup();
    await t.pending.remember(CODE);
    await t.pending.clearIf(OTHER);
    expect(await t.pending.peek()).toBe(CODE);
    await t.pending.clearIf('garbage');
    expect(await t.pending.peek()).toBe(CODE);
    await t.pending.clearIf(CODE.toLowerCase());
    expect(await t.pending.peek()).toBeNull();
  });

  it('does not remember what is not a code, and never throws when the store does', async () => {
    const t = setup();
    expect(await t.pending.remember('x')).toBe(false);
    expect(await t.pending.remember(undefined)).toBe(false);
    expect(t.kv.map.size).toBe(0);

    t.kv.failWrites = 1;
    expect(await t.pending.remember(CODE)).toBe(false);
    const broken = createPendingInvite({
      get: async () => {
        throw new Error('locked');
      },
      set: async () => {
        throw new Error('locked');
      },
      remove: async () => {
        throw new Error('locked');
      },
    });
    expect(await broken.remember(CODE)).toBe(false);
    expect(await broken.peek()).toBeNull();
    expect(await broken.take()).toBeNull();
    await expect(broken.clear()).resolves.toBeUndefined();
    await expect(broken.clearIf(CODE)).resolves.toBeUndefined();
  });

  it('lives under a key the progress reset does not touch', () => {
    expect(PENDING_INVITE_KEY).toMatch(/^[A-Za-z0-9._-]+$/); // what the secure store accepts
    expect(PENDING_INVITE_KEY.startsWith('arabic.')).toBe(false); // web: `arabic.*` is what "reset progress" clears
  });
});
