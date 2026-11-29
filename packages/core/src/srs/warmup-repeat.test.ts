import { describe, expect, it } from 'vitest';
import { newCard, review, settleRecognitionGrade } from './fsrs';
import { pickWarmupItems } from './neglect';

// Regression: the warm-up's "never graded since its intro" rule (ADR 0012 §4) picks an item that is not due yet. Its
// warm-up exercise is usually a recognition one, and a recognition-only `hard` on a card that is not due changed nothing
// (decision D10), so the item stayed "never graded" and came back in every lesson until its due date.
describe('warm-up of a never-graded item', () => {
  const intro = new Date('2026-11-01T10:00:00Z');
  const card = review(newCard(intro), 'good', intro);
  const importanceOf = () => 3 as const;

  it('stops picking it once it was recognised in a warm-up', () => {
    const lessons = ['2026-11-02T08:00:00Z', '2026-11-02T09:00:00Z', '2026-11-02T10:00:00Z'];
    const now = new Date('2026-11-02T11:00:00Z');
    expect(pickWarmupItems([{ itemId: 'w.x', card }], now, 3, { importanceOf, lessonCompletedAt: lessons }).map((s) => s.itemId)).toEqual(['w.x']);
    const grade = settleRecognitionGrade('hard', true, card);
    expect(grade).toBe('good');
    const after = review(card, grade, now);
    expect(after.reps).toBe(2);
    const later = new Date('2026-11-02T12:00:00Z');
    expect(pickWarmupItems([{ itemId: 'w.x', card: after }], later, 3, { importanceOf, lessonCompletedAt: [...lessons, now.toISOString()] })).toEqual([]);
  });

  it('waits a day after the intro (a same-day grade would not count)', () => {
    const lessons = ['2026-11-01T11:00:00Z', '2026-11-01T12:00:00Z', '2026-11-01T13:00:00Z'];
    expect(pickWarmupItems([{ itemId: 'w.x', card }], new Date('2026-11-01T14:00:00Z'), 3, { importanceOf, lessonCompletedAt: lessons })).toEqual([]);
    expect(pickWarmupItems([{ itemId: 'w.x', card }], new Date('2026-11-02T10:00:00Z'), 3, { importanceOf, lessonCompletedAt: lessons }).map((s) => s.itemId)).toEqual(['w.x']);
  });

  it('keeps a recognition-only hard on a card that already had a graded answer', () => {
    const graded = review(card, 'good', new Date('2026-11-04T10:00:00Z'));
    expect(settleRecognitionGrade('hard', true, graded)).toBe('hard');
  });
});
