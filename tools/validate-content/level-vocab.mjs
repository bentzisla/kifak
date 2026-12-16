// ADR 0022: the level vocabulary standard. content/reference/level-vocab.yaml lists the words a learner needs at each
// CEFR level; every word is either taught (`items`: the lexicon items that teach it), planned (`plan`: a unit that
// is not written yet) or waiting for a catch-up lesson in the released unit it belongs to (`catchUp`, ADR 0023). So a
// unit cannot be written without the words planned for it, and no gap goes unrecorded.
// ADR 0035 §2: a row with `extra: true` is an extension word (a word of one field that a speaker can do without); every
// other row is core. An extension word has no deadline: it may name the unit of its topic (one of items, plan, catchUp)
// or none, never `late` or `belongs`, and it is in no late or catch-up count.
// ADR 0035 §1, §3: the path teaches core words, so a lesson of the path whose new items are mostly extension words is an
// error: it is an extension lesson (`extras`). content/reference/path-extension-lessons.yaml lists the lessons that stay
// on the path all the same, each with what keeps it there (`checkPathLessons`).
import fs from 'fs';
import path from 'path';
import { parse as parseYaml } from 'yaml';
import { normalizeArabic } from './answer-normalize.mjs';

export const LEVEL_VOCAB_FILE = 'reference/level-vocab.yaml';
export const PATH_EXTENSION_FILE = 'reference/path-extension-lessons.yaml';
const UNIT_RE = /^u\d\d$/;
const WORD_KEYS = new Set(['level', 'ar', 'he', 'items', 'plan', 'catchUp', 'late', 'belongs', 'note', 'lemma', 'extra']);
/** Every Arabic form an item teaches or accepts: text (both genders, each side of "A / B"), hearAlso, acceptedVariants. */
function itemForms(item) {
  const out = [];
  const add = (t) => {
    if (typeof t === 'string') out.push(t);
    else if (t && typeof t === 'object') {
      if (typeof t.ar === 'string') out.push(t.ar);
      if (t.byGender) { add(t.byGender.m); add(t.byGender.f); }
    }
  };
  add(item.text);
  for (const h of item.hearAlso ?? []) add(h);
  for (const v of item.acceptedVariants ?? []) add(v);
  return out.flatMap((s) => s.split(/\s*\/\s*/)).map((s) => normalizeArabic(s.replace(/_{3}/g, ' ')).trim());
}
/** True when `ar` is one of the forms, or a whole word sequence inside one (هلّق in هلّق بدّي قهوة does not count: a
 * listed word must be what the item teaches, so only multi-word forms built around it match). */
const formsInclude = (forms, ar) => {
  const w = normalizeArabic(ar).trim();
  return forms.some((f) => f === w || ` ${f} `.includes(` ${w} `));
};
const unitOf = (lessonId) => (typeof lessonId === 'string' ? lessonId.slice(0, 3) : null);

/**
 * @param contentDir the content directory
 * @param lexicon Map id -> { item, file } (validated lexicon)
 * @param unitIds the ids of the units that exist (unit.yaml `id`)
 * @param report Report (error / warn)
 * @param extraLessons lesson id -> { unitId } of the units' extension lessons (ADR 0035 §3); a core word is taught on the path
 * @param lessons every lesson that loaded, on the path or beside it: { id, file, newItems }
 */
