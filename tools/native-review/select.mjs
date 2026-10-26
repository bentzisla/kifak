// Picks and orders the lexicon items for the audio-first native review page (audit 2026-10-25, SRC-10/SRC-11, W3-1).
// Pure: takes the compiled course (generated/content/course.json), returns cards. The clip keys come from the same walk
// as the app and tools/tts-azure/manifest.mjs, so the clip on a card is the clip the learner hears.
import { lineClip } from '../../packages/core/src/tts/ttsKey.ts';
import { createWalker } from '../tts-azure/walk.mjs';

/** Importance 1 = everyday core … 5 = rare (docs/05 §2); a missing importance counts as 3. */
export const TIER_WEIGHT = { 1: 5, 2: 4, 3: 3, 4: 2, 5: 1 };

const HARAKAT = /[ً-ْٰـ]/g;

/** Folds Arabic for "does this line contain the item": no harakat or tatweel, one alef, ة = ه, punctuation = space. */
export function foldArabic(s) {
  return ` ${String(s)
    .replace(HARAKAT, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/[^ء-ي\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()} `;
}

/** The forms of an item a line may contain: each "A / B" alternative and each gender form; a frame by its longest fixed part. */
export function itemForms(item) {
  const texts = [item.text?.ar, item.text?.byGender?.m?.ar, item.text?.byGender?.f?.ar].filter(Boolean);
  const forms = new Set();
  for (const t of texts) {
    for (const alt of t.split(' / ')) {
      const parts = alt.split(/_+/).map((p) => foldArabic(p).trim()).filter((p) => p.length >= 2);
      if (parts.length === 0) continue;
      forms.add(parts.reduce((a, b) => (b.length > a.length ? b : a)));
    }
  }
  return [...forms];
}

/**
 * A matcher for one folded form (Arabic letters and spaces only): a phrase must occur as is; a word of three letters or
 * more may also carry the clitics of spoken Palestinian (و ب ل, the article, a pronoun suffix): دان matches داني, بيت
 * matches بالبيت. Approximate by design: it ranks the review, it does not grade anything.
 */
export function formMatcher(form) {
  if (form.includes(' ') || form.length < 3) return (folded) => folded.includes(` ${form} `);
  const re = new RegExp(` (?:[وبل])?(?:ال)?${form}(?:ي|ك|ه|و|ها|نا|كم|هم|ني|ين|ات|يك|كي)? `);
  return (folded) => re.test(folded);
}

/** Every string value equal to a lexicon id under `node` (exercise `item`, `items`, `prompt: <id>` …), counted once per id. */
function referencedIds(node, ids, out = new Set()) {
  if (typeof node === 'string') {
    if (ids.has(node)) out.add(node);
  } else if (Array.isArray(node)) {
    for (const x of node) referencedIds(x, ids, out);
  } else if (node && typeof node === 'object') {
    for (const v of Object.values(node)) referencedIds(v, ids, out);
  }
  return out;
}

/**
 * One card per lexicon item, ranked by importance × exposure (highest first; ties by introduction order).
 * - `refs`: exercises (lessons and checkpoints) whose data names the item id;
 * - `lines`: distinct playable Arabic lines outside the lexicon that contain one of its forms;
 * - `score` = TIER_WEIGHT[importance] × (1 + refs + lines).
 * Each card carries the item's own clip(s) (`m`, and `f` when the forms differ) and up to `examples` short example lines.
 *
 * @param course compiled course.json
 * @param opts `{ unit?: 'u16' | string[], first?: string[], examples?: number }`: `unit` keeps items introduced in those
 *   units; `first` puts these ids at the top in the given order (e.g. the questions in docs/curriculum/decisions.md).
 */
