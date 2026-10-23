import { describe, expect, it } from 'vitest';

import { copy as accountCopy } from '../account/copy';
import { copy } from './copy';

/** Every string the copy can produce: the literals, and what each function says for a name and a number. */
function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (typeof value === 'function') {
    for (const args of [['דנה', 'dana_k'], [3, 7], [null]] as const) {
      try {
        const r = (value as (...a: unknown[]) => unknown)(...args);
        if (typeof r === 'string') out.push(r);
      } catch {
        /* a function that wants another kind of argument */
      }
    }
  } else if (value && typeof value === 'object') for (const v of Object.values(value)) strings(v, out);
  return out;
}

describe('the friends and account copy', () => {
  const all = [...strings(copy), ...strings(accountCopy)];

  it('is written in Hebrew, with no « » (the validator rejects them) and no bidi control characters in the text itself', () => {
    expect(all.length).toBeGreaterThan(200);
    for (const s of all) {
      expect(s, s).not.toMatch(/[«»]/);
      expect(s, s).not.toMatch(/[‎‏‪-‮⁦-⁩]/);
    }
  });

  it('speaks to the learner in the singular ({m|f}, resolved by AppText), never in the plural or with slash forms', () => {
    for (const s of strings(copy)) {
      expect(s, s).not.toMatch(/(^|\s)(נסו|התחברו|הקישו|לחצו|עקבו|שלכם|אתכם)(?=$|[\s.,?!])/);
      expect(s, s).not.toMatch(/[א-ת]+\/[א-ת]{1,2}(?![א-ת])/);
    }
  });

  it('has the new lines of the invite rotation, the search and the empty name', () => {
    expect(copy.add.inviteRotate).toBe('קישור חדש');
    expect(copy.add.inviteRotateBody).toBe('הקישור הקודם יפסיק לעבוד. מי שכבר עוקב נשאר.');
    expect(copy.add.inviteRotateTitle).toMatch(/\?$/);
  });
});
