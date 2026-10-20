import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/*
 * Two Android pitfalls the web e2e cannot see, both from learner reports. They are checked on the source.
 */
const SRC = fileURLToPath(new URL('..', import.meta.url));

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return tsxFiles(p);
    return p.endsWith('.tsx') ? [p] : [];
  });
}

const files = tsxFiles(SRC).map((p) => ({ path: relative(SRC, p).replace(/\\/g, '/'), text: readFileSync(p, 'utf8') }));

describe('native layout rules', () => {
  it("no text style aligns with a literal 'right' (React Native draws it at the LEFT edge under RTL; use textAlignStart)", () => {
    // A TextInput's `textAlign="right"` prop is not swapped, so only style values and computed alignments are matched.
    const offenders = files.flatMap(({ path, text }) =>
      /textAlign:\s*['"]right['"]|\?\s*'center'\s*:\s*'right'/.test(text) ? [path] : [],
    );
    expect(offenders).toEqual([]);
  });

  it('no Reanimated entering/exiting animation on a view that holds buttons (Android can strand the touch target)', () => {
    // LevelCard fades in a block of plain text only.
    const allowed = new Set(['features/learn/LevelCard.tsx']);
    const offenders = files.flatMap(({ path, text }) => (/\s(entering|exiting)=\{/.test(text) && !allowed.has(path) ? [path] : []));
    expect(offenders).toEqual([]);
  });
});
