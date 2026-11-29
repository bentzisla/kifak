import type { DialectRule } from '@app/core';

/**
 * Why a correct typed answer in a spoken variant of the taught form is also right (core `dialectRulesUsed`): the
 * feedback sheet's "גם ככה נכון" note, one line per rule. Hebrew copy with `{ar:…}` marks. Ben, 2026-11-06: the learner
 * should hear the reason behind a form (the م of ـكم swallowed in speech) at the moment it matters, not only that both
 * forms count. The claims are drafts waiting on a native reviewer (docs/native-review-backlog.md, D17).
 */
export const DIALECT_NOTES: Record<DialectRule, string> = {
  pluralSuffix:
    'הסיומת "שלכם" היא במקור {ar:ـكم}, ובהרבה מהדיבור הפלסטיני ה-م שבסוף נבלעת ונשאר {ar:ـكو}. גם במקום {ar:ـهم} ("שלהם") אומרים הרבה {ar:ـهن}. שתי הצורות נכונות ונשמעות ברחוב.',
  future:
    '{ar:رح} הוא קיצור של {ar:راح} ("הלך"), ושניהם מסמנים עתיד ("הולך ל-"). בדיבור מהיר שומעים בעיקר {ar:رح}, ושתי הצורות נכונות.',
  negation:
    'בדיבור מוסיפים הרבה פעמים {ar:ش} בסוף המילה השלולה ({ar:ما بحكي} ← {ar:ما بحكيش}), ולפעמים מוותרים בכלל על {ar:ما} ({ar:بحكيش}). כל הצורות אומרות "לא".',
  last: '{ar:اللي فات} ("שעבר"), {ar:الماضي} ו-{ar:هداك} ("ההוא") אומרים כאן אותו דבר: השבוע או החודש שעבר.',
  when: '{ar:إيمتى} ו-{ar:وينتا} שתיהן "מתי". הקורס מלמד את {ar:إيمتى}, ואת {ar:وينتا} שומעים הרבה בגליל. שתיהן נכונות.',
  keefHaal: '{ar:كيفك} הוא קיצור של {ar:كيف حالك} ("איך המצב שלך"). שתיהן נכונות, והקצרה נפוצה יותר בדיבור.',
};

/** The note lines for the rules a correct answer used, in the rules' order, without repeats. */
export function dialectNoteLines(rules: readonly DialectRule[] | undefined): string[] {
  return [...new Set(rules ?? [])].map((r) => DIALECT_NOTES[r]);
}
