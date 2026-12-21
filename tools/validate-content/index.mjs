#!/usr/bin/env node
// Content validator. Spec: docs/05-content-schema.md §2 (types) and §3 (Validator rules).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parse as parseYaml } from 'yaml';
import {
  characterStems,
  checkLessonTokenComposition,
  foldArabicLetters,
  isComposedOfKnown,
  lexiconStemsAt,
  normalizeStem,
  stripArabicMarks,
  tokenizeArabic,
  tokenKnown,
} from './tokens.mjs';
import { arabicTiles, normalizeArabic, stripHebrewForTiles } from './answer-normalize.mjs';
import { checkTranslitTree } from './translit-check.mjs';
import { countNewCombinations, formatNewCombinations, warnFewNewCombinations } from './new-combinations.mjs';
import { checkLevelVocab } from './level-vocab.mjs';
import { checkSpeakingGoals } from './speaking-goals.mjs';
import { isReadingLetter, lettersNotIn } from './letters.mjs';

const LEXICON_KINDS = ['word', 'chunk', 'frame', 'grammar'];
const REVIEW_STATUSES = ['draft', 'model_reviewed', 'native_approved'];
const LESSON_TYPES = ['intro', 'frame', 'listening', 'grammar', 'real_life', 'story'];
// Counted exercises per lesson type (ADR 0013 §2); counted = everything except grammar_tip/tip_card.
const LESSON_LENGTH = { real_life: [8, 16] };
const DEFAULT_LENGTH = [12, 16];
// Copied by hand from the Zod `Exercise` union (packages/content-schema) and course.yaml `enabledExerciseKinds`;
// test.mjs fails when the three drift apart.
export const EXERCISE_KINDS = [
  'intro_card', 'grammar_tip', 'tip_card', 'listen_select', 'read_select', 'translate_select',
  'tile_build', 'tile_build_he', 'type_ar', 'type_translit', 'listen_type',
  'match_pairs', 'fill_gap', 'speak', 'say_he_to_ar', 'speak_respond', 'what_would_you_say', 'dialogue', 'story',
];
// The authoring rule's production share (CLAUDE.md "≥ 50% production"): speaking and dialogues count as the learner
// producing Arabic. Wider than core's `production` trait (`KIND_TRAITS`, engine/kinds.ts), which is about built or typed Arabic.
const AUTHORING_PRODUCTION_KINDS = new Set([
  'tile_build', 'tile_build_he', 'type_ar', 'type_translit', 'listen_type',
  'speak', 'say_he_to_ar', 'speak_respond', 'dialogue',
]);

// ADR 0017 §5, ADR 0019 §1: a non-story lesson from l2 on has at least 1 `say_he_to_ar`, from l3 on at least 2. An ERROR
// since every unit passed it (2026-10-18), so no unit ships without recall from meaning. `validate(dir, { sayHeToArCoverage: false })`
// turns it off for tests that build lessons without one.
export const SAY_HE_TO_AR_COVERAGE = true;
const SAY_HE_TO_AR_MIN = [[3, 2], [2, 1]]; // [from lesson number, minimum], checked in order
// An intro_card must be this many exercises before a recall of its item (ADR 0017 §5).
const SAY_HE_TO_AR_MIN_GAP = 3;
// Ungraded cards: not counted in the exercise-length rule or the production ratio.
const UNGRADED_EXTRA = new Set(['grammar_tip', 'tip_card']);
const USER_TASKS = ['speak', 'select', 'tile_build', 'say'];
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

// Blocklist entries and the checked text go through the same folding (tokens.mjs): marks and tatweel stripped,
// أ إ آ ٱ -> ا, ى -> ي. So اين / اريد / الان match أين / أريد / الآن however the author spelled them.

function tokenize(text) {
  return normalizeStem(text).split(/[\s\p{P}؟،؛]+/u).filter(Boolean);
}
/** Like tokenize, but ى stays ى: for an entry with `foldYa: false` (رأى "saw" must not match رأي "opinion"). */
function tokenizeKeepYa(text) {
  return stripArabicMarks(text).replace(/[أإآٱ]/g, 'ا').trim().split(/[\s\p{P}؟،؛]+/u).filter(Boolean);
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
    .map((r) => ({
      msa: r.msa,
      keepYa: r.foldYa === false,
      seq: r.foldYa === false ? tokenizeKeepYa(r.msa) : tokenize(r.msa),
      note: r.colloquial ? `use ${r.colloquial}` : (r.note || ''),
    }));
  const patterns = [];
  const errors = [];
  for (const [i, p] of (bl.patterns || []).entries()) {
    if (!p || !p.regex) continue;
    const id = p.id || p.regex;
    const source = foldPatternSource(String(p.regex));
    try {
      patterns.push({ id, re: new RegExp(source, 'u'), description: p.description || '' });
    } catch {
      try { patterns.push({ id, re: new RegExp(source), description: p.description || '' }); } catch (e) {
        errors.push(`patterns[${i}] "${id}": invalid regex (${e.message})`);
      }
    }
  }
  return { replacements, patterns, errors };
}

/** Fold the letters of a pattern's source like the text (also its \\uXXXX spellings); marks stay, some rules need them. */
function foldPatternSource(src) {
  return foldArabicLetters(src)
    .replace(/\\u0*(?:0623|0625|0622|0671)/gi, '\\u0627')
    .replace(/\\u0*0649/gi, '\\u064A');
}

function msaHits(text, bl) {
  if (!isStr(text)) return [];
  const hits = [];
  const tokens = tokenize(text);
  const tokensKeepYa = tokenizeKeepYa(text);
  for (const r of bl.replacements) {
    if (containsSequence(r.keepYa ? tokensKeepYa : tokens, r.seq)) hits.push(`MSA blocklist hit: "${r.msa}"${r.note ? ` (${r.note})` : ''}`);
  }
  // Patterns run on the letter-folded text before any stripping (a tatweel rule needs the tatweel), without tatweel
  // but with the vowel marks (tanween and shadda rules need them), and fully stripped.
  const folded = foldArabicLetters(text);
  const views = new Set([folded, folded.replace(/ـ/g, ''), normalizeStem(text)]);
  for (const p of bl.patterns) {
    if ([...views].some((v) => p.re.test(v))) hits.push(`MSA pattern hit: ${p.id}`);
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
      } else if (k === 'acceptedVariants' && Array.isArray(v)) {
        // Lexicon spellings the typing check also accepts: Arabic like any other, so MSA is not allowed in here either.
        v.forEach((s, i) => {
          for (const msg of msaHits(s, bl)) report.error(file, `${p}[${i}]`, `${msg} in "${s}"`);
          if (typeof s === 'string' && HEBREW_LETTER_RE.test(s)) report.error(file, `${p}[${i}]`, `Hebrew letters inside Arabic text "${s}"`);
        });
      } else {
        lintTree(v, p, file, bl, report);
      }
    }
  }
}

/**
 * TCP-06: Arabic inside `{ar:…}` markup in Hebrew copy (tip cards, explainHe, hintHe, canDoHe, culture cards) is shown to the
 * learner as course Arabic, so it gets the MSA lint too, except under `msaContrast`. A WARNING: Hebrew copy may name an MSA
 * form on purpose to contrast it (u19's culture card: "מי שלמד {ar:لم} או {ar:لن} בבית הספר ישמע פורמלי מדי"). Copy that
 * says so in so many words (MSA_CONTRAST_CUE: books, literary or formal Arabic, school, "in speech we say …") is that
 * deliberate contrast and is not warned about.
 */
export const MSA_CONTRAST_CUE = /ספרותי|בספרים|בספרי |בבית הספר|פורמלי|רשמי|פוּ?צְ?חַ?א|MSA|בדיבור (?:היומיומי )?אומרים|בשיחה (?:נשארים|אומרים)/;
function lintArMarkup(node, where, file, bl, report) {
  if (typeof node === 'string') {
    if (MSA_CONTRAST_CUE.test(node)) return;
    for (const [tok, inner] of node.matchAll(/\{ar:([^}]*)\}/g)) {
      for (const msg of msaHits(inner, bl)) report.warn(file, where, `${msg} in Arabic markup "${tok}" (fine only as a deliberate contrast that says it is MSA; otherwise write the spoken form)`);
    }
  } else if (Array.isArray(node)) node.forEach((v, i) => lintArMarkup(v, `${where}[${i}]`, file, bl, report));
  else if (isObj(node)) {
    for (const [k, v] of Object.entries(node)) if (k !== 'msaContrast') lintArMarkup(v, where ? `${where}.${k}` : k, file, bl, report);
  }
}

/**
 * Unicode hygiene (tools-content idea 4): characters that look right on screen but break `normalizeArabic` matching, the
 * clip key or TTS, typically after a copy-paste from a PDF, the web or a Persian keyboard. Any string of any content file.
 */
