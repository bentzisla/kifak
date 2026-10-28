import type { CourseBundle, Exercise, LexiconItem } from '@app/content-schema';
import { allForms, checkpointLesson, normalizeArabic, testedItems } from '@app/core';

/**
 * Draft `importance` tiers (ADR 0008 §2): how much of the course an item carries, turned into 1..5.
 * Pure: bundle in, scored items out. The CLI (`index.ts`) does the file work.
 */

export type ScoreInput = Pick<CourseBundle, 'lexicon' | 'units'>;
type Kind = LexiconItem['kind'];

/** Added to the score by kind. Grammar notes are not vocabulary; frames and chunks unlock whole sentences. */
export const KIND_BONUS: Record<Kind, number> = { word: 0, chunk: 2, frame: 3, grammar: -2 };
/** Added to a frame/chunk that 07-syllabus lists as a core frame for Sections 0-2. */
export const CORE_FRAME_BONUS = 3;
/** Each distinct unit counts this many times as much as one more lesson. */
export const SPREAD_WEIGHT = 2;
/** Cumulative share of items (by rank) at the end of tiers 1..4. The rest is tier 5. */
export const TIER_CUMULATIVE_SHARE = [0.15, 0.35, 0.65, 0.85] as const;
/** Items introduced in the first N units are everyday basics: never below this tier number. */
export const EARLY_UNIT_COUNT = 3;
export const EARLY_UNIT_WORST_TIER = 3;
/** Grammar notes are explanations, not words to recall: one fixed tier. */
export const GRAMMAR_TIER = 3;
/** A word outside the level word lists (`content/reference/level-vocab.yaml`) is never better than this tier. */
export const UNLISTED_WORD_BEST_TIER = 3;

export interface ItemScore {
  id: string;
  kind: Kind;
  introducedIn: string;
  /** Distinct lessons (and unit checkpoints) in which the item occurs. */
  usage: number;
  /** Distinct units with usage. */
  spread: number;
  kindBonus: number;
  coreFrame: boolean;
  score: number;
  /** 0-based position in the global ranking. */
  rank: number;
  /** Tier from the ranking alone. */
  rankTier: number;
  /** The best level (A1, A2, ...) of a level-vocab row that lists the item, if any. */
  level?: string;
  /** Final tier: from the level word lists first, course reuse second (see `finalTier`). */
  tier: number;
}

export interface ScoreOptions {
  /** Ids of frames/chunks listed as core frames in 07-syllabus (Sections 0-2). */
  coreFrameIds?: ReadonlySet<string>;
  /** Units whose items are never below tier 3. Default: the first three units of the course. */
  earlyUnits?: readonly string[];
  /** Item id -> best level of a `level-vocab.yaml` row that lists it in `items` (audit CX-01: real-world use first). */
  levelOf?: ReadonlyMap<string, string>;
}

/** Level order of `level-vocab.yaml`: the lower index wins when an item is listed at several levels. */
const LEVEL_ORDER = ['A1', 'A2', 'B1', 'B1+', 'B2', 'C1', 'C2'];

/** Item id -> the best level of a `level-vocab.yaml` row that lists it under `items` (rows waiting on plan/catchUp teach nothing yet). */
export function levelsFromVocab(doc: unknown): Map<string, string> {
  const out = new Map<string, string>();
  const words = (doc as { words?: unknown } | null)?.words;
  if (!Array.isArray(words)) return out;
  for (const w of words as { level?: unknown; items?: unknown }[]) {
    if (typeof w?.level !== 'string' || !Array.isArray(w.items)) continue;
    for (const id of w.items) {
      if (typeof id !== 'string') continue;
      const had = out.get(id);
      if (had === undefined || LEVEL_ORDER.indexOf(w.level) < LEVEL_ORDER.indexOf(had)) out.set(id, w.level);
    }
  }
  return out;
}

