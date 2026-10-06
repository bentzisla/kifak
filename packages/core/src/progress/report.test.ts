import { describe, it, expect } from 'vitest';
import { learningReport, CORE_AT_RISK_R, TARGET_BAND, type AccuracyBand, type LearningReport } from './report';
import { newCard, review, type CardJson } from '../srs/fsrs';
import { type LocalDay } from './localDay';
import type { SyncEvent } from '../sync/types';

describe('learningReport', () => {
  const baselineNow = new Date('2026-10-06T12:00:00Z');
  const weekFirst: LocalDay = '2026-10-04'; // Sunday
  const weekLast: LocalDay = '2026-10-10'; // Saturday

  // Mock ImportanceOf that returns 1 for tier-1, 2 for tier-2
  const mockImportanceOf = (itemId: string): 1 | 2 | 3 => {
    if (itemId.startsWith('tier1-')) return 1;
    if (itemId.startsWith('tier2-')) return 2;
    return 3;
  };

  it('returns all zeros/nulls when input is empty', () => {
    const result = learningReport({
      cards: {},
      importanceOf: mockImportanceOf,
      events: [],
      weekFirst,
      weekLast,
      now: baselineNow,
    });

    expect(result).toEqual({
      strengthenedWeek: 0,
      coreLearned: 0,
      coreRetention: null,
      coreAtRisk: 0,
      productionShare: null,
      accuracyWeek: null,
      band: null,
    });
  });

  it('counts tier-1 learned items and calculates retention', () => {
    const now = baselineNow;

    // Create two tier-1 cards with known retrievability
    const card1 = newCard(now);
    const card2 = newCard(now);

    // Review both with 'good' grade to establish some stability and retrievability
    const card1Reviewed = review(card1, 'good', now, { importance: 1 });
    const card2Reviewed = review(card2, 'good', now, { importance: 1 });

    const cards: Record<string, CardJson> = {
      'tier1-word1': card1Reviewed,
      'tier1-word2': card2Reviewed,
      'tier2-word1': newCard(now), // Non-tier-1, should be ignored
    };

    const result = learningReport({
      cards,
      importanceOf: mockImportanceOf,
      events: [],
      weekFirst,
      weekLast,
      now,
    });

    expect(result.coreLearned).toBe(2);
    expect(result.coreRetention).not.toBeNull();
    expect(result.coreRetention).toBeGreaterThanOrEqual(0);
    expect(result.coreRetention).toBeLessThanOrEqual(1);
  });

  it('counts core items at risk (retrieval < 0.8)', () => {
    const now = baselineNow;

    // Create two tier-1 cards: one healthy, one at risk
    const healthyCard: CardJson = {
      due: now.toISOString(),
      stability: 30,
      difficulty: 4,
      elapsed_days: 5,
      scheduled_days: 20,
      learning_steps: 0,
      reps: 10,
      lapses: 0,
      state: 2,
      last_review: new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000).toISOString(), // 5 days ago
    };

    const atRiskCard: CardJson = {
      due: now.toISOString(),
      stability: 5,
      difficulty: 7,
      elapsed_days: 30,
      scheduled_days: 2,
      learning_steps: 0,
      reps: 3,
      lapses: 2,
      state: 2,
      last_review: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString(), // 30 days ago
    };

    const cards: Record<string, CardJson> = {
      'tier1-healthy': healthyCard,
      'tier1-at-risk': atRiskCard,
    };

    const result = learningReport({
      cards,
      importanceOf: mockImportanceOf,
      events: [],
      weekFirst,
      weekLast,
      now,
    });

    expect(result.coreLearned).toBe(2);
    expect(result.coreAtRisk).toBeGreaterThan(0); // At least one at risk
  });

  it('counts strengthened words from sessions this week', () => {
    const events: SyncEvent[] = [
      {
        id: 'sess1',
        type: 'session',
        createdAt: '2026-10-04T10:00:00Z',
        sessionKind: 'lesson',
        completedStep: true,
        localDay: '2026-10-04',
        xp: 20,
        accuracy: 0.8,
        reviews: [
          { itemId: 'word1', grade: 'good', at: '2026-10-04T10:00:00Z' },
          { itemId: 'word2', grade: 'easy', at: '2026-10-04T10:00:00Z' },
          { itemId: 'word3', grade: 'hard', at: '2026-10-04T10:00:00Z' }, // Not good or easy
        ],
      },
    ];

    const result = learningReport({
      cards: {},
      importanceOf: mockImportanceOf,
      events,
      weekFirst,
      weekLast,
      now: baselineNow,
    });

    expect(result.strengthenedWeek).toBe(2); // word1 and word2
  });

  it('calculates production share from sessions with skill tags', () => {
    const events: SyncEvent[] = [
      {
        id: 'sess1',
        type: 'session',
        createdAt: '2026-10-04T10:00:00Z',
        sessionKind: 'lesson',
        completedStep: true,
        localDay: '2026-10-04',
        xp: 20,
        accuracy: 0.8,
        reviews: [
          { itemId: 'w1', grade: 'good', at: '2026-10-04T10:00:00Z', skill: 'production' },
          { itemId: 'w2', grade: 'good', at: '2026-10-04T10:00:00Z', skill: 'production' },
          { itemId: 'w3', grade: 'good', at: '2026-10-04T10:00:00Z', skill: 'recognition' },
          { itemId: 'w4', grade: 'good', at: '2026-10-04T10:00:00Z' }, // No skill
        ],
      },
    ];

    const result = learningReport({
      cards: {},
      importanceOf: mockImportanceOf,
      events,
      weekFirst,
      weekLast,
      now: baselineNow,
    });

    expect(result.productionShare).toBeCloseTo(2 / 3); // 2 out of 3 with skill tags are production
  });

  it('calculates accuracy band for lesson/review/checkpoint sessions', () => {
    const events: SyncEvent[] = [
      {
        id: 'lesson1',
        type: 'session',
        createdAt: '2026-10-04T10:00:00Z',
        sessionKind: 'lesson',
        completedStep: true,
        localDay: '2026-10-04',
        xp: 20,
        accuracy: 0.74, // Below target
        reviews: [],
      },
    ];

    const result = learningReport({
      cards: {},
      importanceOf: mockImportanceOf,
      events,
      weekFirst,
      weekLast,
      now: baselineNow,
    });

    expect(result.accuracyWeek).toBe(0.74);
    expect(result.band).toBe('below');
  });

  it('assigns target band when accuracy is in [0.75, 0.85]', () => {
    const testCases = [
      { accuracy: 0.75, expected: 'target' as AccuracyBand },
      { accuracy: 0.80, expected: 'target' as AccuracyBand },
      { accuracy: 0.85, expected: 'target' as AccuracyBand },
    ];

    for (const { accuracy, expected } of testCases) {
      const events: SyncEvent[] = [
        {
          id: 'sess',
          type: 'session',
          createdAt: '2026-10-04T10:00:00Z',
          sessionKind: 'lesson',
          completedStep: true,
          localDay: '2026-10-04',
          xp: 20,
          accuracy,
          reviews: [],
        },
      ];

      const result = learningReport({
        cards: {},
        importanceOf: mockImportanceOf,
        events,
        weekFirst,
        weekLast,
        now: baselineNow,
      });

      expect(result.band).toBe(expected);
    }
  });

  it('assigns above band when accuracy > 0.85', () => {
    const events: SyncEvent[] = [
      {
        id: 'sess',
        type: 'session',
        createdAt: '2026-10-04T10:00:00Z',
        sessionKind: 'lesson',
        completedStep: true,
        localDay: '2026-10-04',
        xp: 20,
        accuracy: 0.8501,
        reviews: [],
      },
    ];

    const result = learningReport({
      cards: {},
      importanceOf: mockImportanceOf,
      events,
      weekFirst,
      weekLast,
      now: baselineNow,
    });

    expect(result.band).toBe('above');
  });

  it('ignores sessions outside the week', () => {
    const events: SyncEvent[] = [
      {
        id: 'sess-before',
        type: 'session',
        createdAt: '2026-10-03T10:00:00Z',
        sessionKind: 'lesson',
        completedStep: true,
        localDay: '2026-10-03', // Before weekFirst
        xp: 20,
        accuracy: 0.9,
        reviews: [{ itemId: 'word1', grade: 'good', at: '2026-10-03T10:00:00Z' }],
      },
      {
        id: 'sess-after',
        type: 'session',
        createdAt: '2026-10-11T10:00:00Z',
        sessionKind: 'lesson',
        completedStep: true,
        localDay: '2026-10-11', // After weekLast
        xp: 20,
        accuracy: 0.9,
        reviews: [{ itemId: 'word2', grade: 'good', at: '2026-10-11T10:00:00Z' }],
      },
    ];

    const result = learningReport({
      cards: {},
      importanceOf: mockImportanceOf,
      events,
      weekFirst,
      weekLast,
      now: baselineNow,
    });

    expect(result.strengthenedWeek).toBe(0);
    expect(result.accuracyWeek).toBeNull();
  });

  it('ignores warmup and unittest sessions for accuracy but counts their reviews', () => {
    const events: SyncEvent[] = [
      {
        id: 'warmup',
        type: 'session',
        createdAt: '2026-10-04T10:00:00Z',
        sessionKind: 'warmup',
        completedStep: false,
        localDay: '2026-10-04',
        xp: 5,
        accuracy: 0.5, // Should not count
        reviews: [
          { itemId: 'w1', grade: 'good', at: '2026-10-04T10:00:00Z', skill: 'production' },
        ],
      },
      {
        id: 'unittest',
        type: 'session',
        createdAt: '2026-10-05T10:00:00Z',
        sessionKind: 'unittest',
        completedStep: true,
        localDay: '2026-10-05',
        xp: 10,
        accuracy: 0.6, // Should not count
        reviews: [
          { itemId: 'w2', grade: 'good', at: '2026-10-05T10:00:00Z', skill: 'recognition' },
        ],
      },
    ];

    const result = learningReport({
      cards: {},
      importanceOf: mockImportanceOf,
      events,
      weekFirst,
      weekLast,
      now: baselineNow,
    });

    // Accuracy should be null (no lesson/review/checkpoint sessions)
    expect(result.accuracyWeek).toBeNull();
    // But reviews should count for strengthened and production
    expect(result.strengthenedWeek).toBe(2);
    expect(result.productionShare).toBe(0.5); // 1 production out of 2 with skills
  });
});
