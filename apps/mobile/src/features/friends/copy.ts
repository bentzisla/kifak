/*
 * Hebrew copy of the friends screens (docs/screens/{friends,friend-profile,add-friend}.md §6; the keys are in the
 * comments). The copy is plural and neutral toward the learner, and COMPLETELY neutral toward the other person: the
 * system does not know a friend's gender, so there are no gendered forms about them. No Arabic here, no « ».
 * Only where the wire format differs from the specs does the text follow the wire (report reasons).
 */
import type { LastActive, UnitInfo } from './display';
import type { FailureKind } from './errors';

export const copy = {
  back: 'אחורה',
  title: 'חברים', // friends.title
  addA11y: 'הוספת חבר', // friends.add.a11y
  settingsA11y: 'חברים ופרטיות',
  updated: (ago: string) => `עודכן ${ago}`, // friends.updated
  offlineBanner: (ago: string) => `אין חיבור. עודכן ${ago}`, // friends.offline.banner
  offlineActions: 'פעולות עקיבה דורשות חיבור לאינטרנט.', // friends.offline.actions
  offlineEmptyTitle: 'אין חיבור', // friends.offline.empty.title
  offlineEmptyBody: 'כשהחיבור יחזור נציג את החברים שלך.', // friends.offline.empty.body
  refreshFailed: 'לא הצלחנו לרענן עכשיו. מציגים את המידע האחרון.', // friends.refresh.failed
  errorTitle: 'לא הצלחנו לטעון את החברים', // friends.error.title
  retry: '{נסה|נסי} שוב', // friends.error.retry
  actionError: 'הפעולה לא הצליחה. {נסה|נסי} שוב.', // friends.action.error
  tooMany: 'היו הרבה פעולות בזמן קצר. {נסה|נסי} שוב בעוד רגע.', // friend.error.tooMany
  followingLimit: 'הגעת למספר המקסימלי של חברים שאפשר לעקוב אחריהם.',
  nameInvalid: 'בשם צריך להיות לפחות אות או ספרה אחת. {נסה|נסי} שם אחר.', // PATCH /v1/me: 400 invalid_name
  expired: 'ההתחברות פגה. {התחבר|התחברי} שוב כדי לראות חברים.', // friends.expired
  unavailable: 'חברים עדיין לא זמינים בגרסה הזאת. הלמידה עצמה לא דורשת חשבון.',
  signedOut: {
    title: 'חברים לומדים יחד', // friends.signedOut.title
    body: "{התחבר|התחברי} כדי לעקוב אחרי חברים ולראות את הרצף וההתקדמות שלהם.", // friends.signedOut.body
    cta: 'התחברות', // friends.signedOut.cta
    note: 'הלמידה עצמה לא דורשת חשבון.', // friends.signedOut.note
  },
  empty: {
    title: 'עוד אין חברים כאן', // friends.empty.title
    body: '{הזמן|הזמיני} חבר, או {חפש|חפשי} אותו לפי שם משתמש.', // friends.empty.body
    invite: 'שיתוף קישור הזמנה', // friends.empty.invite
    add: 'חיפוש לפי שם משתמש', // friends.empty.add
  },
  followers: {
    title: 'עוקבים', // friends.followers.title
    empty: 'עוד אין עוקבים.', // friends.followers.empty
    offline: 'אין חיבור. כשהחיבור יחזור נציג את העוקבים.',
    loadFailed: 'לא הצלחנו לטעון את העוקבים. {נסה|נסי} שוב.',
    remove: 'הסרה מהעוקבים', // friends.followers.remove
    block: 'חסימה',
    more: (name: string) => `עוד פעולות על ${name}`,
    removeTitle: (name: string) => `להסיר את ${name} מהעוקבים?`, // friends.followers.remove.title
    removeBody: (name: string) => `הפעילות שלך לא תוצג יותר ל-${name}. אפשר לבקש לעקוב שוב.`, // friends.followers.remove.body
    removeConfirm: 'הסרה', // friends.followers.remove.confirm
    removed: 'הוסר מהעוקבים', // friends.followers.removed
    cancel: 'ביטול',
  },
  requests: {
    title: (n: number) => `בקשות מעקב (${n})`, // friends.requests.title
    approve: 'אישור', // friends.requests.approve
    decline: 'דחייה', // friends.requests.decline
    approveA11y: (name: string) => `בקשת מעקב מ-${name}. אישור`,
    declineA11y: (name: string) => `בקשת מעקב מ-${name}. דחייה`,
    approved: 'הבקשה אושרה',
    declined: 'הבקשה נדחתה',
  },
  row: {
    streakA11y: (n: number) => (n === 1 ? 'רצף של יום אחד' : `רצף של ${n} ימים`), // friends.row.streak.a11y
    weekA11y: (n: number) => `השבוע: ${n} ימי פעילות מתוך 7`, // friends.row.week.a11y
    unitNone: 'בתחילת הדרך', // friends.row.unit.none
    levelA11y: (level: string) => `רמה ${level}`, // friends.row.level.a11y
    open: 'פתיחת הפרופיל',
    handleA11y: (handle: string) => `שם משתמש ${handle}`,
    noActivity: 'עוד אין פעילות', // friends.row.last.none
  },
  profile: {
    followsMe: 'מהעוקבים שלך', // friend.followsMe
    follow: 'מעקב', // friend.follow
    followPrivate: 'בקשת מעקב', // friend.follow.private
    following: 'עוקבים', // friend.following
    requested: 'הבקשה נשלחה', // friend.requested
    requestedHint: 'ממתינים לאישור. הקשה מבטלת.', // friend.requested.hint
    followDone: (name: string) => `{אתה עוקב|את עוקבת} עכשיו אחרי ${name}`, // friend.follow.done
    followRequested: (name: string) => `הבקשה נשלחה ל-${name}`, // friend.follow.requested
    requestCancelled: 'הבקשה בוטלה', // friend.requested.cancelled
    followA11y: (name: string) => `מעקב אחרי ${name}`,
    followingA11y: (name: string) => `עוקבים אחרי ${name}. הקשה מפסיקה את המעקב`,
    requestedA11y: 'הבקשה נשלחה. הקשה מבטלת',
    unfollowTitle: (name: string) => `להפסיק לעקוב אחרי ${name}?`, // friend.unfollow.title
    unfollowBodyPublic: (name: string) => `${name} ייעלם מרשימת החברים שלך. אפשר לעקוב שוב בכל רגע.`, // friend.unfollow.body.public
    unfollowBodyPrivate: 'החשבון הזה פרטי, ולכן {תצטרך|תצטרכי} לבקש אישור מחדש.', // friend.unfollow.body.private
    unfollowConfirm: 'הפסקת מעקב', // friend.unfollow.confirm
    cancel: 'ביטול', // friend.unfollow.cancel
    statStreak: 'ימים ברצף', // friend.stats.streak
    statStreakOne: 'יום ברצף',
    statLevel: 'רמה',
    statMonth: 'ימים החודש',
    nowIn: 'עכשיו ב',
    unitWord: 'יחידה',
    sendNudge: 'שליחת עידוד',
    followingCheck: '{עוקב|עוקבת} ✓',
    statLongest: 'הרצף הארוך ביותר', // friend.stats.longest
    statStrengthened: 'מילים התחזקו השבוע', // friend.stats.strengthened
    statXp: (n: string) => `סה״כ XP: ${n}`, // friend.stats.xp
    levelTitle: 'הרמה בערבית מדוברת', // friend.level.title
    levelToTarget: (pct: string, target: string) => `${pct} בדרך ל-${target}`, // friend.level.toTarget
    levelA11y: (level: string) => `הרמה הנוכחית ${level}`,
    unitCurrent: (info: UnitInfo | null) => (info ? (info.number === 0 ? `כרגע: ${info.title}` : `כרגע: יחידה ${info.number} · ${info.title}`) : 'כרגע: בתחילת הדרך'), // friend.unit.current
    lessonsZero: 'עוד לא הושלמו שיעורים',
    lessonsOne: 'שיעור אחד הושלם',
    lessonsOther: (n: number) => `${n} שיעורים הושלמו`,
    weekTitle: 'פעילות השבוע',
    lockedPublic: 'אחרי מעקב יופיעו כאן הרצף וההתקדמות.', // friend.locked.public
    privateTitle: 'חשבון פרטי', // friend.private.title
    privateBody: 'כדי לראות את הפעילות צריך לעקוב ולקבל אישור.', // friend.private.body
    blockedTitle: 'חסמת את המשתמש הזה', // friend.blocked.title
    blockedBody: 'אפשר לבטל את החסימה בכל רגע.', // friend.blocked.body
    unblock: 'ביטול חסימה', // friend.blocked.unblock
    unblocked: 'החסימה בוטלה',
    moreA11y: 'עוד פעולות', // friend.more.a11y
    moreRemove: 'הסרה מהעוקבים', // friend.more.removeFollower
    moreBlock: 'חסימה', // friend.more.block
    moreReport: 'דיווח', // friend.more.report
    blockTitle: (name: string) => `לחסום את ${name}?`, // friend.block.title
    blockBody: (name: string) => `החסימה מסירה את המעקב בין שניכם ומסתירה אותך מהחיפוש של ${name}. אפשר לבטל אותה בכל רגע במסך חברים ופרטיות.`, // friend.block.body
    blockConfirm: 'חסימה', // friend.block.confirm
    blockDone: 'נחסם', // friend.block.done
    reportTitle: 'דיווח', // friend.report.title
    // The wire's reasons (packages/sync-protocol ReportReason): `handle`, `name`, `other`.
    reportHandle: 'שם המשתמש לא מתאים',
    reportName: 'השם המוצג לא מתאים',
    reportOther: 'אחר',
    reportSend: 'שליחת דיווח', // friend.report.send
    reportSent: 'תודה, הדיווח נשלח.', // friend.report.sent
    notFoundTitle: 'המשתמש לא נמצא', // friend.notFound.title
    notFoundBody: 'ייתכן ששם המשתמש השתנה או שהחשבון הוסר.', // friend.notFound.body
    // Shown only when the server did not send the 30-day list (an older server): then the week dots are all there is.
    activityNote: 'הנתונים הם של השבוע הנוכחי.',
    activityTitle: 'פעילות לפי יום',
    activity7Title: '7 הימים האחרונים',
    activity30Title: '30 הימים האחרונים',
    activityCount: (n: number, of: number) => `${n} מתוך ${of} ימים`,
    activityA11y: (n: number, of: number) => `פעילות ב-${n} מתוך ${of} הימים האחרונים`,
    activityLegend: 'ריבוע מלא הוא יום עם פעילות. הימים הם לפי השעון של החבר.',
    // ADR 0010: the 7-day row as bars of XP and sessions (DayBars). Sessions count every kind: lessons, reviews, checkpoints, warm-ups.
    weekTotals: (xp: number, sessions: number) => `${xp} XP · ${sessions === 1 ? 'שיעור אחד' : `${sessions} שיעורים`}`,
    dayBarsLegend: 'שיעורים כולל תרגולים וחזרות',
    dayBarsNone: 'אין פעילות',
    dayBarsDayXp: (dayName: string, xp: number) => `${dayName}: ${xp} XP`,
    dayBarsDay: (dayName: string, xp: number, sessions: number) => `${dayName}: ${xp} XP, ${sessions === 1 ? 'שיעור אחד' : `${sessions} שיעורים`}`,
    signedOutBody: '{התחבר|התחברי} כדי לראות פרופילים של חברים.',
  },
  add: {
    title: 'הוספת חבר', // addFriend.title
    searchTitle: 'חיפוש לפי שם משתמש', // addFriend.search.title
    placeholder: 'שם משתמש', // addFriend.search.placeholder
    // The server finds the exact handle from 3 characters and lists handles that start with the text only from 5 (F8).
    hint: 'שם המשתמש של החבר, לפחות 3 תווים.', // addFriend.search.hint
    hintExact: 'מ-5 תווים מופיעים גם שמות שמתחילים כך.', // addFriend.search.hint.exact
    empty: 'לא מצאנו אף אחד עם שם משתמש כזה. אפשר לשלוח קישור הזמנה.', // addFriend.search.empty
    emptyExact: 'לא מצאנו שם משתמש זהה. {הקלד|הקלידי} את השם המלא, או {שלח|שלחי} קישור הזמנה.', // addFriend.search.empty.exact
    offline: 'חיפוש דורש חיבור לאינטרנט.', // addFriend.search.offline
    error: 'החיפוש לא הצליח. {נסה|נסי} שוב.', // addFriend.search.error
    slow: '{נסה|נסי} שוב בעוד רגע.', // addFriend.search.slow
    clear: 'ניקוי החיפוש', // addFriend.search.clear
    resultsA11y: (n: number) => (n === 0 ? 'לא נמצאו תוצאות' : n === 1 ? 'נמצאה תוצאה אחת' : `נמצאו ${n} תוצאות`),
    follow: 'מעקב', // addFriend.result.follow
    followPrivate: 'בקשת מעקב', // addFriend.result.follow.private
    following: 'עוקבים', // addFriend.result.following
    requested: 'הבקשה נשלחה', // addFriend.result.requested
    followA11y: (name: string) => `מעקב אחרי ${name}`,
    openA11y: (name: string, handle: string) => `פתיחת הפרופיל של ${name}, שם משתמש ${handle}`,
    inviteTitle: 'הזמנת חבר', // addFriend.invite.title
    inviteBody: 'קישור אישי: מי שיפתח אותו יוכל לעקוב {אחריך|אחרייך}.', // addFriend.invite.body
    inviteShare: 'שיתוף קישור הזמנה', // addFriend.invite.share
    inviteCopy: 'העתקת הקישור', // addFriend.invite.copy
    inviteCopied: 'הקישור הועתק', // addFriend.invite.copied
    inviteMessage: (url: string) => `בואו ללמוד ערבית מדוברת יחד בכיפכ! ${url}`, // addFriend.invite.message
    inviteOffline: 'יצירת הקישור הראשונה דורשת חיבור לאינטרנט.', // addFriend.invite.offline
    inviteError: 'לא הצלחנו ליצור קישור. {נסה|נסי} שוב.', // addFriend.invite.error
    // Rotating the link (F10): the old one stops working, people who already follow stay.
    inviteRotate: 'קישור חדש', // addFriend.invite.rotate
    inviteRotateTitle: 'ליצור קישור הזמנה חדש?', // addFriend.invite.rotate.title
    inviteRotateBody: 'הקישור הקודם יפסיק לעבוד. מי שכבר עוקב נשאר.', // addFriend.invite.rotate.body
    inviteRotateConfirm: 'יצירת קישור חדש', // addFriend.invite.rotate.confirm
    inviteRotateCancel: 'ביטול', // addFriend.invite.rotate.cancel
    inviteRotateOffline: 'יצירת קישור חדש דורשת חיבור לאינטרנט.', // addFriend.invite.rotate.offline
    inviteRotated: 'נוצר קישור חדש. הקישור הקודם הפסיק לעבוד.', // addFriend.invite.rotated
    inviteRotateError: 'לא הצלחנו ליצור קישור חדש. הקישור הקודם נשאר כמו שהיה. {נסה|נסי} שוב.', // addFriend.invite.rotate.error
    inviteRotateErrorDropped: 'הקישור הקודם הפסיק לעבוד, אבל לא הצלחנו ליצור קישור חדש. שיתוף ייצור אותו.', // addFriend.invite.rotate.error.dropped
    handleCardTitle: 'בחירת שם משתמש', // addFriend.handle.card.title
    handleCardBody: 'כדי שחברים ימצאו אותך, ולפני שאפשר לעקוב אחרי מישהו.', // addFriend.handle.card.body
    handleCardCta: 'בחירה', // addFriend.handle.card.cta
    privacyTitle: 'פרטיות', // addFriend.privacy.title
    privacyOpen: 'החשבון פתוח, אפשר למצוא אותך', // addFriend.privacy.summary.open
    privacyHidden: 'החשבון פתוח, בלי חיפוש', // addFriend.privacy.summary.hidden
    privacyPrivate: 'חשבון פרטי, בקשות מעקב מחכות לאישור שלך', // addFriend.privacy.summary.private
  },
  handle: {
    title: 'בחירת שם משתמש', // addFriend.handle.title
    preview: (handle: string) => `כך יופיע: ${handle}`, // addFriend.handle.preview
    rules: '3 עד 20 תווים. אותיות לטיניות, ספרות וקו תחתון, או אותיות בעברית, בלי לערבב.', // addFriend.handle.rules
    visible: 'שם המשתמש גלוי לעוקבים ולמי שמחפש.', // addFriend.handle.visible
    short: 'צריך לפחות 3 תווים.', // addFriend.handle.error.short
    long: 'עד 20 תווים.', // addFriend.handle.error.long
    chars: 'אפשר רק אותיות לטיניות, ספרות וקו תחתון, או אותיות בעברית.', // addFriend.handle.error.chars
    mixed: 'אי אפשר לערבב עברית ולטינית.', // addFriend.handle.error.mixed
    taken: 'השם הזה תפוס. {נסה|נסי} שם אחר.', // addFriend.handle.error.taken
    invalid: 'השם הזה לא מתאים. {נסה|נסי} שם אחר.', // addFriend.handle.error.blocked
    network: 'אין חיבור לאינטרנט. {נסה|נסי} שוב כשיחזור.', // addFriend.handle.error.network
    save: 'שמירה', // addFriend.handle.save
    cancel: 'ביטול', // addFriend.handle.cancel
    saved: 'שם המשתמש נשמר', // addFriend.handle.saved
    inputA11y: 'שם משתמש',
  },
  landing: {
    title: (name: string) => `הזמנה מ-${name}`, // addFriend.landing.title
    titleAnonymous: 'הזמנה מחבר',
    body: (name: string) => `אחרי מעקב יופיעו הרצף וההתקדמות של ${name}.`, // addFriend.landing.body
    follow: (name: string) => `מעקב אחרי ${name}`, // addFriend.landing.follow
    followPrivate: 'שליחת בקשת מעקב', // addFriend.landing.follow.private
    notNow: 'לא עכשיו', // addFriend.landing.notNow
    signedOutBody: 'כדי לעקוב צריך חשבון. הלמידה עצמה לא דורשת חשבון.', // addFriend.landing.signedOut.body
    signedOutCta: 'התחברות', // addFriend.landing.signedOut.cta
    already: (name: string) => `{אתה כבר עוקב|את כבר עוקבת} אחרי ${name}.`, // addFriend.landing.already
    alreadyRequested: (name: string) => `כבר שלחת בקשת מעקב ל-${name}. ממתינים לאישור.`,
    viewProfile: 'לפרופיל', // addFriend.landing.viewProfile
    self: 'זה הקישור שלך, לשליחה לחברים.', // addFriend.landing.self
    invalidTitle: 'הקישור לא תקף', // addFriend.landing.invalid.title
    invalidBody: 'הקישור פג או הוסר. אפשר לבקש קישור חדש מהחבר.', // addFriend.landing.invalid.body
    offline: 'אישור הזמנה דורש חיבור לאינטרנט. אפשר לנסות שוב כשיחזור.', // addFriend.landing.offline
    success: (name: string) => `{אתה עוקב|את עוקבת} עכשיו אחרי ${name}`, // addFriend.landing.success
    successPrivate: (name: string) => `הבקשה נשלחה ל-${name}`, // addFriend.landing.success.private
  },
  settings: {
    title: 'חברים ופרטיות',
    linkRow: 'חברים ופרטיות',
    linkNote: 'שם משתמש, חשבון פרטי וחסימות',
    handleTitle: 'שם משתמש',
    handleNone: 'עוד לא נבחר שם משתמש',
    handleChoose: 'בחירה',
    handleChange: 'שינוי',
    privateTitle: 'חשבון פרטי',
    privateNote: 'מי שרוצה לעקוב צריך אישור שלך. מי שכבר עוקב ממשיך לעקוב.',
    searchableTitle: 'אפשר למצוא אותי בחיפוש',
    searchableNote: 'החיפוש הוא לפי שם משתמש בלבד, לא לפי אימייל או שם.',
    offlineNote: 'שינוי ההגדרות דורש חיבור לאינטרנט.',
    blockedTitle: 'משתמשים חסומים',
    blockedEmpty: 'אין משתמשים חסומים.',
    blockedNote: 'חסימה מסתירה את שני החשבונות זה מזה, ומסירה כל מעקב ביניהם.',
    unblock: 'ביטול חסימה',
    unblockA11y: (name: string) => `ביטול החסימה של ${name}`,
    loadError: 'לא הצלחנו לטעון את ההגדרות. {נסה|נסי} שוב.',
    saveError: 'השינוי לא נשמר. {נסה|נסי} שוב.',
  },
} as const;

