#!/usr/bin/env node
// Content validator. Spec: docs/05-content-schema.md §2 (types) and §3 (Validator rules).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parse as parseYaml } from 'yaml';
import {
  characterStems,
  checkLessonTokenComposition,
  lexiconStemsAt,
} from './tokens.mjs';
import { checkTranslitTree } from './translit-check.mjs';

const LEXICON_KINDS = ['word', 'chunk', 'frame', 'grammar'];
const REVIEW_STATUSES = ['draft', 'model_reviewed', 'native_approved'];
const LESSON_TYPES = ['intro', 'frame', 'listening', 'grammar', 'real_life', 'story'];
// Counted exercises per lesson type (ADR 0013 §2); counted = everything except grammar_tip/tip_card.
const LESSON_LENGTH = { real_life: [8, 16], story: [6, 10] };
const DEFAULT_LENGTH = [12, 16];
const EXERCISE_KINDS = [
  'intro_card', 'grammar_tip', 'tip_card', 'listen_select', 'read_select', 'translate_select',
  'tile_build', 'tile_build_he', 'type_ar', 'type_translit', 'listen_type',
  'match_pairs', 'fill_gap', 'speak', 'speak_respond', 'what_would_you_say', 'dialogue', 'story',
];
const PRODUCTION_KINDS = new Set([
  'tile_build', 'tile_build_he', 'type_ar', 'type_translit', 'listen_type',
  'speak', 'speak_respond', 'dialogue',
]);
// Ungraded cards: not counted in the exercise-length rule or the production ratio.
const UNGRADED_EXTRA = new Set(['grammar_tip', 'tip_card']);
const USER_TASKS = ['speak', 'select', 'tile_build'];
const ITEM_ID_RE = /^[a-z]+\.[A-Za-z0-9_]+$/;

class Report {
  constructor() { this.errors = []; this.warnings = []; }
  error(file, where, message) { this.errors.push({ file, path: where || '', message }); }
  warn(file, where, message) { this.warnings.push({ file, path: where || '', message }); }
}

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.length > 0;

function loadYaml(filepath) {
  try {
    return parseYaml(fs.readFileSync(filepath, 'utf-8'));
  } catch (e) {
    throw new Error(`Failed to parse YAML: ${e.message.split('\n')[0]}`);
  }
}

// ---------- MSA lint ----------

function stripArabicDiacritics(text) {
  return text.replace(/[ً-ْـ]/g, '');
}
function tokenize(text) {
  return stripArabicDiacritics(text).split(/[\s\p{P}؟،؛]+/u).filter(Boolean);
}
function containsSequence(tokens, seq) {
  if (seq.length === 0) return false;
  for (let i = 0; i + seq.length <= tokens.length; i++) {
    if (seq.every((t, j) => tokens[i + j] === t)) return true;
  }
  return false;
}

function prepareBlocklist(raw) {
  const bl = isObj(raw) ? raw : {};
  const replacements = (bl.replacements || [])
    .filter((r) => r && isStr(r.msa))
    .map((r) => ({ msa: r.msa, seq: tokenize(r.msa), note: r.colloquial ? `use ${r.colloquial}` : (r.note || '') }));
  const patterns = [];
  for (const p of bl.patterns || []) {
    if (!p || !p.regex) continue;
    try {
      patterns.push({ id: p.id || p.regex, re: new RegExp(p.regex, 'u'), description: p.description || '' });
    } catch {
      try { patterns.push({ id: p.id || p.regex, re: new RegExp(p.regex), description: p.description || '' }); } catch { /* invalid regex: skip */ }
    }
  }
  return { replacements, patterns };
}

function msaHits(text, bl) {
  if (!isStr(text)) return [];
  const hits = [];
  const tokens = tokenize(text);
  for (const r of bl.replacements) {
    if (containsSequence(tokens, r.seq)) hits.push(`MSA blocklist hit: "${r.msa}"${r.note ? ` (${r.note})` : ''}`);
  }
  // Patterns run on the raw text (so diacritic rules like tanween can fire) and on the stripped text.
  const noTatweel = text.replace(/ـ/g, '');
  const stripped = stripArabicDiacritics(text);
  for (const p of bl.patterns) {
    if (p.re.test(noTatweel) || p.re.test(stripped)) hits.push(`MSA pattern hit: ${p.id}`);
  }
  return hits;
}

const HEBREW_LETTER_RE = /[\u05D0-\u05EA]/;
// Arabic diacritics that should never appear in heTranslit: shadda, kasra, fatha, damma, sukun
const ARABIC_DIACRITICS_RE = /[\u064E\u064F\u0650\u0651\u0652]/;

/** Recursively lint every `ar` / `arVocalized` string; skip anything under `msaContrast`. */
function lintTree(node, where, file, bl, report) {
  if (Array.isArray(node)) {
    node.forEach((v, i) => lintTree(v, `${where}[${i}]`, file, bl, report));
  } else if (isObj(node)) {
    for (const [k, v] of Object.entries(node)) {
      if (k === 'msaContrast') continue;
      const p = where ? `${where}.${k}` : k;
      if ((k === 'ar' || k === 'arVocalized') && typeof v === 'string') {
        for (const msg of msaHits(v, bl)) report.error(file, p, `${msg} in "${v}"`);
        if (HEBREW_LETTER_RE.test(v)) report.error(file, p, `Hebrew letters inside Arabic text "${v}"`);
      } else {
        lintTree(v, p, file, bl, report);
      }
    }
  }
}

