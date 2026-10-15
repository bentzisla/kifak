/*
 * Hebrew copy of the account screens (docs/screens/account.md §6; the keys are in the comments). Plural-neutral,
 * and `{זכר|נקבה}` is resolved by `heG` against the learner's address gender at render time. No Arabic here.
 */
import type { Gender } from '@app/content-schema';
import { heG } from '@app/core';

import type { UpdateNameResult } from './store';

export const copy = {
  title: 'חשבון', // account.title
  back: 'חזרה', // account.back
  card: {
    unavailableBody: 'שמירה בחשבון עדיין לא זמינה בגרסה הזאת.',
    signedOutBody: 'שמרו את ההתקדמות והוסיפו חברים.', // account.card.signedOut.body
    signedInStatus: '{מחובר|מחוברת} עם Google', // account.card.signedIn.status
    expiredTitle: 'ההתחברות פגה', // account.card.expired.title
    expiredBody: 'התחברו שוב כדי להמשיך לסנכרן.',
  },
  expired: {
    body: 'התחברו שוב כדי להמשיך לסנכרן. ההתקדמות שלכם ממשיכה להישמר במכשיר.', // account.expired.body
  },
  signedOut: {
    title: 'שמרו את ההתקדמות', // account.signedOut.title
    body: 'עם חשבון Google ההתקדמות נשמרת גם אם מחליפים טלפון, ואפשר להמשיך ממכשיר אחר.',
  },
  firstLesson: {
    title: 'שומרים את ההתקדמות?',
    body: 'סיימתם את השיעור הראשון! התחברות עם Google תשמור אותו גם אם תחליפו טלפון.',
    skip: 'לא עכשיו',
    skipNote: 'אפשר להתחבר בכל רגע מהפרופיל.',
  },
  benefit: {
    backupTitle: 'גיבוי',
    backupBody: 'ההתקדמות לא הולכת לאיבוד כשמחליפים או מאפסים טלפון.',
    devicesTitle: 'כמה מכשירים',
    devicesBody: 'ממשיכים מאותה נקודה בטלפון ובדפדפן.',
    friendsTitle: 'חברים',
    friendsBody: "עוקבים אחרי חברים ורואים את הרצף וההתקדמות שלהם. בלי צ'אט ובלי דירוגים.",
    group: 'יתרונות החשבון',
  },
  google: { cta: 'המשך עם Google' },
  privacy: {
    line: 'נשמור את ההתקדמות שלכם ואת השם, האימייל והתמונה מחשבון Google. בלי פרסומות ובלי מעקב. אפשר למחוק הכול בכל רגע.',
    link: 'מדיניות פרטיות',
  },
  optionalNote: 'אפשר להמשיך ללמוד גם בלי חשבון.',
  signInSuccess: '{מחובר|מחוברת}. ההתקדמות נשמרת בחשבון.',
  signInMerged: 'מצאנו התקדמות בחשבון ואיחדנו אותה עם המכשיר הזה.', // account.signIn.merged
  emailLabel: 'אימייל',
  sync: {
    title: 'סנכרון', // account.sync.title
    last: (ago: string) => `סונכרן ${ago}`, // account.sync.last
    never: 'עוד לא סונכרן', // account.sync.never
    syncing: 'מסנכרנים…', // account.sync.syncing
    now: 'סנכרון עכשיו', // account.sync.now
    offline: 'אין חיבור. נסנכרן אוטומטית כשיחזור.', // account.sync.offline
    failed: 'לא הצלחנו לסנכרן עכשיו. ננסה שוב אוטומטית.', // account.sync.failed
    upgrade: 'כדי להמשיך לסנכרן צריך לעדכן את האפליקציה.',
    pendingOne: 'פעילות אחת ממתינה לסנכרון', // account.sync.pending.one
    pendingMany: (n: number) => `${n} פעילויות ממתינות לסנכרון`, // account.sync.pending.other
  },
  signOut: {
    cta: 'התנתקות',
    title: 'להתנתק?',
    body: 'ההתקדמות נשמרת בחשבון, ותחזרו אליה כשתתחברו שוב.',
    keepTitle: 'להשאיר את ההתקדמות במכשיר הזה',
    keepNote: 'אפשר להמשיך ללמוד כאורחים.',
    removeTitle: 'להסיר את ההתקדמות מהמכשיר הזה',
    removeNote: 'המכשיר יחזור למצב התחלתי. החשבון נשאר כמו שהוא.',
    unsynced: 'יש התקדמות שעוד לא נשמרה בחשבון. אם תסירו אותה עכשיו, היא תאבד.',
    confirm: 'התנתקות',
    removeConfirm: 'הסרה והתנתקות',
    cancel: 'ביטול',
  },
  delete: {
    entry: 'מחיקת חשבון',
    title: 'מחיקת החשבון',
    intro: 'המחיקה סופית ואי אפשר לשחזר אותה.',
    deletedTitle: 'מה יימחק',
    itemProfile: 'הפרופיל: שם, אימייל, תמונה ושם משתמש',
    itemProgress: 'ההתקדמות בענן: שיעורים, חזרות, רצף ו-XP',
    itemSocial: 'העוקבים, מי שעוקבים אחריהם, בקשות וחסימות',
    itemInvites: 'קישורי ההזמנה',
    staysTitle: 'מה לא יימחק',
    staysBody: 'חשבון Google שלכם לא נפגע. ההתקדמות שבמכשיר הזה נשארת, אלא אם תבחרו להסיר אותה.',
    deviceTitle: 'ומה עם המכשיר הזה?',
    deviceKeep: 'להשאיר את ההתקדמות כאן, כאורחים',
    deviceRemove: 'להסיר גם מהמכשיר הזה',
    next: 'המשך',
    notSignedIn: 'כדי למחוק חשבון צריך להתחבר אליו קודם.',
    web: 'אפשר למחוק את החשבון גם בלי האפליקציה, בדף באתר',
    confirmTitle: 'למחוק את החשבון?',
    confirmBody: (email: string) => `החשבון ${email} יימחק לצמיתות, יחד עם כל ההתקדמות שבענן. אי אפשר לבטל.`,
    confirmBodyNoEmail: 'החשבון יימחק לצמיתות, יחד עם כל ההתקדמות שבענן. אי אפשר לבטל.',
    confirmCta: 'כן, למחוק את החשבון',
    cancel: 'לא, לשמור את החשבון',
    offline: 'מחיקת חשבון דורשת חיבור לאינטרנט, כדי שנוכל לוודא שהיא הושלמה.',
    progress: 'מוחקים…',
    doneTitle: 'החשבון נמחק',
    doneBody: 'כל הנתונים שלכם נמחקו מהשרת.',
    doneCta: 'חזרה ללמידה',
    errorNetwork: 'לא הצלחנו להגיע לשרת. בדקו את החיבור ונסו שוב.',
    errorServer: 'משהו השתבש והחשבון עדיין לא נמחק. נסו שוב בעוד כמה דקות.',
    errorUnknown: 'לא הצלחנו לוודא אם החשבון נמחק. נסו שוב, ואם הוא כבר נמחק נאשר זאת.',
    errorExpired: 'ההתחברות פגה, ולכן לא ניתן היה לוודא את המחיקה. התחברו שוב עם Google ואז מחקו את החשבון.',
  },
  error: {
    networkTitle: 'אין חיבור לאינטרנט',
    networkBody: 'ההתחברות צריכה רשת. אפשר להמשיך ללמוד ולנסות שוב אחר כך.',
    serverTitle: 'משהו השתבש אצלנו',
    serverBody: 'ההתקדמות שלכם שמורה במכשיר. נסו שוב בעוד כמה דקות.',
    googleBody: 'ההתחברות עם Google לא הושלמה. נסו שוב.',
    unverified: 'כתובת האימייל בחשבון Google הזה לא מאומתת. אמתו אותה ב-Google ונסו שוב.', // account.error.unverified
    gisLoad: 'לא הצלחנו לטעון את כפתור ההתחברות של Google. בדקו את החיבור ונסו שוב.',
    cancelledA11y: 'ההתחברות בוטלה',
    retry: 'נסו שוב',
  },
  deletedElsewhere: 'החשבון נמחק. ההתקדמות נשארה במכשיר הזה, ואפשר להמשיך כאורחים.', // account.deletedElsewhere
  // Changing the display name (PATCH /v1/me): what each answer says. 400 `invalid_name` is a name with no letter or digit in it.
  nameError: {
    invalid: 'בשם צריך להיות לפחות אות או ספרה אחת, ולא יותר מ-40 תווים. נסו שם אחר.', // account.name.error.invalid
    network: 'אין חיבור לאינטרנט. נסו שוב כשיחזור.', // account.name.error.network
    server: 'השם לא נשמר. נסו שוב בעוד כמה דקות.', // account.name.error.server
    expired: 'ההתחברות פגה. התחברו שוב ונסו שוב.', // account.name.error.expired
  },
} as const;

/** What a failed display-name change says; null for `ok`. */
export function nameErrorText(result: UpdateNameResult): string | null {
  return result === 'ok' ? null : copy.nameError[result];
}

/** Resolves `{זכר|נקבה}` in a copy string. */
export const g = (text: string, gender: Gender): string => heG(text, gender);

/** A short label for a person without a name. */
export const learnerWord = (gender: Gender): string => heG('{לומד|לומדת}', gender);
