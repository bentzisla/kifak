import { describe, expect, it } from 'vitest';
import { applyImportance } from './write';

const flat = `# TODO(native): something
items:
- id: c.marhaba
  kind: chunk
  text:
    ar: مرحبا
  he:
  - שלום
  audio: []
  introducedIn: u01.l1
  reviewStatus: draft
- id: f.sabah_X
  kind: frame
  text:
    ar: صباح ___
  he:
  - בוקר ___
  introducedIn: u01.l3
  reviewStatus: draft
`;

const nested = `items:
  - id: w.wahed
    kind: word
    text:
      ar: واحد
    he:
      - אחד (1)
    importance: 5
    reviewStatus: draft
  - id: 'w.itnen'
    kind: word
    he:
      - שניים (2)
    reviewStatus: draft
`;

const tiers = new Map([
  ['c.marhaba', 1],
  ['f.sabah_X', 2],
  ['w.wahed', 4],
  ['w.itnen', 3],
]);

const added = (before: string, after: string) => {
  const a = before.split('\n');
  const b = after.split('\n');
  return { removed: a.filter((l) => !b.includes(l)), inserted: b.filter((l) => !a.includes(l)) };
};

describe('applyImportance', () => {
  it('inserts one line right after kind, at the item key indent', () => {
    const r = applyImportance(flat, tiers);
    expect(r.changed).toEqual(['c.marhaba', 'f.sabah_X']);
    expect(r.text.split('\n')).toContain('  importance: 1');
    const lines = r.text.split('\n');
    expect(lines[lines.indexOf('  kind: chunk') + 1]).toBe('  importance: 1');
    expect(lines[lines.indexOf('  kind: frame') + 1]).toBe('  importance: 2');
    expect(added(flat, r.text)).toEqual({ removed: [], inserted: ['  importance: 1', '  importance: 2'] });
  });

  it('handles the indented list style, quoted ids, and with force updates an existing line in place', () => {
    const r = applyImportance(nested, tiers, { force: true });
    expect(r.seen).toEqual(['w.wahed', 'w.itnen']);
    expect(added(nested, r.text)).toEqual({ removed: ['    importance: 5'], inserted: ['    importance: 4', '    importance: 3'] });
    const lines = r.text.split('\n');
    expect(lines[lines.indexOf("  - id: 'w.itnen'") + 2]).toBe('    importance: 3');
  });

  it('keeps a hand-curated importance line unless forced', () => {
    const r = applyImportance(nested, tiers);
    expect(r.changed).toEqual(['w.itnen']);
    expect(r.kept).toEqual(['w.wahed']);
    expect(r.text).toContain('    importance: 5');
    expect(r.text).not.toContain('    importance: 4');
    expect(added(nested, r.text)).toEqual({ removed: [], inserted: ['    importance: 3'] });
  });

  it('does not report a kept line when the tier already matches', () => {
    const r = applyImportance(nested, new Map([['w.wahed', 5]]));
    expect(r.kept).toEqual([]);
    expect(r.changed).toEqual([]);
  });

  it('is idempotent', () => {
    for (const src of [flat, nested]) {
      const once = applyImportance(src, tiers, { force: true });
      const twice = applyImportance(once.text, tiers, { force: true });
      expect(twice.text).toBe(once.text);
      expect(twice.changed).toEqual([]);
    }
  });

  it('leaves items without a tier alone and still reports them as seen', () => {
    const r = applyImportance(flat, new Map([['c.marhaba', 3]]));
    expect(r.seen).toEqual(['c.marhaba', 'f.sabah_X']);
    expect(r.changed).toEqual(['c.marhaba']);
    expect(r.text).not.toContain('importance: 2');
  });

  it('keeps CRLF line endings and the missing final newline', () => {
    const src = flat.replace(/\n/g, '\r\n').trimEnd();
    const r = applyImportance(src, tiers);
    expect(r.text).toContain('  kind: chunk\r\n  importance: 1\r\n');
    expect(r.text.endsWith('draft')).toBe(true);
    expect(r.text.replace(/\r\n/g, '\n').split('\r').length).toBe(1);
  });

  it('never touches lines other than the importance ones', () => {
    const r = applyImportance(flat, tiers);
    expect(r.text.split('\n').filter((l) => !/^\s*importance:/.test(l))).toEqual(flat.split('\n'));
  });

  it('refuses an item with no kind line', () => {
    expect(() => applyImportance('items:\n- id: w.x\n  he:\n  - a\n', new Map([['w.x', 1]]))).toThrow(/w\.x/);
  });
});