/** Plain Arabic strings in exercises (answers, distractors, gap options) are linted too. */
function lintExerciseStrings(ex, where, file, bl, report) {
  const lintList = (list, p) => {
    if (!Array.isArray(list)) return;
    list.forEach((s, i) => {
      for (const msg of msaHits(s, bl)) report.error(file, `${p}[${i}]`, `${msg} in "${s}"`);
    });
  };
  switch (ex.kind) {
    case 'tile_build': lintList(ex.distractors, `${where}.distractors`); break;
    case 'type_ar':
      lintList(ex.answers, `${where}.answers`);
      if (isObj(ex.answersByGender)) {
        for (const [g, l] of Object.entries(ex.answersByGender)) lintList(l, `${where}.answersByGender.${g}`);
      }
      break;
    case 'listen_type': lintList(ex.answers, `${where}.answers`); break;
    case 'fill_gap': lintList(ex.options, `${where}.options`); break;
    case 'dialogue':
      (ex.lines || []).forEach((l, i) => isObj(l) && lintList(l.distractors, `${where}.lines[${i}].distractors`));
      break;
    case 'story':
      (ex.lines || []).forEach((l, i) => isObj(l) && isObj(l.check) && l.check.kind === 'build' && lintList(l.check.distractors, `${where}.lines[${i}].check.distractors`));
      break;
    default:
  }
}

// ---------- ArText: heTranslit presence everywhere ----------

function checkArTexts(node, where, file, report) {
  if (Array.isArray(node)) {
    node.forEach((v, i) => checkArTexts(v, `${where}[${i}]`, file, report));
  } else if (isObj(node)) {
    // A story phrase is {ar, he} (a translation of part of a line), not an ArText.
    const isPhrase = typeof node.ar === 'string' && typeof node.he === 'string' && !('heTranslit' in node);
    if (typeof node.ar === 'string' && !isPhrase && !('note' in node && !('heTranslit' in node)) && !isStr(node.heTranslit)) {
      report.error(file, where, `ArText "${node.ar}" missing heTranslit`);
    }
    if ('heTranslit' in node && typeof node.ar !== 'string') report.error(file, where, `ArText missing ar`);
    if (typeof node.heTranslit === 'string' && !HEBREW_LETTER_RE.test(node.heTranslit)) {
      report.error(file, where, `heTranslit "${node.heTranslit}" must contain at least one Hebrew letter`);
    }
    if (typeof node.heTranslit === 'string' && ARABIC_DIACRITICS_RE.test(node.heTranslit)) {
      report.error(file, where, `heTranslit "${node.heTranslit}" must not contain Arabic diacritics (shadda, kasra, fatha, damma, sukun)`);
    }
    for (const [k, v] of Object.entries(node)) {
      if (k === 'msaContrast') continue;
      checkArTexts(v, where ? `${where}.${k}` : k, file, report);
    }
  }
}

// ---------- Loading ----------

function globLexiconFiles(contentDir) {
  const dir = path.join(contentDir, 'lexicon');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => /^items.*\.yaml$/.test(f)).sort().map((f) => path.join(dir, f));
}

function listOf(data, key) {
  if (Array.isArray(data)) return data;
  if (isObj(data) && Array.isArray(data[key])) return data[key];
  return [];
}

function lessonOrder(id) {
  const m = /^u(\d+)\.l(\d+)$/.exec(id || '');
  return m ? Number(m[1]) * 1000 + Number(m[2]) : null;
}

// ---------- Validation ----------

function validateLexiconItem(item, file, idx, ctx) {
  const { report } = ctx;
  const where = `items[${idx}]${item && item.id ? ` (${item.id})` : ''}`;
  if (!isObj(item)) return report.error(file, where, 'Lexicon item is not an object');
  if (!isStr(item.id)) { report.error(file, where, 'LexiconItem missing id'); return; }
  if (ctx.lexicon.has(item.id)) report.error(file, where, `Duplicate item id ${item.id} (also in ${ctx.lexicon.get(item.id).file})`);
  else ctx.lexicon.set(item.id, { item, file });
  if (!LEXICON_KINDS.includes(item.kind)) report.error(file, where, `Invalid kind "${item.kind}"`);
  if (!isObj(item.text)) report.error(file, where, 'Missing text (ArText)');
  if (!Array.isArray(item.he) || item.he.length === 0) report.error(file, where, 'he must be a non-empty array');
  if (!Array.isArray(item.audio)) report.error(file, where, 'audio must be an array');
  if (!isStr(item.introducedIn) || lessonOrder(item.introducedIn) === null) {
    report.error(file, where, `introducedIn must look like "u01.l1" (got ${JSON.stringify(item.introducedIn)})`);
  }
  if (!REVIEW_STATUSES.includes(item.reviewStatus)) report.error(file, where, `Invalid reviewStatus "${item.reviewStatus}"`);
  // ADR 0008 §2: 1 = everyday core ... 5 = rare. Missing is a warning (counts as 3) until every item has it.
  if (item.importance === undefined) {
    report.warn(file, where, 'importance missing (integer 1-5: 1 = everyday core, 5 = rare; counts as 3; run `pnpm importance` for a draft)');
  } else if (!Number.isInteger(item.importance) || item.importance < 1 || item.importance > 5) {
    report.error(file, where, `importance must be an integer 1-5 (got ${JSON.stringify(item.importance)})`);
  }
  checkHeExamples(item, where, file, report);
  checkArTexts(item, where, file, report);
}

