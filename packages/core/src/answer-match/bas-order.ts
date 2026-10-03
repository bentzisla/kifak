/**
 * Restrictive بس ("only") has two natural slots in a clause. Other words stay put.
 *
 * Licensed slots, when the authored order is already one of them:
 *  - immediately after a complement-taking head (بدّي بس قهوة)
 *  - at the end of that same clause (بدّي قهوة بس)
 * A one-word phrase accepts both sides (قهوة بس / بس قهوة).
 *
 * Clause-initial بس ("but") is a different construction and is not rewritten.
 * A clause that contains ما / مش / لأ / لا is not rewritten: ما في حليب بس
 * does not license ما في بس حليب ("not only" / a different scope).
 * Clauses are split on sentence punctuation before the check, so
 * ما في حليب. بدّي قهوة بس still licenses بدّي بس قهوة in the second clause.
 */
import { normalizeArabic } from './arabic';
import { normalizeTranslit } from './translit';

export type AnswerScript = 'ar' | 'translit';

const AR_HEADS = new Set([
  'بدي', 'بدك', 'بدو', 'بدها', 'بدنا', 'بدكم', 'بدهم',
  'في',
  'عندي', 'عندك', 'عنده', 'عندها', 'عندنا', 'عندكم', 'عندهم',
]);

const HE_HEADS = new Set([
  'בדי', 'בדכ', 'בדו', 'בדהא', 'בדנא', 'בדכמ', 'בדהמ',
  'פי',
  'ענדי', 'ענדכ', 'ענדו', 'ענדהא', 'ענדנא', 'ענדכמ', 'ענדהמ',
]);

const AR_NEGATION = new Set(['ما', 'مش', 'لا', 'مو']);
const HE_NEGATION = new Set(['מא', 'מש', 'לא', 'לאא', 'מו']);

const CLAUSE_SPLIT = /(\s*[.!?؟،,;؛:\n]+\s*)/u;

function normToken(token: string, mode: AnswerScript): string {
  return mode === 'ar' ? normalizeArabic(token) : normalizeTranslit(token);
}

/** Drop one leading "and" so وبدّي / ובדי still counts as the predicate. */
function bareHead(token: string, mode: AnswerScript): string {
  const n = normToken(token, mode);
  return mode === 'ar' ? n.replace(/^و/, '') : n.replace(/^ו/, '');
}

function isHead(token: string, mode: AnswerScript): boolean {
  const key = bareHead(token, mode);
  return mode === 'ar' ? AR_HEADS.has(key) : HE_HEADS.has(key);
}

function isNegation(token: string, mode: AnswerScript): boolean {
  const n = normToken(token, mode);
  return mode === 'ar' ? AR_NEGATION.has(n) : HE_NEGATION.has(n);
}

function isBas(token: string, mode: AnswerScript): boolean {
  const n = normToken(token, mode);
  if (mode === 'ar') return n === 'بس';
  return n === 'בס' || n === 'באס';
}

function tokensOf(body: string): string[] {
  return body.split(/\s+/).filter(Boolean);
}

function sameTokens(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((t, i) => t === b[i]);
}

/**
 * Token orders that differ from `words` only by where بس sits.
 * `null` when this clause does not license a move (keep the authored order only).
 */
function licensedOrders(words: string[], particleAt: number, mode: AnswerScript): string[][] | null {
  const particle = words[particleAt]!;
  const rest = words.filter((_, i) => i !== particleAt);
  if (rest.some((w) => isNegation(w, mode))) return null;

  const orders: string[][] = [];
  const add = (toks: string[]) => {
    if (!orders.some((o) => sameTokens(o, toks))) orders.push(toks);
  };

  if (rest.length === 1 && !isHead(rest[0]!, mode)) {
    add([rest[0]!, particle]);
    add([particle, rest[0]!]);
  }

  const headIdx = rest.findIndex((w) => isHead(w, mode));
  if (headIdx >= 0 && headIdx < rest.length - 1) {
    const prefix = rest.slice(0, headIdx);
    const head = rest[headIdx]!;
    const comp = rest.slice(headIdx + 1);
    add([...prefix, head, particle, ...comp]);
    add([...prefix, head, ...comp, particle]);
  }

  if (!orders.some((o) => sameTokens(o, words))) return null;
  return orders;
}

function variantsForClause(body: string, mode: AnswerScript): string[] {
  const words = tokensOf(body);
  if (words.length === 0) return [body];
  const basAt = words.flatMap((w, i) => (isBas(w, mode) ? [i] : []));
  if (basAt.length !== 1) return [body];
  const orders = licensedOrders(words, basAt[0]!, mode);
  if (!orders) return [body];
  const authored = words.join(' ');
  return orders.map((toks) => {
    const joined = toks.join(' ');
    return joined === authored ? body : joined;
  });
}

function cartesian(lists: string[][]): string[][] {
  let acc: string[][] = [[]];
  for (const list of lists) {
    const next: string[][] = [];
    for (const prefix of acc) for (const item of list) next.push([...prefix, item]);
    acc = next;
  }
  return acc;
}

/** Authored string first, then the same words with بس in each other licensed slot. */
export function basOrderVariants(text: string, mode: AnswerScript): string[] {
  if (!text.trim()) return [text];
  const parts = text.split(CLAUSE_SPLIT);
  const bodies: string[] = [];
  const seps: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 0) bodies.push(parts[i] ?? '');
    else seps.push(parts[i] ?? '');
  }
  const combos = cartesian(bodies.map((b) => variantsForClause(b, mode)));
  const out: string[] = [];
  const push = (s: string) => {
    if (!out.includes(s)) out.push(s);
  };
  push(text);
  for (const combo of combos) {
    let s = '';
    for (let i = 0; i < combo.length; i++) s += (combo[i] ?? '') + (seps[i] ?? '');
    push(s);
  }
  return out;
}

/**
 * Candidates for typed answers. Transliteration also accepts באס for בס
 * (learners often write the short a with alef; authored heTranslit stays בַּס).
 */
export function expandBasAnswers(text: string, mode: AnswerScript): string[] {
  const orders = basOrderVariants(text, mode);
  if (mode !== 'translit') return orders;
  const out = [...orders];
  for (const v of orders) {
    const toks = v.split(/\s+/);
    let changed = false;
    const swapped = toks.map((t) => {
      const n = normalizeTranslit(t);
      if (n === 'בס') {
        changed = true;
        return 'באס';
      }
      if (n === 'באס') {
        changed = true;
        return 'בס';
      }
      return t;
    });
    if (!changed) continue;
    const s = swapped.join(' ');
    if (!out.includes(s)) out.push(s);
  }
  return out;
}
