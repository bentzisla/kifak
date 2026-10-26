#!/usr/bin/env node
// Unit pack tool: one self-contained YAML file <-> a whole unit under content/.
//   node tools/unit-pack/index.mjs import <pack.yaml> [--content content] [--out DIR] [--force] [--dry]
//   node tools/unit-pack/index.mjs export <unitId> [--content content] > pack.yaml
// Format: delegation/unit-pack/FORMAT.md. After an import run `pnpm validate-content`.
import fs from 'fs';
import path from 'path';
import { parse, parseDocument, stringify } from 'yaml';

const FORMAT = 'unit-pack/1';
const AR_TEXT_KEYS = ['ar', 'arVocalized', 'heTranslit', 'latTranslit', 'translitOverride', 'byGender'];
const ITEM_KEYS = ['id', 'kind', 'lesson', 'importance', 'he', 'pos', 'root', 'frequencyRank', 'acceptedVariants', 'msaContrast', 'hearAlso', 'heExamples', 'audio', 'tags', 'reviewStatus', 'note', ...AR_TEXT_KEYS, 'text'];
const SLUG = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;
// Every key a pack's `unit` may have. The importer writes each one it does not derive (TCP-01: `characterVoices` was dropped,
// so a u27+ unit could not round-trip); an unknown key is an error instead of being lost silently.
const UNIT_KEYS = ['id', 'dir', 'section', 'titleHe', 'goalHe', 'canDoHe', 'frames', 'grammarTip', 'cultureCards', 'checkpoint', 'characterVoices', 'openQuestions'];
const YAML_OPTS = { lineWidth: 0, indentSeq: false };

const args = process.argv.slice(2);
const cmd = args[0];
const flag = (name) => args.includes(`--${name}`);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const contentDir = path.resolve(opt('content', 'content'));
const readYaml = (f) => parse(fs.readFileSync(f, 'utf8'));
const fail = (msg) => {
  console.error(`ERROR: ${msg}`);
  process.exit(1);
};
const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));

