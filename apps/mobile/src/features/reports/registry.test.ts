import { describe, expect, it } from 'vitest';

import { currentLessonContext, registerLessonContext } from './registry';

const facts = { lessonId: 'u01.l1', exerciseKind: 'speak' };

describe('the lesson context registry', () => {
  it('knows nothing outside a lesson', () => {
    expect(currentLessonContext()).toBeNull();
  });

  it('answers with what the registered player says now', () => {
    let kind = 'speak';
    const off = registerLessonContext(() => ({ ...facts, exerciseKind: kind }));
    expect(currentLessonContext()?.exerciseKind).toBe('speak');
    kind = 'type_ar';
    expect(currentLessonContext()?.exerciseKind).toBe('type_ar');
    off();
    expect(currentLessonContext()).toBeNull();
  });

  it('an old registration cannot remove a newer one', () => {
    const off1 = registerLessonContext(() => facts);
    const off2 = registerLessonContext(() => ({ ...facts, lessonId: 'u02.l1' }));
    off1();
    expect(currentLessonContext()?.lessonId).toBe('u02.l1');
    off2();
    expect(currentLessonContext()).toBeNull();
  });

  it('a provider that throws counts as no lesson', () => {
    const off = registerLessonContext(() => {
      throw new Error('x');
    });
    expect(currentLessonContext()).toBeNull();
    off();
  });
});