export const followersLabel = (n: number): string => (n === 0 ? 'עוד אין עוקבים' : n === 1 ? 'עוקב אחד' : `${n} עוקבים`);

export const strengthenedLabel = (n: number): string => (n === 0 ? 'עוד לא התחזקו מילים השבוע' : n === 1 ? 'מילה אחת התחזקה השבוע' : `${n} מילים התחזקו השבוע`);

export function lastActiveLabel(last: LastActive): string {
  switch (last.kind) {
    case 'today':
      return 'פעילות אחרונה: היום';
    case 'yesterday':
      return 'פעילות אחרונה: אתמול';
    case 'days':
      return `פעילות אחרונה: לפני ${last.n} ימים`;
    case 'month':
      return 'פעילות אחרונה: לפני יותר מחודש';
    case 'none':
      return copy.row.noActivity;
  }
}

/** "יחידה 7 · בשוק", the title alone for the sounds unit, "בתחילת הדרך" with no step, nothing for a unit this course lacks. */
export function unitLabel(stepId: string | null, info: UnitInfo | null): string | null {
  if (stepId === null) return copy.row.unitNone;
  if (!info) return null;
  return info.number === 0 ? info.title : `יחידה ${info.number} · ${info.title}`;
}

export const lessonsLabel = (n: number): string => (n === 0 ? copy.profile.lessonsZero : n === 1 ? copy.profile.lessonsOne : copy.profile.lessonsOther(n));

/** What a failed action says, for a toast. `null`: say nothing (the person cancelled). */
export function actionErrorText(reason: FailureKind): string | null {
  switch (reason) {
    case 'cancelled':
      return null;
    case 'rate':
      return copy.tooMany;
    case 'offline':
      return copy.offlineActions;
    case 'following_limit':
      return copy.followingLimit;
    case 'name_invalid':
      return copy.nameInvalid;
    case 'expired':
      return copy.expired;
    default:
      return copy.actionError;
  }
}