function importPack() {
  const packFile = args[1];
  if (!packFile) fail('usage: import <pack.yaml>');
  const pack = readYaml(packFile);
  const errors = [];
  if (pack.format !== FORMAT) errors.push(`format must be "${FORMAT}"`);
  const u = pack.unit ?? {};
  for (const k of ['id', 'dir', 'section', 'titleHe', 'goalHe']) if (u[k] === undefined) errors.push(`unit.${k} is required`);
  for (const k of Object.keys(u)) if (!UNIT_KEYS.includes(k)) errors.push(`unit: unknown field "${k}" (known: ${UNIT_KEYS.join(', ')})`);
  // dir, unit id and lesson ids become file and folder names: plain slugs only (no separators, dots or '..').
  for (const [what, v] of [['unit.id', u.id], ['unit.dir', u.dir]]) {
    if (v !== undefined && !(typeof v === 'string' && SLUG.test(v))) errors.push(`${what} must be a plain slug like "u09-food" (lowercase a-z, 0-9, - or _), got ${JSON.stringify(v)}`);
  }
  const lessons = pack.lessons ?? [];
  for (const l of lessons) if (l.id !== undefined && !(typeof l.id === 'string' && SLUG.test(l.id))) errors.push(`lesson id must be a plain slug like "l1", got ${JSON.stringify(l.id)}`);
  const lessonIds = new Set(lessons.map((l) => l.id));
  const vocab = pack.vocab ?? [];
  const seen = new Set();
  for (const it of vocab) {
    const where = `vocab ${it.id ?? '?'}`;
    if (seen.has(it.id)) errors.push(`${where}: duplicate id`);
    seen.add(it.id);
    if (!it.kind) errors.push(`${where}: kind is required`);
    if (!it.ar && !it.text) errors.push(`${where}: ar is required`);
    if (!it.heTranslit && !it.text) errors.push(`${where}: heTranslit is required`);
    if (!it.he || (Array.isArray(it.he) && it.he.length === 0)) errors.push(`${where}: he (Hebrew meaning) is required`);
    if (!lessonIds.has(it.lesson)) errors.push(`${where}: lesson "${it.lesson}" is not one of the pack lessons`);
    for (const k of Object.keys(it)) if (!ITEM_KEYS.includes(k)) errors.push(`${where}: unknown field "${k}"`);
  }
  for (const l of lessons) {
    if (!l.id || !l.type) errors.push(`lesson ${l.id ?? '?'}: id and type are required`);
    if (typeof l.titleHe !== 'string' || !l.titleHe.trim()) errors.push(`lesson ${l.id ?? '?'}: titleHe (a short Hebrew name for Learn, 2-4 words) is required`);
    if (!Array.isArray(l.exercises)) errors.push(`lesson ${l.id}: exercises must be a list`);
  }
  if (errors.length) fail(`pack is not valid:\n  - ${errors.join('\n  - ')}`);

  const uid = u.id;
  const lexicon = vocab.map((it) => {
    const text = it.text ?? pick(it, AR_TEXT_KEYS);
    return {
      id: it.id,
      kind: it.kind,
      text,
      he: Array.isArray(it.he) ? it.he : [it.he],
      ...pick(it, ['importance', 'pos', 'root', 'frequencyRank', 'acceptedVariants', 'msaContrast', 'hearAlso', 'heExamples']),
      audio: it.audio ?? [],
      introducedIn: `${uid}.${it.lesson}`,
      tags: it.tags ?? [uid],
      reviewStatus: it.reviewStatus ?? 'draft',
    };
  });
  const unit = {
    id: uid,
    section: u.section,
    titleHe: u.titleHe,
    goalHe: u.goalHe,
    ...(u.canDoHe ? { canDoHe: u.canDoHe } : {}),
    frames: u.frames ?? vocab.filter((i) => i.kind === 'frame').map((i) => i.id),
    newItems: vocab.filter((i) => i.kind !== 'frame').map((i) => i.id),
    ...(u.grammarTip ? { grammarTip: u.grammarTip } : {}),
    ...(u.cultureCards ? { cultureCards: u.cultureCards } : {}),
    lessons: lessons.map((l) => l.id),
    ...(u.checkpoint ? { checkpoint: u.checkpoint } : {}),
    ...(u.characterVoices !== undefined ? { characterVoices: u.characterVoices } : {}),
  };
  const lessonDocs = lessons.map((l) => ({
    id: `${uid}.${l.id}`,
    type: l.type,
    titleHe: l.titleHe,
    newItems: vocab.filter((i) => i.lesson === l.id).map((i) => i.id),
    reviewItems: l.review ?? [],
    exercises: l.exercises,
  }));

  const todo = (u.openQuestions ?? []).map((q) => `# TODO(native): ${q}\n`).join('');
  const files = new Map();
  files.set(path.join('lexicon', `items.${uid}.yaml`), stringify({ items: lexicon }, YAML_OPTS));
  files.set(path.join('units', u.dir, 'unit.yaml'), todo + stringify(unit, YAML_OPTS));
  for (const l of lessonDocs) files.set(path.join('units', u.dir, `${l.id.split('.')[1]}.yaml`), stringify(l, YAML_OPTS));

  const outDir = opt('out') ? path.resolve(opt('out')) : contentDir;
  const real = !opt('out');
  if (real && !flag('force')) {
    if (fs.existsSync(path.join(contentDir, 'units', u.dir))) fail(`content/units/${u.dir} already exists (use --force to overwrite)`);
    const taken = new Set();
    for (const f of fs.readdirSync(path.join(contentDir, 'lexicon')).filter((n) => /^items.*\.yaml$/.test(n) && n !== `items.${uid}.yaml`)) {
      for (const it of readYaml(path.join(contentDir, 'lexicon', f))?.items ?? []) taken.add(it.id);
    }
    const dup = vocab.filter((i) => taken.has(i.id)).map((i) => i.id);
    if (dup.length) fail(`these ids already exist in the lexicon (reuse them via review/exercises instead of redefining): ${dup.join(', ')}`);
  }

  // With --force, lesson files of the unit that the pack no longer has are removed (everything but unit.yaml and the pack's lessons).
  const stale = [];
  if (flag('force')) {
    const unitDir = path.join(outDir, 'units', u.dir);
    if (fs.existsSync(unitDir)) {
      for (const n of fs.readdirSync(unitDir)) {
        if (/\.yaml$/.test(n) && !files.has(path.join('units', u.dir, n))) stale.push(path.join('units', u.dir, n));
      }
    }
  }

  // Registration is computed first (so a missing section fails before anything is written) and applied last.
  const registrations = real ? [...planCourse(u), ...planCharacters(pack.characters ?? [])] : [];

  if (flag('dry')) {
    console.log([...files.keys()].join('\n'));
    for (const rel of stale) console.log(`(would remove) ${rel}`);
    for (const r of registrations) console.log(`(would update) ${path.relative(contentDir, r.file)}`);
    return;
  }

  // All-or-nothing: every file touched is remembered with its previous content and restored if a write fails.
  const undo = [];
  const write = (f, text) => {
    const existed = fs.existsSync(f);
    undo.push({ f, before: existed ? fs.readFileSync(f) : null });
    if (!existed) {
      let d = path.dirname(f);
      const made = [];
      while (!fs.existsSync(d)) {
        made.push(d);
        d = path.dirname(d);
      }
      undo[undo.length - 1].dirs = made;
      fs.mkdirSync(path.dirname(f), { recursive: true });
    }
    fs.writeFileSync(f, text);
  };
  try {
    for (const [rel, text] of files) write(path.join(outDir, rel), text);
    for (const rel of stale) {
      const f = path.join(outDir, rel);
      undo.push({ f, before: fs.readFileSync(f) });
      fs.rmSync(f);
    }
    for (const r of registrations) write(r.file, r.text);
  } catch (e) {
    for (const { f, before, dirs } of undo.reverse()) {
      try {
        if (before === null) fs.rmSync(f, { force: true });
        else fs.writeFileSync(f, before);
        for (const d of dirs ?? []) fs.rmSync(d, { recursive: true, force: true });
      } catch {}
    }
    fail(`import failed and was rolled back: ${e.message}`);
  }
  for (const rel of stale) console.log(`Removed ${rel} (not in the pack)`);
  console.log(`Imported ${uid}: ${vocab.length} items, ${lessons.length} lessons -> ${outDir}`);
  console.log('Next: node tools/validate-content/index.mjs content');
}

