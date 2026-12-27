import type { Exercise, LexiconItem } from '@app/content-schema';
import type { WordDiff } from '@app/core';

import { isArabicAnswer } from './arabicAnswer';

/**
 * Height budget of the feedback sheet's scrolling body (the "למה?" explanation, the correct answer, diffs).
 *
 * The sheet sits under the exercise's own ScrollView, which holds what the answer revealed (the Arabic with its
 * translation). A fixed 340 px body plus a milestone title that wraps to two lines (a streak badge shares the row)
 * made the sheet taller than the space left on a small phone: the exercise area collapsed and the sheet's bottom
 * was pushed off screen. The body now takes at most this share of the window and scrolls beyond it.
 */
export const FEEDBACK_BODY_MAX = 340;
export const FEEDBACK_BODY_WINDOW_SHARE = 0.3;

export function feedbackBodyMaxHeight(windowHeight: number): number {
  if (!Number.isFinite(windowHeight) || windowHeight <= 0) return FEEDBACK_BODY_MAX;
  return Math.min(FEEDBACK_BODY_MAX, Math.round(windowHeight * FEEDBACK_BODY_WINDOW_SHARE));
}

/** The body's share of the window once the sheet is dragged up by its handle: the title, the button and a strip of the exercise still fit. */
export const FEEDBACK_BODY_TALL_SHARE = 0.62;

/** The body's height at the top of a drag (Ben, 2026-12-27): all of `content` when it fits, else the tall share of the window. */
export function feedbackBodyTallHeight(windowHeight: number, content: number): number {
  return Math.max(feedbackBodyMaxHeight(windowHeight), Math.min(content, Math.round(windowHeight * FEEDBACK_BODY_TALL_SHARE)));
}

/** What the feedback sheet needs to know to decide on its "correct answer" card. */
export interface AnswerCardInput {
  kind: string;
  verdict: 'correct' | 'almost' | 'wrong';
  /** The kind of answer the learner gave (`typed` gets its own diff cards when almost). */
  answerKind?: string;
  skipped?: boolean;
  /** `speak_respond`: how many expected answers it lists. */
  expectedCount?: number;
  /** `CheckResult.matched`: which of them the learner said. */
  matched?: number;
  /** `CheckResult.dialect`: a correct answer in a spoken variant of the taught form, which the card then shows. */
  dialect?: boolean;
}

/**
 * The label of the feedback sheet's "correct answer" card, or null when it shows none. A wrong answer, and an almost one
 * that has no diff cards, show the answer. Decision D4 (2026-10-25 audit, PLY-02): a correct `speak_respond` always
 * shows its model answer too, so a learner who answered without the recognizer ("I said it right") still sees and hears
 * it; "תשובה אפשרית" when several answers are listed and it is not known which one was said. match_pairs and dialogue
 * have their own cards. A correct answer in a spoken variant (ـكم for the taught ـكو) shows the taught form beside the
 * "גם ככה נכון" note.
 */
export function answerCardLabel(x: AnswerCardInput): string | null {
  if (x.kind === 'match_pairs' || x.kind === 'dialogue') return null;
  if (x.verdict === 'wrong') return 'התשובה הנכונה';
  if (x.verdict === 'correct' && x.dialect) return 'הצורה שלמדנו';
  if (x.verdict === 'almost') return x.answerKind === 'typed' ? null : 'התשובה הנכונה';
  if (x.kind !== 'speak_respond' || x.skipped) return null;
  return (x.expectedCount ?? 1) > 1 && x.matched === undefined ? 'תשובה אפשרית' : 'התשובה הנכונה';
}

/**
 * The Hebrew meaning a dictation shows after its check (Ben's report 2026-10-28, u12.l9: a correct answer showed nothing):
 * the authored `meaningHe`, else the item's first meaning when the audio is an item id. Undefined for other kinds.
 */
export function listenMeaning(exercise: Exercise, lexicon: Readonly<Record<string, LexiconItem>>): string | undefined {
  if (exercise.kind !== 'listen_type') return undefined;
  const authored = exercise.meaningHe?.trim();
  if (authored) return authored;
  return typeof exercise.audio === 'string' ? lexicon[exercise.audio]?.he[0] : undefined;
}

/** How many word changes the feedback sheet spells out; more than that and the marked words say it better. */
export const WORD_CHANGE_LINES_MAX = 3;

/**
 * The plain-language lines under a typed answer that was almost or wrong (Ben, 2026-11-02: a bare "החסר: و" did not say
 * that the و was the end of وإنتو): which word was written instead of which, which word is missing, extra or out of place, which word
 * is written as one (or as two), and a note when a word addresses one person where the answer addresses several (or the
 * reverse). Hebrew copy with `{ar:…}` marks
 * (a transliteration word is `{b:…}`), for `AppText`. Empty when the answer has too many changes to list
 * (`WORD_CHANGE_LINES_MAX`): the marked words carry it alone then.
 */
export function wordChangeLines(words: readonly WordDiff[] | undefined, verb: 'כתבת' | 'בחרת' = 'כתבת'): string[] {
  if (!words) return [];
  // A moved word is one change, told where the learner put it.
  const changes = words.filter((w) => w.type !== 'same' && !(w.type === 'missing' && w.moved));
  if (changes.length === 0 || changes.length > WORD_CHANGE_LINES_MAX) return [];
  const mark = (w: string) => (isArabicAnswer(w) ? `{ar:${w}}` : `{b:${w}}`);
  const lines: string[] = [];
  for (const w of changes) {
    if (w.type === 'changed') {
      lines.push(`${verb} ${mark(w.typed)} במקום ${mark(w.expected)}`);
      if (w.addressNumber === 'sg') lines.push(`${mark(w.typed)} פונה לאדם אחד, וכאן פונים לכמה אנשים`);
      if (w.addressNumber === 'pl') lines.push(`${mark(w.typed)} פונה לכמה אנשים, וכאן פונים לאדם אחד`);
    } else if (w.type === 'missing') lines.push(`חסרה המילה ${mark(w.expected)}`);
    else if (w.type === 'extra' && w.moved) lines.push(`המילה ${mark(w.typed)} נכונה, אבל לא במקום הזה במשפט`);
    else if (w.type === 'extra') lines.push(`המילה ${mark(w.typed)} מיותרת`);
    // The same letters with a space too many or too few (learner report 2026-12-20: اربع مية for أربعمية).
    else if (w.type === 'split') lines.push(`${mark(w.expected)} נכתבת כמילה אחת, בלי רווח`);
    else if (w.type === 'joined') lines.push(`${mark(w.expected)} נכתבות כשתי מילים, עם רווח ביניהן`);
  }
  return lines;
}
