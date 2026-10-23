import { describe, expect, it } from 'vitest';

import { slashAlternatives } from './alternatives';
import { subjectDrop } from './subject-drop';

describe('subjectDrop', () => {
  it('drops a pronoun before a verb marked for that person', () => {
    expect(subjectDrop('أنا صرت تعبان بعد الشغل.')).toBe('صرت تعبان بعد الشغل.');
    expect(subjectDrop('أنا ما بشتغل اليوم.')).toBe('ما بشتغل اليوم.');
    expect(subjectDrop('أنا مش رح أروح على الشغل.')).toBe('مش رح أروح على الشغل.');
    expect(subjectDrop('أنا لسّا ما أكلت')).toBe('لسّا ما أكلت');
    expect(subjectDrop('هو بيكتب')).toBe('بيكتب');
    expect(subjectDrop('هي بتشتغل في حيفا')).toBe('بتشتغل في حيفا');
    expect(subjectDrop('إنتِ بتكتبي')).toBe('بتكتبي');
    expect(subjectDrop('إحنا رحنا على البحر')).toBe('رحنا على البحر');
    expect(subjectDrop('هم كتبوا')).toBe('كتبوا');
    expect(subjectDrop('أنا بدّي قهوة')).toBe('بدّي قهوة');
  });

  it('keeps the pronoun of a nominal sentence or an unmarked verb', () => {
    expect(subjectDrop('أنا تعبان.')).toBeUndefined();
    expect(subjectDrop('أنا أكبر من أخوي، وأختي أزغر من أخوي')).toBeUndefined();
    expect(subjectDrop('أنا مش كسلان.')).toBeUndefined();
    expect(subjectDrop('أنا مهندس من تل أبيب')).toBeUndefined();
    expect(subjectDrop('أنا بنت')).toBeUndefined();
    expect(subjectDrop('هو كتب')).toBeUndefined();
    expect(subjectDrop('أنا')).toBeUndefined();
    expect(subjectDrop('كريم أكل حمص')).toBeUndefined();
  });
});

describe('slashAlternatives', () => {
  it('splits "A / B" and nothing else', () => {
    expect(slashAlternatives('ما بوجعني / ما بتوجعني')).toEqual(['ما بوجعني', 'ما بتوجعني']);
    expect(slashAlternatives('بوجعني ___ / بتوجعني ___')).toEqual([]);
    expect(slashAlternatives('رايح/رايحة')).toEqual([]);
    expect(slashAlternatives('ما بوجعني')).toEqual([]);
  });
});
