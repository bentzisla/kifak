// stale.mjs: a take Ben has not heard is made again when today's table or rules would send it differently.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newestTakes, staleLines } from './stale.mjs';

const line = (key, ar) => ({ key, ar, heTranslit: 'x' });
const textOf = (l) => ({ text: l.ar.replace('كول', 'كُلّ') });

test('newestTakes: the latest take of a key wins', () => {
  const n = newestTakes([
    { key: 'a', text: 'old', at: '2026-11-22T10:00:00Z' },
    { key: 'a', text: 'new', at: '2026-12-01T10:00:00Z' },
    { key: 'b', text: 'b', at: '2026-11-01T10:00:00Z' },
  ]);
  assert.equal(n.get('a').text, 'new');
  assert.equal(n.size, 2);
});

test('staleLines: a changed text is stale, a heard or excluded line is not, a line with no take is counted', () => {
  const lines = [line('a', 'كول يوم'), line('b', 'مرحبا'), line('c', 'كول'), line('d', 'لا'), line('a', 'كول يوم')];
  const takes = [
    { key: 'a', text: 'كول يوم', at: '1', where: 'v4/a.mp3' },
    { key: 'b', text: 'مرحبا', at: '1', where: 'v4/b.mp3' },
    { key: 'c', text: 'كول', at: '1', where: 'v4/c.mp3' },
  ];
  const { open, noTake, stale } = staleLines(lines, takes, textOf, new Set(['c']));
  assert.equal(open, 3);
  assert.equal(noTake, 1);
  assert.deepEqual(stale.map((s) => [s.line.key, s.then, s.now]), [['a', 'كول يوم', 'كُلّ يوم']]);
});
