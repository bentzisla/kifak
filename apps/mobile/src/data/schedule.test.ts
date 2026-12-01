import { SCHEDULE_VERSION, deriveCards, newCard, review, type SessionEvent } from '@app/core';
import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-localization', () => ({ getCalendars: () => [{ timeZone: 'UTC' }] }));

import { createRepo } from './repo.web';
import { SCHEDULE_VERSION_KEY, rescheduleIfOutdated } from './schedule';

const session = (id: string, at: string, grade: 'good' | 'hard'): SessionEvent => ({
  id, type: 'session', createdAt: at, sessionKind: 'review', completedStep: false, localDay: at.slice(0, 10), xp: 0, accuracy: 1,
  reviews: [{ itemId: 'w.laa', grade, at }],
});

describe('rescheduleIfOutdated (bug hunt 2026-11-29)', () => {
  it('rebuilds the cards from the log once: an old plain hard keeps its difficulty now', async () => {
    vi.stubGlobal('localStorage', undefined);
    const repo = createRepo();
    await repo.resetAll();
    const t1 = '2026-10-01T08:00:00.000Z';
    const t2 = '2026-10-04T08:00:00.000Z';
    await repo.appendEvents([session('a', t1, 'good'), session('b', t2, 'hard')]);
    // The card as the app graded it live then: the hard raised the difficulty.
    const live = review(review(newCard(new Date(t1)), 'good', new Date(t1)), 'hard', new Date(t2));
    await repo.upsertCards([{ itemId: 'w.laa', card: live }]);

    expect(await rescheduleIfOutdated(repo, { lexicon: {} })).toBe(true);
    const cards = await repo.getCards();
    expect(cards).toEqual(deriveCards(await repo.listEvents()));
    expect(cards['w.laa']!.difficulty).toBeLessThan(live.difficulty);
    expect(await repo.getKv(SCHEDULE_VERSION_KEY)).toBe(String(SCHEDULE_VERSION));
    expect(await rescheduleIfOutdated(repo, { lexicon: {} })).toBe(false);
  });
});
