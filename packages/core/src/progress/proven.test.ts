import { describe, expect, it } from 'vitest';
import { newCard, review, type CardJson } from '../srs/fsrs';
import type { SessionEvent, SyncEvent } from '../sync/types';
import { CHECKPOINT_HOLD, PROVEN_LEVEL_SHARE, PROVEN_SPOKEN_SHARE, levelWordsRows, provenItems, provenLevel, spokenItems, wordsToProve, type LevelVocab } from './proven';

const t0 = new Date('2026-11-01T10:00:00Z');
const day = (n: number) => new Date(t0.getTime() + n * 86_400_000);

function session(over: Partial<SessionEvent> & { reviews: SessionEvent['reviews'] }): SessionEvent {
  return { id: 'e', type: 'session', createdAt: t0.toISOString(), sessionKind: 'lesson', completedStep: true, localDay: '2026-11-01', xp: 10, accuracy: 1, ...over };
}
const r = (itemId: string, grade: 'again' | 'hard' | 'good' | 'easy') => ({ itemId, grade, at: t0.toISOString() });
/** A card reviewed `good` today: fresh, retrievability 1. */
const fresh = (): CardJson => review(newCard(t0), 'good', t0);

describe('provenItems (ADR 0027 §2)', () => {
  it('counts a good or easy grade outside the session that introduced the item', () => {
    const events: SyncEvent[] = [
      session({ newItems: ['w.a', 'w.b'], reviews: [r('w.a', 'good'), r('w.b', 'good')] }), // the intro lesson proves nothing
      session({ sessionKind: 'review', localDay: '2026-11-02', reviews: [r('w.a', 'good'), r('w.c', 'easy'), r('w.d', 'hard'), r('w.e', 'again')] }),
    ];
    const cards = Object.fromEntries(['w.a', 'w.b', 'w.c', 'w.d', 'w.e'].map((id) => [id, fresh()]));
    expect([...provenItems(events, cards, t0)].sort()).toEqual(['w.a', 'w.c']);
  });

  it('a recall on the day of the intro proves nothing; the next day it does (ADR 0027 §2, amended 2026-12-02)', () => {
    const intro = session({ newItems: ['w.a'], reviews: [r('w.a', 'good')] });
    const sameDay = session({ sessionKind: 'review', reviews: [r('w.a', 'good'), r('w.c', 'good')] });
    const cards = { 'w.a': fresh(), 'w.c': fresh() };
    // w.c has no intro in the log (a test-out or a baseline): any day counts.
    expect([...provenItems([intro, sameDay], cards, t0)]).toEqual(['w.c']);
    const nextDay = session({ sessionKind: 'review', localDay: '2026-11-02', reviews: [r('w.a', 'good')] });
    expect(provenItems([intro, sameDay, nextDay], cards, t0).has('w.a')).toBe(true);
    const spoken = (localDay: string) => session({ sessionKind: 'review', localDay, reviews: [{ ...r('w.a', 'good'), skill: 'speaking' as const }] });
    expect(spokenItems([intro, spoken('2026-11-01')], cards, t0).size).toBe(0);
    expect(spokenItems([intro, spoken('2026-11-02')], cards, t0).has('w.a')).toBe(true);
  });

  it('a hard grade (hint, retry, lenient pass) never proves', () => {
    const events = [session({ reviews: [r('w.a', 'hard')] })];
    expect(provenItems(events, { 'w.a': fresh() }, t0).size).toBe(0);
  });

  it('a good settled from a recognition-only answer (settleRecognitionGrade) never proves', () => {
    const events = [session({ sessionKind: 'review', reviews: [{ ...r('w.a', 'good'), recognitionOnly: true }, r('w.b', 'good')] })];
    expect([...provenItems(events, { 'w.a': fresh(), 'w.b': fresh() }, t0)]).toEqual(['w.b']);
  });

  it('a unit test counts like any session', () => {
    const events = [session({ sessionKind: 'unittest', completedStep: false, reviews: [r('w.a', 'good')] })];
    expect(provenItems(events, { 'w.a': fresh() }, t0).has('w.a')).toBe(true);
  });

  it('drops an item whose card is fading or gone', () => {
    const events = [session({ reviews: [r('w.a', 'good'), r('w.b', 'good')] })];
    const fading = fresh(); // stability of a day or two: after 60 days its retrievability is far below 0.8
    expect([...provenItems(events, { 'w.a': fading }, day(60))]).toEqual([]);
    expect([...provenItems(events, { 'w.a': fresh() }, t0)]).toEqual(['w.a']); // w.b has no card
  });

  it('a baseline card in the review state counts as graded', () => {
    const reviewed = fresh();
    const learning = newCard(t0);
    const events: SyncEvent[] = [
      { id: 'b', type: 'baseline', createdAt: t0.toISOString(), cards: { 'w.a': reviewed, 'w.b': learning }, completedSteps: [], xpByDay: {} },
    ];
    expect(reviewed.state).toBe(2);
    expect([...provenItems(events, { 'w.a': reviewed, 'w.b': learning }, t0)]).toEqual(['w.a']);
  });
});

