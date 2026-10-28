// The authoring briefs are tested like code (audit DOC-03, TCP-01): the example pack that delegation/unit-pack/FORMAT.md
// tells models to copy imports into the real course and validates with 0 errors, a u27+ unit survives export -> import
// (characterVoices), and TEMPLATE.yaml only uses fields the importer knows.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse, stringify } from 'yaml';
import { validate } from '../validate-content/index.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');
const tool = join(here, 'index.mjs');
const packDir = join(repo, 'delegation', 'unit-pack');

/** A copy of content/ without unit `uid` (its folder and its own lexicon items), so a pack of it can be imported fresh. */
function contentWithout(uid, pack) {
  const tmp = mkdtempSync(join(tmpdir(), 'unit-pack-'));
  const content = join(tmp, 'content');
  cpSync(join(repo, 'content'), content, { recursive: true });
  rmSync(join(content, 'units', pack.unit.dir), { recursive: true, force: true });
  const ids = new Set(pack.vocab.map((v) => v.id));
  for (const f of readdirSync(join(content, 'lexicon')).filter((n) => /^items.*\.yaml$/.test(n))) {
    const p = join(content, 'lexicon', f);
    const data = parse(readFileSync(p, 'utf8'));
    const items = (data?.items ?? []).filter((it) => !ids.has(it.id));
    if (items.length !== (data?.items ?? []).length) writeFileSync(p, stringify({ ...data, items }));
  }
  return { tmp, content };
}

/** Imports `packFile` into a copy of the course without its unit and returns the validator's errors. */
function importAndValidate(packFile) {
  const pack = parse(readFileSync(packFile, 'utf8'));
  const { tmp, content } = contentWithout(pack.unit.id, pack);
  try {
    execFileSync(process.execPath, [tool, 'import', packFile, '--content', content], { stdio: 'pipe' });
    return { pack, content, errors: validate(content).errors, unitYaml: parse(readFileSync(join(content, 'units', pack.unit.dir, 'unit.yaml'), 'utf8')) };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

const show = (errors) => errors.slice(0, 10).map((e) => `${e.file} ${e.path}: ${e.message}`).join('\n');

test('example-u03.pack.yaml imports into the course and validates with 0 errors', () => {
  const { errors, pack } = importAndValidate(join(packDir, 'example-u03.pack.yaml'));
  assert.deepEqual(show(errors), '', 'refresh it with: node tools/unit-pack/index.mjs export u03 > delegation/unit-pack/example-u03.pack.yaml');
  // It shows what the validator requires since ADR 0019 and ADR 0021, so a model copying it does not miss them.
  const kinds = pack.lessons.flatMap((l) => l.exercises.map((e) => e.kind));
  assert.ok(kinds.filter((k) => k === 'say_he_to_ar').length >= 7, 'the example has say_he_to_ar in every lesson from l2');
  assert.ok(pack.lessons.some((l) => l.exercises.some((e) => e.kind === 'dialogue' && e.lines.some((x) => x.userTask === 'say'))), 'the example has a dialogue say line');
});

test('a characterVoices unit (u27) survives export -> import (TCP-01)', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'unit-pack-u27-'));
  try {
    const packFile = join(tmp, 'u27.pack.yaml');
    writeFileSync(packFile, execFileSync(process.execPath, [tool, 'export', 'u27', '--content', join(repo, 'content')]));
    const { errors, unitYaml } = importAndValidate(packFile);
    assert.equal(unitYaml.characterVoices, true);
    assert.deepEqual(show(errors), '');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('TEMPLATE.yaml uses only fields the importer knows (its FILLs are left for the validator)', () => {
  const out = mkdtempSync(join(tmpdir(), 'unit-pack-tpl-'));
  try {
    const r = spawnSync(process.execPath, [tool, 'import', join(packDir, 'TEMPLATE.yaml'), '--out', out, '--dry'], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test('an unknown unit field is an import error, not lost silently', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'unit-pack-bad-'));
  try {
    const pack = parse(readFileSync(join(packDir, 'TEMPLATE.yaml'), 'utf8'));
    pack.unit.charVoices = true;
    const packFile = join(tmp, 'bad.pack.yaml');
    writeFileSync(packFile, stringify(pack));
    const r = spawnSync(process.execPath, [tool, 'import', packFile, '--out', join(tmp, 'out'), '--dry'], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /unit: unknown field "charVoices"/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