/**
 * The tier of one item (audit 2026-10-25 CX-01). Course reuse alone made core words rare (إمّي, سنة, ناس at 5) and
 * Section 4 niche words core (مكيّف at 2), so the level word lists come first and reuse only orders within them:
 * an A1 word is 1 or 2, an A2 word 2 or 3; a word in no list is never better than 3; grammar is always 3; chunks and
 * frames keep their reuse tier. Items of the first units are never worse than 3.
 */
export function finalTier(rankTier: number, kind: Kind, level: string | undefined, isEarly: boolean): number {
  let tier: number;
  if (kind === 'grammar') tier = GRAMMAR_TIER;
  else if (level === 'A1') tier = rankTier <= 2 ? 1 : 2;
  else if (level === 'A2') tier = rankTier <= 2 ? 2 : 3;
  else if (kind === 'word') tier = Math.max(rankTier, UNLISTED_WORD_BEST_TIER);
  else tier = rankTier;
  return isEarly ? Math.min(tier, EARLY_UNIT_WORST_TIER) : tier;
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

/** Distinct lessons (+ checkpoints) and distinct units in which each lexicon item occurs. */
export function computeUsage(input: ScoreInput): Map<string, Usage> {
  const items = Object.values(input.lexicon);
  const patterns = new Map(items.map((it) => [it.id, patternsFor(it)] as const));
  const lessonsOf = new Map<string, Set<string>>();
  const unitsOf = new Map<string, Set<string>>();
  const hit = (id: string, occ: Occurrence) => {
    if (!input.lexicon[id]) return;
    (lessonsOf.get(id) ?? lessonsOf.set(id, new Set()).get(id)!).add(occ.lessonId);
    (unitsOf.get(id) ?? unitsOf.set(id, new Set()).get(id)!).add(occ.unitId);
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

  const out = new Map<string, Usage>();
  for (const item of items) out.set(item.id, { usage: lessonsOf.get(item.id)?.size ?? 0, spread: unitsOf.get(item.id)?.size ?? 0 });
  return out;
}

// ---- score and tiers ---------------------------------------------------------------------------------

/** "u03.l2" -> 3002; unparsable ids sort last. */
export function lessonOrdinal(id: string): number {
  const m = /^u(\d+)\.l(\d+)$/.exec(id);
  return m ? Number(m[1]) * 1000 + Number(m[2]) : Number.MAX_SAFE_INTEGER;
}

export function tierForRank(rank: number, total: number): number {
  const cuts = TIER_CUMULATIVE_SHARE.map((s) => Math.round(s * total));
  const i = cuts.findIndex((c) => rank < c);
  return i < 0 ? 5 : i + 1;
}

/** Scores every lexicon item and assigns tiers. Result is sorted by rank (best first). */
export function draftImportance(input: ScoreInput, opts: ScoreOptions = {}): ItemScore[] {
  const usage = computeUsage(input);
  const core = opts.coreFrameIds ?? new Set<string>();
  const early = new Set(opts.earlyUnits ?? input.units.slice(0, EARLY_UNIT_COUNT).map((u) => u.id));

  const scored = Object.values(input.lexicon).map((item) => {
    const u = usage.get(item.id) ?? { usage: 0, spread: 0 };
    const coreFrame = (item.kind === 'frame' || item.kind === 'chunk') && core.has(item.id);
    const kindBonus = KIND_BONUS[item.kind];
    return {
      id: item.id,
      kind: item.kind,
      introducedIn: item.introducedIn,
      usage: u.usage,
      spread: u.spread,
      kindBonus,
      coreFrame,
      score: u.usage + SPREAD_WEIGHT * u.spread + kindBonus + (coreFrame ? CORE_FRAME_BONUS : 0),
    };
  });

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      lessonOrdinal(a.introducedIn) - lessonOrdinal(b.introducedIn) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );

  return scored.map((s, rank) => {
    const rankTier = tierForRank(rank, scored.length);
    const isEarly = early.has(s.introducedIn.split('.')[0] ?? '');
    const level = opts.levelOf?.get(s.id);
    return { ...s, rank, rankTier, ...(level ? { level } : {}), tier: finalTier(rankTier, s.kind, level, isEarly) };
  });
}