describe('provenLevel', () => {
  const words = (level: string, taught: number, untaught = 0) => [
    ...Array.from({ length: taught }, (_, i) => ({ level, items: [`${level}.${i}`] })),
    ...Array.from({ length: untaught }, () => ({ level, items: [] })),
  ];
  const vocab: LevelVocab = { verifiable: ['A1', 'A2'], words: [...words('A1', 18, 2), ...words('A2', 10, 10), ...words('B1', 5)] };
  const proving = (level: string, n: number) => Array.from({ length: n }, (_, i) => `${level}.${i}`);

  it('is Pre-A1 with nothing proven, and moves with the share toward A1', () => {
    expect(provenLevel(vocab, new Set()).position).toBe(0);
    const half = provenLevel(vocab, new Set(proving('A1', 9))); // 9 of 20 = 45% = half of the 90% needed
    expect(half.position).toBeCloseTo(0.5);
    expect(half.level).toBe('Pre-A1');
  });

  it('proves a level at 90% of its words, then moves on to the next one', () => {
    expect(PROVEN_LEVEL_SHARE).toBe(0.9);
    const a1 = provenLevel(vocab, new Set(proving('A1', 18)));
    expect(a1.position).toBe(1);
    expect(a1.level).toBe('A1');
    const more = provenLevel(vocab, new Set([...proving('A1', 18), ...proving('A2', 9)]));
    expect(more.position).toBeCloseTo(1.5);
  });

  it('untaught words count against their level, so a course gap is never proven', () => {
    // A2 has 10 untaught words of 20: even every taught word proven is 50%.
    const all = provenLevel(vocab, new Set([...proving('A1', 18), ...proving('A2', 10)]));
    expect(all.position).toBeCloseTo(1 + 0.5 / 0.9);
    expect(all.level).toBe('A1');
  });

  it('stops at the first level whose list is not verifiable', () => {
    const full: LevelVocab = { verifiable: ['A1'], words: [...words('A1', 10), ...words('A2', 10)] };
    expect(provenLevel(full, new Set([...proving('A1', 10), ...proving('A2', 10)])).position).toBe(1);
  });

  it('wordsToProve is the fewest proven words that prove a level, by the test provenLevel applies', () => {
    expect([448, 340, 334, 184, 20, 10, 5, 1, 0].map(wordsToProve)).toEqual([404, 306, 301, 166, 18, 9, 5, 1, 0]);
    for (let n = 1; n <= 600; n++) {
      const one = (proven: number): number => {
        const v: LevelVocab = { verifiable: ['A1'], words: words('A1', n) };
        return provenLevel(v, new Set(proving('A1', proven))).position;
      };
      expect(one(wordsToProve(n)), `${n} words`).toBeGreaterThanOrEqual(1);
      expect(one(wordsToProve(n) - 1), `${n} words`).toBeLessThan(1);
    }
  });

  it('says how many untaught words may stay untaught and how many must still be taught to prove the level', () => {
    // A2: 10 of 20 untaught; 18 must be proven, so 2 may stay untaught and 8 must still be taught.
    expect(levelWordsRows(vocab, new Set()).slice(0, 3)).toMatchObject([
      { level: 'A1', untaught: 2, untaughtAllowed: 2, missingToProve: 0 },
      { level: 'A2', untaught: 10, untaughtAllowed: 2, missingToProve: 8 },
      { level: 'B1', untaught: 0, untaughtAllowed: 0, missingToProve: 0 },
    ]);
    // Ben's A2 on 2026-11-29: 121 of 448 untaught; 404 must be proven, so 44 may stay untaught and 77 must come in.
    const a2: LevelVocab = { verifiable: ['A1', 'A2'], words: [...words('A1', 10), ...words('A2', 448 - 121, 121)] };
    expect(levelWordsRows(a2, new Set())[1]).toMatchObject({ words: 448, untaught: 121, untaughtAllowed: 44, missingToProve: 77 });
  });

  it('reports the words, the untaught ones and the proven ones per level', () => {
    const rows = levelWordsRows(vocab, new Set(proving('A1', 3)));
    expect(rows.slice(0, 3)).toMatchObject([
      { level: 'A1', words: 20, untaught: 2, proven: 3, verifiable: true },
      { level: 'A2', words: 20, untaught: 10, proven: 0, verifiable: true },
      { level: 'B1', words: 5, untaught: 0, proven: 0, verifiable: false },
    ]);
  });
});

