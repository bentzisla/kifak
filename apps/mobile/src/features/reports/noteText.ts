import { PROBLEM_REPORT_LIMITS } from '@app/sync-protocol';

import { clip, plainHe, tipSummary, type TipText } from './describe';

/**
 * Adds `text` (the reported tip or question) to the report's note so the learner can write next to it ("העתקה להערה"):
 * on a new line after what is already there, in quotation marks, cut to what still fits the note limit. Returns the note
 * unchanged when nothing fits.
 */
export function appendToNote(note: string, text: string, max: number = PROBLEM_REPORT_LIMITS.note): string {
  const body = text.trim();
  if (body === '') return note;
  const head = note.trim() === '' ? '' : `${note.trimEnd()}\n`;
  const room = max - head.length - 2;
  if (room < 8) return note;
  return `${head}"${clip(body, room)}"`;
}

/** What the sheet copies for a tip (title and body as one plain line) or for an exercise (its prompt as the report sends it). */
export function copyableText(facts: { tip?: TipText; prompt?: string } | undefined): string {
  if (!facts) return '';
  if (facts.tip) return tipSummary(facts.tip);
  return plainHe(facts.prompt ?? '');
}
