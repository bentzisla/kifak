/** Copy of the "הקול שלך" card (ADR 0016 §4). PURE. */

export const VOICE_TITLE = 'הקול שלך';
export const VOICE_INTRO = 'בתרגיל הדיבור האחרון של כל יחידה נשמרות ההקלטה הראשונה שלך והאחרונה. כך שומעים איך הערבית שלך משתפרת.';
/** The privacy sentence (also in docs/screens/profile.md). */
export const VOICE_PRIVACY = 'ההקלטות נשמרות רק במכשיר הזה: הן לא נשלחות לשום מקום. אפשר למחוק אותן בהגדרות, והן נמחקות גם באיפוס ההתקדמות.';
export const EARLY_VS_NOW = 'פעם ועכשיו';
export const PLAY_UNIT = 'השמעה';
export const STOP = 'עצירה';

/** What is playing now in a unit's sequence. */
export type VoicePart = 'model' | 'first' | 'latest' | 'early' | 'now';
export const PART_LABEL: Record<VoicePart, string> = {
  model: 'דובר ילידי',
  first: 'ההקלטה הראשונה שלך',
  latest: 'ההקלטה האחרונה שלך',
  early: 'פעם',
  now: 'עכשיו',
};

/** Unit numbers as the Learn tab shows them: units of section 0 have none, the others count from 1 in course order. */
export function unitNumbers(sections: readonly { id: number; units: readonly { id: string }[] }[]): Map<string, number | undefined> {
  const out = new Map<string, number | undefined>();
  let n = 0;
  for (const s of sections) for (const u of s.units) out.set(u.id, s.id === 0 ? undefined : ++n);
  return out;
}

/** "יחידה 3 · בשוק", or the title alone for a unit without a number. */
export function unitLine(number: number | undefined, title: string): string {
  return number === undefined ? title : `יחידה ${number} · ${title}`;
}

/** "18.10" (local day and month). */
export function shortDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getDate()}.${d.getMonth() + 1}`;
}

/** "הוקלט ב-12.10" for one recording, "הראשונה 12.10 · האחרונה 18.10" for two. */
export function datesLine(firstAt: number, latestAt: number | undefined): string {
  return latestAt === undefined ? `הוקלט ב-${shortDate(firstAt)}` : `הראשונה ${shortDate(firstAt)} · האחרונה ${shortDate(latestAt)}`;
}

/** Under "פעם ועכשיו": which two units are compared. */
export function earlyVsNowLine(early: string, now: string): string {
  return `ההקלטה הראשונה מ${early}, ליד האחרונה מ${now}`;
}
