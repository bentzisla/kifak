import type { Level } from '@app/core';

/** What each level means in real, spoken life. Short, concrete, no jargon. */
export const MEANING: Record<Level, string> = {
  'Pre-A1': 'מכירים את הצלילים ואת המילים הראשונות.',
  A1: 'אפשר לברך, להציג את עצמך ולבקש דברים פשוטים.',
  A2: 'אפשר לנהל שיחה קצרה על היום-יום: אוכל, דרכים, תוכניות ומה קרה אתמול.',
  B1: 'אפשר להסתדר ברוב המצבים של היום-יום, לספר חוויה ולהסביר דעה בקצרה.',
  B2: 'שיחה שוטפת עם דוברי ערבית על מגוון נושאים, בלי להתאמץ.',
};

/** One level's can-do lines (ADR 0027 §3): what a speaker at the level understands, says in a conversation, and tells. */
export type CanDo = { listening: string; interaction: string; production: string };

/**
 * What a speaker at each level can do in spoken Palestinian Arabic, from the CEFR self-assessment grid (Council of Europe:
 * listening, spoken interaction, spoken production), in plain Hebrew. A description of the level, not of the learner.
 */
export const CAN_DO: Partial<Record<Level, CanDo>> = {
  'Pre-A1': {
    listening: 'לזהות מילים בודדות ומוכרות: ברכות, מספרים, תודה ובבקשה.',
    interaction: 'לברך, להודות ולענות במילה או שתיים.',
    production: 'לומר שם ומאיפה באים.',
  },
  A1: {
    listening: 'להבין מילים וביטויים מוכרים על עצמך, על המשפחה ועל מה שסביבך, כשמדברים לאט וברור.',
    interaction: 'לשאול ולענות על שאלות פשוטות על צרכים מיידיים ונושאים מוכרים, כשהצד השני מוכן לחזור, להאט ולעזור.',
    production: 'לתאר במשפטים פשוטים איפה גרים ואת האנשים שמכירים.',
  },
  A2: {
    listening: 'להבין משפטים ומילים נפוצות על מה שהכי קרוב: משפחה, קניות, הסביבה והעבודה.',
    interaction: 'להסתדר במשימות שגרתיות שצריך בהן להחליף מידע פשוט, ולנהל שיחה חברתית קצרה, גם אם עוד קשה להחזיק אותה לבד.',
    production: 'לתאר בשורה של משפטים פשוטים את המשפחה, את המגורים, את הלימודים ואת העבודה.',
  },
  B1: {
    listening: 'להבין את העיקר בדיבור ברור על נושאים מוכרים מהעבודה, מהלימודים ומהפנאי.',
    interaction: 'להסתדר ברוב המצבים של היום-יום, ולהיכנס בלי הכנה לשיחה על משפחה, תחביבים, עבודה, נסיעות ואקטואליה.',
    production: 'לספר חוויה או אירוע, לתאר תקוות ותוכניות, ולהסביר בקצרה דעה.',
  },
  B2: {
    listening: 'להבין דיבור ארוך ודיון, את רוב החדשות ואת רוב הסרטים בערבית מדוברת.',
    interaction: 'לדבר בשטף ובספונטניות כך ששיחה רגילה עם דוברי ערבית אפשרית בלי מאמץ לאף צד, ולהשתתף בדיון ולהגן על עמדה.',
    production: 'לתאר בפירוט מגוון נושאים ולהסביר עמדה עם היתרונות והחסרונות.',
  },
};

/** What each level means for a Hebrew speaker who learned spoken Arabic in Israel (ADR 0027 §3). */
export const IN_ISRAEL: Partial<Record<Level, string>> = {
  'Pre-A1': 'ברכה בערבית לשכן, לנהג או לקופאית כמעט תמיד מתקבלת בחיוך, גם כשהשיחה עוברת מיד לעברית.',
  A1: 'אפשר לקנות בשוק, להזמין בבית קפה, לשאול דרך ולעשות היכרות קצרה עם עמית או שכן. אנשים יאטו ויעזרו, אבל לרוב צריך לבקש שיחזרו, והשיחה האמיתית עוד בעברית.',
  A2: 'אפשר לסדר עניין בטלפון עם בעל מקצוע, לספר לעמית על סוף השבוע ולבקר משפחה ערבית בלי לפספס את הברכות והנימוסים. שיחה מהירה בין שני דוברים, ברדיו או בקבוצת וואטסאפ, עוד קשה לעקוב אחריה.',
  B1: 'אפשר לנהל את רוב השיחות עם עמיתים, שכנים וחברים בערבית בלי לעבור לעברית, ולהבין את העיקר כשהם מדברים ביניהם. ישמעו שהערבית נלמדה, אבל השיחה זורמת.',
  B2: 'אפשר לעבוד בערבית: ישיבות, לקוחות או מטופלים, ויכוח ידידותי. אפשר לעקוב אחרי חברים ערבים בקצב שלהם ולהיות חלק מהשיחה. לרמה הזאת צריך גם הרבה שעות של שיחה אמיתית מחוץ לאפליקציה.',
};

/** Keep Latin level names (and arrows) in their own left-to-right run inside Hebrew text. */
export const iso = (s: string) => `⁦${s}⁩`;