/** An item whose Arabic lists several examples ("a · b · c") carries one Hebrew meaning per example in `heExamples`. */
const EXAMPLE_SEPARATOR = ' · ';
function checkHeExamples(item, where, file, report) {
  if (!isObj(item.text)) return;
  const variants = [['text.ar', item.text.ar]];
  for (const g of ['m', 'f']) if (isObj(item.text.byGender) && isObj(item.text.byGender[g])) variants.push([`text.byGender.${g}.ar`, item.text.byGender[g].ar]);
  const counts = variants.filter(([, ar]) => typeof ar === 'string').map(([label, ar]) => [label, ar.split(EXAMPLE_SEPARATOR).length]);
  const isList = counts.some(([, n]) => n > 1);
  const he = item.heExamples;
  if (he === undefined) {
    if (isList) report.warn(file, where, `heExamples missing: the Arabic lists ${counts[0]?.[1] ?? 'several'} examples (" · "); add one Hebrew meaning per example`);
    return;
  }
  if (!Array.isArray(he)) return report.error(file, where, 'heExamples must be a list of strings');
  he.forEach((entry, i) => {
    if (typeof entry !== 'string') report.error(file, where, `heExamples[${i}] must be a string`);
    else if (!entry.trim()) report.error(file, where, `heExamples[${i}] is empty`);
  });
  if (!isList) return report.error(file, where, 'heExamples is only for an item whose Arabic has no " · " list; remove it (or list the examples in text.ar)');
  for (const [label, n] of counts) {
    if (n !== he.length) report.error(file, where, `heExamples has ${he.length} ${he.length === 1 ? 'entry' : 'entries'} but ${label} has ${n} example${n === 1 ? '' : 's'} (" · "-separated)`);
  }
}

function validateUnit(ctx, file, unit) {
  const { report } = ctx;
  if (!isObj(unit)) return report.error(file, '', 'Unit file is not an object');
  if (!isStr(unit.id)) report.error(file, '', 'Unit missing id');
  for (const key of ['frames', 'newItems']) {
    if (unit[key] === undefined) continue;
    if (!Array.isArray(unit[key])) { report.error(file, key, `Unit.${key} must be an array`); continue; }
    unit[key].forEach((id, i) => {
      if (!ctx.lexicon.has(id)) report.error(file, `${key}[${i}]`, `Unit references unknown ${key === 'frames' ? 'frame' : 'item'}: ${id}`);
    });
  }
  if (!Array.isArray(unit.lessons) || unit.lessons.length === 0) report.error(file, 'lessons', 'Unit.lessons must be a non-empty array');
  if (unit.grammarTip) {
    const words = String(unit.grammarTip.bodyHe || '').trim().split(/\s+/).filter(Boolean).length;
    if (words > 40) report.error(file, 'grammarTip.bodyHe', `grammarTip body has ${words} words (max 40)`);
  }
}

function validateDialogueLine(ctx, file, line, where) {
  const { report } = ctx;
  if (!isObj(line)) return report.error(file, where, 'Dialogue line is not an object');
  if (!isStr(line.speaker)) report.error(file, where, 'Dialogue line missing speaker');
  else if (line.speaker !== 'user' && !ctx.characters.has(line.speaker)) {
    report.error(file, `${where}.speaker`, `Unknown speaker "${line.speaker}" (not in characters.yaml)`);
  }
  if (!isObj(line.text)) report.error(file, where, 'Dialogue line missing text (ArText)');
  if (line.userTask !== undefined && !USER_TASKS.includes(line.userTask)) {
    report.error(file, `${where}.userTask`, `Invalid userTask "${line.userTask}"`);
  }
  if (line.userTask === 'select') {
    if (!Array.isArray(line.options) || line.options.length < 2) {
      report.error(file, where, 'userTask select requires options (at least 2)');
    } else if (!Number.isInteger(line.answer) || line.answer < 0 || line.answer >= line.options.length) {
      report.error(file, `${where}.answer`, `userTask select requires answer index in 0..${line.options.length - 1} (got ${JSON.stringify(line.answer)})`);
    }
  }
  if (line.userTask === 'tile_build' && line.distractors !== undefined && !Array.isArray(line.distractors)) {
    report.error(file, `${where}.distractors`, 'distractors must be an array');
  }
}

function itemRefs(ex) {
  const refs = [];
  if (isStr(ex.item)) refs.push(ex.item);
  for (const k of ['prompt', 'audio']) if (typeof ex[k] === 'string') refs.push(ex[k]);
  return refs;
}

/**
 * Number of sentences in an Arabic string: breaks are ". ", "؟ ", "? " or "! " followed by more text.
 * Gendered variants are written "A / B" (masculine / feminine of the same sentence), so only the first counts.
 */
function sentenceCount(ar) {
  return String(ar).split(/\s\/\s/)[0].split(/[.؟?!]+\s+/).filter((part) => part.replace(/[\s.؟?!،,]/g, '') !== '').length;
}
const FRAGMENT_MAX_WORDS = 3;

/**
 * read_select / listen_select whose Arabic prompt is two or more sentences but whose Hebrew options are all
 * short fragments (at most FRAGMENT_MAX_WORDS words): each fragment then translates only one of the sentences,
 * so two options are each half right. Every option should be a whole utterance shaped like the prompt. Warning.
 */
function warnFragmentOptions(ctx, file, ex, where) {
  const ar = typeof ex.prompt === 'string' ? ctx.lexicon.get(ex.prompt)?.item?.text?.ar : ex.prompt?.ar;
  if (!isStr(ar) || sentenceCount(ar) < 2 || !Array.isArray(ex.options) || ex.options.length === 0) return;
  const words = (o) => String(o).trim().split(/\s+/).filter(Boolean).length;
  if (ex.options.every((o) => words(o) <= FRAGMENT_MAX_WORDS)) {
    ctx.report.warn(
      file,
      where,
      `${ex.kind} prompt "${ar}" has ${sentenceCount(ar)} sentences but every option is ${FRAGMENT_MAX_WORDS} words or fewer; each option should translate the whole prompt, not one half of it`,
    );
  }
}

// ADR 0014 §1.
const STORY_LINES = [8, 12];
const STORY_MAX_NARRATOR = 3;
const STORY_CHECKS = [2, 4];
const STORY_MIN_NOT_BUILD = 2;
const STORY_MEANING_OPTIONS = [3, 4];
const STORY_REPLY_DISTRACTORS = [2, 3];
const STORY_BUILD_WORDS = [3, 8];
const STORY_PHRASES = [1, 3];
const inRange = (n, [lo, hi]) => n >= lo && n <= hi;

