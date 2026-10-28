import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkPnpmCommand, codeSpans, formatProblem, lintRepo, linkTargets, scanLines } from './lint.mjs';

/** Builds a throwaway repo from { relPath: content } (objects are written as JSON). */
function fixture(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'doc-lint-'));
  const base = {
    'package.json': { name: 'root', scripts: { check: 'x', 'tts:generate': 'x', deploy: 'x' } },
    'pnpm-workspace.yaml': 'packages:\n  - apps/*\n  - tools/*\n',
    'apps/mobile/package.json': { name: '@app/mobile', scripts: { test: 'x', 'export:web': 'x', deploy: 'x' } },
    'tools/build-packs/package.json': { name: 'build-packs', scripts: { build: 'x' } },
    'apps/mobile/src/ui/tokens.ts': '',
    'apps/mobile/src/features/lesson/[id].tsx': '',
    'docs/04-curriculum.md': '# x\n',
    'docs/curriculum/u01.md': '',
    'docs/curriculum/u02.md': '',
  };
  for (const [rel, content] of Object.entries({ ...base, ...files })) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, typeof content === 'string' ? content : JSON.stringify(content));
  }
  return root;
}

/** Lints one markdown body placed at docs/test.md; returns the messages. */
function lint(md, extra = {}, opts) {
  const root = fixture({ 'docs/test.md': md, ...extra });
  try {
    return lintRepo(root, opts).map((p) => p.message);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('links: existing relative targets are fine, anchors and line suffixes are stripped', () => {
  assert.deepEqual(lint('[a](04-curriculum.md) [b](04-curriculum.md#sec) [c](curriculum/) [d](../apps/mobile/src/ui/tokens.ts:42)'), []);
});

test('links: a missing target is reported with its resolved path', () => {
  const out = lint('See [x](missing.md) and [y](../apps/nope/readme.md#top).');
  assert.equal(out.length, 2);
  assert.match(out[0], /broken link: missing\.md \(no docs\/missing\.md\)/);
  assert.match(out[1], /apps\/nope\/readme\.md/);
});

test('links: http, mailto, anchor-only, absolute and code-span links are ignored', () => {
  assert.deepEqual(lint('[a](https://example.com/x) [b](mailto:a@b.c) [c](#top) [d](/abs/path) `[e](nothing.md)`'), []);
  assert.deepEqual(lint('```\n[e](nothing.md)\n```'), []);
});

test('links: reference definitions are checked', () => {
  assert.equal(lint('[x]: missing.md').length, 1);
  assert.deepEqual(lint('[x]: 04-curriculum.md'), []);
});

test('paths: existing files and directories in code spans are fine', () => {
  assert.deepEqual(lint('`apps/mobile/src/ui/tokens.ts` `apps/mobile/src/ui/` `apps/mobile/src/ui/tokens.ts:12` `docs/04-curriculum.md §3`, `apps/mobile/src/features/lesson/[id].tsx`.'), []);
});

test('paths: a missing path is reported', () => {
  const out = lint('Moved: `apps/mobile/src/ui/old.ts`, also `packages/ui` and `docs/gone.md:7`.');
  assert.deepEqual(out, [
    'path does not exist: apps/mobile/src/ui/old.ts',
    'path does not exist: packages/ui',
    'path does not exist: docs/gone.md',
  ]);
});

test('paths: only the known top-level directories are checked', () => {
  assert.deepEqual(lint('`src/missing.ts` `foo/bar.md` `tts-samples/x` `README.md` `apps` `https://x/apps/y`'), []);
});

test('paths: globs, placeholders, alternations and ellipses match when something matches', () => {
  assert.deepEqual(
    lint(
      [
        '`apps/mobile/src/*/tokens.ts`',
        '`apps/mobile/src/**/tokens.ts`',
        '`docs/curriculum/uNN.md`',
        '`docs/curriculum/<unit>.md`',
        '`docs/curriculum/{u01,u02}.md`',
        '`docs/curriculum/{{UNIT_ID}}.md`',
        '`docs/curriculum/uXX.md`',
        '`apps/mobile/…/tokens.ts`',
        '`apps/mobile/.../tokens.ts`',
      ].join('\n'),
    ),
    [],
  );
});

test('paths: a pattern that matches nothing is reported', () => {
  assert.deepEqual(lint('`apps/mobile/src/*/missing.ts` `docs/nothing/uNN.md` `docs/curriculum/{x,y}.md`'), [
    'no repo path matches pattern apps/mobile/src/*/missing.ts',
    'no repo path matches pattern docs/nothing/uNN.md',
    'no repo path matches pattern docs/curriculum/{x,y}.md',
  ]);
});

test('paths: generated, android and ios output is never checked', () => {
  assert.deepEqual(lint('`generated/content/course.json` `apps/mobile/android/app/build.gradle` `apps/mobile/ios/Pods` `apps/mobile/node_modules/x`'), []);
});

test('paths: fenced blocks are not scanned for paths', () => {
  assert.deepEqual(lint('```\napps/mobile/src/ui/old.ts\n```'), []);
});

test('pnpm: root scripts, filtered scripts and run forms that exist are fine', () => {
  assert.deepEqual(
    lint(
      [
        '`pnpm check` `pnpm tts:generate --revoice-all` `pnpm --filter @app/mobile test` `pnpm -F @app/mobile export:web`',
        '`pnpm --filter=build-packs build` `pnpm --filter @app/mobile run test` `pnpm -r --if-present test` `pnpm -r export:web`',
        '`pnpm install` `pnpm add -D x` `pnpm --filter @app/mobile exec vitest run` `pnpm dlx x` `pnpm run`',
        '```bash',
        'E2E=1 pnpm --filter @app/mobile export:web && pnpm check   # comment pnpm nothing',
        'cd x && pnpm check; pnpm tts:generate',
        '```',
      ].join('\n'),
    ),
    [],
  );
});

test('pnpm: a missing root script, filtered script, run target or package is reported', () => {
  const out = lint(
    [
      '`pnpm nothing`',
      '`pnpm --filter @app/mobile build`',
      '`pnpm --filter build-packs run test`',
      '`pnpm --filter @app/ghost test`',
      '`pnpm -r nothing`',
      '`pnpm run gone`',
      '```',
      'pnpm missing-in-block',
      '```',
    ].join('\n'),
  );
  assert.deepEqual(out, [
    'root package.json has no script "nothing"',
    '@app/mobile has no script "build"',
    'build-packs has no script "test"',
    'no workspace package named @app/ghost',
    'no workspace package or the root defines the script "nothing"',
    'root package.json has no script "gone"',
    'root package.json has no script "missing-in-block"',
  ]);
});

test('pnpm: deploy is the builtin; flagged only when the package has a deploy script', () => {
  const out = lint('`pnpm --filter @app/mobile deploy` `pnpm deploy` `pnpm --filter build-packs deploy` `pnpm --filter @app/mobile run deploy`');
  assert.equal(out.length, 2);
  assert.match(out[0], /--filter @app\/mobile deploy.*builtin.*run deploy/);
  assert.match(out[1], /`pnpm deploy`.*builtin/);
});

test('pnpm: uninterpretable forms are skipped', () => {
  assert.deepEqual(
    lint('`pnpm --filter "./apps/*" nothing` `pnpm --filter ...@app/mobile nothing2` `pnpm -C apps/mobile nothing3` `pnpm <script>` `pnpm …` `use pnpm nothing` `pnpm`'),
    [],
  );
});

test('pnpm: checkPnpmCommand returns the offending text', () => {
  const ws = { rootScripts: new Set(['a']), packages: new Map(), allScripts: new Set(['a']) };
  assert.deepEqual(checkPnpmCommand('pnpm a && pnpm b', ws).map((p) => p.text), ['pnpm b']);
});

test('scope: adr, plans and audit are skipped, README and CLAUDE.md are read', () => {
  const bad = '`docs/gone.md`';
  assert.deepEqual(lint('ok', { 'docs/adr/0001.md': bad, 'docs/plans/p.md': bad, 'docs/audit/a/README.md': bad, 'node_modules/x/README.md': bad, 'generated/x.md': bad }), []);
  const root = fixture({ 'CLAUDE.md': bad, 'README.md': bad, 'apps/mobile/README.md': bad, 'delegation/a.md': bad, '.cursor/agents/b.md': bad });
  try {
    const files = lintRepo(root).map((p) => p.file).sort();
    assert.deepEqual(files, ['.cursor/agents/b.md', 'CLAUDE.md', 'README.md', 'apps/mobile/README.md', 'delegation/a.md']);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('allowlist: a matching entry silences a problem; an unused entry is reported', () => {
  const allow = [{ file: 'docs/test.md', text: 'docs/gone.md', reason: 'planned' }];
  assert.deepEqual(lint('`docs/gone.md`', {}, { allow }), []);
  const out = lint('fine', {}, { allow });
  assert.equal(out.length, 1);
  assert.match(out[0], /unused allowlist entry/);
});

test('helpers: fenced block tracking, code spans and link targets', () => {
  const lines = [...scanLines('a\n```js\nb\n```\nc\n````\n```\n````\nd')].map((l) => l.fenced);
  assert.deepEqual(lines, [false, true, true, true, false, true, true, true, false]);
  assert.deepEqual(codeSpans('x `a` y ``b ` c`` z').map((s) => s.content), ['a', 'b ` c']);
  assert.deepEqual(linkTargets('[a](x.md) ![i](y.png "t") `[n](z.md)` [r](<w v.md>)'), ['x.md', 'y.png', 'w v.md']);
  assert.equal(formatProblem({ file: 'a.md', line: 3, message: 'm' }), 'a.md:3 m');
});

test('the real repo has no documentation problems', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const problems = lintRepo(root).map(formatProblem);
  assert.deepEqual(problems, []);
});

test('ADRs: an Amends line needs the matching Amended by line and index row (DOC-12)', () => {
  const a = '# ADR 0001 · A\n\n- Status: accepted\n\n## Decision\n';
  const b = '# ADR 0002 · B\n\n- Status: accepted\n- Amends: [ADR 0001](0001-a.md) §1. **Not** amended: [ADR 0003](0003-c.md).\n\n## Decision\n';
  const c = '# ADR 0003 · C\n\n- Status: accepted\n\n## Decision\n';
  const index = (by) =>
    `| ADR | Accepted | In force | Amends | Amended by |\n|---|---|---|---|---|\n| [0001](0001-a.md) | x | x | | ${by} |\n| [0002](0002-b.md) | x | x | 0001 | |\n| [0003](0003-c.md) | x | x | | |\n`;
  const lint = (files) => lintRepo(fixture(files), { allow: [] }).filter((p) => p.file.startsWith('docs/adr/'));
  const missing = lint({ 'docs/adr/0001-a.md': a, 'docs/adr/0002-b.md': b, 'docs/adr/0003-c.md': c, 'docs/adr/README.md': index('0002') });
  assert.deepEqual(missing.map((p) => p.message), ['no "- Amended by:" line in the header; ADR 0002 amends it']);
  const a2 = a.replace('- Status: accepted\n', '- Status: accepted\n- Amended by: [ADR 0002](0002-b.md).\n');
  assert.deepEqual(lint({ 'docs/adr/0001-a.md': a2, 'docs/adr/0002-b.md': b, 'docs/adr/0003-c.md': c, 'docs/adr/README.md': index('0002') }), []);
  const stale = lint({ 'docs/adr/0001-a.md': a2, 'docs/adr/0002-b.md': b, 'docs/adr/0003-c.md': c, 'docs/adr/README.md': index('') });
  assert.deepEqual(stale.map((p) => p.message), ['ADR 0001: "Amended by" should be 0002']);
});
