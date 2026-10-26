import type { CourseBundle, Exercise, LexiconItem } from '@app/content-schema';
import { allForms, checkpointLesson, normalizeArabic, testedItems } from '@app/core';

/**
 * Draft `importance` tiers (ADR 0008 §2, amended by the 2026-10-25 audit: CX-01, CA-11, TCP-12): an absolute rubric,
 * so a tier does not depend on how many units happen to exist after the item.
 *  1. A curated override (`overrides.ts`, with its reason) wins.
 *  2. A word of the level vocabulary standard (`content/reference/level-vocab.yaml`, ADR 0022): its level's tier (A1 -> 1,
 *     A2 -> 2, ...). The list is the course's source for real-world frequency; the course's own reuse is not.
 *  3. Grammar notes: one fixed tier.
 *  4. A 07-syllabus core frame or chunk that is not in the list: tier 1 from Sections 0-1, tier 2 from Section 2.
 *  5. Anything else: how often the course brings it back, as a share of the units after its introduction (up to
 *     `REUSE_WINDOW` of them). An item with fewer than `MIN_LATER_UNITS` later units cannot be judged yet: tier 3.
 *     Reuse never makes an item rare: a word the course fails to bring back (audit CX-03) is tier 4, a phrase tier 3.
 *     Tier 5 comes only from an override or a level of C2.
 * Pure: bundle in, scored items out. The CLI (`index.ts`) does the file work.
 */

export type ScoreInput = Pick<CourseBundle, 'lexicon' | 'units'>;
type Kind = LexiconItem['kind'];

/** Tier of a word by the level of the level vocabulary standard that lists it (its lowest level when listed twice). */
export const LEVEL_TIER: Readonly<Record<string, number>> = { A1: 1, A2: 2, B1: 3, 'B1+': 3, B2: 4, C1: 4, C2: 5 };
/** Grammar notes are not vocabulary: they are reviewed through the sentences that use them. */
export const GRAMMAR_TIER = 3;
/** A 07-syllabus core frame or chunk that the level list does not cover: Sections 0-1 (`basicFrameIds`), Section 2. */
export const BASIC_FRAME_TIER = 1;
export const CORE_FRAME_TIER = 2;
/** At most this many units after the introduction are looked at for reuse. */
export const REUSE_WINDOW = 8;
/** With fewer later units than this, reuse says nothing yet and the item gets `NEW_ITEM_TIER`. */
export const MIN_LATER_UNITS = 3;
export const NEW_ITEM_TIER = 3;
/** Reuse share (later units with the item / later units looked at, above 0) -> tier, first match wins. */
export const REUSE_TIERS: readonly (readonly [minShare: number, tier: number])[] = [
  [0.5, 2],
  [0, 3],
];
/**
 * An item outside the level list that the course never brings back after its own unit. A chunk or frame is a whole
 * sentence to say, so it stays in the middle tier; a word drops one.
 */
export const NO_REUSE_TIER: Readonly<Record<Exclude<Kind, 'grammar'>, number>> = { word: 4, chunk: 3, frame: 3 };

export type TierSource = 'override' | 'grammar' | 'level' | 'coreFrame' | 'reuse' | 'new';

export interface ItemScore {
  id: string;
  kind: Kind;
  introducedIn: string;
  /** Distinct lessons (and unit checkpoints) in which the item occurs. */
  usage: number;
  /** Distinct units with usage. */
  spread: number;
  /** Units after the introduction unit that were looked at (at most `REUSE_WINDOW`). */
  laterUnits: number;
  /** How many of those use the item. */
  reusedIn: number;
  /** Level of the level vocabulary standard that lists the item, if any. */
  level?: string;
  coreFrame: boolean;
  /** Which rule gave the tier. */
  source: TierSource;
  tier: number;
  /** The override's reason (source `override`). */
  why?: string;
}

export interface Override {
  tier: number;
  why: string;
}

export interface ScoreOptions {
  /** Ids of frames/chunks listed as core frames in 07-syllabus (Sections 0-2). */
  coreFrameIds?: ReadonlySet<string>;
  /** The ones listed in Sections 0-1. */
  basicFrameIds?: ReadonlySet<string>;
  /** Item id -> the lowest level of the level vocabulary standard that lists it (`levelsOfItems`). */
  levelOf?: ReadonlyMap<string, string>;
  /** Curated tiers that win over the rubric. */
  overrides?: ReadonlyMap<string, Override>;
}

