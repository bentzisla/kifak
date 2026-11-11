import Constants from 'expo-constants';

/** The installed app version (app.json `expo.version`). Bump it with every release. */
export const appVersion: string = Constants.expoConfig?.version ?? '0.0.0';

export type WhatsNewEntry = { version: string; date: string; items: string[] };

/**
 * "What's new" for learners, newest first (open item D9). Only changes a learner feels, such as a new unit or a new
 * feature, one short Hebrew sentence each (`{ar:…}`, `{b:…}`, `{m|f}`). A version with only fixes or polish gets no
 * entry: the sheet stays closed. Every version, felt or not, goes in the developer log, `docs/changelog.md`.
 */
export const whatsNew: WhatsNewEntry[] = [
  {
    version: '1.10.35',
    date: '2026-11-11',
    items: ['בדפדפן האפליקציה נפתחת מהר יותר'],
  },
  {
    version: '1.10.31',
    date: '2026-11-11',
    items: ['החזרות מתוזמנות מדויק יותר, כך שיש פחות חזרות מיותרות על מילים שכבר יודעים'],
  },
  {
    version: '1.10.30',
    date: '2026-11-11',
    items: [
      'שיעור שנקטע באמצע מחכה לך במסך {b:היום}, ואפשר להמשיך מאיפה שהוא נעצר',
      'במסך הפתיחה יש {b:יש לי כבר חשבון}: בטלפון חדש מתחברים ומקבלים את ההתקדמות מיד',
    ],
  },
  {
    version: '1.10.29',
    date: '2026-11-11',
    items: ['האפליקציה הותקנה מחדש בשם חדש. כדי לקבל את ההתקדמות, {התחבר|התחברי} עם אותו חשבון Google'],
  },
  {
    version: '1.10.25',
    date: '2026-11-08',
    items: ['שיעורי השלמה חדשים בסוף יחידות 1, 2, 3, 5, 7, 8, 9 ו-12, עם מילים נפוצות כמו {ar:شو الوضع؟} ו{ar:فاهم}'],
  },
  {
    version: '1.10.24',
    date: '2026-11-07',
    items: [
      'יחידה 32, בתי חולים ומרפאות: לספר מה כואב ולהבין הוראות לתרופות',
      'יחידה 33, מה קורה עכשיו: {ar:شو عم بتعمل؟} ומה עושים ברגע זה',
    ],
  },
  {
    version: '1.10.20',
    date: '2026-11-07',
    items: ['מפת הרמות מראה עד איזו רמה למדת, ובאיזו רמה כבר יש לך שליטה'],
  },
  {
    version: '1.10.18',
    date: '2026-11-07',
    items: ['קריאה 6 סוגרת את מסלול הקריאה: עד קריאת הודעות בלי ניקוד'],
  },
  {
    version: '1.10.17',
    date: '2026-11-07',
    items: ['באתר אפשר עכשיו לדבר בתרגילי הדיבור'],
  },
  {
    version: '1.10.16',
    date: '2026-11-07',
    items: ['סמליל חדש ומסך פתיחה חדש'],
  },
  {
    version: '1.10.15',
    date: '2026-11-07',
    items: ['יחידה 30, ביטויים וסלנג נפוץ, ויחידה 31, מקום עבודה מעורב'],
  },
  {
    version: '1.10.14',
    date: '2026-11-07',
    items: ['קריאה 5 במסלול הקריאה: האותיות הכבדות, כמו {ar:ص} ו{ar:ط}'],
  },
  {
    version: '1.10.12',
    date: '2026-11-06',
    items: ['קריאה 4 במסלול הקריאה: הצלילים מהגרון, כמו {ar:ح} ו{ar:ع}'],
  },
  {
    version: '1.10.9',
    date: '2026-11-06',
    items: [
      'עיצוב חדש, עם חמש לשוניות: היום, מסלול, מילים, חברים ואני',
      'שיעור מעמיק עם סמירה, של 20, 40 או 60 דקות. בינתיים ליחידות 3 ו-29',
    ],
  },
  {
    version: '1.10.8',
    date: '2026-11-06',
    items: ['קריאה 3 במסלול הקריאה: אותיות חדשות ושיעור של מילים מהשוק'],
  },
  {
    version: '1.10.7',
    date: '2026-11-05',
    items: ['קריאה 2 במסלול הקריאה: אותיות חדשות וסימני התנועות'],
  },
  {
    version: '1.10.3',
    date: '2026-11-05',
    items: ['מסלול קריאה חדש למי שלא קורא ערבית. אפשר להדליק ולכבות אותו בהגדרות'],
  },
  {
    version: '1.10.2',
    date: '2026-11-04',
    items: ['האפליקציה קטנה יותר: יחידות מתקדמות יורדות כשמגיעים אליהן, ונשארות זמינות גם בלי אינטרנט'],
  },
];