export function checkLevelVocab(contentDir, lexicon, unitIds, report, extraLessons = new Map(), lessons = []) {
  const file = LEVEL_VOCAB_FILE;
  const units = [...unitIds].filter((u) => typeof u === 'string' && UNIT_RE.test(u)).sort();
  const p = path.join(contentDir, file);
  if (!fs.existsSync(p)) {
    // The first level's section starts at u09; before that there is nothing to hold the course to.
    if (units.some((u) => u >= 'u09')) report.error(file, '', 'File not found: the level vocabulary standard (ADR 0022) needs it once a unit from u09 on exists');
    return;
  }
  let data;
  try { data = parseYaml(fs.readFileSync(p, 'utf-8')); } catch (e) { report.error(file, '', `Failed to parse YAML: ${e.message.split('\n')[0]}`); return; }
  const levels = data && typeof data.levels === 'object' && !Array.isArray(data.levels) ? data.levels : null;
  if (!levels) { report.error(file, 'levels', 'levels must map each level to [first unit, last unit] of the section that completes it'); return; }
  for (const [lv, span] of Object.entries(levels)) {
    if (!Array.isArray(span) || span.length !== 2 || !span.every((u) => UNIT_RE.test(u)) || span[0] > span[1]) {
      report.error(file, `levels.${lv}`, `levels.${lv} must be [first unit, last unit], e.g. [u17, u24]`);
      delete levels[lv];
    }
  }
  // ADR 0027 §2: the levels whose list is complete enough for the app to prove a learner against.
  if (data.verifiable !== undefined) {
    if (!Array.isArray(data.verifiable)) report.error(file, 'verifiable', 'verifiable must be a list of levels, e.g. [A1, A2]');
    else for (const lv of data.verifiable) if (!(lv in levels)) report.error(file, 'verifiable', `verifiable: "${lv}" is not one of ${Object.keys(levels).join(', ')}`);
  }
  const words = Array.isArray(data.words) ? data.words : [];
  if (!Array.isArray(data.words)) report.error(file, 'words', 'words must be a list');

  const seen = new Set();
  const perLevel = new Map(); // level -> its core words: { count, planned late, taught late, catchUp }
  words.forEach((w, i) => {
    const where = `words[${i}]`;
    if (!w || typeof w !== 'object' || Array.isArray(w)) return report.error(file, where, 'a word is an object { level, ar, he, items | plan }');
    const label = `${w.ar ?? '?'} (${w.he ?? '?'})`;
    for (const k of Object.keys(w)) if (!WORD_KEYS.has(k)) report.error(file, where, `${label}: unknown key "${k}"`);
    if (!(w.level in levels)) return report.error(file, where, `${label}: level "${w.level}" is not one of ${Object.keys(levels).join(', ')}`);
    if (typeof w.ar !== 'string' || !w.ar.trim()) report.error(file, where, 'ar must be the Arabic word');
    if (typeof w.he !== 'string' || !w.he.trim()) report.error(file, where, `${label}: he must be its Hebrew meaning`);
    const key = `${w.level}|${w.ar}|${w.he}`;
    if (seen.has(key)) report.error(file, where, `${label}: listed twice for ${w.level}`);
    seen.add(key);
    const end = levels[w.level][1];
    const stats = perLevel.get(w.level) ?? { count: 0, plannedLate: 0, taughtLate: 0, catchUp: 0 };
    perLevel.set(w.level, stats);
    if (w.extra !== undefined && w.extra !== true) report.error(file, where, `${label}: extra is true or absent (ADR 0035: true marks an extension word)`);
    const extra = w.extra === true;
    if (!extra) stats.count++;
    const hasItems = w.items !== undefined, hasPlan = w.plan !== undefined, hasCatchUp = w.catchUp !== undefined;
    if (extra) {
      if (hasItems + hasPlan + hasCatchUp > 1) return report.error(file, where, `${label}: an extension word gives at most one of items, plan or catchUp (the unit of its topic)`);
      if (w.late !== undefined || w.belongs !== undefined) report.error(file, where, `${label}: late and belongs do not go with extra: an extension word has no deadline (ADR 0035 §2)`);
    } else if (hasItems + hasPlan + hasCatchUp !== 1) return report.error(file, where, `${label}: give exactly one of items (the lexicon items that teach it), plan (an unwritten unit that will) or catchUp (the released unit whose catch-up lesson will)`);
    if (!hasItems && w.lemma !== undefined) report.error(file, where, `${label}: lemma is for a taught word (items)`);
    if (hasCatchUp) {
      if (!UNIT_RE.test(w.catchUp)) return report.error(file, where, `${label}: catchUp must be a unit id like u07`);
      if (!unitIds.has(w.catchUp)) report.error(file, where, `${label}: catchUp ${w.catchUp} is not a unit yet; use plan for a unit that is not written`);
      if (!extra && (w.late !== undefined || w.belongs !== undefined)) report.error(file, where, `${label}: late and belongs are for plan only (catchUp is where the word belongs)`);
      if (!extra) stats.catchUp++;
      return;
    }
    if (w.belongs !== undefined && !UNIT_RE.test(w.belongs)) report.error(file, where, `${label}: belongs must be a unit id like u07`);
    if (hasItems) {
      if (!Array.isArray(w.items) || w.items.length === 0) return report.error(file, where, `${label}: items must be a non-empty list of lexicon ids`);
      if (!extra && w.late !== undefined) report.error(file, where, `${label}: late is only for a planned word (a taught word's unit is known)`);
      if (w.lemma !== undefined && w.lemma !== true) report.error(file, where, `${label}: lemma is true or absent`);
      const known = w.items.map((id) => lexicon.get(id)).filter(Boolean);
      if (w.lemma !== true && typeof w.ar === 'string' && known.length === w.items.length && !formsInclude(known.flatMap((e) => itemForms(e.item)), w.ar)) {
        report.error(file, where, `${label}: none of ${w.items.join(', ')} teaches or accepts ${w.ar}; list the form the course teaches, or lemma: true when ar is the dictionary form of what the items teach`);
      }
      let first = null;
      for (const id of w.items) {
        const entry = lexicon.get(id);
        if (!entry) { report.error(file, where, `${label}: unknown lexicon item ${id}`); continue; }
        const u = unitOf(entry.item.introducedIn);
        if (u && (!first || u < first)) first = u;
        // An A1 word is everyday core: its review weight should say so (audit CX-01; tools/importance tiers it 1-2).
        if (w.level === 'A1' && !extra && entry.item.kind !== 'grammar' && entry.item.importance >= 4) report.warn(file, where, `${label}: A1 word, but ${id} has importance ${entry.item.importance}; an A1 word is tier 1-2 (tools/importance)`);
      }
      if (!extra && first && first > end) stats.taughtLate++;
      // ADR 0035 §3: a core word is taught on the path; an extension lesson alone does not teach it.
      if (!extra && known.length === w.items.length && known.every((e) => extraLessons.has(e.item.introducedIn))) {
        report.error(file, where, `${label}: a core word, but only extension lessons teach it (${[...new Set(known.map((e) => e.item.introducedIn))].join(', ')}): teach it in a path lesson, or mark the row extra: true`);
      }
      return;
    }
    if (!hasPlan) return; // an extension word that names no unit
    if (!UNIT_RE.test(w.plan)) return report.error(file, where, `${label}: plan must be a unit id like u33`);
    if (unitIds.has(w.plan)) {
      report.error(file, where, `${label} is planned for ${w.plan}, which exists: teach it there and list its items, or move plan to a later unit`);
    }
    if (extra) return; // no deadline: the late rules are for core words
    if (w.plan > end && w.late !== true) report.error(file, where, `${label}: ${w.plan} is after ${end}, the last unit of ${w.level}; plan it earlier or mark it late: true`);
    if (w.plan <= end && w.late !== undefined) report.error(file, where, `${label}: late: true but ${w.plan} is within ${w.level} (ends ${end})`);
    if (w.plan > end) stats.plannedLate++;
  });

  // A level's list must exist once its section is being written: its core words (extension words alone are no list).
  for (const [lv, [first, end]] of Object.entries(levels)) {
    if (units.some((u) => u >= first) && !perLevel.get(lv)?.count) {
      report.error(file, `levels.${lv}`, `units of ${lv}'s section (${first}-${end}) exist but no ${lv} core words are listed`);
    }
    const s = perLevel.get(lv);
    if (s && s.plannedLate + s.taughtLate > 0) {
      report.warn(file, `levels.${lv}`, `${s.plannedLate + s.taughtLate} of ${s.count} ${lv} core words reach learners after ${end} (${s.taughtLate} taught late, ${s.plannedLate} planned late)`);
    }
    if (s && s.catchUp > 0) report.warn(file, `levels.${lv}`, `${s.catchUp} of ${s.count} ${lv} core words wait for a catch-up lesson (ADR 0023)`);
  }
  checkPathLessons(contentDir, words, lessons, extraLessons, report);
}