function validateStory(ctx, file, ex, where) {
  const { report } = ctx;
  for (const key of ['titleHe', 'sceneHe']) {
    if (!isStr(ex[key])) report.error(file, `${where}.${key}`, `story needs a non-empty ${key}`);
  }
  if (!Array.isArray(ex.lines)) return report.error(file, where, 'story needs lines');
  const n = ex.lines.length;
  if (!inRange(n, STORY_LINES)) report.error(file, where, `story has ${n} lines (must be ${STORY_LINES[0]}-${STORY_LINES[1]})`);
  const speakers = [];
  let narrators = 0;
  const checks = [];
  ex.lines.forEach((l, i) => {
    const lw = `${where}.lines[${i}]`;
    if (!isObj(l)) return report.error(file, lw, 'Story line is not an object');
    if (!isStr(l.speaker)) report.error(file, lw, 'Story line missing speaker');
    else if (l.speaker === 'narrator') narrators++;
    else {
      if (!speakers.includes(l.speaker)) speakers.push(l.speaker);
      if (!ctx.characters.has(l.speaker)) report.error(file, `${lw}.speaker`, `Unknown speaker "${l.speaker}" (not in characters.yaml)`);
    }
    if (!isObj(l.text)) report.error(file, lw, 'Story line missing text (ArText)');
    else if (l.text.byGender !== undefined) report.error(file, `${lw}.text`, 'story line text must not have byGender (nobody addresses the learner)');
    if (!Array.isArray(l.phrases) || !inRange(l.phrases.length, STORY_PHRASES)) {
      report.error(file, `${lw}.phrases`, `story line needs ${STORY_PHRASES[0]}-${STORY_PHRASES[1]} phrases (has ${Array.isArray(l.phrases) ? l.phrases.length : 0})`);
    } else {
      l.phrases.forEach((p, j) => {
        if (!isObj(p) || !isStr(p.ar) || !isStr(p.he)) report.error(file, `${lw}.phrases[${j}]`, 'phrase needs non-empty ar and he');
      });
      const joined = l.phrases.map((p) => (isObj(p) && typeof p.ar === 'string' ? p.ar : '')).join(' ');
      if (isObj(l.text) && typeof l.text.ar === 'string' && joined !== l.text.ar) {
        report.error(file, `${lw}.phrases`, `phrases joined by a space ("${joined}") must equal text.ar ("${l.text.ar}")`);
      }
    }
    if (l.check !== undefined) checks.push({ line: l, i, lw });
  });
  if (narrators > STORY_MAX_NARRATOR) report.error(file, where, `story has ${narrators} narrator lines (max ${STORY_MAX_NARRATOR})`);
  if (speakers.length !== 2) report.error(file, where, `story must have exactly 2 speakers besides narrator (has ${speakers.length}: ${speakers.join(', ') || 'none'})`);

  if (!inRange(checks.length, STORY_CHECKS)) report.error(file, where, `story has ${checks.length} checks (must be ${STORY_CHECKS[0]}-${STORY_CHECKS[1]})`);
  const notBuild = checks.filter((c) => !(isObj(c.line.check) && c.line.check.kind === 'build')).length;
  if (checks.length > 0 && notBuild < STORY_MIN_NOT_BUILD) {
    report.error(file, where, `story needs at least ${STORY_MIN_NOT_BUILD} checks that are not build (has ${notBuild}), so a learner with sound off still has them`);
  }
  for (const { line, i, lw } of checks) {
    const c = line.check;
    const cw = `${lw}.check`;
    if (!isObj(c)) { report.error(file, cw, 'check is not an object'); continue; }
    if (c.kind === 'meaning') {
      if (!Array.isArray(c.optionsHe) || !inRange(c.optionsHe.length, STORY_MEANING_OPTIONS) || !c.optionsHe.every(isStr)) {
        report.error(file, cw, `meaning check needs ${STORY_MEANING_OPTIONS[0]}-${STORY_MEANING_OPTIONS[1]} non-empty optionsHe`);
      } else if (!Number.isInteger(c.answer) || c.answer < 0 || c.answer >= c.optionsHe.length) {
        report.error(file, `${cw}.answer`, `meaning check answer must be an index in 0..${c.optionsHe.length - 1} (got ${JSON.stringify(c.answer)})`);
      }
    } else if (c.kind === 'reply') {
      if (!Array.isArray(c.distractors) || !inRange(c.distractors.length, STORY_REPLY_DISTRACTORS)) {
        report.error(file, cw, `reply check needs ${STORY_REPLY_DISTRACTORS[0]}-${STORY_REPLY_DISTRACTORS[1]} distractors (has ${Array.isArray(c.distractors) ? c.distractors.length : 0})`);
      }
      if (line.speaker === 'narrator') report.error(file, cw, 'reply check must not be on a narrator line');
      if (i === 0) report.error(file, cw, 'reply check must not be on the first line');
    } else if (c.kind === 'build') {
      const words = isObj(line.text) && typeof line.text.ar === 'string' ? line.text.ar.trim().split(/\s+/).filter(Boolean).length : 0;
      if (!inRange(words, STORY_BUILD_WORDS)) report.error(file, cw, `build check needs a line of ${STORY_BUILD_WORDS[0]}-${STORY_BUILD_WORDS[1]} words (has ${words})`);
      if (c.distractors !== undefined && !(Array.isArray(c.distractors) && c.distractors.every(isStr))) report.error(file, `${cw}.distractors`, 'build distractors must be an array of strings');
    } else report.error(file, `${cw}.kind`, `Unknown story check kind "${c.kind}"`);
  }
}

