// ADR 0036 §2 (ADR 0035 §4): the speaking goals. content/reference/speaking-goals.yaml lists, per level, four to six things
// a speaker at that level does in a conversation; the path draws each one right after the last unit that teaches it, and
// shows one or two sentences that do it. Every rule here is an error, except the soft length of the Hebrew line.
import fs from 'fs';
import path from 'path';
import { parse as parseYaml } from 'yaml';

export const SPEAKING_GOALS_FILE = 'reference/speaking-goals.yaml';
/** The units a level's goals may name: its sections (ADR 0036 §1; `LEVEL_LAST_UNIT` in packages/core/src/progress/catchUp.ts). */
export const GOAL_LEVEL_UNITS = { A1: [1, 16], A2: [17, 24], B1: [25, 42], B2: [43, 62] };
const GOALS_PER_LEVEL = [4, 6];
/** One line of a phone path: about 40 characters (a warning), never more than 48 (an error). */
const HE_SOFT_MAX = 40;
const HE_MAX = 48;
const GOAL_KEYS = new Set(['id', 'level', 'he', 'units', 'checkpoint', 'say']);
const ID_RE = /^(a1|a2|b1|b2)\.[a-z0-9][a-z0-9.-]*$/;
const UNIT_RE = /^u(\d\d)$/;
const ARABIC_RE = /[؀-ۿ]/;
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.length > 0;
const unitNo = (id) => Number(UNIT_RE.exec(id)?.[1] ?? NaN);
const unitOfLesson = (lessonId) => (typeof lessonId === 'string' ? /^([ur]\d+)\.l\d+$/.exec(lessonId)?.[1] : undefined);

/**
 * @param contentDir the content directory
 * @param ctx `lexicon` (Map id -> { item, file }), `extraLessons` (lesson id -> { unitId }: ADR 0035 §3), `units` (Map unit id ->
 *   its unit.yaml, the units that are written)
 * @param courseOrder unit ids in course order (course.yaml)
 * @param report Report (error / warn)
 */