const BAD_CHARS = [
  [/\u06CC/u, 'Persian yeh (U+06CC): use Arabic ي'],
  [/\u06A9/u, 'Persian keheh (U+06A9): use Arabic ك'],
  [/[\u06C1\u06BE\u06D5]/u, 'an Urdu/Kurdish heh (U+06C1, U+06BE, U+06D5): use Arabic ه'],
  [/[\u067E\u0686\u0698\u06AF]/u, 'a Persian letter (U+067E, U+0686, U+0698, U+06AF) that the course does not write'],
  [/[\u06F0-\u06F9]/u, 'Persian digits (U+06F0-06F9)'],
  [/[\uFB50-\uFDFF\uFE70-\uFEFC]/u, 'an Arabic presentation form (U+FB50-FDFF, U+FE70-FEFC): use the plain letters'],
  [/[\u200E\u200F\u061C\u202A-\u202E\u2066-\u2069]/u, 'a bidi control character (LRM, RLM, ALM, embedding or isolate)'],
  [/[\u200B-\u200D\u2060\uFEFF]/u, 'a zero-width character (ZWSP, ZWNJ, ZWJ, word joiner or BOM)'],
];
function lintUnicode(node, where, file, report) {
  if (typeof node === 'string') {
    for (const [re, what] of BAD_CHARS) if (re.test(node)) report.error(file, where, `${what} in "${node}"`);
  } else if (Array.isArray(node)) node.forEach((v, i) => lintUnicode(v, `${where}[${i}]`, file, report));
  else if (isObj(node)) for (const [k, v] of Object.entries(node)) lintUnicode(v, where ? `${where}.${k}` : k, file, report);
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
    // Plain-string options (Arabic or Hebrew): a learner sees them as course Arabic, so no MSA trap options (D2, 2026-10-25).
    case 'listen_select': case 'read_select': lintList(ex.options, `${where}.options`); break;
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
const BET_WITHOUT_DAGESH_RE = /ב(?![\u0591-\u05C7]*\u05BC)/;

function checkArTexts(node, where, file, report, characters) {
  if (Array.isArray(node)) {
    node.forEach((v, i) => checkArTexts(v, `${where}[${i}]`, file, report, characters));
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
    // docs/04 §4: ب is בּ. A ב without dagesh reads as "v" to a Hebrew reader (audit CA-01; Arabic has no v).
    if (typeof node.heTranslit === 'string' && BET_WITHOUT_DAGESH_RE.test(node.heTranslit)) {
      report.error(file, where, `heTranslit "${node.heTranslit}" has ב without dagesh: write בּ for ب (docs/04 §4)`);
    }
    if (typeof node.heTranslit === 'string' && ARABIC_DIACRITICS_RE.test(node.heTranslit)) {
      report.error(file, where, `heTranslit "${node.heTranslit}" must not contain Arabic diacritics (shadda, kasra, fatha, damma, sukun)`);
    }
    if ('glosses' in node && typeof node.ar === 'string') checkGlossSpans(node, where, file, report);
    if (typeof node.ar === 'string' && 'speaker' in node) checkTextSpeaker(node, where, file, report, characters);
    for (const [k, v] of Object.entries(node)) {
      if (k === 'msaContrast') continue;
      checkArTexts(v, where ? `${where}.${k}` : k, file, report, characters);
    }
  }
}

/**
 * `ArText.speaker` (ADR 0015 §1b): who says a text outside a dialogue or story, `m` / `f` or a character of
 * characters.yaml with a gender (not `user`). Without `characters` (the lexicon) a speaker is an error: an item has no speaker.
 */
function checkTextSpeaker(node, where, file, report, characters) {
  const w = where ? `${where}.speaker` : 'speaker';
  const sp = node.speaker;
  if (!characters) return report.error(file, w, 'speaker belongs on a text a character says in a lesson, not on a lexicon item');
  if (sp === 'm' || sp === 'f') return;
  const c = isStr(sp) ? characters.get(sp) : undefined;
  if (!c || (c.gender !== 'm' && c.gender !== 'f')) report.error(file, w, `speaker "${sp}" must be m, f or a character of characters.yaml with a gender`);
}

/** Words of Arabic text for span matching: marks, tatweel and punctuation stripped. */
function spanWords(ar) {
  return ar
    .replace(/[ً-ْٰـ]/g, '')
    .replace(/[.,!?؟،:;"'()\-–—]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * `ArText.glosses` (ADR 0020 §4): a list of `{ar, he}`, each `ar` a run of whole words of the text (`ar` or a
 * `byGender` form), `he` non-empty.
 */
function checkGlossSpans(node, where, file, report) {
  const w = where ? `${where}.glosses` : 'glosses';
  if (!Array.isArray(node.glosses) || node.glosses.length === 0) {
    report.error(file, w, 'glosses must be a non-empty list of {ar, he}');
    return;
  }
  const forms = [node.ar, node.byGender?.m?.ar, node.byGender?.f?.ar].filter((a) => typeof a === 'string').map(spanWords);
  node.glosses.forEach((g, i) => {
    if (!isObj(g) || !isStr(g.ar) || !isStr(g.he) || Object.keys(g).some((k) => k !== 'ar' && k !== 'he')) {
      report.error(file, `${w}[${i}]`, 'a gloss span is {ar, he}, both non-empty');
      return;
    }
    const target = spanWords(g.ar);
    const found = forms.some((words) => words.some((_, from) => target.length > 0 && target.every((t, k) => words[from + k] === t)));
    if (!found) report.error(file, `${w}[${i}]`, `gloss span "${g.ar}" is not a run of whole words of "${node.ar}"`);
  });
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

/**
 * The `{ <key>: [...] }` list of a lexicon or characters file. build-content (`LexiconFile` / `CharactersFile` in
 * packages/content-schema) accepts only the wrapped form, so a bare list, or anything else, is an error here too.
 */
function wrappedList(data, key, file, report) {
  if (isObj(data) && Array.isArray(data[key])) return data[key];
  report.error(file, key, `${file} must be an object with a "${key}" list (a bare list is not accepted by build-content)`);
  return [];
}

function lessonOrder(id) {
  const m = /^u(\d+)\.l(\d+)$/.exec(id || '');
  return m ? Number(m[1]) * 1000 + Number(m[2]) : null;
}

// ---------- Extension lessons (ADR 0035 §3) ----------

/**
 * Every unit's extension lessons (`extras`), read before any lesson is validated: lesson id -> { unitId, pos } (`pos`, its
 * place in `extras`). A unit.yaml that does not parse is reported by the main pass.
 */
function readExtraLessons(unitsDir) {
  const out = new Map();
  if (!fs.existsSync(unitsDir)) return out;
  for (const dir of fs.readdirSync(unitsDir).sort()) {
    const file = path.join(unitsDir, dir, 'unit.yaml');
    if (!fs.existsSync(file)) continue;
    let unit;
    try { unit = loadYaml(file); } catch { continue; }
    if (!isObj(unit) || !isStr(unit.id) || !Array.isArray(unit.extras)) continue;
    unit.extras.forEach((key, pos) => { if (isStr(key)) out.set(`${unit.id}.${key}`, { unitId: unit.id, pos }); });
  }
  return out;
}

/** An extension lesson opens once its unit's path is done: it may use every path item of its unit (`u21` -> 21999). */
const unitEndOrder = (unitId) => {
  const m = /^u(\d+)$/.exec(unitId || '');
  return m ? Number(m[1]) * 1000 + 999 : null;
};

/**
 * ADR 0035 §3: whether a lesson may use an item that `introducedIn` introduces. A path lesson (`extra` undefined, `lessonOrd`
 * its own order) sees the path lessons up to itself and never an extension lesson. An extension lesson (`extra`, `lessonOrd`
 * its unit's end) sees the path lessons up to its unit's end and its own unit's extension lessons up to itself.
 */
function introducedBefore(ctx, introducedIn, lessonOrd, extra) {
  const from = ctx.extraLessons.get(introducedIn);
  if (from) return !!extra && extra.unitId === from.unitId && from.pos <= extra.pos;
  const ord = lessonOrder(introducedIn);
  return lessonOrd === null || ord === null || ord <= lessonOrd;
}

/** The lexicon a lesson may draw known words from (`introducedBefore`'s rule for extension items); cached per view. */
function visibleLexicon(ctx, extra) {
  if (ctx.extraLessons.size === 0) return ctx.lexicon;
  const key = extra ? `${extra.unitId}#${extra.pos}` : 'path';
  ctx.lexiconViews ??= new Map();
  let view = ctx.lexiconViews.get(key);
  if (!view) {
    view = new Map([...ctx.lexicon].filter(([, { item }]) => {
      const from = ctx.extraLessons.get(item && item.introducedIn);
      return !from || (!!extra && from.unitId === extra.unitId && from.pos <= extra.pos);
    }));
    ctx.lexiconViews.set(key, view);
  }
  return view;
}

/** Where an item of an extension lesson may not be used: the message of `introducedBefore`'s failures. */
function notVisibleMessage(ctx, kind, id, introducedIn, extra) {
  const from = ctx.extraLessons.get(introducedIn);
  if (from) {
    return extra
      ? `${kind} uses ${id}, which the extension lesson ${introducedIn} introduces: an extension lesson uses only its own unit's earlier extension lessons (ADR 0035 §3)`
      : `${kind} tests ${id}, which only the extension lesson ${introducedIn} introduces: a path lesson never tests an extension lesson's item (ADR 0035 §3)`;
  }
  return `${kind} tests ${id} which is introduced later (${introducedIn})`;
}

// ---------- Validation ----------

function validateLexiconItem(item, file, idx, ctx) {
  const { report } = ctx;
  const where = `items[${idx}]${item && item.id ? ` (${item.id})` : ''}`;
  if (!isObj(item)) return report.error(file, where, 'Lexicon item is not an object');
  if (!isStr(item.id)) { report.error(file, where, 'LexiconItem missing id'); return; }
  checkNoAudio(report, file, item.text, `${where}.text`);
  if (ctx.lexicon.has(item.id)) report.error(file, where, `Duplicate item id ${item.id} (also in ${ctx.lexicon.get(item.id).file})`);
  else ctx.lexicon.set(item.id, { item, file });
  if (!LEXICON_KINDS.includes(item.kind)) report.error(file, where, `Invalid kind "${item.kind}"`);
  if (!isObj(item.text)) report.error(file, where, 'Missing text (ArText)');
  if (!Array.isArray(item.he) || item.he.length === 0) report.error(file, where, 'he must be a non-empty array');
  // Generated reviews show a word's or chunk's `he` as the question (translate_select, say_he_to_ar), so Arabic there
  // gives the answer away (c.mish_rah, 1.9.70: "לא אעשה (שלילת העתיד: مش رح לפני פועל)"). Grammar items are never asked.
  else if (item.kind !== 'grammar') {
    item.he.forEach((h, i) => {
      if (typeof h === 'string' && /[؀-ۿ]/.test(h)) report.error(file, where, `he[${i}] contains Arabic; a review shows it as the question, so it would give the answer away`);
    });
  }
  if (!Array.isArray(item.audio)) report.error(file, where, 'audio must be an array');
  if (!isStr(item.introducedIn) || lessonOrder(item.introducedIn) === null) {
    report.error(file, where, `introducedIn must look like "u01.l1" (got ${JSON.stringify(item.introducedIn)})`);
  }
  if (!REVIEW_STATUSES.includes(item.reviewStatus)) report.error(file, where, `Invalid reviewStatus "${item.reviewStatus}"`);
  // CLAUDE.md rule 5: only a human native reviewer approves an item, and says who in `reviewedBy`.
  if (item.reviewStatus === 'native_approved' && !isStr(item.reviewedBy)) {
    report.warn(file, where, 'reviewStatus native_approved without reviewedBy: only a human native reviewer sets it (name them in reviewedBy)');
  }
  // ADR 0008 §2: 1 = everyday core ... 5 = rare. Missing is a warning (counts as 3) until every item has it.
  if (item.importance === undefined) {
    report.warn(file, where, 'importance missing (integer 1-5: 1 = everyday core, 5 = rare; counts as 3; run `pnpm importance` for a draft)');
  } else if (!Number.isInteger(item.importance) || item.importance < 1 || item.importance > 5) {
    report.error(file, where, `importance must be an integer 1-5 (got ${JSON.stringify(item.importance)})`);
  }
  checkHeExamples(item, where, file, report);
  checkMsaContrastCopy(item, where, file, report);
  checkArTexts(item, where, file, report);
  checkByGenderPerson(item, where, file, report);
}

/**
 * CC-X01: `byGender` is resolved by the learner's gender (docs/05 §2), so it may only hold the learner's own form (تعبان / تعبانة)
 * or the form addressed to the learner (تعال / تعالي). Two forms that follow a third person or the thing described (كان عنده /
 * كان عندها, توفّى / توفّت, طويل / طويلة) are written as "A / B" without `byGender`, each form with its own Hebrew
 * ("היה לו / היה לה"): a generated review then asks every learner the first form with its own meaning (`askedForm`).
 * Caught here: a third-person pronoun in `he`, or forms that differ as a third person (عنده / عندها, راح / راحت, بيقدر / بتقدر).
 * An adjective of a thing (كبير / كبيرة "גדול") cannot be told from the learner's own adjective by rule: reviewers check those.
 */
const HE_THIRD_PERSON = new Set(['הוא', 'היא', 'לו', 'לה', 'שלו', 'שלה', 'אותו', 'אותה', 'עליו', 'עליה', 'איתו', 'איתה', 'אליו', 'אליה', 'ממנו', 'ממנה', 'בשבילו', 'בשבילה']);
const AR_MARKS = /[ً-ٰٟـ]/g;
function thirdPersonPair(m, f) {
  const mw = m.replace(AR_MARKS, '').split(/\s+/), fw = f.replace(AR_MARKS, '').split(/\s+/);
  if (mw.length !== fw.length) return null;
  for (let i = 0; i < mw.length; i++) {
    const a = mw[i].replace(/[؟?!.,،]+$/, ''), b = fw[i].replace(/[؟?!.,،]+$/, '');
    if (a === b) continue;
    if (/[هو]$/.test(a) && b === `${a.slice(0, -1)}ها`) return `${a} / ${b}`; // his / her: عنده / عندها, شكلو / شكلها
    if (b === `${a}ت` || (/[اى]$/.test(a) && b === `${a.slice(0, -1)}ت`)) return `${a} / ${b}`; // he / she did: راح / راحت, إجا / إجت
    if (a.startsWith('بي') && b === `بت${a.slice(2)}`) return `${a} / ${b}`; // he / she does: بيقدر / بتقدر
  }
  return null;
}
function checkByGenderPerson(item, where, file, report) {
  const bg = isObj(item.text) && isObj(item.text.byGender) ? item.text.byGender : null;
  if (!bg) return;
  const pronoun = (Array.isArray(item.he) ? item.he : [])
    .filter(isStr)
    .flatMap((h) => h.replace(/[֑-ׇ]/g, '').split(/[^א-ת]+/))
    .find((w) => HE_THIRD_PERSON.has(w));
  const pair = isObj(bg.m) && isObj(bg.f) && isStr(bg.m.ar) && isStr(bg.f.ar) ? thirdPersonPair(bg.m.ar, bg.f.ar) : null;
  if (!pronoun && !pair) return;
  report.error(file, `${where}.text.byGender`,
    `byGender follows the learner (their own form or the form addressed to them), but ${pronoun ? `he names a third person ("${pronoun}")` : `the forms differ as a third person (${pair})`}: write the item as "A / B" without byGender, each form with its own Hebrew ("היה לו / היה לה"), CC-X01`);
}

/**
 * The intro card shows `msaContrast` to the learner (audit CB-03): the note is one learner sentence, without authoring
 * words or Latin phonetics, and the "written" form is not the spoken word itself.
 */
const NOTE_JARGON_RE = /בלוק|צ['׳]אנק|נדרש|hear-?also|MSA|[A-Za-zāēīōūʕḥẓḍθ]/;
const withoutTatweel = (s) => String(s).replace(/\u0640/g, '').trim();
function checkMsaContrastCopy(item, where, file, report) {
  const m = item.msaContrast;
  if (!isObj(m)) return;
  const note = typeof m.note === 'string' ? m.note.replace(/\{ar:[^{}|]*\}/g, '') : '';
  const jargon = NOTE_JARGON_RE.exec(note);
  if (jargon) report.warn(file, `${where}.msaContrast.note`, `msaContrast note shown to learners has authoring words or Latin ("${jargon[0]}"): write one learner sentence`);
  if (typeof m.ar === 'string' && isObj(item.text) && typeof item.text.ar === 'string' && withoutTatweel(m.ar) === withoutTatweel(item.text.ar))
    report.warn(file, `${where}.msaContrast.ar`, 'msaContrast.ar is spelled like the spoken word: drop the contrast or say the difference in a tip');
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
  // ADR 0035 §3: extension lessons, off the path. Keys like the path lessons' (l9 -> u21.l9), none on both lists.
  if (unit.extras !== undefined) {
    if (!Array.isArray(unit.extras)) report.error(file, 'extras', 'Unit.extras must be a list of lesson files (l9, l10, ...)');
    else {
      const seen = new Set();
      unit.extras.forEach((key, i) => {
        if (!isStr(key) || !/^l\d+$/.test(key)) report.error(file, `extras[${i}]`, `an extension lesson is named like a lesson file (l9), got ${JSON.stringify(key)}`);
        else if (seen.has(key)) report.error(file, `extras[${i}]`, `${key} is listed twice in extras`);
        else if (Array.isArray(unit.lessons) && unit.lessons.includes(key)) report.error(file, `extras[${i}]`, `${key} is in both lessons and extras: a lesson is on the path or beside it (ADR 0035 §3)`);
        seen.add(key);
      });
      if (unit.section === 0 && unit.extras.length > 0) report.error(file, 'extras', 'Section 0 has no extension lessons (ADR 0035 §3: they hold extension words of a unit\'s topic)');
    }
  }
  // ADR 0025 §8: a reading unit (Section 0, `readingDrill: true`) declares the letters it teaches.
  if (unit.readingDrill !== undefined && typeof unit.readingDrill !== 'boolean') {
    report.error(file, 'readingDrill', 'Unit.readingDrill must be true or false');
  } else if (unit.readingDrill && unit.section !== 0) {
    report.error(file, 'readingDrill', 'readingDrill is only for the reading units of Section 0 (ADR 0025 §1)');
  } else if (unit.readingDrill && (!Array.isArray(unit.newLetters) || unit.newLetters.length === 0)) {
    report.error(file, 'newLetters', 'a reading unit lists the letters it teaches in newLetters (ADR 0025 §4)');
  }
  if (unit.newLetters !== undefined) {
    if (!unit.readingDrill) report.error(file, 'newLetters', 'newLetters is only for a reading unit (readingDrill: true)');
    if (!Array.isArray(unit.newLetters)) report.error(file, 'newLetters', 'Unit.newLetters must be an array of letters');
    else unit.newLetters.forEach((l, i) => {
      if (typeof l !== 'string' || [...l].length !== 1 || !isReadingLetter(l)) report.error(file, `newLetters[${i}]`, `not a letter the reading track teaches: ${JSON.stringify(l)}`);
    });
  }
  // ADR 0015 §1a: per-character voices (char:<id> keys, ElevenLabs only): every unit from u27 on must have them. An
  // earlier unit may opt in (§1c, 2026-11-21), in the PR that brings the takes Ben picked for its character lines.
  const unitNo = Number(/^u(\d+)$/.exec(String(unit.id))?.[1]);
  if (unit.characterVoices !== undefined && typeof unit.characterVoices !== 'boolean') {
    report.error(file, 'characterVoices', 'Unit.characterVoices must be true or false');
  } else if (!unit.characterVoices && unitNo >= 27) {
    report.error(file, 'characterVoices', 'a unit from u27 on sets characterVoices: true (ADR 0015 §1a: each character has its own voice)');
  }
  checkNoAudio(report, file, [unit.grammarTip, unit.checkpoint], 'unit');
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
    } else {
      checkSelectAnswerIsLine(report, file, line, where);
    }
    checkDistinctOptions(report, file, line.options, where);
  }
  // docs/05 §2: a learner turn shows hintHe (what to say, in meaning) on its pending turn; without it the learner sees
  // only the Arabic options or the line itself and has no task in Hebrew.
  if (line.speaker === 'user' && line.userTask !== 'say' && !(isStr(line.hintHe) && line.hintHe.trim() !== '')) {
    report.error(file, `${where}.hintHe`, 'a learner turn (speaker: user) needs a non-empty hintHe: what to say, in Hebrew meaning (docs/05 §2)');
  }
  // Ben, 2026-11-28: every learner turn's hintHe is the meaning of the line in direct speech ("תודה רבה, כרים!"), as a
  // `say` line's is (ADR 0021 §4), not an instruction ("{הודה|הודי} לכרים", "אמרו לו ש…"). Only an `open` checkpoint turn
  // asks a question in its own words. A warning (released content follows it; open branches may not yet).
  if (line.speaker === 'user' && line.open !== true && isStr(line.hintHe) && !(line.userTask === 'say' && SAY_LINE_PREFIX_RE.test(line.hintHe)) && HINT_INSTRUCTION_RE.test(line.hintHe)) {
    report.warn(file, `${where}.hintHe`, `a learner turn's hintHe is the line's meaning in direct speech ("תודה רבה, כרים!"), not an instruction ("${line.hintHe}"): write what the learner says, with {m|f} where the Hebrew differs (docs/05 §2)`);
  }
  // I44: `open` (an unscripted turn) only on a checkpoint's learner `speak` line; validateCheckpoint checks the rest.
  if (line.open !== undefined && (line.open !== true || !/^checkpoint\./.test(where))) {
    report.error(file, `${where}.open`, 'open is "true" or absent, and only on a learner turn of a unit checkpoint (an unscripted turn, I44)');
  }
  if (line.userTask === 'say') validateSayLine(ctx, file, line, where);
  else if (line.userTask === 'tile_build' && line.alsoAccept !== undefined) validateTileLineAlternatives(report, file, line, where);
  else if ((line.userTask ?? 'speak') === 'speak' && line.alsoAccept !== undefined) {
    // A speak line's other answers to its hint (u10.l9: شكرا for يسلمو), accepted by the recognizer like `text`.
    if (!Array.isArray(line.alsoAccept)) report.error(file, `${where}.alsoAccept`, 'alsoAccept must be an array of ArText');
    else line.alsoAccept.forEach((t, i) => {
      if (!isObj(t) || !isStr(t.ar)) report.error(file, `${where}.alsoAccept[${i}]`, 'alsoAccept entries must be ArText');
    });
  }
  else if (line.alsoAccept !== undefined) report.error(file, `${where}.alsoAccept`, 'alsoAccept is only for a userTask "say", "speak" or "tile_build" line (ADR 0021 §1)');
  if (line.userTask === 'tile_build' && line.distractors !== undefined && !Array.isArray(line.distractors)) {
    report.error(file, `${where}.distractors`, 'distractors must be an array');
  } else if (line.userTask === 'tile_build') {
    const alternatives = Array.isArray(line.alsoAccept) ? line.alsoAccept.filter(isObj) : [];
    checkTileDistractors(report, file, where, normalizeArabic, [line.text, ...alternatives].flatMap(arTextWords), line.distractors);
  }
}

/** The Arabic of an ArText for a learner of gender `g`: its byGender form, else the base text. */
function arForGender(text, g) {
  if (!isObj(text)) return undefined;
  const form = isObj(text.byGender) && isObj(text.byGender[g]) && typeof text.byGender[g].ar === 'string' ? text.byGender[g].ar : text.ar;
  return typeof form === 'string' ? form : undefined;
}

/** An option as the learner sees it: a string as written, an ArText as its Arabic for that gender; NFC, spaces folded. */
const shownOption = (option, g) => {
  const s = typeof option === 'string' ? option : arForGender(option, g);
  return typeof s === 'string' ? s.normalize('NFC').trim().replace(/\s+/g, ' ') : undefined;
};

/**
 * No two options of one choice read the same, for either learner gender (learner reports 2026-12-20: 21 reading drills
 * in r05-r06 had the answer written twice; the learner saw it twice, and the copy that was not `answer` graded wrong).
 * Compared as shown, after NFC (marks in another order are the same text) and trimming.
 */
function checkDistinctOptions(report, file, options, where) {
  if (!Array.isArray(options)) return;
  const reported = new Set();
  for (const g of ['m', 'f']) {
    const first = new Map();
    options.forEach((o, i) => {
      const s = shownOption(o, g);
      if (s === undefined || s === '') return;
      const j = first.get(s);
      if (j === undefined) return void first.set(s, i);
      if (reported.has(`${j},${i}`)) return;
      reported.add(`${j},${i}`);
      report.error(file, `${where}.options[${i}]`, `options[${j}] and options[${i}] read the same ("${s}"): the learner sees one choice twice, and the copy that is not the answer grades wrong. Make every option a different reading`);
    });
  }
}

/**
 * A dialogue `select` line: the right option is what the transcript then shows and the clip says (`text`), so
 * `options[answer]` must be the line's text after normalisation, for both learner genders (tools-content idea 1).
 */
function checkSelectAnswerIsLine(report, file, line, where) {
  const right = line.options[line.answer];
  if (!isObj(right) || !isObj(line.text)) return;
  const differs = ['m', 'f'].find((g) => {
    const a = arForGender(right, g), t = arForGender(line.text, g);
    return a !== undefined && t !== undefined && normalizeArabic(a) !== normalizeArabic(t);
  });
  if (differs) {
    report.error(file, `${where}.options[${line.answer}]`, `the right option "${arForGender(right, differs)}" is not the line's text "${arForGender(line.text, differs)}" (${differs} learner): the transcript and the clip show text, so make them the same`);
  }
}

/**
 * A dialogue `tile_build` line's `alsoAccept`: other orders of the line's own tiles (the bank holds only `text`'s words and
 * the distractors), so each entry must use exactly `text`'s words.
 */
function validateTileLineAlternatives(report, file, line, where) {
  if (!Array.isArray(line.alsoAccept)) return report.error(file, `${where}.alsoAccept`, 'alsoAccept must be an array of ArText');
  const key = (t) => arTextWords(t).map(normalizeArabic).sort().join(' ');
  const own = isObj(line.text) ? key(line.text) : '';
  line.alsoAccept.forEach((t, i) => {
    if (!isObj(t) || !isStr(t.ar)) return report.error(file, `${where}.alsoAccept[${i}]`, 'alsoAccept entries must be ArText');
    if (key(t) !== own) report.error(file, `${where}.alsoAccept[${i}]`, `a tile_build line's alsoAccept must reorder the line's own words (the bank has no others): "${t.ar}"`);
  });
}

/**
 * ADR 0021 §4, the parts of a `say` line that do not depend on its lesson: a learner line, a non-empty `hintHe` that is the
 * meaning in direct speech (the learner says exactly that), ArText `alsoAccept`, and `{m|f}` markup when `text` has byGender.
 */
const SAY_LINE_PREFIX_RE = /^\s*(?:אמרו|שאלו|ענו|תגידו)(?![א-ת])/;
/** An instruction at the start of a learner turn's hintHe: a plural imperative, or a {m|f} imperative pair ("{שאל|שאלי}"). */
const HINT_INSTRUCTION_RE = new RegExp(
  '^\\s*(?:(?:אמרו|שאלו|ענו|תגידו|ספרו|הודו|בקשו|הציעו|הסכימו|היפרדו|ברכו|הביעו|הגיבו|סרבו|הזמינו|הציגו|תארו|קבלו|הסבירו|הרגיעו|התנצלו|עודדו|אחלו|חזרו)' +
  '|\\{\\s*(?:אמור|שאל|ענה|ספר|הודה|בקש|הצע|הסכם|היפרד|ברך|הגב|סרב|הזמן|הצג|תאר|קבל|הסבר|הרגע|התנצל|אחל|חזור|תן))(?![א-ת])',
);
function validateSayLine(ctx, file, line, where) {
  const { report } = ctx;
  if (line.speaker !== 'user') report.error(file, `${where}.userTask`, 'userTask "say" is only for a learner line (speaker: user)');
  if (!isStr(line.hintHe) || line.hintHe.trim() === '') {
    report.error(file, `${where}.hintHe`, 'a "say" line needs a non-empty hintHe: the Hebrew meaning of the line in direct speech (ADR 0021 §4)');
  } else if (SAY_LINE_PREFIX_RE.test(line.hintHe)) {
    report.error(file, `${where}.hintHe`, `a "say" line hintHe must not start with "אמרו" / "שאלו" / "ענו" / "תגידו": it is the meaning in direct speech ("מאיפה אתה?"), not an instruction ("${line.hintHe}")`);
  }
  if (line.alsoAccept !== undefined) {
    if (!Array.isArray(line.alsoAccept)) report.error(file, `${where}.alsoAccept`, 'alsoAccept must be an array of ArText');
    else line.alsoAccept.forEach((t, i) => {
      if (!isObj(t) || !isStr(t.ar)) report.error(file, `${where}.alsoAccept[${i}]`, 'alsoAccept entries must be ArText');
    });
  }
  if (isObj(line.text) && isObj(line.text.byGender) && isStr(line.hintHe) && !GENDER_MARKUP_RE.test(line.hintHe)) {
    report.warn(file, `${where}.hintHe`, 'the line has byGender but hintHe has no {m|f} markup: the Hebrew must ask for the form the learner will be scored on');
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
/**
 * ADR 0028 §2 as amended (Ben, 2026-11-29): from Section 5 a listening prompt is a sentence of at least this many words,
 * also in the lesson that introduces its word (a word alone is heard on its intro card). A warning.
 */
const LISTEN_SENTENCE_MIN_WORDS = 4;
/** The rule is for the units written after it: u33 and u34 (Section 5, released before 2026-11-29) keep their prompts. */
const LISTEN_SENTENCE_FROM_UNIT = 35;
function warnShortListenPrompt(ctx, file, ex, where) {
  if (!isLongInputSection(ctx) || !(ctx.unitNumber >= LISTEN_SENTENCE_FROM_UNIT)) return;
  const p = ex.kind === 'listen_select' ? ex.prompt : ex.audio;
  const ar = typeof p === 'string' ? ctx.lexicon.get(p)?.item?.text?.ar : (p?.ar ?? p?.byGender?.m?.ar);
  if (!isStr(ar)) return;
  const words = ar.split(' / ')[0].replace(/[؟?!.,،:;"'…]/g, ' ').trim().split(/\s+/).filter(Boolean).length;
  if (typeof p !== 'string' && words >= LISTEN_SENTENCE_MIN_WORDS) return;
  ctx.report.warn(file, ex.kind === 'listen_select' ? `${where}.prompt` : `${where}.audio`,
    `${ex.kind} plays ${typeof p === 'string' ? `the item ${p}` : `${words} word(s)`}: from Section ${LONG_INPUT_FROM_SECTION} a listening prompt is a sentence of at least ${LISTEN_SENTENCE_MIN_WORDS} words, also in the lesson that introduces the word (ADR 0028 §2, Ben 2026-11-29)`);
}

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
// ADR 0032: from Section 5 a story may be long input: up to 40 lines, one to four characters (or a narrator alone), heard
// without its text (`listen: true`), with one check for every 10 lines at least.
const LONG_INPUT_FROM_SECTION = 5;
const LONG_STORY_LINES = [8, 40];
const LONG_STORY_SPEAKERS = [0, 4];
const LONG_STORY_CHECKS = [2, 8];
const LONG_STORY_LINES_PER_CHECK = 10;
const LONG_STORY_QUESTIONS = [1, 3];
const isLongInputSection = (ctx) => typeof ctx.unitSection === 'number' && ctx.unitSection >= LONG_INPUT_FROM_SECTION;

function validateStory(ctx, file, ex, where) {
  const { report } = ctx;
  for (const key of ['titleHe', 'sceneHe']) {
    if (!isStr(ex[key])) report.error(file, `${where}.${key}`, `story needs a non-empty ${key}`);
  }
  if (!Array.isArray(ex.lines)) return report.error(file, where, 'story needs lines');
  const n = ex.lines.length;
  const long = isLongInputSection(ctx);
  const lineRange = long ? LONG_STORY_LINES : STORY_LINES;
  if (!inRange(n, lineRange)) report.error(file, where, `story has ${n} lines (must be ${lineRange[0]}-${lineRange[1]})`);
  if (ex.listen !== undefined) {
    if (ex.listen !== true) report.error(file, `${where}.listen`, 'listen is true or absent');
    else if (!long) report.error(file, `${where}.listen`, `a story heard without its text (listen: true) is for Section ${LONG_INPUT_FROM_SECTION} on (ADR 0032)`);
  }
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
  // A monologue (one character, or the narrator alone) is narration all the way; a scene of several keeps narration short.
  if (narrators > STORY_MAX_NARRATOR && !(long && speakers.length <= 1)) report.error(file, where, `story has ${narrators} narrator lines (max ${STORY_MAX_NARRATOR})`);
  if (long) {
    if (!inRange(speakers.length, LONG_STORY_SPEAKERS)) report.error(file, where, `story has ${speakers.length} speakers besides narrator (at most ${LONG_STORY_SPEAKERS[1]}: ${speakers.join(', ')})`);
  } else if (speakers.length !== 2) report.error(file, where, `story must have exactly 2 speakers besides narrator (has ${speakers.length}: ${speakers.join(', ') || 'none'})`);

  const checkRange = long ? [Math.max(LONG_STORY_CHECKS[0], Math.ceil(n / LONG_STORY_LINES_PER_CHECK)), LONG_STORY_CHECKS[1]] : STORY_CHECKS;
  if (!inRange(checks.length, checkRange)) report.error(file, where, `story has ${checks.length} checks (must be ${checkRange[0]}-${checkRange[1]})`);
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
      else checkTileDistractors(report, file, cw, normalizeArabic, arTextWords(line.text), c.distractors);
    } else report.error(file, `${cw}.kind`, `Unknown story check kind "${c.kind}"`);
  }
}

/** Words (tiles) of an ArText's Arabic: the base text and every gender variant. */
function arTextWords(text) {
  if (!isObj(text)) return [];
  const ars = [text.ar, ...['m', 'f'].map((g) => (isObj(text.byGender) && isObj(text.byGender[g]) ? text.byGender[g].ar : undefined))];
  return ars.filter((s) => typeof s === 'string').flatMap(arabicTiles);
}

/**
 * A tile distractor that normalises (the way core's tile matcher folds the learner's tiles) to a word of the answer
 * is accepted as that word: the learner can build the answer with it, so the exercise has two right tiles
 * and the "distractor" teaches nothing. docs/05 §3 (T-new-1).
 */
function checkTileDistractors(report, file, where, normalize, answerWords, distractors, key = 'distractors') {
  if (!Array.isArray(distractors)) return;
  const answerKeys = new Map(answerWords.map((w) => [normalize(w), w]));
  distractors.forEach((d, i) => {
    if (typeof d !== 'string') return;
    const hit = answerKeys.get(normalize(d));
    if (normalize(d) !== '' && hit !== undefined) {
      report.error(file, `${where}.${key}[${i}]`, `tile distractor "${d}" equals the answer word "${hit}" after normalisation (it would be accepted as that tile); pick a different distractor`);
    }
  });
}

/**
 * Typing exercises accept Hebrew letters too (ADR 0003); the transliteration to compare against comes from
 * `answersTranslit`, else the `heTranslit` of lexicon items whose Arabic equals an answer, else (listen_type) the
 * `heTranslit` of the audio text. Without any of these the app can only grade the transliteration wrong. This
 * ports core's `translitAnswerable` (packages/core/src/engine/answers.ts): the learner may be either gender (T-new-2).
 */
function lexiconFormIndex(ctx) {
  if (ctx.formIndex) return ctx.formIndex;
  const index = new Map(); // normalized Arabic form -> true when some form has a heTranslit
  for (const { item } of ctx.lexicon.values()) {
    const text = item && item.text;
    if (!isObj(text)) continue;
    for (const form of [text, ...['m', 'f'].map((g) => (isObj(text.byGender) ? { ...text, ...text.byGender[g] } : null))]) {
      if (form && typeof form.ar === 'string' && isStr(form.heTranslit)) index.set(normalizeArabic(form.ar), true);
    }
  }
  ctx.formIndex = index;
  return index;
}

function checkTranslitAnswerable(ctx, file, ex, where) {
  if (Array.isArray(ex.answersTranslit) && ex.answersTranslit.some(isStr)) return;
  const forms = lexiconFormIndex(ctx);
  const failing = ['m', 'f'].filter((g) => {
    const answers = ex.kind === 'type_ar' && isObj(ex.answersByGender) && Array.isArray(ex.answersByGender[g]) ? ex.answersByGender[g] : ex.answers;
    if ((Array.isArray(answers) ? answers : []).some((a) => typeof a === 'string' && forms.has(normalizeArabic(a)))) return false;
    if (ex.kind !== 'listen_type') return true;
    const audio = typeof ex.audio === 'string' ? ctx.lexicon.get(ex.audio)?.item?.text : ex.audio;
    if (!isObj(audio)) return true;
    const resolved = isObj(audio.byGender) && isObj(audio.byGender[g]) ? { ...audio, ...audio.byGender[g] } : audio;
    return !isStr(resolved.heTranslit);
  });
  if (failing.length > 0) {
    ctx.report.error(
      file,
      where,
      `${ex.kind} cannot be answered in transliteration mode${failing.length < 2 ? ` (${failing[0]} learner)` : ''}: no answersTranslit, and no answer equals a lexicon item's Arabic${ex.kind === 'listen_type' ? ' nor has the audio a heTranslit' : ''}; add answersTranslit (Hebrew letters, one per accepted answer)`,
    );
  }
}

/**
 * TCP-07: the app (FillGap.tsx) splits the gender-resolved `sentence.ar` on whitespace and puts the gap at word
 * `gapIndex`, so that index must exist in every form, and the word there is the right option (or a written `___`).
 * A sentence whose Arabic and transliteration word counts differ loses its transliteration row (gapTranslit.ts): warning.
 */
function checkFillGap(ctx, file, ex, where) {
  const { report } = ctx;
  if (!isObj(ex.sentence) || !Number.isInteger(ex.gapIndex) || !Array.isArray(ex.options)) return;
  const right = Number.isInteger(ex.answer) ? ex.options[ex.answer] : undefined;
  const forms = [['', ex.sentence]];
  for (const g of ['m', 'f']) if (isObj(ex.sentence.byGender) && isObj(ex.sentence.byGender[g])) forms.push([` (${g} learner)`, { ...ex.sentence, ...ex.sentence.byGender[g] }]);
  for (const [label, form] of forms) {
    if (typeof form.ar !== 'string') continue;
    const ws = arabicTiles(form.ar);
    if (ex.gapIndex >= ws.length) {
      report.error(file, `${where}.gapIndex`, `gapIndex ${ex.gapIndex} is past the last word of "${form.ar}"${label} (${ws.length} words): the sentence would show no gap`);
      continue;
    }
    const gap = ws[ex.gapIndex];
    if (typeof right === 'string' && !/^_+\P{L}*$/u.test(gap) && normalizeArabic(gap) !== normalizeArabic(right)) {
      report.error(file, `${where}.gapIndex`, `word ${ex.gapIndex} of "${form.ar}"${label} is "${gap}", not the right option "${right}" (write the answer word, or ___, at the gap)`);
    }
    if (isStr(form.heTranslit) && arabicTiles(form.heTranslit).length !== ws.length) {
      report.warn(file, `${where}.sentence`, `"${form.ar}"${label} has ${ws.length} Arabic words but ${arabicTiles(form.heTranslit).length} in heTranslit: the gap's transliteration row is hidden`);
    }
  }
}

const TIP_SUFFIX_RE = /\{ar:\u0640([^}]+)\}/g; // a suffix named in teaching text: {ar:ـها}
const ARABIC_MARKS_RE = /[\u064B-\u0652\u0670\u0640]/g;

/**
 * Warnings (Ben, 2026-11-05): a tip_card that explains a form (its title or body names a suffix as `{ar:ـX}` or says
 * סיומת) shows every form with its meaning: at least 2 examples, each with a `meaningHe`, and every suffix its title
 * names borne by a word of some example. Section 0 (sounds, letters) is exempt: its cards name letters, not suffixes.
 */
function checkFormTipCard(report, file, ex, where) {
  if (!isStr(ex.titleHe) || !isStr(ex.bodyHe)) return;
  const named = (text) => [...new Set([...text.matchAll(TIP_SUFFIX_RE)].map((m) => m[1].replace(ARABIC_MARKS_RE, '')))];
  const titleSuffixes = named(ex.titleHe);
  if (titleSuffixes.length === 0 && named(ex.bodyHe).length === 0 && !/סיומ/.test(ex.titleHe + ex.bodyHe)) return;
  const examples = Array.isArray(ex.examples) ? ex.examples.filter(isObj) : [];
  if (examples.length < 2) {
    report.warn(file, where, `tip_card explains a form but shows ${examples.length} example(s): show every form it names (at least 2), each with meaningHe`);
    return;
  }
  const missingMeaning = examples.filter((e) => !isStr(e.meaningHe)).length;
  if (missingMeaning > 0) report.warn(file, where, `tip_card explains a form: ${missingMeaning} of its examples have no meaningHe (the Hebrew meaning shown under each form)`);
  const words = examples
    .flatMap((e) => [e.ar, ...['m', 'f'].map((g) => (isObj(e.byGender) && isObj(e.byGender[g]) ? e.byGender[g].ar : undefined))])
    .filter(isStr)
    .flatMap((s) => s.replace(ARABIC_MARKS_RE, '').split(/[\s\u060C\u061F,.?!/:]+/))
    .filter(Boolean);
  const unshown = titleSuffixes.filter((suf) => !words.some((w) => w.length > suf.length && w.endsWith(suf)));
  if (unshown.length > 0) report.warn(file, where, `tip_card title names ${unshown.map((x) => `-${x}`).join(', ')} but no example shows a word with it`);
}

/** ADR 0018 §4: `remedyFor` (tip_card / grammar_tip only): the items and mistake types the card explains. */
const REMEDY_MISTAKES = ['gender', 'msa', 'order'];
function validateRemedyFor(ctx, file, ex, where) {
  const { report } = ctx;
  const at = `${where}.remedyFor`;
  if (ex.kind !== 'tip_card' && ex.kind !== 'grammar_tip') return report.error(file, at, `remedyFor is only allowed on tip_card and grammar_tip (not ${ex.kind})`);
  const r = ex.remedyFor;
  if (!isObj(r)) return report.error(file, at, 'remedyFor must be an object with items and/or mistakes');
  for (const key of Object.keys(r)) {
    if (key !== 'items' && key !== 'mistakes') report.error(file, `${at}.${key}`, `remedyFor has unknown key "${key}" (only items and mistakes)`);
  }
  for (const key of ['items', 'mistakes']) {
    if (r[key] === undefined) continue;
    if (!Array.isArray(r[key])) { report.error(file, `${at}.${key}`, `remedyFor.${key} must be an array`); continue; }
    const seen = new Set();
    for (const v of r[key]) {
      if (seen.has(v)) report.error(file, `${at}.${key}`, `remedyFor.${key} lists "${v}" twice`);
      seen.add(v);
      if (key === 'items' && !(isStr(v) && ctx.lexicon.has(v))) report.error(file, `${at}.items`, `remedyFor references unknown item: ${v}`);
      if (key === 'mistakes' && !REMEDY_MISTAKES.includes(v)) report.error(file, `${at}.mistakes`, `remedyFor mistake "${v}" must be one of ${REMEDY_MISTAKES.join(', ')}`);
    }
  }
  const has = (k) => Array.isArray(r[k]) && r[k].length > 0;
  if (!has('items') && !has('mistakes')) report.error(file, at, 'remedyFor needs a non-empty items and/or mistakes list');
}

/**
 * ADR 0031 §4: `audio: none` marks an Arabic text that ships without a clip, and only the answer of a new combination may:
 * a `tile_build` answer or a `say_he_to_ar` target (`allowed` = that text). Anywhere else a text needs its clip, so the
 * mark is an error (the audio gate would otherwise pass a silent line).
 */
function checkNoAudio(report, file, node, where, allowed) {
  if (Array.isArray(node)) return node.forEach((x, i) => checkNoAudio(report, file, x, `${where}[${i}]`, allowed));
  if (!isObj(node)) return;
  if (isStr(node.ar) && 'audio' in node) {
    if (node.audio !== 'none') report.error(file, `${where}.audio`, `audio on an Arabic text can only be "none" (ADR 0031 §4), got ${JSON.stringify(node.audio)}`);
    else if (node !== allowed) report.error(file, `${where}.audio`, 'audio: none is only for a tile_build answer or a say_he_to_ar target (ADR 0031 §4): every other Arabic text needs its clip');
  }
  for (const [k, v] of Object.entries(node)) if (isObj(v) || Array.isArray(v)) checkNoAudio(report, file, v, where ? `${where}.${k}` : k, allowed);
}

function validateExercise(ctx, file, ex, where) {
  const { report } = ctx;
  if (!isObj(ex)) return report.error(file, where, 'Exercise is not an object');
  if (!EXERCISE_KINDS.includes(ex.kind)) return report.error(file, where, `Unknown exercise kind "${ex.kind}"`);
  checkNoAudio(report, file, ex, where, ex.kind === 'tile_build' ? ex.answer : ex.kind === 'say_he_to_ar' ? ex.target : undefined);
  if (ctx.enabledKinds && !ctx.enabledKinds.has(ex.kind)) report.error(file, where, `Exercise kind "${ex.kind}" is not enabled in course.yaml enabledExerciseKinds`);
  const needAnswerIdx = (opts) => {
    if (!Array.isArray(opts) || opts.length < 2) return report.error(file, where, `${ex.kind} needs options (at least 2)`);
    if (!Number.isInteger(ex.answer) || ex.answer < 0 || ex.answer >= opts.length) {
      report.error(file, `${where}.answer`, `answer must be an index in 0..${opts.length - 1} (got ${JSON.stringify(ex.answer)})`);
    }
  };
  if (ex.remedyFor !== undefined) validateRemedyFor(ctx, file, ex, where);
  switch (ex.kind) {
    case 'listen_select': case 'read_select': case 'translate_select': case 'what_would_you_say':
      needAnswerIdx(ex.options);
      checkDistinctOptions(report, file, ex.options, where);
      if (ex.kind === 'read_select' || ex.kind === 'listen_select') warnFragmentOptions(ctx, file, ex, where);
      if (ex.kind === 'listen_select') warnShortListenPrompt(ctx, file, ex, where);
      break;
    case 'fill_gap':
      needAnswerIdx(ex.options);
      checkDistinctOptions(report, file, ex.options, where);
      // docs/05 §2: meaningHe shows what the full sentence means, so that only one option fits.
      if (!isStr(ex.meaningHe) || ex.meaningHe.trim() === '') {
        report.error(file, `${where}.meaningHe`, 'fill_gap needs a non-empty meaningHe (Hebrew meaning of the full sentence) so only one option fits');
      }
      checkFillGap(ctx, file, ex, where);
      break;
    case 'type_ar': {
      // `answers` is required even with `answersByGender` (Zod `answers.min(1)`, docs/05 §2): it is what a learner
      // whose gender has no list of its own is matched against.
      if (!Array.isArray(ex.answers) || ex.answers.length === 0) report.error(file, where, 'type_ar needs non-empty answers (answersByGender only adds gender forms)');
      if (isStr(ex.promptHe) && TYPE_PREFIX_RE.test(ex.promptHe)) {
        report.error(file, `${where}.promptHe`, `type_ar promptHe must not start with "{כתוב|כתבי}": the player shows "{כתוב|כתבי} בערבית" above it ("${ex.promptHe}")`);
      }
      if (ex.answersByGender !== undefined) {
        if (!isObj(ex.answersByGender)) report.error(file, where, 'answersByGender must be an object');
        else for (const [g, l] of Object.entries(ex.answersByGender)) {
          if (!['m', 'f'].includes(g)) report.error(file, `${where}.answersByGender.${g}`, `Invalid gender key "${g}"`);
          if (!Array.isArray(l) || l.length === 0) report.error(file, `${where}.answersByGender.${g}`, 'must be a non-empty array of strings');
        }
      }
      checkTranslitAnswerable(ctx, file, ex, where);
      break;
    }
    case 'type_translit': case 'listen_type':
      if (ex.kind === 'listen_type') warnShortListenPrompt(ctx, file, ex, where);
      if (!Array.isArray(ex.answers) || ex.answers.length === 0) report.error(file, where, `${ex.kind} needs non-empty answers`);
      else if (ex.kind === 'listen_type') checkTranslitAnswerable(ctx, file, ex, where);
      // The meaning is shown after the check (Ben's report 2026-10-28, u12.l9); an item id's audio has the item's own.
      if (ex.kind === 'listen_type' && isObj(ex.audio) && !(isStr(ex.meaningHe) && ex.meaningHe.trim() !== '')) {
        report.error(file, `${where}.meaningHe`, 'a listen_type whose audio is a text needs a non-empty meaningHe (its Hebrew meaning, shown after the check)');
      }
      break;
    case 'tile_build':
      checkTileDistractors(report, file, where, normalizeArabic, [ex.answer, ...(Array.isArray(ex.alsoAccept) ? ex.alsoAccept : [])].flatMap(arTextWords), ex.distractors);
      break;
    case 'tile_build_he':
      checkTileDistractors(report, file, where, stripHebrewForTiles, typeof ex.answerHe === 'string' ? arabicTiles(ex.answerHe) : [], ex.distractorsHe, 'distractorsHe');
      break;
    case 'match_pairs':
      if (!Array.isArray(ex.pairs) || ex.pairs.length < 4 || ex.pairs.length > 5) {
        report.warn(file, where, `match_pairs should have 4-5 pairs (has ${Array.isArray(ex.pairs) ? ex.pairs.length : 0})`);
      }
      break;
    case 'tip_card':
      if (!isStr(ex.titleHe) || !isStr(ex.bodyHe)) report.error(file, where, 'tip_card needs titleHe and bodyHe');
      if (Array.isArray(ex.examples)) {
        ex.examples.forEach((e, i) => {
          if (isObj(e) && 'meaningHe' in e && !(isStr(e.meaningHe) && e.meaningHe.trim() !== '')) {
            report.error(file, `${where}.examples[${i}].meaningHe`, 'tip_card example meaningHe must be a non-empty string (the Hebrew meaning shown under the example)');
          }
        });
      }
      break;
    case 'story':
      validateStory(ctx, file, ex, where);
      break;
    case 'speak':
      // The learner repeats the Arabic on the screen, so the prompt says the instruction and then what that sentence means
      // ("אמרו בקול: יש לי חום"), never a task in reported speech ("אמרו שיש לכם חום") that reads as if another answer were wanted.
      if (ex.promptHe !== undefined && (!isStr(ex.promptHe) || !/^[^:]+: \S/.test(ex.promptHe))) {
        report.error(file, `${where}.promptHe`, 'speak promptHe must be "<instruction>: <the Hebrew meaning of the shown sentence>" (e.g. "אמרו בקול: יש לי חום")');
      }
      break;
    case 'speak_respond':
      if (isStr(ex.promptHe) && BARE_ANSWER_INSTRUCTION_RE.test(lastSentenceOf(ex.promptHe))) {
        report.error(file, `${where}.promptHe`, `speak_respond promptHe ends with a bare instruction ("${lastSentenceOf(ex.promptHe)}"): say what to answer ("…{ענה|עני} לה: הרמה שלי טובה"), or "{ענה|עני} בתשובה הקבועה" for a formula`);
      }
      break;
    case 'say_he_to_ar':
      validateSayHeToAr(ctx, file, ex, where);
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

/** The player shows "{כתוב|כתבי} בערבית" above a `type_ar` prompt, so a prompt that opens with it reads it twice (Ben, 2026-12-13). */
const TYPE_PREFIX_RE = /^\s*(?:\{כתוב\|כתבי\}|כתבו)(?![א-ת])/;

/**
 * A `speak_respond` prompt says what to answer (Ben's report on u08.l10, 2026-12-14: "the learner has no way to know what the
 * app expects him to answer"): the situation, then the instruction and the answer's meaning ("…{ענה|עני} לה: הרמה שלי
 * טובה"), or the fixed reply of a formula ("{ענה|עני} לו בתשובה הקבועה"). A last sentence that is only an instruction, with
 * at most its addressee and a manner ("{ענה|עני}.", "{ענה|עני} לה בקול.", "{עודד|עודדי} אותו בקול."), leaves the answer open.
 */
const BARE_ANSWER_INSTRUCTION_RE =
  /^(?:\{[^{}|:]+\|[^{}]+\}|ענו|אמרו|הגיבו|ספרו|עודדו)(?:\s+(?:לו|לה|להם|לי|אותו|אותה|אותם))?(?:[\s,]+(?:בקול|בקצרה|בנימוס|בחום|בהתלהבות))*\s*[.!]?\s*$/;
function lastSentenceOf(s) {
  const parts = s.trim().split(/(?<=[.!?])\s+/);
  return parts[parts.length - 1] ?? '';
}

/** ADR 0017 §5, the parts of `say_he_to_ar` that do not depend on its lesson. */
const SAY_PREFIX_RE = /^\s*(?:אמרו|שאלו)(?![א-ת])/;
const GENDER_MARKUP_RE = /\{[^{}:|]+\|[^{}]+\}/;
function validateSayHeToAr(ctx, file, ex, where) {
  const { report } = ctx;
  if (!isStr(ex.promptHe) || ex.promptHe.trim() === '') report.error(file, `${where}.promptHe`, 'say_he_to_ar needs a non-empty promptHe (the Hebrew meaning to say)');
  else if (SAY_PREFIX_RE.test(ex.promptHe)) {
    report.error(file, `${where}.promptHe`, `say_he_to_ar promptHe must not start with "אמרו" / "שאלו": the player supplies the instruction ("${ex.promptHe}")`);
  }
  if (!isObj(ex.target) || !isStr(ex.target.ar)) report.error(file, `${where}.target`, 'say_he_to_ar needs a target (ArText)');
  if (ex.alsoAccept !== undefined) {
    if (!Array.isArray(ex.alsoAccept)) report.error(file, `${where}.alsoAccept`, 'alsoAccept must be an array of ArText');
    else ex.alsoAccept.forEach((t, i) => {
      if (!isObj(t) || !isStr(t.ar)) report.error(file, `${where}.alsoAccept[${i}]`, 'alsoAccept entries must be ArText');
    });
  }
  if (isObj(ex.target) && isObj(ex.target.byGender) && isStr(ex.promptHe) && !GENDER_MARKUP_RE.test(ex.promptHe)) {
    report.warn(file, `${where}.promptHe`, 'the target has byGender but promptHe has no {m|f} markup: the Hebrew must ask for the form the learner will be scored on');
  }
}

/** The Arabic strings of a `say_he_to_ar`: target and every alsoAccept, base and gender forms. */
function sayHeToArStrings(ex) {
  const texts = [ex.target, ...(Array.isArray(ex.alsoAccept) ? ex.alsoAccept : [])].filter(isObj);
  return texts.flatMap((t) => [t.ar, ...['m', 'f'].map((g) => (isObj(t.byGender) && isObj(t.byGender[g]) ? t.byGender[g].ar : undefined))]).filter(isStr);
}

/**
 * ADR 0017 §5, "nothing is recalled before it is taught": every word of the target (and every alsoAccept) is a lexicon stem
 * introduced in an earlier lesson, or by an intro_card at least SAY_HE_TO_AR_MIN_GAP exercises before this one (the
 * stem matching of the token-composition check, clitics and character names included). An error, unlike that check.
 */
function checkSayHeToArTaught(ctx, file, ex, where, index, introAt, lessonOrd) {
  checkRecallTaught(ctx, file, sayHeToArStrings(ex), where, index, introAt, lessonOrd, 'say_he_to_ar');
}

/** Stems a recall at exercise `index` may use: earlier lessons, intro_cards at least SAY_HE_TO_AR_MIN_GAP back, character names. */
function recallKnownStems(ctx, index, introAt, lessonOrd) {
  ctx.charStemSet ??= characterStems([...ctx.characters.values()]);
  const taughtHere = new Map();
  for (const [id, at] of introAt) {
    const entry = ctx.lexicon.get(id);
    if (entry && index - at >= SAY_HE_TO_AR_MIN_GAP) taughtHere.set(id, entry);
  }
  return new Set([...lexiconStemsAt(ctx.lessonLexicon ?? ctx.lexicon, lessonOrd - 1), ...lexiconStemsAt(taughtHere, null), ...ctx.charStemSet]);
}

/** The shared rule of ADR 0017 §5 and ADR 0021 §4: every word of every string is taught before it is recalled. */
function checkRecallTaught(ctx, file, strings, where, index, introAt, lessonOrd, label) {
  if (lessonOrd === null) return; // an unordered lesson id is reported elsewhere
  const known = recallKnownStems(ctx, index, introAt, lessonOrd);
  for (const ar of strings) {
    if (isComposedOfKnown(ar, known)) continue;
    const unknown = tokenizeArabic(ar).filter((t) => !tokenKnown(t, known));
    ctx.report.error(
      file,
      where,
      `${label} recalls "${ar}" before it is taught (${unknown.join(' ') || 'not composed of known stems'}): every word must be introduced in an earlier lesson, or by an intro_card at least ${SAY_HE_TO_AR_MIN_GAP} exercises earlier in this lesson`,
    );
  }
}

/** The Arabic strings of a dialogue `say` line: text and every alsoAccept, base and gender forms. */
function sayLineStrings(line) {
  return sayHeToArStrings({ target: line.text, alsoAccept: line.alsoAccept });
}

/**
 * ADR 0021 §4 coverage: a learner `speak` line every form of which is made of items of EARLIER lessons (not this one), the
 * candidates ADR 0021 §5 converts to `say`.
 */
function speakLineRecallable(ctx, line, lessonOrd) {
  if (lessonOrd === null || !isObj(line) || line.speaker !== 'user' || line.userTask !== 'speak' || !isObj(line.text)) return false;
  ctx.charStemSet ??= characterStems([...ctx.characters.values()]);
  const known = new Set([...lexiconStemsAt(ctx.lessonLexicon ?? ctx.lexicon, lessonOrd - 1), ...ctx.charStemSet]);
  return sayLineStrings(line).every((ar) => isComposedOfKnown(ar, known));
}

const STORY_QUESTION_KINDS = ['translate_select', 'read_select', 'listen_select'];

/** ADR 0014 §2: [tip_card], story, translate_select | read_select | listen_select, speak_respond. */
function validateStoryLessonShape(ctx, file, exercises) {
  const kinds = exercises.map((e) => (isObj(e) ? e.kind : '?'));
  const body = kinds[0] === 'tip_card' ? kinds.slice(1) : kinds;
  // ADR 0032: from Section 5 a story lesson may ask up to three questions about the story as a whole.
  const maxQuestions = isLongInputSection(ctx) ? LONG_STORY_QUESTIONS[1] : 1;
  const questions = body.slice(1, -1);
  const ok = body.length >= 3 && body[0] === 'story' && questions.length >= 1 && questions.length <= maxQuestions && questions.every((k) => STORY_QUESTION_KINDS.includes(k)) && body[body.length - 1] === 'speak_respond';
  if (!ok) {
    ctx.report.error(file, 'exercises', `story lesson must hold exactly: [tip_card], story, ${maxQuestions === 1 ? 'one' : `1-${maxQuestions}`} of ${STORY_QUESTION_KINDS.join('/')}, speak_respond (has ${kinds.join(', ')})`);
  }
}

// ---------- New items that no graded exercise practises (audit CX-05, 2026-10-25) ----------
// Cards that grade nothing; an item seen only on them (or only as a wrong tile) gets an unearned first FSRS grade.
const NOT_GRADED_KINDS = new Set(['intro_card', 'grammar_tip', 'tip_card']);
// Fields that never make the learner retrieve the item: wrong tiles and the feedback note.
const NOT_PRACTICE_KEYS = new Set(['distractors', 'distractorsHe', 'explainHe']);
const ARABIC_LETTER_RE = new RegExp('[\\u0621-\\u064A]');

/** Every Arabic-bearing string under `node`, except under NOT_PRACTICE_KEYS. */
function practiceStrings(node, out = []) {
  if (typeof node === 'string') { if (ARABIC_LETTER_RE.test(node)) out.push(node); }
  else if (Array.isArray(node)) node.forEach((v) => practiceStrings(v, out));
  else if (isObj(node)) for (const [k, v] of Object.entries(node)) if (!NOT_PRACTICE_KEYS.has(k)) practiceStrings(v, out);
  return out;
}

/**
 * ADR 0019 §1: about a third of a unit's say_he_to_ar recall sentences of earlier units (CC-X02). A unit after the first
 * whose say_he_to_ar targets are all new to it (no target text, either gender, appears anywhere in an earlier unit's
 * lessons or checkpoint) gets a warning. `units` is in course order: { file, texts: Set, targets: string[] }.
 */
function warnNoEarlierRecall(ctx, units) {
  const earlier = new Set();
  units.forEach(({ file, texts, targets }, i) => {
    if (i > 0 && targets.length > 0 && !targets.some((t) => earlier.has(t))) {
      ctx.report.warn(file, '', `no say_he_to_ar of this unit recalls a sentence of an earlier unit (ADR 0019 §1: about a third should, verbatim)`);
    }
    texts.forEach((t) => earlier.add(t));
  });
}

/** The normalized Arabic sentences of a unit's lessons and checkpoint, and of its say_he_to_ar targets. */
function unitRecallTexts(file, loadedLessons, unit) {
  const norm = (s) => normalizeArabic(s).trim();
  const raw = practiceStrings([loadedLessons.map((l) => l.lesson), isObj(unit) ? unit.checkpoint : null]);
  const texts = new Set(raw.map(norm));
  const targets = loadedLessons.flatMap(({ lesson }) => (Array.isArray(lesson.exercises) ? lesson.exercises : [])
    .filter((ex) => isObj(ex) && ex.kind === 'say_he_to_ar')
    .flatMap((ex) => sayHeToArStrings({ target: ex.target }).flatMap((s) => s.split(' / ')))
    .map(norm));
  return { file, unitId: isObj(unit) ? unit.id : undefined, texts, targets, words: raw.map((t) => tokenizeArabic(t)) };
}

/** CX-03: a word or chunk of tier 1-3 should come back within the RECYCLE_WINDOW units after the one that teaches it. */
const RECYCLE_WINDOW = 4;
const RECYCLE_MAX_TIER = 3;

/**
 * One warning per unit (on its unit.yaml) listing its words and chunks of tier 1-3 that appear in none of the next
 * RECYCLE_WINDOW units' lessons or checkpoints (distractors and explainHe aside), counted only once those units are all
 * written. Grammar items and frames are not checked. Warning (CX-03, full scan 2026-10-25).
 */
function warnNotRecycled(ctx, units) {
  units.forEach(({ file, unitId }, i) => {
    if (!unitId || i + RECYCLE_WINDOW >= units.length) return;
    const later = units.slice(i + 1, i + 1 + RECYCLE_WINDOW).flatMap((u) => u.words);
    const missed = [];
    for (const { item } of ctx.lexicon.values()) {
      if (!isObj(item) || !isStr(item.introducedIn) || !item.introducedIn.startsWith(`${unitId}.`)) continue;
      if (item.kind !== 'word' && item.kind !== 'chunk') continue;
      if ((item.importance ?? 3) > RECYCLE_MAX_TIER) continue;
      const forms = itemFormTokens(item);
      if (forms.length > 0 && !later.some((t) => forms.some((f) => containsForm(t, f)))) missed.push(item.id);
    }
    if (missed.length > 0) {
      ctx.report.warn(file, '', `${missed.length} word(s)/chunk(s) of tier 1-${RECYCLE_MAX_TIER} taught here appear in none of the next ${RECYCLE_WINDOW} units (CX-03: reuse them in a later dialogue or story): ${missed.join(', ')}`);
    }
  });
}

/** Token sequences of an item's forms: base text (each side of an "A / B" text) and both gender variants. */
function itemFormTokens(item) {
  const text = isObj(item) ? item.text : undefined;
  if (!isObj(text)) return [];
  const ars = [text.ar, ...['m', 'f'].map((g) => (isObj(text.byGender) && isObj(text.byGender[g]) ? text.byGender[g].ar : undefined))];
  return ars.filter(isStr).flatMap((a) => a.split(/\s\/\s/)).map((a) => tokenizeArabic(a).filter((w) => !/^_+$/.test(w))).filter((t) => t.length > 0);
}

/** `form` occurs in `tokens` as consecutive words, each allowed its clitics (الـ, بـ, وـ, a suffix: `tokenKnown`). */
function containsForm(tokens, form) {
  for (let i = 0; i + form.length <= tokens.length; i++) {
    if (form.every((w, j) => tokenKnown(tokens[i + j], new Set([w])))) return true;
  }
  return false;
}

/**
 * A word or chunk in a lesson's newItems should be retrieved at least once in its unit: the target, an option, a pair,
 * a dialogue line or the prompt (`prompt: <id>`) of a graded exercise, or a checkpoint turn. An intro card, a tip, a
 * tile distractor or an explainHe does not count. Grammar items and frames are not checked. Warning (CX-05).
 */
function warnUngradedNewItems(ctx, loadedLessons, unit) {
  const graded = [];
  for (const { lesson } of loadedLessons) {
    for (const ex of Array.isArray(lesson.exercises) ? lesson.exercises : []) {
      if (!isObj(ex) || NOT_GRADED_KINDS.has(ex.kind)) continue;
      graded.push({ refs: itemRefs(ex), tokens: practiceStrings(ex).map(tokenizeArabic) });
    }
  }
  if (isObj(unit) && isObj(unit.checkpoint)) graded.push({ refs: [], tokens: practiceStrings(unit.checkpoint.turns).map(tokenizeArabic) });
  for (const { file, lesson } of loadedLessons) {
    (Array.isArray(lesson.newItems) ? lesson.newItems : []).forEach((id, i) => {
      if (typeof id !== 'string' || id.startsWith('g.') || id.startsWith('f.')) return;
      const forms = itemFormTokens(ctx.lexicon.get(id)?.item);
      if (forms.length === 0) return;
      const used = graded.some((g) => g.refs.includes(id) || g.tokens.some((t) => forms.some((f) => containsForm(t, f))));
      if (!used) {
        ctx.report.warn(file, `newItems[${i}]`, `newItem ${id} is never used by a graded exercise of its unit (only an intro or tip card, a tile distractor or an explainHe): add one, e.g. a listen_select with prompt: ${id} (it plays the item's own clip)`);
      }
    });
  }
}

// Ben, 2026-11-27: in the lesson that teaches a word, the learner first recognizes or picks it and only then types or says
// it from memory. SELECTION_KINDS have the learner pick the Arabic or its meaning among what is on screen: the kinds whose
// evidence is `recognition` in core's KIND_TRAITS, and `tile_build` (picks word tiles); a dialogue counts by its `select`
// and `tile_build` lines. RECALL_KINDS have a text input or ask for the Arabic from memory: type_ar, type_translit,
// listen_type, and say_he_to_ar (played as type_ar when speaking is off), and a dialogue's `say` lines.
const SELECTION_KINDS = new Set(['listen_select', 'read_select', 'translate_select', 'what_would_you_say', 'fill_gap', 'match_pairs', 'tile_build_he', 'tile_build']);
const RECALL_KINDS = new Set(['type_ar', 'type_translit', 'listen_type', 'say_he_to_ar']);

/** The part of `ex` where the learner picks (`select`) or recalls (`recall`), or undefined. */
function exercisePart(ex, part) {
  if (ex.kind === 'dialogue') {
    const tasks = part === 'select' ? ['select', 'tile_build'] : ['say'];
    const lines = Array.isArray(ex.lines) ? ex.lines.filter((l) => isObj(l) && tasks.includes(l.userTask)) : [];
    return lines.length ? lines : undefined;
  }
  return (part === 'select' ? SELECTION_KINDS : RECALL_KINDS).has(ex.kind) ? ex : undefined;
}

/** The newItems (words and chunks) that `node` (an exercise or some of its lines) has: by id, or a form of the item. */
function nodeNewItems(ctx, node, ids) {
  const refs = isObj(node) ? itemRefs(node) : [];
  const tokens = practiceStrings(node).map(tokenizeArabic);
  return ids.filter((id) => refs.includes(id) || itemFormTokens(ctx.lexicon.get(id)?.item).some((f) => tokens.some((t) => containsForm(t, f))));
}

/**
 * Pick before recall (Ben, 2026-11-27): a word or chunk of `newItems` may be in a RECALL_KINDS exercise (or a dialogue
 * `say` line) only after a SELECTION_KINDS exercise (or a dialogue `select` / `tile_build` line) that has it, both after its
 * intro_card. `exercises` is in the order the learner meets them. Grammar items and frames are not checked (patterns,
 * not something to pick).
 */
function checkPickedBeforeRecalled(ctx, file, exercises, newItems, whereOf) {
  const ids = newItems.filter((id) => typeof id === 'string' && !id.startsWith('g.') && !id.startsWith('f.') && itemFormTokens(ctx.lexicon.get(id)?.item).length > 0);
  if (ids.length === 0) return;
  const introduced = new Set(), picked = new Set();
  exercises.forEach((ex, i) => {
    if (!isObj(ex)) return;
    if (ex.kind === 'intro_card') { if (ids.includes(ex.item)) introduced.add(ex.item); return; }
    const recall = exercisePart(ex, 'recall');
    if (recall) {
      for (const id of nodeNewItems(ctx, recall, ids)) {
        if (!introduced.has(id) || picked.has(id)) continue;
        ctx.report.error(file, whereOf(i), `${ex.kind} asks to type or say the new item ${id} from memory before any exercise where the learner picks it (${[...SELECTION_KINDS].join(', ')}, a dialogue select or tile_build line) in this lesson: in the lesson that teaches a word, the learner recognizes it first (Ben, 2026-11-27)`);
        picked.add(id); // one error per item
      }
    }
    const select = exercisePart(ex, 'select');
    if (select) nodeNewItems(ctx, select, ids).forEach((id) => { if (introduced.has(id)) picked.add(id); });
  });
}

function validateLesson(ctx, file, lesson, unit, fileLessonKey) {
  ctx.unitSection = isObj(unit) && typeof unit.section === 'number' ? unit.section : undefined;
  ctx.unitNumber = isObj(unit) && isStr(unit.id) && /^u\d+$/.test(unit.id) ? Number(unit.id.slice(1)) : undefined;
  const { report } = ctx;
  if (!isObj(lesson)) return report.error(file, '', 'Lesson file is not an object');
  if (!isStr(lesson.id)) report.error(file, '', 'Lesson missing id');
  else if (isObj(unit) && isStr(unit.id) && lesson.id !== `${unit.id}.${fileLessonKey}`) {
    report.error(file, 'id', `Lesson id "${lesson.id}" should be "${unit.id}.${fileLessonKey}"`);
  }
  if (!LESSON_TYPES.includes(lesson.type)) report.error(file, 'type', `Invalid lesson type "${lesson.type}"`);
  // From u25 on a missing title is an error: Section 4 shipped 42 lessons named only "שיעור N" (Ben, 2026-10-23).
  const titleRequired = Number(/^u(\d+)$/.exec(String(unit?.id))?.[1]) >= 25;
  if (lesson.titleHe === undefined) report[titleRequired ? 'error' : 'warn'](file, 'titleHe', 'Lesson has no titleHe (a short Hebrew name for Learn, 2-4 words)');
  else if (!isStr(lesson.titleHe) || !lesson.titleHe.trim() || lesson.titleHe.length > 24 || lesson.titleHe.includes('!')) {
    report.error(file, 'titleHe', 'Lesson.titleHe must be a non-empty Hebrew name of at most 24 characters, without "!"');
  }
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
  // ADR 0014 §2: a story lesson has an exact list of exercises instead of a length range (the ADR 0013 form is gone).
  const isStoryLesson = lesson.type === 'story';
  const [minLen, maxLen] = LESSON_LENGTH[lesson.type] || DEFAULT_LENGTH;
  if (!isStoryLesson && (counted.length < minLen || counted.length > maxLen)) {
    report.error(file, 'exercises', `Lesson has ${counted.length} exercises excluding grammar_tip/tip_card (must be ${minLen}-${maxLen})`);
  }
  if (!isStoryLesson && exercises.some((e) => isObj(e) && e.kind === 'story')) {
    report.error(file, 'exercises', 'a story exercise is only allowed in a lesson of type story');
  }

  if (isStoryLesson) {
    if (newItems.length > 0) report.error(file, 'newItems', 'story lesson must have empty newItems (it introduces nothing)');
    if (exercises.some((e) => isObj(e) && e.kind === 'intro_card')) report.error(file, 'exercises', 'story lesson must not contain intro_card');
    validateStoryLessonShape(ctx, file, exercises);
  }

  // New items in small batches (audit PED-02): at most 3 intro cards in a row, then practice of what they showed.
  let introRun = 0, introStart = 0;
  exercises.forEach((e, i) => {
    if (isObj(e) && e.kind === 'intro_card') { if (introRun++ === 0) introStart = i; }
    else introRun = 0;
    if (introRun === 4) report.warn(file, `exercises[${introStart}]`, 'More than 3 intro cards in a row: move an exercise on the first items between them (audit PED-02)');
  });

  // A spoken-language course needs the ear in every lesson: warn (open-items I26) when a non-story lesson never has
  // the learner listen and answer (listen_select / listen_type). A reading lesson drills reading only (ADR 0025 §10).
  if (!isStoryLesson && !(unit?.section === 0 && unit?.readingDrill === true) && !exercises.some((e) => isObj(e) && typeof e.kind === 'string' && e.kind.startsWith('listen_'))) {
    report.warn(file, 'exercises', 'Lesson has no listening exercise (listen_select or listen_type): add or convert one, using Arabic of the lesson itself');
  }

  if (exercises.some((e) => isObj(e) && e.kind === 'grammar_tip') && !(unit && unit.grammarTip)) {
    report.error(file, 'exercises', 'grammar_tip exercise but unit.yaml has no grammarTip');
  }

  // ADR 0035 §3: an extension lesson opens after its unit's path, and only its own unit's extension lessons come before it.
  const extra = ctx.extraLessons.get(isStr(lesson.id) ? lesson.id : `${unit && unit.id}.${fileLessonKey}`);
  const lessonOrd = extra ? unitEndOrder(extra.unitId) : lessonOrder(lesson.id) ?? lessonOrder(unit && unit.id ? `${unit.id}.${fileLessonKey}` : '');
  ctx.lessonLexicon = visibleLexicon(ctx, extra);
  const introed = new Set();
  const introAt = new Map(); // item id -> index of its intro_card in this lesson
  const allIntros = new Set(exercises.filter((e) => isObj(e) && e.kind === 'intro_card').map((e) => e.item));

  exercises.forEach((ex, i) => {
    const where = `exercises[${i}]`;
    validateExercise(ctx, file, ex, where);
    if (!isObj(ex)) return;
    if (ex.kind === 'tip_card' && unit?.section !== 0) checkFormTipCard(report, file, ex, where);
    if (ex.kind === 'intro_card') {
      const entry = ctx.lexicon.get(ex.item);
      if (!entry) report.error(file, where, `intro_card references unknown item: ${ex.item}`);
      // TCP-04: an intro card of an item that a LATER lesson introduces teaches what FSRS, warm-ups and deriveIntroduced
      // still treat as unseen, and lets the rest of this lesson test it without any other error.
      if (entry && !introducedBefore(ctx, entry.item.introducedIn, lessonOrd, extra)) {
        report.error(file, where, ctx.extraLessons.has(entry.item.introducedIn)
          ? `intro_card of ${ex.item}, which the extension lesson ${entry.item.introducedIn} introduces: ${extra ? 'an extension lesson shows only its own unit\'s earlier ones' : 'a path lesson never teaches an extension lesson\'s item'} (ADR 0035 §3)`
          : `intro_card of ${ex.item}, which is introduced later (${entry.item.introducedIn}): introduce it in this lesson (newItems + introducedIn) or move the card`);
      }
      introed.add(ex.item);
      if (!introAt.has(ex.item)) introAt.set(ex.item, i);
      return;
    }
    if (ex.kind === 'say_he_to_ar') {
      if (isStoryLesson) report.error(file, where, 'say_he_to_ar is not allowed in a story lesson (ADR 0014 §2 keeps its list fixed)');
      checkSayHeToArTaught(ctx, file, ex, where, i, introAt, lessonOrd);
    }
    if (ex.kind === 'dialogue' && Array.isArray(ex.lines)) {
      ex.lines.forEach((line, j) => {
        if (!isObj(line) || line.userTask !== 'say') return;
        const lw = `${where}.lines[${j}]`;
        if (isStoryLesson) report.error(file, lw, 'a "say" line is not allowed in a story lesson (ADR 0014 §2 keeps its list fixed)');
        checkRecallTaught(ctx, file, sayLineStrings(line), lw, i, introAt, lessonOrd, 'a dialogue "say" line');
      });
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
      if (!introducedBefore(ctx, entry.item.introducedIn, lessonOrd, extra)) {
        report.error(file, where, notVisibleMessage(ctx, ex.kind, id, entry.item.introducedIn, extra));
      }
    }
  });

  for (const id of newItems) {
    if (!allIntros.has(id)) report.error(file, 'newItems', `newItem ${id} has no intro_card in this lesson`);
  }
  if (!isStoryLesson) checkPickedBeforeRecalled(ctx, file, exercises, newItems, (i) => `exercises[${i}]`);

  // Production ratio (L2 onward); denominator excludes intro_card and grammar_tip.
  const num = Number((/l(\d+)$/.exec(fileLessonKey) || [])[1] || (/\.l(\d+)$/.exec(lesson.id || '') || [])[1] || 1);
  // Section 0's sounds unit (docs/07 U00) is listening and discrimination only: no vocabulary to recall, so neither the
  // say_he_to_ar coverage nor the production ratio applies. A reading unit (ADR 0025 §8) has no vocabulary either (no
  // say_he_to_ar coverage) but is production from lesson 2 like any unit.
  const readingUnit = unit?.section === 0 && unit?.readingDrill === true;
  const soundsOnly = unit?.section === 0 && !readingUnit;
  // ADR 0017 §5 / ADR 0019 §1 coverage (an error, see SAY_HE_TO_AR_COVERAGE).
  if (ctx.sayHeToArCoverage && !isStoryLesson && unit?.section !== 0) {
    const have = exercises.filter((e) => isObj(e) && e.kind === 'say_he_to_ar').length;
    const [, need] = SAY_HE_TO_AR_MIN.find(([from]) => num >= from) || [0, 0];
    if (have < need) report.error(file, 'exercises', `lesson ${fileLessonKey} has ${have} say_he_to_ar (ADR 0017 §5: at least ${need} from l${SAY_HE_TO_AR_MIN.find(([from]) => num >= from)[0]} on)`);
  }
  // ADR 0021 §4 coverage (a warning): from l3 on, a lesson whose dialogue has a learner speak line made only of earlier items
  // has at least one `say` line.
  if (num >= 3 && !isStoryLesson) {
    const dialogues = exercises.filter((e) => isObj(e) && e.kind === 'dialogue' && Array.isArray(e.lines));
    const hasSay = dialogues.some((e) => e.lines.some((l) => isObj(l) && l.userTask === 'say'));
    if (!hasSay && dialogues.some((e) => e.lines.some((l) => speakLineRecallable(ctx, l, lessonOrd)))) {
      report.warn(file, 'exercises', `lesson ${fileLessonKey} has a dialogue speak line made only of earlier items but no "say" line (ADR 0021 §4, §5: convert up to half of the learner lines)`);
    }
  }
  const denomList = exercises.filter((e) => isObj(e) && e.kind !== 'intro_card' && !UNGRADED_EXTRA.has(e.kind));
  if (num >= 2 && denomList.length > 0 && lesson.type !== 'story' && !soundsOnly) {
    const prod = denomList.filter((e) => AUTHORING_PRODUCTION_KINDS.has(e.kind)).length;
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
  cp.turns.forEach((t, i) => {
    validateDialogueLine(ctx, file, t, `checkpoint.turns[${i}]`);
    if (isObj(t) && t.userTask === 'say') ctx.report.error(file, `checkpoint.turns[${i}].userTask`, 'userTask "say" is not allowed in a checkpoint: its rubric is open speech (ADR 0021 §4)');
    if (isObj(t) && t.open === true) {
      // An unscripted turn (I44): the learner answers the hint's open question in their own words; `text` is a model answer.
      if (t.speaker !== 'user' || (t.userTask ?? 'speak') !== 'speak') ctx.report.error(file, `checkpoint.turns[${i}].open`, 'an open turn is a learner line (speaker: user) with userTask "speak"');
      if (t.alsoAccept !== undefined) ctx.report.error(file, `checkpoint.turns[${i}].alsoAccept`, 'an open turn takes any answer: it has no alsoAccept');
      if (isObj(t.text) && isStr(t.text.ar) && t.text.ar.trim().split(/\s+/).length < 3) ctx.report.error(file, `checkpoint.turns[${i}].text`, 'the model answer of an open turn has at least 3 words (core OPEN_MIN_WORDS), or it would not pass itself');
    }
  });
  // ADR 0027 recommendation 6: a section checkpoint has one unscripted turn, judged leniently; another checkpoint at most one.
  const openTurns = cp.turns.filter((t) => isObj(t) && t.open === true).length;
  if (openTurns > 1 || (openTurns === 0 && ctx.sectionCheckpointUnits?.has(unit.id))) {
    ctx.report.warn(file, 'checkpoint.turns', 'a section checkpoint has exactly one unscripted learner turn (open: true), any other checkpoint at most one: an open question answered in the learner\'s own words (I44)');
  }
  validateSpeakerCap(ctx, file, cp.turns, 'checkpoint.turns');
}

/**
 * course.yaml `sections[].units` against the unit directories (T6): a listed dir must exist, every directory under
 * units/ must be listed, ids and dirs are unique, and unit.yaml `id` equals the listed id (the dir is `<id>-<slug>`).
 * A listed unit without `dir` is a placeholder for a unit not written yet.
 */
function checkCourseUnits(ctx, contentDir, course, unitsDir) {
  if (!isObj(course) || !Array.isArray(course.sections)) return;
  const { report } = ctx;
  const idsSeen = new Map();
  const dirsSeen = new Map();
  const listedDirs = new Set();
  const dirsOnDisk = fs.existsSync(unitsDir) ? fs.readdirSync(unitsDir).filter((d) => fs.statSync(path.join(unitsDir, d)).isDirectory()) : [];
  course.sections.forEach((section, si) => {
    const units = isObj(section) && Array.isArray(section.units) ? section.units : [];
    units.forEach((u, ui) => {
      const where = `sections[${si}].units[${ui}]`;
      if (!isObj(u) || !isStr(u.id)) return report.error('course.yaml', where, 'unit entry needs an id');
      if (idsSeen.has(u.id)) report.error('course.yaml', where, `duplicate unit id ${u.id} (also ${idsSeen.get(u.id)})`);
      else idsSeen.set(u.id, where);
      if (!isStr(u.dir)) return;
      if (dirsSeen.has(u.dir)) report.error('course.yaml', where, `duplicate unit dir ${u.dir} (also ${dirsSeen.get(u.dir)})`);
      else dirsSeen.set(u.dir, where);
      listedDirs.add(u.dir);
      if (!dirsOnDisk.includes(u.dir)) {
        return report.error('course.yaml', `${where}.dir`, `unit ${u.id} lists dir "${u.dir}" but units/${u.dir} does not exist`);
      }
      if (u.dir !== u.id && !u.dir.startsWith(`${u.id}-`)) {
        report.error('course.yaml', `${where}.dir`, `dir "${u.dir}" does not belong to unit ${u.id} (expected "${u.id}" or "${u.id}-<name>")`);
      }
      const onDisk = ctx.unitIds && ctx.unitIds.get(u.dir);
      if (onDisk !== undefined && onDisk !== u.id) {
        report.error(`units/${u.dir}/unit.yaml`, 'id', `unit.yaml id "${onDisk}" differs from the id "${u.id}" course.yaml lists for this dir`);
      }
    });
  });
  for (const d of dirsOnDisk) {
    if (!listedDirs.has(d)) report.error(`units/${d}`, '', `unit directory "${d}" is not listed in course.yaml sections[].units`);
  }
}

/**
 * `introducedIn` and the lessons' `newItems` must say the same thing (T5). Error: the lesson an item names does not
 * list it, or a lesson lists an item that names another lesson. Warning: an item that names a lesson that does not
 * exist and that no lesson introduces. Items in a unit's `frames` (the frame lessons teach them through their words)
 * need not be a newItem of any lesson.
 */
function checkIntroducedIn(ctx, unitLessons) {
  const { report, lexicon, frameItems } = ctx;
  const lessonById = new Map(unitLessons.map((l) => [l.id, l]));
  const listedIn = new Map();
  for (const l of unitLessons) {
    for (const id of l.newItems) {
      if (!listedIn.has(id)) listedIn.set(id, []);
      listedIn.get(id).push(l.id);
      const entry = lexicon.get(id);
      if (entry && entry.item.introducedIn !== l.id) {
        report.error(l.file, 'newItems', `newItem ${id} is introduced here (${l.id}) but its introducedIn is "${entry.item.introducedIn}" (${entry.file})`);
      }
    }
  }
  for (const [id, { item, file }] of lexicon) {
    const intro = item.introducedIn;
    if (!isStr(intro) || lessonOrder(intro) === null) continue; // already an error
    const lessons = listedIn.get(id) || [];
    if (lessons.includes(intro)) continue;
    const frame = frameItems.has(id);
    if (lessonById.has(intro)) {
      if (!(frame && lessons.length === 0)) report.error(file, `items (${id})`, `introducedIn "${intro}" but ${intro} does not list ${id} in newItems`);
    } else if (lessons.length === 0 && !frame) {
      report.warn(file, `items (${id})`, `introducedIn "${intro}" names no lesson that exists, and no lesson lists ${id} in newItems`);
    }
  }
}

/**
 * ADR 0025 §2: a reading lesson's Arabic uses only letters its unit or an earlier reading unit teaches (`newLetters`).
 * Reading units are validated in directory order (r01 … r06), so `ctx.readingLetters` holds the letters taught so far.
 * Teaching text (`tip_card`, `grammar_tip`) may show any letter: it is read to the learner, not by them.
 */
function checkReadingLetters(ctx, loadedLessons, unit) {
  ctx.readingLetters ??= new Set();
  const newLetters = (Array.isArray(unit.newLetters) ? unit.newLetters : []).filter((l) => typeof l === 'string');
  // A letter this unit teaches with a card (a tip_card whose title shows the letter alone, `{ar:ب} היא בּ`) is known from
  // that card on; one without a card is known from the unit's start. Earlier reading units' letters are known throughout.
  const cardOf = (ex) => (isObj(ex) && ex.kind === 'tip_card' && isStr(ex.titleHe) ? newLetters.find((l) => ex.titleHe.includes(`{ar:${l}}`)) : undefined);
  const carded = new Set(loadedLessons.flatMap(({ lesson }) => (Array.isArray(lesson.exercises) ? lesson.exercises : []).map(cardOf)).filter(Boolean));
  for (const l of newLetters) if (!carded.has(l)) ctx.readingLetters.add(l);
  const known = ctx.readingLetters;
  for (const { file, lesson } of loadedLessons) {
    (Array.isArray(lesson.exercises) ? lesson.exercises : []).forEach((ex, i) => {
      if (!isObj(ex)) return;
      const taught = cardOf(ex);
      if (taught) known.add(taught);
      if (ex.kind === 'tip_card' || ex.kind === 'grammar_tip') return;
      // ADR 0025 §10: a reading lesson drills reading and nothing else (no speaking, no listening-only choice, no vocabulary).
      if (!READING_DRILL_KINDS.has(ex.kind)) {
        ctx.report.error(file, `exercises[${i}].kind`, `${ex.kind} is not a reading exercise (a reading unit uses ${[...READING_DRILL_KINDS].join(', ')}; ADR 0025 §10)`);
      }
      const visit = (node, where) => {
        if (typeof node === 'string') {
          const missing = lettersNotIn(node, known);
          if (missing.length > 0) ctx.report.error(file, where, `uses letters not taught yet (${missing.join(' ')}): ${node}`);
        } else if (Array.isArray(node)) node.forEach((v, k) => visit(v, `${where}[${k}]`));
        else if (isObj(node)) for (const [k, v] of Object.entries(node)) visit(v, `${where}.${k}`);
      };
      visit(ex, `exercises[${i}]`);
    });
  }
  for (const l of newLetters) known.add(l);
}

// ADR 0026: a unit's deep.yaml, the chapters of the deep lesson. Each chapter covers one lesson of its unit and teaches
// that lesson's new items (an intro card for each); its check is graded exercises only.
const DEEP_MOVES = ['why', 'anchor', 'contrast', 'story', 'trap', 'culture'];
const DEEP_CHECK_EXCLUDED = new Set(['intro_card', 'grammar_tip', 'tip_card', 'story']);
function validateDeep(ctx, file, data, unit, loadedLessons) {
  const { report } = ctx;
  if (!isObj(data) || !Array.isArray(data.chapters)) return report.error(file, '', 'deep.yaml must be { chapters: [...] }');
  const lessons = new Map(loadedLessons.map(({ lesson }) => [lesson.id, lesson]));
  const ids = new Set(), covered = new Set();
  data.chapters.forEach((ch, c) => {
    const at = `chapters[${c}]`;
    if (!isObj(ch)) return report.error(file, at, 'Chapter is not an object');
    if (!isStr(ch.id) || !new RegExp(`^${unit?.id}\\.d\\d+$`).test(ch.id)) report.error(file, `${at}.id`, `Chapter id must be "${unit?.id}.d<n>"`);
    else if (ids.has(ch.id)) report.error(file, `${at}.id`, `Duplicate chapter id ${ch.id}`);
    ids.add(ch.id);
    const lesson = lessons.get(ch.covers);
    if (!lesson) report.error(file, `${at}.covers`, `covers must be a lesson of this unit (got ${JSON.stringify(ch.covers)})`);
    else if (covered.has(ch.covers)) report.error(file, `${at}.covers`, `Two chapters cover ${ch.covers}`);
    covered.add(ch.covers);
    if (!isStr(ch.titleHe) || ch.titleHe.length > 24 || ch.titleHe.includes('!')) report.error(file, `${at}.titleHe`, 'titleHe must be a Hebrew name of at most 24 characters, without "!"');
    if (!Number.isInteger(ch.minutes) || ch.minutes < 3 || ch.minutes > 30) report.error(file, `${at}.minutes`, 'minutes must be an integer 3-30');
    const steps = Array.isArray(ch.steps) ? ch.steps : [];
    if (steps.length === 0) report.error(file, `${at}.steps`, 'A chapter needs steps');
    const intros = new Set();
    steps.forEach((st, i) => {
      const w = `${at}.steps[${i}]`;
      if (!isObj(st)) return report.error(file, w, 'Step is not an object');
      for (const id of Array.isArray(st.items) ? st.items : []) if (!ctx.lexicon.has(id)) report.error(file, `${w}.items`, `Unknown item: ${id}`);
      switch (st.kind) {
        case 'scene': if (!isStr(st.bodyHe)) report.error(file, w, 'scene needs bodyHe'); break;
        case 'predict':
          if (!isStr(st.promptHe) || !isStr(st.revealHe)) report.error(file, w, 'predict needs promptHe and revealHe');
          if (!Array.isArray(st.optionsHe) || st.optionsHe.length < 2 || !Number.isInteger(st.answer) || st.answer < 0 || st.answer >= st.optionsHe.length) report.error(file, w, 'predict needs 2-4 optionsHe and an answer index');
          break;
        case 'insight':
          if (!DEEP_MOVES.includes(st.move)) report.error(file, `${w}.move`, `move must be one of ${DEEP_MOVES.join(', ')}`);
          if (!isStr(st.titleHe) || !isStr(st.bodyHe)) report.error(file, w, 'insight needs titleHe and bodyHe');
          // A told story or fact says where it comes from (ADR 0026 §2); a story without one is not told as fact.
          if (st.move === 'story' && !isStr(st.source)) report.warn(file, `${w}.source`, 'a story insight should name its source');
          break;
        case 'exercise':
          validateExercise(ctx, file, st.exercise, `${w}.exercise`);
          if (isObj(st.exercise) && st.exercise.kind === 'intro_card') {
            if (lesson && !lesson.newItems.includes(st.exercise.item)) report.error(file, `${w}.exercise.item`, `intro_card for ${st.exercise.item}, which is not a new item of ${ch.covers}`);
            intros.add(st.exercise.item);
          }
          break;
        default: report.error(file, `${w}.kind`, `Unknown step kind ${JSON.stringify(st.kind)}`);
      }
    });
    if (lesson) for (const id of lesson.newItems) if (!intros.has(id)) report.error(file, `${at}.steps`, `No intro_card for ${id}, a new item of ${ch.covers}`);
    const check = Array.isArray(ch.check) ? ch.check : [];
    if (check.length < 3) report.error(file, `${at}.check`, 'check needs at least 3 exercises');
    // Pick before recall holds in a chapter too: its steps, then its check, are what the learner meets in order.
    if (lesson) {
      const seq = [...steps.map((st, i) => ({ ex: isObj(st) && st.kind === 'exercise' ? st.exercise : null, where: `${at}.steps[${i}].exercise` })), ...check.map((ex, i) => ({ ex, where: `${at}.check[${i}]` }))];
      checkPickedBeforeRecalled(ctx, file, seq.map((s) => s.ex), lesson.newItems, (i) => seq[i].where);
    }
    check.forEach((ex, i) => {
      validateExercise(ctx, file, ex, `${at}.check[${i}]`);
      if (isObj(ex) && DEEP_CHECK_EXCLUDED.has(ex.kind)) report.error(file, `${at}.check[${i}]`, `${ex.kind} is not a graded check exercise`);
    });
  });
}

/** The exercise kinds of a reading unit (ADR 0025 §10): each one shows Arabic script to read, or asks for it. */
const READING_DRILL_KINDS = new Set(['read_select', 'type_translit', 'translate_select', 'match_pairs', 'tile_build_he']);

export function validate(contentDir, options = {}) {
  const report = new Report();
  const ctx = {
    report,
    lexicon: new Map(),
    characters: new Map(),
    sayHeToArCoverage: options.sayHeToArCoverage ?? SAY_HE_TO_AR_COVERAGE,
    extraLessons: new Map(), // ADR 0035 §3: lesson id -> { unitId, pos } of every unit's extension lessons
  };
  const hebrewCopy = []; // { file, data }: files whose Hebrew text is linted but that hold no lesson Arabic

  // course.yaml: optional enabledExerciseKinds restricts which kinds the current release supports
  const coursePath = path.join(contentDir, 'course.yaml');
  let course = null;
  if (fs.existsSync(coursePath)) {
    try {
      course = loadYaml(coursePath);
      if (course && Array.isArray(course.enabledExerciseKinds)) ctx.enabledKinds = new Set(course.enabledExerciseKinds);
      // The last unit of each section that has a section checkpoint (cp1..): its own checkpoint is that section's (I44).
      if (course && Array.isArray(course.sections)) {
        ctx.sectionCheckpointUnits = new Set(course.sections.filter((sec) => isObj(sec) && isObj(sec.checkpoint) && Array.isArray(sec.units) && sec.units.length > 0).map((sec) => sec.units[sec.units.length - 1]?.id));
      }
      hebrewCopy.push({ file: 'course.yaml', data: course });
    } catch (e) {
      report.error('course.yaml', '', `YAML parse error: ${e.message}`);
    }
  }
  const rel = (p) => path.relative(contentDir, p).split(path.sep).join('/');
  const lintFiles = []; // { file, data }
  const unitLessons = []; // { id, file, newItems }: every lesson that loaded, by its expected id (unit.id + file key)
  const unitIds = new Map(); // directory under units/ -> the id in its unit.yaml
  ctx.unitIds = unitIds;
  const recallUnits = []; // per unit in course order, for warnNoEarlierRecall
  const comboUnits = []; // per unit in course order, for countNewCombinations (ADR 0028 §3)
  const frameItems = new Set(); // ItemIds listed in some unit's `frames`
  ctx.frameItems = frameItems;

  // Lexicon: glob items*.yaml and merge
  const lexFiles = globLexiconFiles(contentDir);
  if (lexFiles.length === 0) report.error('lexicon', '', 'No lexicon/items*.yaml files found');
  for (const f of lexFiles) {
    try {
      const data = loadYaml(f);
      wrappedList(data, 'items', rel(f), report).forEach((item, i) => validateLexiconItem(item, rel(f), i, ctx));
      lintFiles.push({ file: rel(f), data });
    } catch (e) { report.error(rel(f), '', e.message); }
  }

  // Characters
  const charsPath = path.join(contentDir, 'characters.yaml');
  if (fs.existsSync(charsPath)) {
    try {
      const chars = loadYaml(charsPath);
      wrappedList(chars, 'characters', 'characters.yaml', report).forEach((c) => { if (c && c.id) ctx.characters.set(c.id, c); });
      hebrewCopy.push({ file: 'characters.yaml', data: chars });
    } catch (e) { report.error('characters.yaml', '', e.message); }
  } else report.error('characters.yaml', '', 'File not found');

  // Blocklist
  let blocklist = prepareBlocklist({});
  const blPath = path.join(contentDir, 'lint', 'msa-blocklist.yaml');
  if (fs.existsSync(blPath)) {
    try {
      blocklist = prepareBlocklist(loadYaml(blPath));
      for (const msg of blocklist.errors) report.error('lint/msa-blocklist.yaml', '', msg);
    } catch (e) { report.error('lint/msa-blocklist.yaml', '', e.message); }
  } else report.warn('lint/msa-blocklist.yaml', '', 'File not found; MSA lint skipped');

  // Units and lessons
  const unitsDir = path.join(contentDir, 'units');
  ctx.extraLessons = readExtraLessons(unitsDir);
  const unitData = new Map(); // unit id -> unit.yaml, for the speaking goals (ADR 0036 §2)
  if (fs.existsSync(unitsDir)) {
    for (const unitDir of fs.readdirSync(unitsDir).sort()) {
      const unitPath = path.join(unitsDir, unitDir);
      if (!fs.statSync(unitPath).isDirectory()) continue;
      const unitFile = path.join(unitPath, 'unit.yaml');
      if (!fs.existsSync(unitFile)) { report.error(`units/${unitDir}`, '', 'Missing unit.yaml'); continue; }
      let unit;
      try { unit = loadYaml(unitFile); } catch (e) { report.error(rel(unitFile), '', e.message); continue; }
      validateUnit(ctx, rel(unitFile), unit);
      unitIds.set(unitDir, isObj(unit) ? unit.id : undefined);
      if (isObj(unit) && isStr(unit.id)) unitData.set(unit.id, unit);
      if (isObj(unit) && Array.isArray(unit.frames)) unit.frames.forEach((id) => frameItems.add(id));
      validateCheckpoint(ctx, rel(unitFile), unit || {});
      checkArTexts(unit, '', rel(unitFile), report, ctx.characters);
      lintFiles.push({ file: rel(unitFile), data: unit });

      const listed = Array.isArray(unit && unit.lessons) ? unit.lessons : [];
      // ADR 0035 §3: the unit's extension lessons, off the path. Same lesson rules; checked after the path lessons.
      const extrasListed = Array.isArray(unit && unit.extras) ? unit.extras.filter((k) => isStr(k) && !listed.includes(k)) : [];
      const onDisk = fs.readdirSync(unitPath).filter((f) => /^l\d+\.yaml$/.test(f));
      for (const f of onDisk) {
        const key = f.replace(/\.yaml$/, '');
        if (!listed.includes(key) && !extrasListed.includes(key)) report.warn(`units/${unitDir}/${f}`, '', 'Lesson file not listed in unit.lessons or unit.extras');
      }
      const loadedLessons = [];
      for (const key of listed) {
        const lf = path.join(unitPath, `${key}.yaml`);
        if (!fs.existsSync(lf)) { report.error(rel(unitFile), 'lessons', `Lesson file missing: ${key}.yaml`); continue; }
        try {
          const lesson = loadYaml(lf);
          if (isObj(lesson)) loadedLessons.push({ file: rel(lf), lesson });
          validateLesson(ctx, rel(lf), lesson, unit, key);
          if (isObj(unit) && isStr(unit.id) && isObj(lesson)) {
            unitLessons.push({ id: `${unit.id}.${key}`, file: rel(lf), newItems: Array.isArray(lesson.newItems) ? lesson.newItems : [] });
          }
          checkArTexts(lesson, '', rel(lf), report, ctx.characters);
          lintFiles.push({ file: rel(lf), data: lesson });
        } catch (e) { report.error(rel(lf), '', e.message); }
      }
      warnUngradedNewItems(ctx, loadedLessons, unit);
      const loadedExtras = [];
      for (const key of extrasListed) {
        const lf = path.join(unitPath, `${key}.yaml`);
        if (!fs.existsSync(lf)) { report.error(rel(unitFile), 'extras', `Lesson file missing: ${key}.yaml`); continue; }
        try {
          const lesson = loadYaml(lf);
          if (isObj(lesson)) loadedExtras.push({ file: rel(lf), lesson });
          validateLesson(ctx, rel(lf), lesson, unit, key);
          if (isObj(unit) && isStr(unit.id) && isObj(lesson)) {
            unitLessons.push({ id: `${unit.id}.${key}`, file: rel(lf), newItems: Array.isArray(lesson.newItems) ? lesson.newItems : [] });
          }
          checkArTexts(lesson, '', rel(lf), report, ctx.characters);
          lintFiles.push({ file: rel(lf), data: lesson });
        } catch (e) { report.error(rel(lf), '', e.message); }
      }
      warnUngradedNewItems(ctx, loadedExtras, unit);
      ctx.lessonLexicon = undefined;
      const deepPath = path.join(unitPath, 'deep.yaml');
      if (fs.existsSync(deepPath)) {
        try {
          const deep = loadYaml(deepPath);
          validateDeep(ctx, rel(deepPath), deep, unit, loadedLessons);
          checkArTexts(deep, '', rel(deepPath), report, ctx.characters);
          lintFiles.push({ file: rel(deepPath), data: deep });
        } catch (e) { report.error(rel(deepPath), '', e.message); }
      }
      if (isObj(unit) && unit.section === 0 && unit.readingDrill === true) checkReadingLetters(ctx, loadedLessons, unit);
      recallUnits.push(unitRecallTexts(rel(unitFile), loadedLessons, unit));
      comboUnits.push({ file: rel(unitFile), unitId: isObj(unit) ? unit.id : undefined, lessons: loadedLessons.map(({ lesson }) => ({ id: lesson.id, exercises: lesson.exercises })) });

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

  checkCourseUnits(ctx, contentDir, course, unitsDir);
  checkIntroducedIn(ctx, unitLessons);
  warnNoEarlierRecall(ctx, recallUnits);
  // ADR 0028 §3 (I46): sentences the course never showed whole. Counted for every unit, a warning from u34 on.
  report.newCombinations = countNewCombinations(comboUnits, [...ctx.lexicon.values()].flatMap(({ item }) => practiceStrings([item.text, item.hearAlso, item.acceptedVariants])));
  warnFewNewCombinations(report.newCombinations, report);
  warnNotRecycled(ctx, recallUnits);
  checkLevelVocab(contentDir, ctx.lexicon, new Set(unitIds.values()), report, ctx.extraLessons);
  const courseOrder = isObj(course) && Array.isArray(course.sections)
    ? course.sections.flatMap((sec) => (isObj(sec) && Array.isArray(sec.units) ? sec.units : []).map((u) => (isObj(u) ? u.id : undefined))).filter(isStr)
    : [...unitData.keys()].sort();
  checkSpeakingGoals(contentDir, { lexicon: ctx.lexicon, extraLessons: ctx.extraLessons, units: unitData }, courseOrder, report);

  // Hebrew copy of course.yaml (titles) and characters.yaml (names, descriptions): markup and slash-gender rules.
  for (const { file, data } of hebrewCopy) {
    lintSlashGender(data, '', file, report);
    lintArMarkup(data, '', file, blocklist, report);
    lintUnicode(data, '', file, report);
  }

  // MSA lint across every file loaded (lexicon, unit, lessons, story)
  for (const { file, data } of lintFiles) {
    lintTree(data, '', file, blocklist, report);
    lintSlashGender(data, '', file, report);
    lintArMarkup(data, '', file, blocklist, report);
    lintUnicode(data, '', file, report);
    const exs = isObj(data) && Array.isArray(data.exercises) ? data.exercises : [];
    exs.forEach((ex, i) => isObj(ex) && lintExerciseStrings(ex, `exercises[${i}]`, file, blocklist, report));
    // A unit checkpoint's turns are a dialogue too: its tile distractors are linted like an exercise's.
    if (isObj(data) && isObj(data.checkpoint) && Array.isArray(data.checkpoint.turns)) {
      data.checkpoint.turns.forEach((t, i) => isObj(t) && lintExerciseStrings({ kind: 'tile_build', distractors: t.distractors }, `checkpoint.turns[${i}]`, file, blocklist, report));
    }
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
      // Section 0's minimal pairs are words for the ear only, never lexicon items (docs/07 U00).
      const listed = Array.isArray(unit && unit.lessons) && unit.section !== 0 ? unit.lessons : [];
      const extras = Array.isArray(unit && unit.extras) && unit.section !== 0 ? unit.extras.filter(isStr) : [];
      for (const key of [...listed, ...extras]) {
        const lf = path.join(unitPath, `${key}.yaml`);
        if (!fs.existsSync(lf)) continue;
        let lesson;
        try { lesson = loadYaml(lf); } catch { continue; }
        const lessonId = (lesson && lesson.id) || (unit && unit.id ? `${unit.id}.${key}` : key);
        const extra = ctx.extraLessons.get(lessonId);
        const lessonOrd = extra ? unitEndOrder(extra.unitId) : lessonOrder(lessonId);
        const known = new Set([...lexiconStemsAt(visibleLexicon(ctx, extra), lessonOrd), ...charStemSet]);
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
const AND_OR_RE = /(?<![א-ת])ו\/או(?![א-ת])/g;
function lintSlashGender(node, where, file, report) {
  if (typeof node === 'string') {
    // "ו/או" ("and/or") is not a gender pair.
    const m = SLASH_GENDER_RE.exec(node.replace(AND_OR_RE, ' '));
    if (m && /[א-ת]/.test(node)) report.error(file, where, `Slash-gender Hebrew "${m[0]}": write {masc|fem} (e.g. {תוכל|תוכלי})`);
    // Inline markup is {ar:يا} (Arabic) and {b:שם} (emphasis); French quotes « » and half-written markup are rejected.
    const bad = BAD_RICH_RE.exec(node);
    if (bad && /[א-ת]/.test(node)) report.error(file, where, `Use {ar:…} for Arabic and {b:…} for emphasis in Hebrew copy (found "${bad[0]}")`);
    // Arabic outside {ar:} gets the Hebrew face and Hebrew bidi (audit QA-07). hearAlso.region is not shown to learners.
    if (/[א-ת]/.test(node) && !/\.region$/.test(where) && /[\u0600-\u06FF]/.test(node.replace(/\{ar:[^{}|]*\}/g, ''))) report.warn(file, where, 'Arabic letters outside {ar:…} in Hebrew copy: wrap them as {ar:…}');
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
  // `--new-combinations`: the count of ADR 0028 §3 for every unit, instead of the report.
  if (args.includes('--new-combinations')) {
    console.log(formatNewCombinations(report.newCombinations ?? []));
    process.exit(report.errors.length ? 1 : 0);
  }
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