function validateExercise(ctx, file, ex, where) {
  const { report } = ctx;
  if (!isObj(ex)) return report.error(file, where, 'Exercise is not an object');
  if (!EXERCISE_KINDS.includes(ex.kind)) return report.error(file, where, `Unknown exercise kind "${ex.kind}"`);
  if (ctx.enabledKinds && !ctx.enabledKinds.has(ex.kind)) report.error(file, where, `Exercise kind "${ex.kind}" is not enabled in course.yaml enabledExerciseKinds`);
  const needAnswerIdx = (opts) => {
    if (!Array.isArray(opts) || opts.length < 2) return report.error(file, where, `${ex.kind} needs options (at least 2)`);
    if (!Number.isInteger(ex.answer) || ex.answer < 0 || ex.answer >= opts.length) {
      report.error(file, `${where}.answer`, `answer must be an index in 0..${opts.length - 1} (got ${JSON.stringify(ex.answer)})`);
    }
  };
  switch (ex.kind) {
    case 'listen_select': case 'read_select': case 'translate_select': case 'what_would_you_say':
      needAnswerIdx(ex.options);
      if (ex.kind === 'read_select' || ex.kind === 'listen_select') warnFragmentOptions(ctx, file, ex, where);
      break;
    case 'fill_gap':
      needAnswerIdx(ex.options);
      // docs/05 §2: meaningHe shows what the full sentence means, so that only one option fits.
      if (!isStr(ex.meaningHe) || ex.meaningHe.trim() === '') {
        report.error(file, `${where}.meaningHe`, 'fill_gap needs a non-empty meaningHe (Hebrew meaning of the full sentence) so only one option fits');
      }
      break;
    case 'type_ar': {
      const hasAns = Array.isArray(ex.answers) && ex.answers.length > 0;
      const hasByG = isObj(ex.answersByGender) && Object.values(ex.answersByGender).some((l) => Array.isArray(l) && l.length);
      if (!hasAns && !hasByG) report.error(file, where, 'type_ar needs answers or answersByGender');
      if (ex.answersByGender !== undefined) {
        if (!isObj(ex.answersByGender)) report.error(file, where, 'answersByGender must be an object');
        else for (const [g, l] of Object.entries(ex.answersByGender)) {
          if (!['m', 'f'].includes(g)) report.error(file, `${where}.answersByGender.${g}`, `Invalid gender key "${g}"`);
          if (!Array.isArray(l) || l.length === 0) report.error(file, `${where}.answersByGender.${g}`, 'must be a non-empty array of strings');
        }
      }
      break;
    }
    case 'type_translit': case 'listen_type':
      if (!Array.isArray(ex.answers) || ex.answers.length === 0) report.error(file, where, `${ex.kind} needs non-empty answers`);
      break;
    case 'match_pairs':
      if (!Array.isArray(ex.pairs) || ex.pairs.length < 4 || ex.pairs.length > 5) {
        report.warn(file, where, `match_pairs should have 4-5 pairs (has ${Array.isArray(ex.pairs) ? ex.pairs.length : 0})`);
      }
      break;
    case 'tip_card':
      if (!isStr(ex.titleHe) || !isStr(ex.bodyHe)) report.error(file, where, 'tip_card needs titleHe and bodyHe');
      break;
    case 'story':
      validateStory(ctx, file, ex, where);
      break;
    case 'dialogue':
      if (!Array.isArray(ex.lines) || ex.lines.length === 0) report.error(file, where, 'dialogue needs lines');
      else {
        ex.lines.forEach((l, i) => validateDialogueLine(ctx, file, l, `${where}.lines[${i}]`));
        validateSpeakerCap(ctx, file, ex.lines, where);
      }
      break;
    default:
  }
}

const STORY_QUESTION_KINDS = ['translate_select', 'read_select', 'listen_select'];

/** ADR 0014 §2: [tip_card], story, translate_select | read_select | listen_select, speak_respond. */
function validateStoryLessonShape(ctx, file, exercises) {
  const kinds = exercises.map((e) => (isObj(e) ? e.kind : '?'));
  const body = kinds[0] === 'tip_card' ? kinds.slice(1) : kinds;
  const ok = body.length === 3 && body[0] === 'story' && STORY_QUESTION_KINDS.includes(body[1]) && body[2] === 'speak_respond';
  if (!ok) {
    ctx.report.error(file, 'exercises', `story lesson must hold exactly: [tip_card], story, one of ${STORY_QUESTION_KINDS.join('/')}, speak_respond (has ${kinds.join(', ')})`);
  }
}

