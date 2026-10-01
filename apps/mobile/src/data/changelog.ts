import Constants from 'expo-constants';

/** The installed app version (app.json `expo.version`). Bump it with every release. */
export const appVersion: string = Constants.expoConfig?.version ?? '0.0.0';

/** "What's new", newest first. Add an entry with every version bump (Hebrew, short, learner-facing). */
export const changelog: { version: string; date: string; items: string[] }[] = [
  {
    version: '1.1.0',
    date: '2026-10-01',
    items: [
      'הסברים קצרים בתוך השיעורים ("למה אומרים כך?") — אפשר לדלג',
      'פס ההתקדמות זז גם בכרטיסי המילים החדשות',
      'פנייה לפי המגדר שבחרת, בלי "את/ה"',
      'אייקונים חדשים',
    ],
  },
];