/**
 * ADR 0035 §1, §3: a lesson of the path (`lessons`, not `extras`) teaches mostly extension words when more than half of
 * its new items are items of extension rows only (an item with a core row, or with no row, is not one). Such a lesson is
 * an extension lesson, unless reference/path-extension-lessons.yaml lists it with the reason it stays on the path: the
 * file is `{ lessons: { <lesson id>: <reason> } }`, and an entry that no path lesson needs is an error too.
 */
function checkPathLessons(contentDir, words, lessons, extraLessons, report) {
  const extensionOnly = new Map(); // item id -> every row that lists it is an extension row
  for (const w of words) {
    if (!w || typeof w !== 'object' || !Array.isArray(w.items)) continue;
    for (const id of w.items) extensionOnly.set(id, (extensionOnly.get(id) ?? true) && w.extra === true);
  }
  const pathLessons = new Map(); // lesson id -> { file, n, ext }
  for (const { id, file, newItems } of lessons) {
    if (extraLessons.has(id)) continue;
    pathLessons.set(id, { file, n: newItems.length, ext: newItems.filter((item) => extensionOnly.get(item) === true) });
  }
  const mostly = ({ n, ext }) => ext.length * 2 > n;

  const kept = new Map(); // lesson id -> reason
  const keptPath = path.join(contentDir, PATH_EXTENSION_FILE);
  if (fs.existsSync(keptPath)) {
    let data;
    try { data = parseYaml(fs.readFileSync(keptPath, 'utf-8')); } catch (e) { report.error(PATH_EXTENSION_FILE, '', `Failed to parse YAML: ${e.message.split('\n')[0]}`); }
    const map = data && typeof data === 'object' && !Array.isArray(data) && data.lessons && typeof data.lessons === 'object' && !Array.isArray(data.lessons) ? data.lessons : null;
    if (data !== undefined && !map) report.error(PATH_EXTENSION_FILE, 'lessons', 'lessons must map a lesson id to the reason it stays on the path, e.g. u09.l7: "u10.l7 uses صحن"');
    for (const [id, reason] of Object.entries(map ?? {})) {
      const where = `lessons.${id}`;
      kept.set(id, reason);
      const lesson = pathLessons.get(id);
      if (extraLessons.has(id)) report.error(PATH_EXTENSION_FILE, where, `${id} is an extension lesson (extras): remove the entry`);
      else if (!lesson) report.error(PATH_EXTENSION_FILE, where, `${id} is not a lesson of the path`);
      else if (!mostly(lesson)) report.error(PATH_EXTENSION_FILE, where, `${id} no longer teaches mostly extension words (${lesson.ext.length} of its ${lesson.n} new items): remove the entry`);
      else if (typeof reason !== 'string' || !reason.trim()) report.error(PATH_EXTENSION_FILE, where, `${id}: give the reason it stays on the path (the path lessons that use its words, the core words it teaches)`);
    }
  }

  for (const [id, lesson] of pathLessons) {
    if (!mostly(lesson) || kept.has(id)) continue;
    report.error(lesson.file, 'newItems', `${id} teaches mostly extension words (${lesson.ext.length} of its ${lesson.n} new items: ${lesson.ext.join(', ')}): an extension lesson is listed under the unit's extras, not its lessons (ADR 0035 §3). A lesson that stays on the path because later path lessons use its words is listed in ${PATH_EXTENSION_FILE} with the reason`);
  }
}