describe('the speaking part (ADR 0027 §2a)', () => {
  const said = (itemId: string, grade: 'good' | 'hard' = 'good') => ({ itemId, grade, at: t0.toISOString(), skill: 'speaking' as const });

  it('spokenItems counts a good grade marked speaking, outside the intro session, on a card that is not fading', () => {
    const events: SyncEvent[] = [
      session({ newItems: ['w.a'], reviews: [said('w.a')] }),
      session({ sessionKind: 'review', reviews: [said('w.b'), said('w.c', 'hard'), r('w.d', 'good'), said('w.e')] }),
    ];
    const cards = Object.fromEntries(['w.a', 'w.b', 'w.c', 'w.d'].map((id) => [id, fresh()]));
    expect([...spokenItems(events, cards, t0)]).toEqual(['w.b']);
    expect(spokenItems(events, cards, day(400)).size).toBe(0);
  });

  const vocab: LevelVocab = {
    verifiable: ['A1', 'A2', 'B1'],
    words: (['A1', 'A2', 'B1'] as const).flatMap((level) => Array.from({ length: 10 }, (_, i) => ({ level, items: [`w.${level}.${i}`] }))),
  };
  const ids = (level: string, n: number) => Array.from({ length: n }, (_, i) => `w.${level}.${i}`);
  const below = new Set([...ids('A1', 10), ...ids('A2', 10)]);

  it('A1 and A2 ask for nothing said aloud', () => {
    expect(provenLevel(vocab, below).position).toBe(2);
    expect(provenLevel(vocab, below).rows[0]).toMatchObject({ spoken: 0, needsSpeech: false });
  });

  it('B1 moves with the smaller share and needs its checkpoint', () => {
    const answered = new Set([...below, ...ids('B1', 9)]);
    expect(provenLevel(vocab, answered).position).toBe(2);
    const some = provenLevel(vocab, answered, { spoken: new Set(ids('B1', 2)), checkpointUnits: new Set() });
    expect(some.position).toBeCloseTo(2 + 2 / 10 / PROVEN_SPOKEN_SHARE);
    expect(some.rows[2]).toMatchObject({ spoken: 2, needsSpeech: true, checkpointPassed: false });
    const noCheckpoint = provenLevel(vocab, answered, { spoken: new Set(ids('B1', 5)), checkpointUnits: new Set(['u24']) });
    expect(noCheckpoint.position).toBeCloseTo(2 + CHECKPOINT_HOLD);
    expect(noCheckpoint.level).toBe('A2');
    const all = provenLevel(vocab, answered, { spoken: new Set(ids('B1', 5)), checkpointUnits: new Set(['u42']) });
    expect(all).toMatchObject({ position: 3, level: 'B1' });
  });
});
