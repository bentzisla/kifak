import type { Gender } from '@app/content-schema';
import { heG } from '@app/core';

/*
 * The Hebrew of the "what you know" card and the practice calendar on Profile (ADR 0016 §2, §4, §6: language terms,
 * what you can say and what is fading). Gendered with `{m|f}` and `heG`.
 */

export const knowledgeTitle = (gender: Gender): string => heG('מה {אתה יודע|את יודעת}', gender);

export const LEARNED_LABEL = 'מילים וביטויים שלמדת';
export const SOLID_LABEL = 'יציבות בזיכרון';
export const FADING_LABEL = 'מתחילות להישכח';

/** Shown instead of the numbers before the first lesson. */
export const NOTHING_LEARNED = 'אחרי השיעור הראשון יופיע כאן מה למדת.';

/** The hint under the numbers when something is fading: where to strengthen it. */
export function fadingHint(fading: number): string | null {
  if (fading <= 0) return null;
  return fading === 1 ? 'מילה אחת מתחילה להישכח: חזרה קצרה בתרגול תחזק אותה.' : `${fading} מילים מתחילות להישכח: חזרה קצרה בתרגול תחזק אותן.`;
}

/** "What you said aloud" over the last seven days. */
export function spokenLine(spoken: number): string {
  if (spoken <= 0) return 'ב-7 הימים האחרונים עוד לא ענית בקול על תרגילי דיבור.';
  return spoken === 1 ? 'ענית בקול על תרגיל דיבור אחד ב-7 הימים האחרונים.' : `ענית בקול על ${spoken} תרגילי דיבור ב-7 הימים האחרונים.`;
}

/** The collapsible list of the completed units' can-do lines. */
export const canDoTitle = (gender: Gender): string => heG('מה {אתה יכול|את יכולה} לעשות', gender);

export function canDoCount(units: number): string {
  return units === 1 ? 'מיחידה אחת שסיימת' : `מ-${units} יחידות שסיימת`;
}

export const PRACTICE_CALENDAR_TITLE = 'ימי תרגול';
export const PRACTICE_CALENDAR_LEGEND = 'ריבוע מלא הוא יום שתרגלת בו. כמה דקות ברוב הימים עובדות טוב יותר מהרבה זמן ביום אחד.';