function validateLesson(ctx, file, lesson, unit, fileLessonKey) {
  const { report } = ctx;
  if (!isObj(lesson)) return report.error(file, '', 'Lesson file is not an object');
  if (!isStr(lesson.id)) report.error(file, '', 'Lesson missing id');
  else if (isObj(unit) && isStr(unit.id) && lesson.id !== `${unit.id}.${fileLessonKey}`) {
    report.error(file, 'id', `Lesson id "${lesson.id}" should be "${unit.id}.${fileLessonKey}"`);
  }
  if (!LESSON_TYPES.includes(lesson.type)) report.error(file, 'type', `Invalid lesson type "${lesson.type}"`);
  const newItems = Array.isArray(lesson.newItems) ? lesson.newItems : [];
  const exercises = Array.isArray(lesson.exercises) ? lesson.exercises : [];
  if (!Array.isArray(lesson.newItems)) report.error(file, 'newItems', 'Lesson.newItems must be an array');
  if (!Array.isArray(lesson.reviewItems)) report.error(file, 'reviewItems', 'Lesson.reviewItems must be an array');
  if (!Array.isArray(lesson.exercises)) report.error(file, 'exercises', 'Lesson.exercises must be an array');

  if (newItems.length > 7) report.error(file, 'newItems', `Lesson has ${newItems.length} newItems (max 7)`);
  for (const key of ['newItems', 'reviewItems']) {
    (Array.isArray(lesson[key]) ? lesson[key] : []).forEach((id, i) => {
      if (!ctx.lexicon.has(id)) report.error(file, `${key}[${i}]`, `Lesson references unknown item: ${id}`);
    });
  }

  const counted = exercises.filter((e) => !(isObj(e) && UNGRADED_EXTRA.has(e.kind)));
  // ADR 0014 §2: a story lesson that holds a `story` exercise has an exact list instead of a length range.
  const newStoryForm = lesson.type === 'story' && exercises.some((e) => isObj(e) && e.kind === 'story');
  const [minLen, maxLen] = LESSON_LENGTH[lesson.type] || DEFAULT_LENGTH;
  if (!newStoryForm && (counted.length < minLen || counted.length > maxLen)) {
    report.error(file, 'exercises', `Lesson has ${counted.length} exercises excluding grammar_tip/tip_card (must be ${minLen}-${maxLen})`);
  }

  if (lesson.type === 'story') {
    if (newItems.length > 0) report.error(file, 'newItems', 'story lesson must have empty newItems (it introduces nothing)');
    if (exercises.some((e) => isObj(e) && e.kind === 'intro_card')) report.error(file, 'exercises', 'story lesson must not contain intro_card');
    if (newStoryForm) validateStoryLessonShape(ctx, file, exercises);
    const dialogues = exercises.filter((e) => isObj(e) && e.kind === 'dialogue');
    if (newStoryForm) { /* the old-form dialogue rules below do not apply */ }
    else if (dialogues.length !== 1) report.error(file, 'exercises', `story lesson must have exactly one dialogue (has ${dialogues.length})`);
    else if (!(isObj(counted[0]) && counted[0].kind === 'dialogue')) report.error(file, 'exercises', 'story lesson: the dialogue must be the first counted exercise (only a tip_card may precede it)');
    const prodBesides = counted.filter((e) => isObj(e) && e.kind !== 'dialogue' && PRODUCTION_KINDS.has(e.kind)).length;
    if (!newStoryForm && prodBesides < 2) report.error(file, 'exercises', `story lesson needs at least 2 production exercises besides the dialogue (has ${prodBesides})`);
  }

  if (exercises.some((e) => isObj(e) && e.kind === 'grammar_tip') && !(unit && unit.grammarTip)) {
    report.error(file, 'exercises', 'grammar_tip exercise but unit.yaml has no grammarTip');
  }

  const lessonOrd = lessonOrder(lesson.id) ?? lessonOrder(unit && unit.id ? `${unit.id}.${fileLessonKey}` : '');
  const introed = new Set();
  const allIntros = new Set(exercises.filter((e) => isObj(e) && e.kind === 'intro_card').map((e) => e.item));

  exercises.forEach((ex, i) => {
    const where = `exercises[${i}]`;
    validateExercise(ctx, file, ex, where);
    if (!isObj(ex)) return;
    if (ex.kind === 'intro_card') {
      if (!ctx.lexicon.has(ex.item)) report.error(file, where, `intro_card references unknown item: ${ex.item}`);
      introed.add(ex.item);
      return;
    }
    for (const id of itemRefs(ex)) {
      if (!ITEM_ID_RE.test(id)) continue;
      const entry = ctx.lexicon.get(id);
      if (!entry) { report.error(file, where, `${ex.kind} references unknown item: ${id}`); continue; }
      if (introed.has(id)) continue;
      if (newItems.includes(id)) {
        report.error(file, where, `${ex.kind} uses newItem ${id} before its intro_card`);
        continue;
      }
      const introOrd = lessonOrder(entry.item.introducedIn);
      if (lessonOrd !== null && introOrd !== null && introOrd > lessonOrd) {
        report.error(file, where, `${ex.kind} tests ${id} which is introduced later (${entry.item.introducedIn})`);
      }
    }
  });

  for (const id of newItems) {
    if (!allIntros.has(id)) report.error(file, 'newItems', `newItem ${id} has no intro_card in this lesson`);
  }

  // Production ratio (L2 onward); denominator excludes intro_card and grammar_tip.
  const num = Number((/l(\d+)$/.exec(fileLessonKey) || [])[1] || (/\.l(\d+)$/.exec(lesson.id || '') || [])[1] || 1);
  const denomList = exercises.filter((e) => isObj(e) && e.kind !== 'intro_card' && !UNGRADED_EXTRA.has(e.kind));
  if (num >= 2 && denomList.length > 0 && lesson.type !== 'story') {
    const prod = denomList.filter((e) => PRODUCTION_KINDS.has(e.kind)).length;
    if (prod / denomList.length < 0.5) {
      report.error(file, 'exercises', `Production exercises are ${prod}/${denomList.length} = ${Math.round((100 * prod) / denomList.length)}% (must be >= 50% from L2 onward)`);
    }
  }
}

function uniqueSpeakers(lines) {
  const ids = [];
  for (const l of lines || []) {
    if (isObj(l) && isStr(l.speaker) && !ids.includes(l.speaker)) ids.push(l.speaker);
  }
  return ids;
}

/**
 * A scene has two speakers at most, the learner included: with more, the learner loses track of who
 * is talking. Not in docs/05 §2; Zod stays unchanged.
 */
const MAX_SPEAKERS = 2;
function validateSpeakerCap(ctx, file, lines, where) {
  const ids = uniqueSpeakers(lines);
  if (ids.length > MAX_SPEAKERS) {
    ctx.report.error(
      file,
      where,
      `dialogue has ${ids.length} speakers (${ids.join(', ')}); max ${MAX_SPEAKERS} so the learner can follow who is talking`,
    );
  }
}

