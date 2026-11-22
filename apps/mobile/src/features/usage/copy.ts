/* Hebrew copy of the anonymous usage data (ADR 0029 §4): the Settings switch, the onboarding sentence, the About line. */
export const usageCopy = {
  settingsTitle: 'שיפור הקורס: שליחת נתוני שימוש אנונימיים',
  settingsNote: 'כמה זמן לוקח שיעור, איפה עוצרים ואילו תרגילים מדלגים. בלי שם, בלי חשבון ובלי התשובות שלך.',
  onboarding: 'כדי לשפר את הקורס, האפליקציה שולחת נתוני שימוש אנונימיים: כמה זמן לוקח שיעור ואיפה עוצרים. בלי שם ובלי תשובות. אפשר לכבות בהגדרות.',
  /** The last sentence of the About note in Settings. */
  about(sending: boolean): string {
    return sending ? 'נתוני השימוש שנשלחים אנונימיים ולא מקושרים לחשבון.' : 'לא נשלחים נתוני שימוש.';
  },
} as const;
