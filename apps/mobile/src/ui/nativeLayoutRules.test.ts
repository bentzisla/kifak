import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/*
 * Rules the web e2e cannot see (two Android pitfalls from learner reports, and accessibility rules from the audit of
 * 2026-10-25). They are checked on the source.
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

  it('no literal white in a feature (a light glyph on a bright dark-mode colour fails 3:1; use an on*Fill token, audit UI-02)', () => {
    const offenders = files.flatMap(({ path, text }) => (path.startsWith('features/') && /['"]#(FFF|FFFFFF)['"]/i.test(text) ? [path] : []));
    expect(offenders).toEqual([]);
  });

  it('Button is a button to screen readers, with its disabled and busy state (audit UI-01)', () => {
    const button = files.find((f) => f.path === 'ui/Button.tsx')!.text;
    expect(button).toContain('accessibilityRole="button"');
    expect(button).toMatch(/accessibilityState=\{\{ disabled: isDisabled, busy: loading \}\}/);
  });

  it('the feedback sheet starts every Arabic answer at the start edge, beside its speaker (a centred short answer floated mid-sheet, a learner report 2026-12-13)', () => {
    // ArabicBlock centres by default (a prompt); in the sheet every label and note starts at the right edge.
    const sheet = files.find((f) => f.path === 'features/lesson/components/FeedbackSheet.tsx')!.text;
    const blocks = sheet.match(/<ArabicBlock\b[^>]*>/g) ?? [];
    expect(blocks.length).toBeGreaterThan(0);
    expect(blocks.filter((b) => !/\balign="start"/.test(b))).toEqual([]);
  });

  it('no dotted underline under Arabic (it reads as letter dots, audit LIVE-01)', () => {
    // WordGloss keeps a dotted idle mark for a Hebrew prompt word only.
    const offenders = files.flatMap(({ path, text }) =>
      path !== 'features/lesson/components/WordGloss.tsx' && /textDecorationStyle:[^,}]*'dotted'/.test(text) ? [path] : [],
    );
    expect(offenders).toEqual([]);
  });
});