function validateCheckpoint(ctx, file, unit) {
  const cp = unit.checkpoint;
  if (!cp) return;
  if (!Array.isArray(cp.turns)) return ctx.report.error(file, 'checkpoint.turns', 'checkpoint.turns must be an array');
  cp.turns.forEach((t, i) => validateDialogueLine(ctx, file, t, `checkpoint.turns[${i}]`));
  validateSpeakerCap(ctx, file, cp.turns, 'checkpoint.turns');
}

export function validate(contentDir) {
  const report = new Report();
  const ctx = { report, lexicon: new Map(), characters: new Map() };

  // course.yaml: optional enabledExerciseKinds restricts which kinds the current release supports
  const coursePath = path.join(contentDir, 'course.yaml');
  if (fs.existsSync(coursePath)) {
    try {
      const course = loadYaml(coursePath);
      if (course && Array.isArray(course.enabledExerciseKinds)) ctx.enabledKinds = new Set(course.enabledExerciseKinds);
    } catch (e) {
      report.error('course.yaml', '', `YAML parse error: ${e.message}`);
    }
  }
  const rel = (p) => path.relative(contentDir, p).split(path.sep).join('/');
  const lintFiles = []; // { file, data }

  // Lexicon: glob items*.yaml and merge
  const lexFiles = globLexiconFiles(contentDir);
  if (lexFiles.length === 0) report.error('lexicon', '', 'No lexicon/items*.yaml files found');
  for (const f of lexFiles) {
    try {
      const data = loadYaml(f);
      listOf(data, 'items').forEach((item, i) => validateLexiconItem(item, rel(f), i, ctx));
      lintFiles.push({ file: rel(f), data });
    } catch (e) { report.error(rel(f), '', e.message); }
  }

  // Characters
  const charsPath = path.join(contentDir, 'characters.yaml');
  if (fs.existsSync(charsPath)) {
    try {
      listOf(loadYaml(charsPath), 'characters').forEach((c) => { if (c && c.id) ctx.characters.set(c.id, c); });
    } catch (e) { report.error('characters.yaml', '', e.message); }
  } else report.error('characters.yaml', '', 'File not found');

  // Blocklist
  let blocklist = prepareBlocklist({});
  const blPath = path.join(contentDir, 'lint', 'msa-blocklist.yaml');
  if (fs.existsSync(blPath)) {
    try { blocklist = prepareBlocklist(loadYaml(blPath)); } catch (e) { report.error('lint/msa-blocklist.yaml', '', e.message); }
  } else report.warn('lint/msa-blocklist.yaml', '', 'File not found; MSA lint skipped');

  // Units and lessons
  const unitsDir = path.join(contentDir, 'units');
  if (fs.existsSync(unitsDir)) {
    for (const unitDir of fs.readdirSync(unitsDir).sort()) {
      const unitPath = path.join(unitsDir, unitDir);
      if (!fs.statSync(unitPath).isDirectory()) continue;
      const unitFile = path.join(unitPath, 'unit.yaml');
      if (!fs.existsSync(unitFile)) { report.error(`units/${unitDir}`, '', 'Missing unit.yaml'); continue; }
      let unit;
      try { unit = loadYaml(unitFile); } catch (e) { report.error(rel(unitFile), '', e.message); continue; }
      validateUnit(ctx, rel(unitFile), unit);
      validateCheckpoint(ctx, rel(unitFile), unit || {});
      checkArTexts(unit, '', rel(unitFile), report);
      lintFiles.push({ file: rel(unitFile), data: unit });

      const listed = Array.isArray(unit && unit.lessons) ? unit.lessons : [];
      const onDisk = fs.readdirSync(unitPath).filter((f) => /^l\d+\.yaml$/.test(f));
      for (const f of onDisk) {
        if (!listed.includes(f.replace(/\.yaml$/, ''))) report.warn(`units/${unitDir}/${f}`, '', 'Lesson file not listed in unit.lessons');
      }
      const extra = ['story.yaml'].filter((f) => fs.existsSync(path.join(unitPath, f)));
      for (const f of extra) {
        try {
          const data = loadYaml(path.join(unitPath, f));
          lintFiles.push({ file: `units/${unitDir}/${f}`, data });
          checkArTexts(data, '', `units/${unitDir}/${f}`, report);
        } catch (e) { report.error(`units/${unitDir}/${f}`, '', e.message); }
      }
      for (const key of listed) {
        const lf = path.join(unitPath, `${key}.yaml`);
        if (!fs.existsSync(lf)) { report.error(rel(unitFile), 'lessons', `Lesson file missing: ${key}.yaml`); continue; }
        try {
          const lesson = loadYaml(lf);
          validateLesson(ctx, rel(lf), lesson, unit, key);
          checkArTexts(lesson, '', rel(lf), report);
          lintFiles.push({ file: rel(lf), data: lesson });
        } catch (e) { report.error(rel(lf), '', e.message); }
      }

      // Unit newItems should be covered by some lesson's newItems
      try {
        const covered = new Set();
        for (const key of listed) {
          const lf = path.join(unitPath, `${key}.yaml`);
          if (fs.existsSync(lf)) listOf(loadYaml(lf), 'newItems').forEach((id) => covered.add(id));
          // newItems is a plain array in lessons; listOf handles arrays directly
        }
        for (const id of (unit && unit.newItems) || []) {
          if (!covered.has(id)) report.warn(rel(unitFile), 'newItems', `Unit newItem ${id} is not a newItem of any lesson`);
        }
      } catch { /* already reported */ }
    }
  } else report.warn('units', '', 'No units directory');

  // MSA lint across every file loaded (lexicon, unit, lessons, story)
  for (const { file, data } of lintFiles) {
    lintTree(data, '', file, blocklist, report);
    lintSlashGender(data, '', file, report);
    const exs = isObj(data) && Array.isArray(data.exercises) ? data.exercises : [];
    exs.forEach((ex, i) => isObj(ex) && lintExerciseStrings(ex, `exercises[${i}]`, file, blocklist, report));
  }

  // §3 heTranslit vs auto-transliterator — WARNING (not error yet)
  for (const { file, data } of lintFiles) {
    checkTranslitTree(data, '', (where, ar, expected, got) => {
      report.warn(file, where, `heTranslit mismatch for "${ar}": expected "${expected}" got "${got}"`);
    });
  }

  // §3 lesson token composition — WARNING (not error yet)
  const charStemSet = characterStems([...ctx.characters.values()]);
  if (fs.existsSync(unitsDir)) {
    for (const unitDir of fs.readdirSync(unitsDir).sort()) {
      const unitPath = path.join(unitsDir, unitDir);
      if (!fs.statSync(unitPath).isDirectory()) continue;
      const unitFile = path.join(unitPath, 'unit.yaml');
      if (!fs.existsSync(unitFile)) continue;
      let unit;
      try { unit = loadYaml(unitFile); } catch { continue; }
      const listed = Array.isArray(unit && unit.lessons) ? unit.lessons : [];
      for (const key of listed) {
        const lf = path.join(unitPath, `${key}.yaml`);
        if (!fs.existsSync(lf)) continue;
        let lesson;
        try { lesson = loadYaml(lf); } catch { continue; }
        const lessonId = (lesson && lesson.id) || (unit && unit.id ? `${unit.id}.${key}` : key);
        const lessonOrd = lessonOrder(lessonId);
        const known = new Set([...lexiconStemsAt(ctx.lexicon, lessonOrd), ...charStemSet]);
        checkLessonTokenComposition(lesson, rel(lf), known, (f, where, msg) => report.warn(f, where, msg));
      }
      // Checkpoint turns live on the unit
      if (unit && unit.checkpoint) {
        const known = new Set([...lexiconStemsAt(ctx.lexicon, null), ...charStemSet]);
        checkLessonTokenComposition(
          { exercises: [{ kind: 'dialogue', lines: unit.checkpoint.turns || [] }] },
          rel(unitFile),
          known,
          (f, where, msg) => report.warn(f, where, msg),
        );
      }
    }
  }

  return report;
}

