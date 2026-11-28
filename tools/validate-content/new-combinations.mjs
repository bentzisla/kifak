// ADR 0028 §3 (open item I46): a unit asks the learner for sentences the course never showed whole. A "new combination"
// is the answer of a `say_he_to_ar`, `tile_build` or `type_ar` whose Arabic is not the text of any earlier line: not a
// lexicon item's own text, and not a sentence of an earlier unit, lesson or exercise (a card, a dialogue or story line,
// an option, another answer). Counted for every unit; a warning only in units written after the ADR.
import { normalizeArabic } from './answer-normalize.mjs';

/** The first unit written after ADR 0028 (2026-11-14); u33 is from 2026-11-05. */
export const NEW_COMBINATIONS_FROM_UNIT = 'u34';
/** ADR 0028 §3: at least a third of a lesson's `say_he_to_ar` exercises are new combinations. */
export const NEW_COMBINATION_SHARE = 1 / 3;

const ARABIC_LETTER_RE = /[ء-ي]/;
const NOT_LINE_KEYS = new Set(['distractors', 'distractorsHe', 'explainHe']);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const norm = (s) => normalizeArabic(s).replace(/[؟?!.,،:;"'…]/g, ' ').replace(/\s+/g, ' ').trim();
/** "A / B" holds two address forms of one sentence. */
const forms = (s) => s.split(/\s+\/\s+/).map(norm).filter(Boolean);

function arabicStrings(node, out = []) {
  if (typeof node === 'string') { if (ARABIC_LETTER_RE.test(node)) out.push(node); }
  else if (Array.isArray(node)) node.forEach((v) => arabicStrings(v, out));
  else if (isObj(node)) for (const [k, v] of Object.entries(node)) if (!NOT_LINE_KEYS.has(k)) arabicStrings(v, out);
  return out;
}

const arTextForms = (t) => (isObj(t) ? [t.ar, isObj(t.byGender) ? t.byGender.m?.ar : undefined, isObj(t.byGender) ? t.byGender.f?.ar : undefined] : [])
  .filter((s) => typeof s === 'string').flatMap(forms);

/** The Arabic the learner must produce (every address form of the model answer), or null for another kind. */
function producedForms(ex) {
  if (!isObj(ex)) return null;
  if (ex.kind === 'say_he_to_ar') return arTextForms(ex.target);
  if (ex.kind === 'tile_build') return arTextForms(ex.answer);
  if (ex.kind === 'type_ar') {
    const first = (list) => (Array.isArray(list) && typeof list[0] === 'string' ? forms(list[0]) : []);
    return [...first(ex.answers), ...first(ex.answersByGender?.m), ...first(ex.answersByGender?.f)];
  }
  return null;
}

/**
 * @param units course order: { file, unitId, lessons: [{ id, exercises }] }
 * @param lexiconTexts every Arabic text a lexicon item teaches or accepts
 * @returns per unit: { file, unitId, say: { total, fresh }, build: { total, fresh }, lessons: [{ id, say, build }] }
 *   (`build` counts `tile_build` and `type_ar`)
 */
export function countNewCombinations(units, lexiconTexts) {
  const seen = new Set(lexiconTexts.flatMap(forms));
  return units.map(({ file, unitId, lessons }) => {
    const unit = { file, unitId, say: { total: 0, fresh: 0 }, build: { total: 0, fresh: 0 }, lessons: [] };
    for (const { id, exercises } of lessons) {
      const row = { id, say: { total: 0, fresh: 0 }, build: { total: 0, fresh: 0 } };
      for (const ex of Array.isArray(exercises) ? exercises : []) {
        const produced = producedForms(ex);
        if (produced && produced.length > 0) {
          const bucket = ex.kind === 'say_he_to_ar' ? 'say' : 'build';
          const fresh = produced.every((f) => !seen.has(f));
          for (const side of [row, unit]) { side[bucket].total++; if (fresh) side[bucket].fresh++; }
        }
        for (const s of arabicStrings(ex)) for (const f of forms(s)) seen.add(f);
      }
      unit.lessons.push(row);
    }
    return unit;
  });
}

/** Warns, in units from `NEW_COMBINATIONS_FROM_UNIT` on, for a lesson with too few new `say_he_to_ar` combinations. */
export function warnFewNewCombinations(stats, report) {
  for (const unit of stats) {
    if (typeof unit.unitId !== 'string' || unit.unitId < NEW_COMBINATIONS_FROM_UNIT) continue;
    for (const l of unit.lessons) {
      const need = Math.ceil(l.say.total * NEW_COMBINATION_SHARE);
      if (l.say.total > 0 && l.say.fresh < need) {
        report.warn(unit.file, '', `${l.id}: ${l.say.fresh} of ${l.say.total} say_he_to_ar are new combinations (ADR 0028 §3: at least ${need}, a third; a new combination is a target no earlier line shows whole)`);
      }
    }
  }
}

/** The table `--new-combinations` prints. */
export function formatNewCombinations(stats) {
  const pct = ({ total, fresh }) => (total === 0 ? '   -' : `${String(Math.round((100 * fresh) / total)).padStart(3)}%`);
  const lines = ['unit   say_he_to_ar new/all      tile_build + type_ar new/all'];
  const sum = { say: { total: 0, fresh: 0 }, build: { total: 0, fresh: 0 } };
  for (const u of stats) {
    for (const k of ['say', 'build']) { sum[k].total += u[k].total; sum[k].fresh += u[k].fresh; }
    lines.push(`${String(u.unitId ?? '?').padEnd(6)} ${String(u.say.fresh).padStart(3)}/${String(u.say.total).padEnd(3)} ${pct(u.say)}            ${String(u.build.fresh).padStart(3)}/${String(u.build.total).padEnd(3)} ${pct(u.build)}`);
  }
  lines.push(`all    ${String(sum.say.fresh).padStart(3)}/${String(sum.say.total).padEnd(3)} ${pct(sum.say)}            ${String(sum.build.fresh).padStart(3)}/${String(sum.build.total).padEnd(3)} ${pct(sum.build)}`);
  return lines.join('\n');
}