export function buildCards(course, opts = {}) {
  const examplesPerCard = opts.examples ?? 2;
  const lexicon = course.lexicon ?? {};
  const ids = new Set(Object.keys(lexicon));
  const order = new Map();
  for (const unit of course.units ?? []) {
    for (const lessonId of unit.lessons ?? Object.keys(unit.lessonsData ?? {})) if (!order.has(lessonId)) order.set(lessonId, order.size);
  }

  // Exercise references.
  const refs = new Map();
  const bump = (id) => refs.set(id, (refs.get(id) ?? 0) + 1);
  for (const unit of course.units ?? []) {
    for (const lesson of Object.values(unit.lessonsData ?? {})) for (const ex of lesson.exercises ?? []) for (const id of referencedIds(ex, ids)) bump(id);
    if (unit.checkpoint) for (const ex of unit.checkpoint.exercises ?? [unit.checkpoint]) for (const id of referencedIds(ex, ids)) bump(id);
  }

  // Item clips and every playable line outside the lexicon, from the app's own walk.
  const itemClips = new Map(); // id -> { m?: {key, ar, heTranslit}, f?: ... }
  const lines = new Map(); // folded ar -> { ar, heTranslit, key }
  createWalker(course, (learner, text, source, voice) => {
    const clip = lineClip(text, learner, voice);
    if (!clip.ttsText.trim()) return;
    const ar = (text.byGender?.[learner]?.ar ?? text.ar).trim();
    const heTranslit = (text.byGender?.[learner]?.heTranslit ?? text.heTranslit).trim();
    if (source.startsWith('lexicon:')) {
      const id = source.slice('lexicon:'.length);
      const clips = itemClips.get(id) ?? {};
      if (!clips[learner]) clips[learner] = { key: clip.key, ar, heTranslit };
      itemClips.set(id, clips);
      return;
    }
    const folded = foldArabic(ar);
    if (!lines.has(folded)) lines.set(folded, { ar, heTranslit, key: clip.key });
  }).course();
  const lineList = [...lines.entries()];

  let wanted = Object.values(lexicon);
  if (opts.unit) {
    const units = new Set([opts.unit].flat());
    wanted = wanted.filter((i) => units.has(String(i.introducedIn ?? '').split('.')[0]));
  }

  const cards = wanted.map((item) => {
    const forms = itemForms(item);
    // A frame or grammar point is counted by the exercises that name it; matching its fixed part would count its head word.
    const matchers = item.kind === 'word' || item.kind === 'chunk' ? forms.map(formMatcher) : [];
    const hits = matchers.length === 0 ? [] : lineList.filter(([folded]) => matchers.some((m) => m(folded)));
    const examples = hits
      .map(([, l]) => l)
      .filter((l) => foldArabic(l.ar).trim() !== foldArabic(item.text?.ar ?? '').trim())
      // Lines with the plain form first (before ones that only match with a clitic), then the shortest.
      .map((l) => ({ l, plain: forms.some((f) => foldArabic(l.ar).includes(` ${f} `)) ? 0 : 1 }))
      .sort((a, b) => a.plain - b.plain || a.l.ar.length - b.l.ar.length || (a.l.ar < b.l.ar ? -1 : 1))
      .map((x) => x.l)
      .slice(0, examplesPerCard);
    const clips = itemClips.get(item.id) ?? {};
    const audio = [clips.m, clips.f && clips.f.key !== clips.m?.key ? clips.f : undefined].filter(Boolean);
    const importance = item.importance ?? 3;
    const r = refs.get(item.id) ?? 0;
    return {
      id: item.id,
      kind: item.kind,
      ar: item.text?.ar ?? '',
      heTranslit: item.text?.heTranslit ?? '',
      byGender: item.text?.byGender,
      he: item.he ?? [],
      hearAlso: (item.hearAlso ?? []).map((h) => ({ ar: h.ar, heTranslit: h.heTranslit, region: h.region })),
      introducedIn: item.introducedIn,
      importance,
      refs: r,
      lines: hits.length,
      score: (TIER_WEIGHT[importance] ?? 3) * (1 + r + hits.length),
      audio,
      examples,
    };
  });

  const intro = (c) => order.get(c.introducedIn) ?? Number.MAX_SAFE_INTEGER;
  cards.sort((a, b) => b.score - a.score || intro(a) - intro(b) || (a.id < b.id ? -1 : 1));
  if (opts.first?.length) {
    const firstIdx = new Map(opts.first.map((id, i) => [id, i]));
    const head = cards.filter((c) => firstIdx.has(c.id)).sort((a, b) => firstIdx.get(a.id) - firstIdx.get(b.id));
    return [...head, ...cards.filter((c) => !firstIdx.has(c.id))];
  }
  return cards;
}

/** Splits ranked cards into batches of `size` (default 50), numbered from 1. */
export function batches(cards, size = 50) {
  const out = [];
  for (let i = 0; i < cards.length; i += size) out.push({ number: out.length + 1, cards: cards.slice(i, i + size) });
  return out;
}