// ---------- Learner-gendered Hebrew (ADR 0004) ----------

// "תוכל/י", "את/ה": the app knows the learner's gender, so write {תוכל|תוכלי} instead.
const BAD_RICH_RE = /[«»]|\{(?:ar|b):[^}]*$|\{(?!ar:|b:)[^{}|]*:[^{}]*\}/;
const SLASH_GENDER_RE = /[א-ת]+\/[א-ת]{1,2}(?![א-ת])/;
function lintSlashGender(node, where, file, report) {
  if (typeof node === 'string') {
    const m = SLASH_GENDER_RE.exec(node);
    if (m && /[א-ת]/.test(node)) report.error(file, where, `Slash-gender Hebrew "${m[0]}": write {masc|fem} (e.g. {תוכל|תוכלי})`);
    // Inline markup is {ar:يا} (Arabic) and {b:שם} (emphasis); French quotes « » and half-written markup are rejected.
    const bad = BAD_RICH_RE.exec(node);
    if (bad && /[א-ת]/.test(node)) report.error(file, where, `Use {ar:…} for Arabic and {b:…} for emphasis in Hebrew copy (found "${bad[0]}")`);
    for (const [tok, inner] of node.matchAll(/\{ar:([^}]*)\}/g)) {
      if (HEBREW_LETTER_RE.test(inner)) report.error(file, where, `Hebrew letters inside Arabic markup "${tok}"`);
    }
  } else if (Array.isArray(node)) node.forEach((v, i) => lintSlashGender(v, `${where}[${i}]`, file, report));
  else if (isObj(node)) {
    for (const [k, v] of Object.entries(node)) {
      if (k === 'heTranslit' || k === 'ar' || k === 'arVocalized') continue; // Arabic + its transliteration
      lintSlashGender(v, where ? `${where}.${k}` : k, file, report);
    }
  }
}

// ---------- Output ----------

function printHuman(report) {
  console.log('\n=== Validation Report ===\n');
  for (const [label, list] of [['ERRORS', report.errors], ['WARNINGS', report.warnings]]) {
    if (!list.length) continue;
    console.log(`${label}:`);
    const byFile = new Map();
    for (const e of list) { if (!byFile.has(e.file)) byFile.set(e.file, []); byFile.get(e.file).push(e); }
    for (const [file, items] of byFile) {
      console.log(`  ${file}`);
      for (const e of items) console.log(`    - ${e.path ? `[${e.path}] ` : ''}${e.message}`);
    }
    console.log();
  }
  console.log(`${report.errors.length} error(s), ${report.warnings.length} warning(s)`);
  if (!report.errors.length && !report.warnings.length) console.log('All validations passed!');
}

function main() {
  const args = process.argv.slice(2);
  const json = args.includes('--json');
  const contentDir = args.find((a) => !a.startsWith('--')) || './content';
  if (!fs.existsSync(contentDir)) {
    const msg = `Content directory not found: ${contentDir}`;
    if (json) console.log(JSON.stringify({ ok: false, errors: [{ file: '', path: '', message: msg }], warnings: [] }, null, 2));
    else console.error(msg);
    process.exit(2);
  }
  const report = validate(contentDir);
  if (json) {
    console.log(JSON.stringify({
      ok: report.errors.length === 0,
      errorCount: report.errors.length,
      warningCount: report.warnings.length,
      errors: report.errors,
      warnings: report.warnings,
    }, null, 2));
  } else printHuman(report);
  process.exit(report.errors.length ? 1 : 0);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
