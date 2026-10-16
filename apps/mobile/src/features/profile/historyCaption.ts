/** The plain-language text around the XP history chart (profile). Pure, unit-tested in `historyCaption.test.ts`. */

/** What the bars are, shown above the 30-day chart (the 7-day tab has its own labelled bars). */
export const HISTORY_LEGEND = 'כל עמודה היא יום אחד, וגובהה הוא ה-XP שנצבר באותו יום. העמודה של היום מודגשת, ויום בלי לימוד הוא פס אפור קטן.';

/** The peak under the chart's top edge ("the tallest bar is N XP"); undefined when nothing was earned. */
export function historyPeakLabel(maxXp: number): string | undefined {
  return maxXp > 0 ? `היום הכי חזק: ${maxXp} XP` : undefined;
}

/** One sentence with the total of the range and how many of its days had learning. */
export function historySummary(total: number, activeDays: number, range: number): string {
  if (total <= 0) return `עוד לא נצבר XP ב-${range} הימים האחרונים.`;
  const days = activeDays === 1 ? 'ביום אחד של לימוד' : `ב-${activeDays} ימים של לימוד`;
  return `ב-${range} הימים האחרונים נצברו ${total} XP, ${days}.`;
}

/** The screen-reader description of the 30-day chart. */
export function historyA11y(total: number, activeDays: number, range: number): string {
  return `${HISTORY_LEGEND} ${historySummary(total, activeDays, range)}`;
}
