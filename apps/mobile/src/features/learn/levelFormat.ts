import type { Level } from '@app/core';

/** What each level means in real, spoken life. Short, concrete, no jargon. */
export const MEANING: Record<Level, string> = {
  'Pre-A1': 'מכירים את הצלילים ואת המילים הראשונות.',
  A1: 'אפשר לברך, להציג את עצמך ולבקש דברים פשוטים.',
  A2: 'אפשר לנהל שיחה קצרה על היום-יום: אוכל, דרכים, תוכניות ומה קרה אתמול.',
  B1: 'אפשר להסתדר ברוב השיחות החברתיות, לספר סיפור ולהביע דעה.',
  B2: 'שיחה שוטפת עם דוברי ערבית על מגוון נושאים, בלי להתאמץ.',
  C1: 'שיחה גמישה ועשירה: הומור, ביטויים ושינוי סגנון הדיבור לפי המצב.',
  C2: 'שליטה כמעט כמו של דובר שפת אם בכל נושא, בכל קצב ובכל מצב.',
};

/** Keep Latin level names (and arrows) in their own left-to-right run inside Hebrew text. */
export const iso = (s: string) => `⁦${s}⁩`;

/** "3 חודשים", "כשנה וחצי", "כ-8 שנים". */
export function formatMonths(months: number): string {
  if (months < 1) return 'פחות מחודש';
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

/** 0..1 -> "40%" (clamped). */
export function percentHe(fraction: number): string {
  return `${Math.round(Math.max(0, Math.min(1, fraction)) * 100)}%`;
}
