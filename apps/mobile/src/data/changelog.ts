import Constants from 'expo-constants';

/** The installed app version (app.json `expo.version`). Bump it with every release. */
export const appVersion: string = Constants.expoConfig?.version ?? '0.0.0';

/** "What's new", newest first. Add an entry with every version bump (Hebrew, short, learner-facing). */
export const changelog: { version: string; date: string; items: string[] }[] = [
  {
    version: '1.1.1',
    date: '2026-10-01',
    items: [
      'בחירת תשובה: הבועות קטנות יותר, וכל האפשרויות נראות בלי לגלול',
      'בהסברים, מילים בערבית מוצגות בגופן הערבי במקום בסוגריים מיוחדים',
    ],
  },
  {
    version: '1.1.0',
    date: '2026-10-01',
    items: [
      'הסברים קצרים בתוך השיעורים ("למה אומרים כך?") — אפשר לדלג',
      'פס ההתקדמות זז גם בכרטיסי המילים החדשות',
      'פנייה לפי המגדר שבחרת, בלי "את/ה"',
      'מסך הלמידה מחולק לסקשנים, עם כל היחידות המתוכננות ומה {תדע|תדעי} לעשות בסוף כל יחידה',
      'מפת רמה: איפה {אתה|את} בסולם הערבית המדוברת וכמה זמן בערך עד B2',
      'שיחות: שורה אחרי שורה, עם הצגת הדמויות ולחצן "הבא"',
      'חלון "כמעט" ברור יותר, והסבר "למה?" אחרי תשובה',
      'כפתור סיכום השיעור הוזז כדי שלא ילחצו עליו בטעות',
      'בכרטיס המילה מודגש ההבדל בין ספרותית למדוברת',
      'אייקונים חדשים',
    ],
  },
];
