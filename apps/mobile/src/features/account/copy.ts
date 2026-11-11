/*
 * Hebrew copy of the account screens (docs/screens/account.md §6; the keys are in the comments). Plural-neutral,
 * and `{זכר|נקבה}` is resolved by `heG` against the learner's address gender at render time. No Arabic here.
 */
import type { Gender } from '@app/content-schema';
import { heG } from '@app/core';

import type { UpdateNameResult } from './store';

export const copy = {
  title: 'חשבון', // account.title
  back: 'אחורה', // account.back
  card: {
    unavailableBody: 'שמירה בחשבון עדיין לא זמינה בגרסה הזאת.',
    signedOutBody: '{שמור|שמרי} את ההתקדמות {והוסף|והוסיפי} חברים.', // account.card.signedOut.body
    signedInStatus: '{מחובר|מחוברת} עם Google', // account.card.signedIn.status
    expiredTitle: 'ההתחברות פגה', // account.card.expired.title
    expiredBody: '{התחבר|התחברי} שוב כדי להמשיך לסנכרן.',
  },
  expired: {
    body: '{התחבר|התחברי} שוב כדי להמשיך לסנכרן. ההתקדמות שלך ממשיכה להישמר במכשיר.', // account.expired.body
  },
  signedOut: {
    title: '{שמור|שמרי} את ההתקדמות', // account.signedOut.title
    body: 'עם חשבון Google ההתקדמות נשמרת גם אם מחליפים טלפון, ואפשר להמשיך ממכשיר אחר.',
  },
  firstLesson: {
    title: 'לשמור את מה שלמדת?',
    body: 'עם חשבון ההתקדמות נשמרת גם אם מחליפים טלפון, ואפשר ללמוד עם חברים. בלי חשבון אפשר להמשיך ללמוד הכול.',
    skip: 'אולי אחר כך',
    skipNote: 'אפשר להתחבר בכל רגע מהפרופיל.',
  },
  /** "יש לי כבר חשבון" on the first onboarding step (audit UX-09). The gender is not known yet: neutral wording only. */
  onboarding: {
    link: 'יש לי כבר חשבון',
    title: 'כניסה לחשבון',
    body: 'ההתקדמות שלך תחזור למכשיר הזה, וממשיכים בדיוק מאיפה שהפסקת.',
    restoring: 'מביאים את ההתקדמות שלך…',
    failedTitle: 'לא הצלחנו להביא את ההתקדמות',
    failedBody: 'אין חיבור, או שהשרת לא ענה. אפשר לנסות שוב, או להמשיך בינתיים: ההתקדמות תגיע כשיחזור החיבור.',
    retry: 'לנסות שוב',
    skip: 'להמשיך בינתיים',
    newAccount: 'החשבון מחובר. עוד כמה שאלות קצרות ומתחילים.',
  },
  benefit: {
    backupTitle: 'גיבוי',
    backupBody: 'ההתקדמות לא הולכת לאיבוד כשמחליפים או מאפסים טלפון.',
    devicesTitle: 'כמה מכשירים',
    devicesBody: 'ממשיכים מאותה נקודה בטלפון ובדפדפן.',
    friendsTitle: 'חברים',
    friendsBody: "עוקבים אחרי חברים ורואים את הרצף וההתקדמות שלהם.",
    group: 'יתרונות החשבון',
  },
  google: { cta: 'המשך עם Google' },
  privacy: {
    line: 'נשמור את ההתקדמות שלך ואת השם, האימייל והתמונה מחשבון Google. בלי פרסומות ובלי מעקב. אפשר למחוק הכול בכל רגע.',
    link: 'מדיניות פרטיות',
  },
  optionalNote: 'אפשר להמשיך ללמוד גם בלי חשבון.',
  signInSuccess: '{מחובר|מחוברת}. ההתקדמות נשמרת בחשבון.',
  signInMerged: 'מצאנו התקדמות בחשבון ואיחדנו אותה עם המכשיר הזה.', // account.signIn.merged
  emailLabel: 'אימייל',
  syncHint: {
    text: 'לא מסונכרן', // account.syncHint.text (the chip beside the streak on Learn)
    label: 'לא מסונכרן: ההתקדמות נשמרת רק במכשיר הזה. פתיחת החשבון להתחברות מחדש', // account.syncHint.label
  },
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
    /** Events the server refused for good (audit DATA-04): they count on this device only. */
    rejected: (n: number) =>
      `${n === 1 ? 'פעילות אחת לא נשמרה בחשבון' : `${n} פעילויות לא נשמרו בחשבון`}: השרת לא קיבל אותן (למשל יותר מדי פעילויות ביום אחד). במכשיר הזה הן נשמרו, אבל במכשירים אחרים הן לא יופיעו.`,
    rejectedOk: 'הבנתי',
  },
  signOut: {
    cta: 'התנתקות',
    title: 'להתנתק?',
    body: 'ההתקדמות נשמרת בחשבון, {ותחזור|ותחזרי} אליה {כשתתחבר|כשתתחברי} שוב.',
    keepTitle: 'להשאיר את ההתקדמות במכשיר הזה',
    keepNote: 'אפשר להמשיך ללמוד {כאורח|כאורחת}.',
    removeTitle: 'להסיר את ההתקדמות מהמכשיר הזה',
    removeNote: 'המכשיר יחזור למצב התחלתי. החשבון נשאר כמו שהוא.',
    unsynced: 'יש התקדמות שעוד לא נשמרה בחשבון. {אם תסיר|אם תסירי} אותה עכשיו, היא תאבד.',
    /** "Remove" was refused because not everything reached the account (audit DATA-02); `n` null: not known how much. */
    notSent: (n: number | null) =>
      `${n === null ? 'לא הצלחנו לשלוח לחשבון את כל ההתקדמות' : n === 1 ? 'פעילות אחת עוד לא הגיעה לחשבון' : `${n} פעילויות עוד לא הגיעו לחשבון`}, ולכן לא הסרנו כלום מהמכשיר. {בדוק|בדקי} את החיבור {ונסה|ונסי} שוב, או {השאר|השאירי} את ההתקדמות במכשיר.`,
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
    staysBody: 'חשבון Google שלך לא נפגע. ההתקדמות שבמכשיר הזה נשארת, אלא {אם תבחר|אם תבחרי} להסיר אותה.',
    deviceTitle: 'ומה עם המכשיר הזה?',
    deviceKeep: 'להשאיר את ההתקדמות כאן, {כאורח|כאורחת}',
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
    doneBody: 'כל הנתונים שלך נמחקו מהשרת.',
    doneCta: 'חזרה ללמידה',
    errorNetwork: 'לא הצלחנו להגיע לשרת. {בדוק|בדקי} את החיבור {ונסה|ונסי} שוב.',
    errorServer: 'משהו השתבש והחשבון עדיין לא נמחק. {נסה|נסי} שוב בעוד כמה דקות.',
    errorUnknown: 'לא הצלחנו לוודא אם החשבון נמחק. {נסה|נסי} שוב, ואם הוא כבר נמחק נאשר זאת.',
    errorExpired: 'ההתחברות פגה, ולכן לא ניתן היה לוודא את המחיקה. {התחבר|התחברי} שוב עם Google ואז {מחק|מחקי} את החשבון.',
  },
  error: {
    networkTitle: 'אין חיבור לאינטרנט',
    networkBody: 'ההתחברות צריכה רשת. אפשר להמשיך ללמוד ולנסות שוב אחר כך.',
    serverTitle: 'משהו השתבש אצלנו',
    serverBody: 'ההתקדמות שלך שמורה במכשיר. {נסה|נסי} שוב בעוד כמה דקות.',
    googleBody: 'ההתחברות עם Google לא הושלמה. {נסה|נסי} שוב.',
    misconfigured: 'ההתחברות עם Google לא עובדת כרגע בגלל תקלה אצלנו, לא אצלך. דיווח עליה כבר נשלח אלינו. ההתקדמות שלך שמורה במכשיר.', // account.error.misconfigured
    unverified: 'כתובת האימייל בחשבון Google הזה לא מאומתת. {אמת|אמתי} אותה ב-Google {ונסה|ונסי} שוב.', // account.error.unverified
    gisLoad: 'לא הצלחנו לטעון את כפתור ההתחברות של Google. {בדוק|בדקי} את החיבור {ונסה|ונסי} שוב.',
    cancelledA11y: 'ההתחברות בוטלה',
    retry: '{נסה|נסי} שוב',
  },
  deletedElsewhere: 'החשבון נמחק. ההתקדמות נשארה במכשיר הזה, ואפשר להמשיך {כאורח|כאורחת}.', // account.deletedElsewhere
  // Changing the display name (PATCH /v1/me): what each answer says. 400 `invalid_name` is a name with no letter or digit in it.
  nameError: {
    invalid: 'בשם צריך להיות לפחות אות או ספרה אחת, ולא יותר מ-40 תווים. {נסה|נסי} שם אחר.', // account.name.error.invalid
    network: 'אין חיבור לאינטרנט. {נסה|נסי} שוב כשיחזור.', // account.name.error.network
    server: 'השם לא נשמר. {נסה|נסי} שוב בעוד כמה דקות.', // account.name.error.server
    expired: 'ההתחברות פגה. {התחבר|התחברי} שוב.', // account.name.error.expired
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