// Returns [{file, text}] edits to apply (empty when nothing changes); never writes.
function planCourse(u) {
  const f = path.join(contentDir, 'course.yaml');
  const doc = parseDocument(fs.readFileSync(f, 'utf8'));
  const sections = doc.get('sections');
  const section = sections.items.find((s) => s.get('id') === u.section);
  if (!section) fail(`course.yaml has no section ${u.section}; add it first`);
  const units = section.get('units');
  const existing = units.items.find((x) => x.get('id') === u.id);
  if (existing) {
    if (existing.get('dir') === u.dir) return [];
    existing.set('dir', u.dir);
  } else {
    units.add(doc.createNode({ id: u.id, titleHe: u.titleHe, dir: u.dir }));
  }
  return [{ file: f, text: doc.toString({ lineWidth: 0, indentSeq: false }) }];
}

function planCharacters(chars) {
  if (!chars.length) return [];
  const f = path.join(contentDir, 'characters.yaml');
  const doc = parseDocument(fs.readFileSync(f, 'utf8'));
  const list = doc.get('characters');
  const have = new Set(list.items.map((c) => c.get('id')));
  let added = 0;
  for (const c of chars) {
    if (!have.has(c.id)) {
      list.add(doc.createNode(c));
      added++;
    }
  }
  return added ? [{ file: f, text: doc.toString({ lineWidth: 0, indentSeq: false }) }] : [];
}

function exportPack() {
  const uid = args[1];
  if (!uid) fail('usage: export <unitId>');
  const unitsDir = path.join(contentDir, 'units');
  const dir = fs.readdirSync(unitsDir).find((d) => fs.existsSync(path.join(unitsDir, d, 'unit.yaml')) && readYaml(path.join(unitsDir, d, 'unit.yaml')).id === uid);
  if (!dir) fail(`unit ${uid} not found`);
  const unit = readYaml(path.join(unitsDir, dir, 'unit.yaml'));
  const lex = new Map();
  for (const f of fs.readdirSync(path.join(contentDir, 'lexicon')).filter((n) => /^items.*\.yaml$/.test(n))) {
    for (const it of readYaml(path.join(contentDir, 'lexicon', f))?.items ?? []) lex.set(it.id, it);
  }
  const lessonDocs = unit.lessons.map((l) => readYaml(path.join(unitsDir, dir, `${l}.yaml`)));
  // Frames are usually listed in lessons' newItems, but older units (u01) keep them only in unit.frames.
  const vocabIds = [...new Set([...lessonDocs.flatMap((d) => d.newItems), ...(unit.frames ?? [])])];
  const vocab = vocabIds.map((id) => {
    const it = lex.get(id);
    if (!it) fail(`lexicon item ${id} missing`);
    return {
      id: it.id,
      kind: it.kind,
      lesson: it.introducedIn.split('.')[1],
      ...it.text,
      he: it.he,
      ...pick(it, ['importance', 'pos', 'root', 'frequencyRank', 'acceptedVariants', 'msaContrast', 'hearAlso', 'heExamples']),
      ...(JSON.stringify(it.tags ?? [uid]) !== JSON.stringify([uid]) ? { tags: it.tags } : {}),
      ...(it.audio?.length ? { audio: it.audio } : {}),
      ...(it.reviewStatus !== 'draft' ? { reviewStatus: it.reviewStatus } : {}),
    };
  });
  const lessons = unit.lessons.map((l, i) => ({ id: l, type: lessonDocs[i].type, ...(lessonDocs[i].titleHe ? { titleHe: lessonDocs[i].titleHe } : {}), review: lessonDocs[i].reviewItems, exercises: lessonDocs[i].exercises }));
  const { lessons: _l, newItems: _n, id, section, titleHe, goalHe, ...rest } = unit;
  const pack = { format: FORMAT, unit: { id, dir, section, titleHe, goalHe, ...rest }, vocab, lessons };
  process.stdout.write(stringify(pack, YAML_OPTS));
}

if (cmd === 'import') importPack();
else if (cmd === 'export') exportPack();
else fail('usage: import <pack.yaml> | export <unitId>');
