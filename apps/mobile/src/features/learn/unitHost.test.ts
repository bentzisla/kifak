import type { Lesson } from '@app/content-schema';
import { describe, expect, it } from 'vitest';

import { unitHost } from './unitHost';

const dialogue = (...speakers: string[]) =>
  ({ id: 'x', exercises: [{ kind: 'dialogue', lines: speakers.map((speaker) => ({ speaker })) }] }) as unknown as Lesson;

describe('unitHost', () => {
  const art = (id: string) => id !== 'nobody';

  it('picks the character who speaks most, over lessons and the checkpoint', () => {
    expect(unitHost([dialogue('samira', 'user', 'abu_samir'), dialogue('abu_samir', 'user')], [{ speaker: 'abu_samir' }], art)).toBe('abu_samir');
  });
  it('a tie goes to whoever spoke first', () => {
    expect(unitHost([dialogue('karim', 'samira')], undefined, art)).toBe('karim');
  });
  it('ignores the learner, the narrator and characters without art', () => {
    expect(unitHost([dialogue('user', 'narrator', 'nobody', 'nobody', 'judy')], undefined, art)).toBe('judy');
    expect(unitHost([dialogue('user', 'narrator'), undefined], undefined, art)).toBeUndefined();
  });
});
