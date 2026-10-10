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
const ITEM_KEYS = ['id', 'kind', 'lesson', 'he', 'pos', 'root', 'frequencyRank', 'acceptedVariants', 'msaContrast', 'hearAlso', 'heExamples', 'audio', 'tags', 'reviewStatus', 'note', ...AR_TEXT_KEYS, 'text'];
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
  const lessons = pack.lessons ?? [];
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
      ...pick(it, ['pos', 'root', 'frequencyRank', 'acceptedVariants', 'msaContrast', 'hearAlso', 'heExamples']),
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
  };
  const lessonDocs = lessons.map((l) => ({
    id: `${uid}.${l.id}`,
    type: l.type,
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
  if (flag('dry')) {
    console.log([...files.keys()].join('\n'));
    return;
  }
  for (const [rel, text] of files) {
    const f = path.join(outDir, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text);
  }
  if (real) {
    registerInCourse(u);
    registerCharacters(pack.characters ?? []);
  }
  console.log(`Imported ${uid}: ${vocab.length} items, ${lessons.length} lessons -> ${outDir}`);
  console.log('Next: node tools/validate-content/index.mjs content');
}

function registerInCourse(u) {
  const f = path.join(contentDir, 'course.yaml');
  const doc = parseDocument(fs.readFileSync(f, 'utf8'));
  const sections = doc.get('sections');
  const section = sections.items.find((s) => s.get('id') === u.section);
  if (!section) fail(`course.yaml has no section ${u.section}; add it first`);
  const units = section.get('units');
  const existing = units.items.find((x) => x.get('id') === u.id);
  if (existing) {
    if (existing.get('dir') !== u.dir) {
      existing.set('dir', u.dir);
      fs.writeFileSync(f, doc.toString({ lineWidth: 0, indentSeq: false }));
    }
    return;
  }
  units.add(doc.createNode({ id: u.id, titleHe: u.titleHe, dir: u.dir }));
  fs.writeFileSync(f, doc.toString({ lineWidth: 0, indentSeq: false }));
}

function registerCharacters(chars) {
  if (!chars.length) return;
  const f = path.join(contentDir, 'characters.yaml');
  const doc = parseDocument(fs.readFileSync(f, 'utf8'));
  const list = doc.get('characters');
  const have = new Set(list.items.map((c) => c.get('id')));
  for (const c of chars) if (!have.has(c.id)) list.add(doc.createNode(c));
  fs.writeFileSync(f, doc.toString({ lineWidth: 0, indentSeq: false }));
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
  const vocab = lessonDocs.flatMap((d) => d.newItems).map((id) => {
    const it = lex.get(id);
    if (!it) fail(`lexicon item ${id} missing`);
    return {
      id: it.id,
      kind: it.kind,
      lesson: it.introducedIn.split('.')[1],
      ...it.text,
      he: it.he,
      ...pick(it, ['pos', 'root', 'frequencyRank', 'acceptedVariants', 'msaContrast', 'hearAlso', 'heExamples']),
      ...(it.audio?.length ? { audio: it.audio } : {}),
      ...(it.reviewStatus !== 'draft' ? { reviewStatus: it.reviewStatus } : {}),
    };
  });
  const lessons = unit.lessons.map((l, i) => ({ id: l, type: lessonDocs[i].type, review: lessonDocs[i].reviewItems, exercises: lessonDocs[i].exercises }));
  const { lessons: _l, newItems: _n, id, section, titleHe, goalHe, ...rest } = unit;
  const pack = { format: FORMAT, unit: { id, dir, section, titleHe, goalHe, ...rest }, vocab, lessons };
  process.stdout.write(stringify(pack, YAML_OPTS));
}

if (cmd === 'import') importPack();
else if (cmd === 'export') exportPack();
else fail('usage: import <pack.yaml> | export <unitId>');