// ---- token matching ------------------------------------------------------------------------------

const tokensOf = (s: string): string[] => normalizeArabic(s).split(' ').filter(Boolean);

/** Segments (fixed word runs between blanks) of one slash-free form, e.g. "بدي ___ و ___" -> [[بدي],[و]]. */
function segmentsOf(form: string): string[][] {
  return form.split('___').map(tokensOf).filter((t) => t.length > 0);
}

/** All token patterns an item can appear as: every gender form, each `/` alternative, blanks split out. */
export function patternsFor(item: LexiconItem): string[][][] {
  const seen = new Set<string>();
  const out: string[][][] = [];
  for (const form of allForms(item.text)) {
    for (const alt of form.ar.split('/')) {
      const segs = segmentsOf(alt);
      if (segs.length === 0) continue;
      // A frame with a blank and a single fixed word ("أنا ___") would match every sentence with that word;
      // it is counted only through whole-text matches (testedItems), and the word item gets the token credit.
      if (alt.includes('___') && segs.flat().length < 2) continue;
      const key = segs.map((s) => s.join(' ')).join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(segs);
    }
  }
  return out;
}

/** Every segment occurs as a contiguous token run in `tokens`, in order, without overlapping. */
export function matchesPattern(tokens: readonly string[], segments: readonly (readonly string[])[]): boolean {
  let pos = 0;
  for (const seg of segments) {
    let found = -1;
    for (let i = pos; i + seg.length <= tokens.length; i++) {
      if (seg.every((t, j) => tokens[i + j] === t)) {
        found = i;
        break;
      }
    }
    if (found < 0) return false;
    pos = found + seg.length;
  }
  return true;
}

// ---- Arabic strings of an exercise -----------------------------------------------------------------

function collectAr(node: unknown, out: string[]): void {
  if (Array.isArray(node)) {
    for (const v of node) collectAr(v, out);
  } else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (k === 'ar' && typeof v === 'string') out.push(v);
      else collectAr(v, out);
    }
  }
}

/** Arabic text shown or expected in an exercise: every ArText `ar` (any gender form) plus plain typed answers. */
export function arabicStringsOf(ex: Exercise): string[] {
  const out: string[] = [];
  collectAr(ex, out);
  if (ex.kind === 'type_ar') {
    out.push(...ex.answers, ...(ex.answersByGender?.m ?? []), ...(ex.answersByGender?.f ?? []));
  } else if (ex.kind === 'listen_type') {
    out.push(...ex.answers);
  }
  return out;
}

// ---- usage -----------------------------------------------------------------------------------------

interface Occurrence {
  lessonId: string;
  unitId: string;
  exercises: readonly Exercise[];
}

function occurrences(input: ScoreInput): Occurrence[] {
  const out: Occurrence[] = [];
  for (const unit of input.units) {
    for (const lesson of unit.lessonsData) out.push({ lessonId: lesson.id, unitId: unit.id, exercises: lesson.exercises });
    const cp = checkpointLesson(unit);
    if (cp) out.push({ lessonId: cp.id, unitId: unit.id, exercises: cp.exercises });
  }
  return out;
}

export interface Usage {
  usage: number;
  spread: number;
}

/** The lessons (+ checkpoints) and the units in which each lexicon item occurs. */
function usageSets(input: ScoreInput): Map<string, { lessons: Set<string>; units: Set<string> }> {
  const items = Object.values(input.lexicon);
  const patterns = new Map(items.map((it) => [it.id, patternsFor(it)] as const));
  const out = new Map(items.map((it) => [it.id, { lessons: new Set<string>(), units: new Set<string>() }] as const));
  const hit = (id: string, occ: Occurrence) => {
    const sets = out.get(id);
    if (!sets) return;
    sets.lessons.add(occ.lessonId);
    sets.units.add(occ.unitId);
  };

  for (const occ of occurrences(input)) {
    const corpus = occ.exercises.flatMap(arabicStringsOf).map(tokensOf).filter((t) => t.length > 0);
    const vocabulary = new Set(corpus.flat());
    for (const ex of occ.exercises) for (const id of testedItems(ex, input.lexicon)) hit(id, occ);
    for (const item of items) {
      const found = patterns.get(item.id)!.some(
        (segs) => segs.every((seg) => seg.every((t) => vocabulary.has(t))) && corpus.some((tokens) => matchesPattern(tokens, segs)),
      );
      if (found) hit(item.id, occ);
    }
  }
  return out;
}