export function checkSpeakingGoals(contentDir, { lexicon, extraLessons, units }, courseOrder, report) {
  const file = SPEAKING_GOALS_FILE;
  const p = path.join(contentDir, file);
  if (!fs.existsSync(p)) return;
  let data;
  try { data = parseYaml(fs.readFileSync(p, 'utf-8')); } catch (e) { report.error(file, '', `Failed to parse YAML: ${e.message.split('\n')[0]}`); return; }
  if (!isObj(data) || !Array.isArray(data.goals)) { report.error(file, 'goals', 'the file is { goals: [...] }'); return; }
  for (const k of Object.keys(data)) if (k !== 'goals') report.error(file, k, `unknown key "${k}"`);

  const pos = new Map(courseOrder.map((id, i) => [id, i]));
  const ids = new Set();
  const goalOfUnit = new Map();
  const perLevel = new Map();
  let lastEnd = -1;
  data.goals.forEach((g, i) => {
    const where = `goals[${i}]`;
    if (!isObj(g)) return report.error(file, where, 'a goal is { id, level, he, units, checkpoint?, say }');
    for (const k of Object.keys(g)) if (!GOAL_KEYS.has(k)) report.error(file, `${where}.${k}`, `unknown key "${k}"`);
    const label = isStr(g.id) ? g.id : where;

    if (!(g.level in GOAL_LEVEL_UNITS)) report.error(file, `${where}.level`, `${label}: level is one of ${Object.keys(GOAL_LEVEL_UNITS).join(', ')}`);
    else perLevel.set(g.level, (perLevel.get(g.level) ?? 0) + 1);
    if (!isStr(g.id) || !ID_RE.test(g.id)) report.error(file, `${where}.id`, `${label}: id is the level in lower case, a dot and [a-z0-9.-] (a2.yesterday)`);
    else if (g.level in GOAL_LEVEL_UNITS && !g.id.startsWith(`${g.level.toLowerCase()}.`)) report.error(file, `${where}.id`, `${label}: the id starts with its level (${g.level.toLowerCase()}.)`);
    if (isStr(g.id)) {
      if (ids.has(g.id)) report.error(file, `${where}.id`, `${label}: id listed twice`);
      ids.add(g.id);
    }

    // The task: one line of the path, in the infinitive, plain text.
    if (!isStr(g.he) || !g.he.trim()) report.error(file, `${where}.he`, `${label}: he is the task in Hebrew ("לספר מה עשית אתמול")`);
    else {
      const he = g.he.trim();
      if (/[«»{}]/.test(he)) report.error(file, `${where}.he`, `${label}: no « », markup or gender forms in a goal: it is in the infinitive`);
      if (ARABIC_RE.test(he)) report.error(file, `${where}.he`, `${label}: no Arabic in the task line (its sentences come from say)`);
      if ([...he].length > HE_MAX) report.error(file, `${where}.he`, `${label}: ${[...he].length} characters, at most ${HE_MAX} (one line of the path)`);
      else if ([...he].length > HE_SOFT_MAX) report.warn(file, `${where}.he`, `${label}: ${[...he].length} characters; a goal fits one line at about ${HE_SOFT_MAX}`);
    }

    // The units: written or planned units of the level's range, in path order, each in one goal at most.
    const goalUnits = Array.isArray(g.units) ? g.units : [];
    if (!Array.isArray(g.units) || goalUnits.length === 0) report.error(file, `${where}.units`, `${label}: units lists the units that teach it`);
    const range = GOAL_LEVEL_UNITS[g.level];
    let prev = -1;
    for (const u of goalUnits) {
      if (!isStr(u) || !UNIT_RE.test(u)) { report.error(file, `${where}.units`, `${label}: ${JSON.stringify(u)} is not a unit id like u17`); continue; }
      if (!pos.has(u)) { report.error(file, `${where}.units`, `${label}: ${u} is not a unit of course.yaml`); continue; }
      if (range && (unitNo(u) < range[0] || unitNo(u) > range[1])) report.error(file, `${where}.units`, `${label}: ${u} is outside ${g.level} (u${String(range[0]).padStart(2, '0')}-u${range[1]})`);
      if (pos.get(u) <= prev) report.error(file, `${where}.units`, `${label}: units are in path order, each once`);
      prev = Math.max(prev, pos.get(u));
      if (goalOfUnit.has(u)) report.error(file, `${where}.units`, `${label}: ${u} is already in ${goalOfUnit.get(u)}; a unit leads to one goal at most`);
      else goalOfUnit.set(u, label);
    }
    const last = goalUnits.filter((u) => pos.has(u)).sort((a, b) => pos.get(a) - pos.get(b)).at(-1);
    if (last !== undefined) {
      if (pos.get(last) <= lastEnd) report.error(file, `${where}.units`, `${label}: the goals are in path order by their last unit (${last} comes at or before the goal above it)`);
      lastEnd = Math.max(lastEnd, pos.get(last));
    }

    if (g.checkpoint !== undefined) {
      if (!goalUnits.includes(g.checkpoint)) report.error(file, `${where}.checkpoint`, `${label}: checkpoint is one of its units`);
      else {
        const unit = units.get(g.checkpoint);
        if (unit && !isObj(unit.checkpoint)) report.error(file, `${where}.checkpoint`, `${label}: ${g.checkpoint} has no checkpoint`);
      }
    }

    // The sentences: taught on the path by the goal's last unit.
    const say = Array.isArray(g.say) ? g.say : [];
    if (!Array.isArray(g.say) || say.length < 1 || say.length > 2) report.error(file, `${where}.say`, `${label}: say lists one or two lexicon items that do the task`);
    for (const id of say) {
      const entry = isStr(id) ? lexicon.get(id) : undefined;
      if (!entry) { report.error(file, `${where}.say`, `${label}: unknown lexicon item ${JSON.stringify(id)}`); continue; }
      const intro = entry.item.introducedIn;
      const unit = unitOfLesson(intro);
      if (extraLessons.has(intro)) report.error(file, `${where}.say`, `${label}: ${id} is taught by the extension lesson ${intro}; a goal's sentence is taught on the path`);
      else if (!unit || !UNIT_RE.test(unit) || unit === 'u00') report.error(file, `${where}.say`, `${label}: ${id} is introduced in ${intro}, not by a lesson of a course unit`);
      else if (last !== undefined && pos.has(unit) && pos.get(unit) > pos.get(last)) report.error(file, `${where}.say`, `${label}: ${id} is taught in ${intro}, after the goal's last unit ${last}`);
    }
  });

  for (const [level, n] of perLevel) {
    if (n < GOALS_PER_LEVEL[0] || n > GOALS_PER_LEVEL[1]) report.error(file, 'goals', `${level} has ${n} goals; a level has ${GOALS_PER_LEVEL[0]}-${GOALS_PER_LEVEL[1]} (ADR 0035 §4)`);
  }
}
