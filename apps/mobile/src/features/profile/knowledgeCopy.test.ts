import { describe, expect, it } from 'vitest';

import { canDoCount, canDoTitle, fadingHint, knowledgeTitle, spokenLine } from './knowledgeCopy';

describe('knowledge card copy (ADR 0016 §2)', () => {
  it('addresses the learner in their gender', () => {
    expect(knowledgeTitle('m')).toBe('מה אתה יודע');
    expect(knowledgeTitle('f')).toBe('מה את יודעת');
    expect(canDoTitle('m')).toBe('מה אתה יכול לעשות');
    expect(canDoTitle('f')).toBe('מה את יכולה לעשות');
  });

  it('says what is fading only when something is', () => {
    expect(fadingHint(0)).toBeNull();
    expect(fadingHint(1)).toContain('מילה אחת');
    expect(fadingHint(5)).toContain('5 מילים');
  });

  it('counts the speaking answers of the last seven days', () => {
    expect(spokenLine(0)).toContain('עוד לא');
    expect(spokenLine(1)).toContain('תרגיל דיבור אחד');
    expect(spokenLine(14)).toContain('14 תרגילי דיבור');
  });

  it('names how many units the can-do lines come from', () => {
    expect(canDoCount(1)).toBe('מיחידה אחת שסיימת');
    expect(canDoCount(3)).toBe('מ-3 יחידות שסיימת');
  });
});