/** Distinct lessons (+ checkpoints) and distinct units in which each lexicon item occurs. */
export function computeUsage(input: ScoreInput): Map<string, Usage> {
  const out = new Map<string, Usage>();
  for (const [id, s] of usageSets(input)) out.set(id, { usage: s.lessons.size, spread: s.units.size });
  return out;
}

// ---- tiers -------------------------------------------------------------------------------------------

/** "u03.l2" -> 3002; unparsable ids sort last. */
export function lessonOrdinal(id: string): number {
  const m = /^u(\d+)\.l(\d+)$/.exec(id);
  return m ? Number(m[1]) * 1000 + Number(m[2]) : Number.MAX_SAFE_INTEGER;
}

/** The tier of a reuse share (`REUSE_TIERS`); never reused is the kind's `NO_REUSE_TIER`. */
export function tierForReuse(reusedIn: number, laterUnits: number, kind: Exclude<Kind, 'grammar'> = 'word'): number {
  if (reusedIn === 0 || laterUnits === 0) return NO_REUSE_TIER[kind];
  const share = reusedIn / laterUnits;
  return REUSE_TIERS.find(([min]) => share >= min)![1];
}

/**
 * Item id -> the lowest level that lists it, from the `words` of the level vocabulary standard (only rows with `items`;
 * a `catchUp` or `plan` row teaches nothing yet).
 */
export function levelsOfItems(words: readonly { level: string; items?: readonly string[] }[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const w of words) {
    const tier = LEVEL_TIER[w.level];
    if (tier === undefined) throw new Error(`level-vocab: unknown level "${w.level}"`);
    for (const id of w.items ?? []) {
      const cur = out.get(id);
      if (cur === undefined || tier < LEVEL_TIER[cur]!) out.set(id, w.level);
    }
  }
  return out;
}

/** Scores every lexicon item. Result is sorted by tier, then introducedIn, then id. */
export function draftImportance(input: ScoreInput, opts: ScoreOptions = {}): ItemScore[] {
  const sets = usageSets(input);
  const core = opts.coreFrameIds ?? new Set<string>();
  const basic = opts.basicFrameIds ?? new Set<string>();
  const levelOf = opts.levelOf ?? new Map<string, string>();
  const overrides = opts.overrides ?? new Map<string, Override>();
  const unitIndex = new Map(input.units.map((u, i) => [u.id, i] as const));

  const scored = Object.values(input.lexicon).map((item): ItemScore => {
    const s = sets.get(item.id)!;
    const at = unitIndex.get(item.introducedIn.split('.')[0] ?? '');
    const window = at === undefined ? [] : input.units.slice(at + 1, at + 1 + REUSE_WINDOW).map((u) => u.id);
    const reusedIn = window.filter((u) => s.units.has(u)).length;
    const level = levelOf.get(item.id);
    const coreFrame = (item.kind === 'frame' || item.kind === 'chunk') && (core.has(item.id) || basic.has(item.id));
    const base = {
      id: item.id,
      kind: item.kind,
      introducedIn: item.introducedIn,
      usage: s.lessons.size,
      spread: s.units.size,
      laterUnits: window.length,
      reusedIn,
      ...(level !== undefined ? { level } : {}),
      coreFrame,
    };
    const override = overrides.get(item.id);
    if (override) return { ...base, source: 'override', tier: override.tier, why: override.why };
    if (level !== undefined) return { ...base, source: 'level', tier: LEVEL_TIER[level]! };
    if (item.kind === 'grammar') return { ...base, source: 'grammar', tier: GRAMMAR_TIER };
    if (coreFrame) return { ...base, source: 'coreFrame', tier: basic.has(item.id) ? BASIC_FRAME_TIER : CORE_FRAME_TIER };
    if (window.length < MIN_LATER_UNITS) return { ...base, source: 'new', tier: NEW_ITEM_TIER };
    return { ...base, source: 'reuse', tier: tierForReuse(reusedIn, window.length, item.kind) };
  });

  return scored.sort(
    (a, b) =>
      a.tier - b.tier ||
      lessonOrdinal(a.introducedIn) - lessonOrdinal(b.introducedIn) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}