/**
 * "יום או יומיים", "כשבועיים", "3 חודשים", "כשנה וחצי", "כ-8 שנים". Under a month it counts days or weeks, so one lesson
 * left never reads as "less than a month" (Ben's report 2026-11-24 on the level screen).
 */
export function formatMonths(months: number): string {
  if (months < 1) {
    const days = Math.max(1, Math.round(months * 30));
    if (days <= 2) return 'יום או יומיים';
    if (days < 7) return `כ-${days} ימים`;
    const weeks = Math.round(days / 7);
    return weeks <= 1 ? 'כשבוע' : weeks === 2 ? 'כשבועיים' : `כ-${weeks} שבועות`;
  }
  if (months < 12) {
    const m = Math.round(months);
    return m === 1 ? 'חודש' : m === 2 ? 'חודשיים' : `${m} חודשים`;
  }
  const years = Math.round((months / 12) * 2) / 2;
  if (years === 1) return 'כשנה';
  if (years === 1.5) return 'כשנה וחצי';
  if (years === 2) return 'כשנתיים';
  return Number.isInteger(years) ? `כ-${years} שנים` : `כ-${Math.floor(years)} שנים וחצי`;
}

/** "דקה אחת", "שתי דקות", "12 דקות". */
export function formatPaceMinutes(minutes: number): string {
  const rounded = minutes < 5 ? Math.round(minutes * 10) / 10 : Math.round(minutes);
  if (rounded === 1) return 'דקה אחת';
  if (rounded === 2) return 'שתי דקות';
  return `${rounded} דקות`;
}

/**
 * The line under the level map for a level whose word list still has words no lesson teaches (ADR 0027 §2): how many,
 * and how many of them must still come into the course before the level can be proven at all. A level is proven at
 * `PROVEN_LEVEL_SHARE` of its words, so `untaughtAllowed` of them may stay untaught (core's `levelWordsRows`).
 */
export function levelGapText(r: { level: string; words: number; untaught: number; untaughtAllowed: number; missingToProve: number }): string {
  const lv = iso(r.level);
  const one = r.untaught === 1;
  const head = `ברשימת המילים של ${lv} יש ${one ? 'מילה אחת' : r.untaught} מתוך ${r.words} שהקורס עוד לא מלמד.`;
  const allowed =
    r.untaughtAllowed === 0 ? 'אף מילה לא יכולה לחסור' : r.untaughtAllowed === 1 ? 'רק מילה אחת יכולה לחסור' : `עד ${r.untaughtAllowed} יכולות לחסור`;
  const comes = one ? 'היא תיכנס' : 'הן ייכנסו';
  if (r.missingToProve > 0) {
    let need: string;
    if (r.missingToProve === r.untaught) need = one ? 'היא צריכה להיכנס לקורס' : 'כולן צריכות להיכנס לקורס';
    else if (r.missingToProve === 1) need = 'עוד אחת מהן צריכה להיכנס לקורס';
    else need = `עוד ${r.missingToProve} מהן צריכות להיכנס לקורס`;
    return `${head} כדי שאפשר יהיה להוכיח את ${lv}, ${need} (${allowed}). ${comes} בשיעורים חדשים.`;
  }
  return `${head} ${one ? 'היא לא מונעת' : 'הן לא מונעות'} להוכיח את ${lv} (${allowed}), ו${comes} בשיעורים חדשים.`;
}

/** 0..1 -> "40%" (clamped). */
export function percentHe(fraction: number): string {
  return `${Math.round(Math.max(0, Math.min(1, fraction)) * 100)}%`;
}

/** Short names for the ladder, as the mockup's "הרמה שלי". */
export const LADDER_NAME: Record<string, string> = {
  'Pre-A1': 'בתחילת הדרך',
  A1: 'מתחיל · שיחה ראשונה',
  A2: 'מסתדר בחיי היום-יום',
  B1: 'מסתדר ברוב המצבים',
  B2: 'שיחה חופשית',
};

/** The daily goal the app recommends (ADR 0028 §4). */
export const RECOMMENDED_GOAL_MINUTES = 15;

/**
 * What a daily goal means in time (ADR 0028 §4): the months to the end of the next level's material at that many
 * minutes a day, then the recommendation. 5 minutes is said plainly: it keeps a habit and moves slowly. It names the
 * next level only: its lessons are written, while the time to B2 rests on units that are still planned.
 */
export function goalPaceText(minutes: number, est: { nextLevel?: string | undefined; lessonsToNext: number; monthsToNext: number }): string {
  const advice =
    minutes < 10
      ? `${formatPaceMinutes(minutes)} ביום שומרות על הרגל, אבל ההתקדמות איטית. ההמלצה: ${RECOMMENDED_GOAL_MINUTES} דקות.`
      : minutes === RECOMMENDED_GOAL_MINUTES
        ? 'זה היעד המומלץ.'
        : minutes < RECOMMENDED_GOAL_MINUTES
          ? `ההמלצה: ${RECOMMENDED_GOAL_MINUTES} דקות ביום.`
          : '';
  if (!est.nextLevel || est.lessonsToNext <= 0) return advice;
  const time = `ב-${formatPaceMinutes(minutes)} ביום: בערך ${formatMonths(est.monthsToNext)} עד סוף החומר של ${iso(est.nextLevel)}.`;
  return advice ? `${time} ${advice}` : time;
}
