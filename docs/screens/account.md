# Screen Spec · Account (חשבון)

> **היקף (ADR 0007):** חשבון הוא **אופציונלי**. האפליקציה נפתחת ישר ל-onboarding ולשיעור הראשון, ואף שיעור, מסך או סנכרון לא ממתינים להתחברות או לרשת. החשבון נותן שלושה דברים: גיבוי, כמה מכשירים וחברים. התחברות רק עם **Google** (Sign in with Apple נדחה עד build ל-iOS; iPhone משתמשים בגרסת הרשת). אין תשלומים, צ'אט, ליגות או התראות על חברים ([ADR 0001](../adr/0001-no-business-features.md) §1, §3, §7 נשארים בתוקף).
>
> **בלי backend מוגדר** (`extra.apiBaseUrl` חסר ב-`app.json`) כל המסכים והשורות במסמך הזה מוסתרים והאפליקציה פועלת כמו היום: מצב אורח ואופליין מלא ([ADR 0007](../adr/0007-accounts-backend-sync-friends.md), "Consequences").
>
> **מסמכים שהטענה "אין חשבון" בהם מיושנת:** [profile.md](profile.md) (§1, §3.1 סעיף 5, בדיקה 6) ו-[onboarding.md](onboarding.md) (הערת הפתיחה ושלב 8). עדכון שלהם הוא מעקב נפרד (D-03) ולא חלק מהמסמך הזה.

**Tier:** T2 · **מקורות:** [ADR 0007](../adr/0007-accounts-backend-sync-friends.md) §1, §3, §5, §7 · [plan 2026-10](../plans/2026-10-next-level.md) §3.2, §3.3 · [03-design-system](../03-design-system.md) §5, §11 · [profile.md](profile.md) · [lesson-complete.md](lesson-complete.md)

**רכיבים:** קיימים ב-`apps/mobile/src/ui`: `Screen`, `Card`, `Button`, `AppText`, `Icon`, `ProgressBar`, `Star8`. קיימים ב-`features/profile/parts.tsx` ו-`features/onboarding`: `SwitchRow`, `SectionTitle`, `Divider`, `Choice`. רכיבי 03 §11.1 שעדיין לא בקוד: `Toast`, `Modal` (בקוד היום: `Modal` של RN כמו ב-`ResetProgress`), `Skeleton`, `ErrorState`, `IconButton`. **חדשים שהמסמך הזה מגדיר:** `PersonAvatar` ו-`GoogleSignInButton` (§3.5). הם משמשים גם את [friends.md](friends.md), [friend-profile.md](friend-profile.md) ו-[add-friend.md](add-friend.md). **אייקונים חדשים ל-`ICONS` ב-`src/ui/Icon.tsx` (Lucide):** `cloud: Cloud`, `phone: Smartphone`, `friends: Users`, `trash: Trash`. `GoogleMark` הוא SVG רשמי של Google ולא אייקון Lucide. כל שמות ה-Lucide החדשים בחמשת מסמכי המסכים (`Users`, `UserPlus`, `UserCheck`, `Cloud`, `CloudOff`, `Smartphone`, `Trash`, `Search`, `Share2`, `Copy`, `Ellipsis`, `Ban`, `Download`) נבדקו מול `lucide-react-native` 1.49 שמותקן ב-repo.

## 1. Purpose
להציע לשמור את ההתקדמות בחשבון Google (פעם אחת אחרי השיעור הראשון, ובכל רגע מהפרופיל), ולהציג ולנהל את החשבון: סנכרון, פרטיות, התנתקות ומחיקה. המשתמש לא נדרש להתחבר כדי ללמוד, והמסך לא מעכב אותו.

## 2. Entry / Exit
- **Routes (Expo Router):** `/account` ו-`/account/remove` (Stack מעל הטאבים; בלי header מובנה: שורת "חזרה" כמו ב-`WordsScreen`). המסך נקרא `remove` ולא `delete` כי ה-Worker עונה בעצמו ב-`/account/delete` בדף הציבורי של מחיקת חשבון (הקישור של Google Play), ולכן מסך באפליקציה בשם הזה לא היה נטען ברענון באתר (סקירת האבטחה, F17).
- **פרמטרים של `/account`:** `from=first-lesson | profile | friends | invite` (קובע כותרת ויציאה), `returnTo` (נתיב פנימי מתוך רשימה סגורה: `/add/<code>`, `/friends/add`, `/(tabs)/friends`; כל ערך אחר מתעלמים ממנו), `section=privacy` (גלילה לכרטיס הפרטיות).
- **כניסה:**

| מאיפה | איך | `from` |
|---|---|---|
| אחרי השיעור הראשון | "סיום" ב-`LessonCompleteScreen` של `u01.l1`, אם האפליקציה במצב אורח ומחוברת ל-backend ו-`device_prefs.savePromptSeen` לא נקבע. `router.replace`, לא `push` | `first-lesson` |
| Profile | `AccountCard` בפרופיל (§3.4) | `profile` |
| טאב חברים | כפתור "התחברות" כשמנותקים ([friends.md](friends.md) §4) | `friends` |
| קישור הזמנה | נחיתה ב-`/add/<code>` כשמנותקים ([add-friend.md](add-friend.md) §3.3) | `invite` + `returnTo` |
| Add friend | שורת "הגדרות פרטיות" ([add-friend.md](add-friend.md)) | `profile` + `section=privacy` |

- **יציאה:** `first-lesson`: התחברות או "לא עכשיו" ← `router.replace('/learn')`. `returnTo` קיים ← `router.replace(returnTo)`. אחרת "חזרה" ← `router.back()` (ל-Profile). מחיקה מוצלחת ← מסך סיום ← `/learn`.
- **הצעה חד-פעמית:** `savePromptSeen = true` נכתב ברגע שהמסך מוצג (גם אם האפליקציה נסגרה), ולכן הוא לא חוזר. אחרי הדילוג החשבון נשאר זמין **רק** ב-Profile. אין תזכורות נוספות ואין "בואו נשמור" חוזר.
- **Deep link:** אין. `/account` פנימי בלבד.
- **שינויים נדרשים במסכים קיימים:** (1) `LessonCompleteScreen`: כלל ה"סיום" למעלה. (2) `ProfileScreen`: `AccountCard` מתחת ל-`NameField`, ושורה "אחסון ואופליין" ב-Card ההגדרות ([offline-storage.md](offline-storage.md)); הטקסט "אין חשבון, ואין שליחת נתונים" ב-Card "אודות" מוחלף ב-`account.about.guest` / `account.about.signedIn` (§6). (3) `app/_layout.tsx`: טיפול ב-`account.status = 'expired'` (§4).

## 3. Layout
> בשרטוטים האלמנט הראשון בכל שורה הוא בצד **start** (ימין).

### 3.1 `/account` · מנותק (`from=profile | friends | invite`)
```
┌──────────────────────────────────────────┐
│ ‹ חזרה                                    │  ← שורת חזרה (Pressable, 48dp)
│ AppText heH1   שמרו את ההתקדמות           │
│ AppText heBody עם חשבון Google ההתקדמות   │
│   נשמרת גם אם מחליפים טלפון…              │
│ ┌ Card flat ───────────────────────────┐ │
│ │ [Icon cloud]   גיבוי                  │ │
│ │                ההתקדמות לא הולכת…     │ │
│ │ ──────────────────────────────────── │ │  ← Divider
│ │ [Icon phone]   כמה מכשירים            │ │
│ │ ──────────────────────────────────── │ │
│ │ [Icon friends] חברים                  │ │
│ └──────────────────────────────────────┘ │
│ [ GoogleSignInButton · המשך עם Google ]   │  ← רוחב מלא, 56dp
│ AppText heCaption textSecondary           │
│   נשמור את ההתקדמות שלכם ואת השם…         │
│   [Button ghost sm: מדיניות פרטיות]       │
│ AppText heSmall  אפשר להמשיך ללמוד גם בלי │
│   חשבון.                                  │
└──────────────────────────────────────────┘
```
בשורה "חברים" הגוף אומר במפורש "בלי צ'אט ובלי דירוגים" (`account.benefit.friends.body`).

### 3.2 `/account?from=first-lesson` · שלב "שומרים את ההתקדמות"
זהה ל-3.1 עם שלושה הבדלים: (1) אין שורת "חזרה" (אי אפשר לחזור לשיעור שהסתיים); (2) למעלה `Star8` 96dp עם `Icon check` (`onPrimarySoft`) במקום הכותרת הפשוטה, והכותרת היא `account.firstLesson.title`; (3) מתחת לכפתור Google כפתור `Button variant="ghost" size="lg" fullWidth` "לא עכשיו" (בולט כמו כל כפתור אחר, לא טקסט קטן) ומעליו `account.firstLesson.skipNote`.
```
┌──────────────────────────────────────────┐
│        [Star8 96 · Icon check]            │
│ heH1   שומרים את ההתקדמות?                │
│ heBody סיימתם את השיעור הראשון! …          │
│ ┌ Card flat: 3 יתרונות ┐ (כמו 3.1)        │
│ [ GoogleSignInButton ]                    │
│ [ Button ghost lg: לא עכשיו ]             │
│ heCaption שורת פרטיות · אפשר להתחבר בכל   │
│   רגע מהפרופיל                            │
└──────────────────────────────────────────┘
```

### 3.3 `/account` · מחובר
```
┌──────────────────────────────────────────┐
│ ‹ חזרה                                    │
│ heH1  חשבון                               │
│ ┌ Card raised ─────────────────────────┐ │
│ │ [PersonAvatar lg]  דנה (heH3)        │ │
│ │                    dana@gmail.com     │ │  ← heSmall textSecondary, LTR
│ │ ──────────────────────────────────── │ │
│ │ שם משתמש        @dana_k        ›    │ │  ← שורה לחיצה → HandleSheet
│ │   (אין: "עוד לא נבחר" + [בחרו])       │ │
│ └──────────────────────────────────────┘ │
│ ┌ Card flat · סנכרון ──────────────────┐ │
│ │ סונכרן לפני 3 דק'                     │ │
│ │ (2 פעילויות ממתינות לסנכרון)          │ │
│ │ [Button secondary sm: סנכרון עכשיו]   │ │
│ └──────────────────────────────────────┘ │
│ ┌ Card flat · פרטיות וחברים ───────────┐ │  ← section=privacy גולל לכאן
│ │ SwitchRow  חשבון פרטי                 │ │
│ │ SwitchRow  אפשר למצוא אותי לפי שם…    │ │
│ │ שורה: משתמשים חסומים (n)           ›  │ │  ← Sheet (§3.6)
│ └──────────────────────────────────────┘ │
│ [ Button secondary: התנתקות ]             │
│ [ שורה בצבע error: [Icon trash] מחיקת חשבון › ] │
└──────────────────────────────────────────┘
```
- השם בכותרת הכרטיס הוא `prefs.name` (אותו שדה של `NameField` בפרופיל), ואם ריק: `{לומד|לומדת}`. מתחת: `account.name.note` ("השם שחברים רואים הוא השם שבראש הפרופיל").
- האימייל וה-handle עטופים ב-`bidi.ltr` (03 §9.2; בקוד היום `iso()` ב-`features/learn/levelFormat.ts`) כדי שלא יתהפכו ב-RTL.
- שורת מחיקה: `Pressable` 56dp, טקסט `error`, בלי רקע (לא `Button danger`: הכפתור האדום מופיע רק בשלב האישור הסופי).

### 3.4 `AccountCard` בפרופיל (מתחת ל-`NameField`)
`Card variant="flat"` לחיץ (`accessibilityRole="button"`), לוחץ ← `router.push('/account?from=profile')`.
```
מנותק:   │ [Icon user]  חשבון                      ›│
         │              שמרו את ההתקדמות והוסיפו חברים. │
מחובר:   │ [PersonAvatar md] דנה                    ›│
         │            מחוברת עם Google · סונכרן לפני 3 דק' │
פג:      │ [Icon info]  ההתחברות פגה               ›│
         │              התחברו שוב כדי להמשיך לסנכרן.   │
```
("מחוברת" נבחר לפי מגדר הפנייה דרך `heG`; ראו `account.card.signedIn.status`.)

### 3.5 רכיבים חדשים
- **`PersonAvatar`** (`src/ui/PersonAvatar.tsx`, גדלים `sm 40`, `md 56`, `lg 88`, `xl 120`; מוצע כתוספת ל-03 §11.2). עיגול עם **ראשי תיבות** (האות הראשונה של המילה הראשונה בשם, עברית או לטינית) ב-`heH3`/`heH2` לפי הגודל. צבע רקע/טקסט קבוע לכל `userId` מתוך שלישיית הטוקנים של `sectionTone` ב-`LearnScreen`: `primarySoft/onPrimarySoft`, `warningSoft/onWarningSoft`, `successSoft/onSuccessSoft` (hash יציב של ה-id). **תמונה:** אם יש `avatarUrl` ו-`expo-image` טעון בהצלחה, מוצגת במקום ראשי התיבות; כשל או אופליין חוזרים בשקט לראשי תיבות. **כלל פרטיות:** תמונה מוצגת רק לאדם שהקשר איתו כבר פעיל (עוקבים אחריו או הוא עוקב); בתוצאות חיפוש, בהזמנה ובבקשות מעקב מוצגים ראשי תיבות בלבד. דקורטיבי: `accessibilityElementsHidden` (השם מופיע בטקסט לידו).
- **`GoogleSignInButton`** (`features/account/`):
  - **native:** `Button variant="secondary" size="lg" fullWidth` עם `GoogleMark` (SVG רשמי של Google דרך `react-native-svg`, בצבעי המותג, 20dp, בצד start) והתווית "המשך עם Google". הצבעים הם של `secondary` (פני `surface`), כך שהכפתור עומד בהנחיות המותג של Google גם ב-dark.
  - **web (`GoogleSignInButton.web.tsx`):** קונטיינר שמציג את הכפתור הרשמי של Google Identity Services: טוען את `https://accounts.google.com/gsi/client` ומציג `google.accounts.id.renderButton` (`type: 'standard'`, `theme: 'outline'`, `size: 'large'`, `text: 'continue_with'`, `locale: 'he'`, רוחב לפי הקונטיינר, מקסימום 400). ה-callback מחזיר `credential` (ID token) לאותו `account.signInWithGoogle(idToken)` של native. בלי One Tap בגרסה הראשונה.
  - שני המימושים חושפים אותו חוזה: `onResult({ ok: true, idToken } | { ok: false, reason: 'cancelled' | 'network' | 'unavailable' })`.

### 3.6 Sheets ו-Modals
- **התנתקות** (`Modal` מסוג `confirm`, כמו `ResetProgress`):
```
 heH3  להתנתק?
 heBody  ההתקדמות נשמרת בחשבון, ותחזרו אליה כשתתחברו שוב.
 Choice ◉ להשאיר את ההתקדמות במכשיר הזה       ← ברירת מחדל
          אפשר להמשיך ללמוד כאורחים.
 Choice ○ להסיר את ההתקדמות מהמכשיר הזה
          המכשיר יחזור למצב התחלתי. החשבון נשאר כמו שהוא.
 (רק אם יש פעילויות לא מסונכרנות ובחרו "להסיר"): `Card variant="soft"` ברקע `warningSoft`,
   טקסט `onWarningSoft` ו-`Icon info`, עם `account.signOut.unsynced`
 [ Button primary: התנתקות ]  / [ Button ghost: ביטול ]
```
כשבחרו "להסיר" הכפתור הראשי הופך ל-`danger` עם התווית "הסרה והתנתקות".
- **משתמשים חסומים** (`Modal` מסוג `bottomSheet`): כותרת, רשימת שורות (`PersonAvatar sm` ראשי תיבות, שם, handle, `Button secondary sm` "ביטול חסימה"), מצב ריק "לא חסמתם אף אחד".
- **`HandleSheet`:** מוגדר ב-[add-friend.md](add-friend.md) §3.4 ונפתח גם משורת "שם משתמש" כאן.

### 3.7 `/account/remove`
שלב 1: מסך מלא (שורת "חזרה", ללא הכפתור האדום).
```
┌──────────────────────────────────────────┐
│ ‹ חזרה                                    │
│ heH1  מחיקת החשבון                        │
│ heBody  המחיקה סופית ואי אפשר לשחזר אותה. │
│ ┌ Card flat ───────────────────────────┐ │
│ │ heH3 מה יימחק                         │ │
│ │ [Icon close]  הפרופיל: שם, אימייל…    │ │
│ │ [Icon close]  ההתקדמות בענן…          │ │
│ │ [Icon close]  עוקבים, בקשות וחסימות   │ │
│ │ [Icon close]  קישורי ההזמנה           │ │
│ │ ──────────────────────────────────── │ │
│ │ heH3 מה לא יימחק                      │ │
│ │ [Icon check]  חשבון Google שלכם לא…   │ │
│ └──────────────────────────────────────┘ │
│ heH3 ומה עם המכשיר הזה?                   │
│ Choice ◉ להשאיר את ההתקדמות כאן, כאורחים  │
│ Choice ○ להסיר גם מהמכשיר הזה             │
│ [ Button secondary lg: המשך ]             │
│ [Button ghost sm: מחיקה גם בלי האפליקציה  │
│   (דף באתר)]                              │
└──────────────────────────────────────────┘
```
שלב 2: `Modal` מסוג `confirm` מעל שלב 1: כותרת "למחוק את החשבון?", גוף עם האימייל (`bidi.ltr`), `Button danger` "כן, למחוק את החשבון" ו-`Button ghost` "לא, לשמור את החשבון" (הכפתור הבטוח הוא ברירת המחדל לפוקוס). אחרי הצלחה: מסך סיום `Star8` + `account.delete.done.*` + `Button primary` "חזרה ללמידה".

## 4. States
| מצב | התנהגות |
|---|---|
| **מנותק** | 3.1 או 3.2. הכפתור תמיד פעיל; בלי רשת: ראו "אופליין". |
| **מתחבר** | `GoogleSignInButton` במצב `loading` (שלוש נקודות, שומר רוחב), שאר המסך לא פעיל. נמשך עד `POST /v1/auth/google` (בדרך כלל < 2s). |
| **מיזוג** | אחרי שהטוקנים נשמרו: מיזוג מקומי של מסד האורח בחשבון (A-10, אירועים מאוחדים בלי אובדן; **אין שאלה "איזו התקדמות לשמור"**). לא חוסם: ה-UI ממשיך מיד ו"מסנכרנים…" מופיע בשורת הסנכרון. |
| **הצלחה** | `Toast success` `account.signIn.success`; `first-lesson`/`returnTo` ← יציאה לפי §2; אחרת נשארים ב-`/account` במצב מחובר. כשהסנכרון הראשון מביא התקדמות קיימת מהחשבון: `Toast info` `account.signIn.merged` (פעם אחת). |
| **מחובר** | 3.3. |
| **התחברות פגה** (`status = 'expired'`: ה-refresh נכשל או נשלל) | האפליקציה ממשיכה לעבוד: כל ההתקדמות נכתבת למסד המקומי של החשבון ומסתנכרנת אחרי התחברות מחדש. ב-`AccountCard` ובראש `/account`: `Card soft` עם `Icon info` ו-`account.expired.*` + `GoogleSignInButton`. טאב חברים מציג את מצב ה"מנותק". |
| **החשבון נמחק ממכשיר אחר** (`GET /v1/me` או refresh מחזיר `account_deleted`) | הטוקנים נמחקים, האפליקציה עוברת למצב אורח עם ההתקדמות שבמכשיר, `Toast info` `account.deletedElsewhere`. |
| **אופליין** (`useOnline()` שקר, §8) | מנותק: מעל הכפתור שורת `account.error.network.body` ב-`textSecondary` (לא שגיאה אדומה). הכפתור **נשאר פעיל**, ולחיצה עליו מציגה מיד את כרטיס "אין חיבור לאינטרנט" בלי לפתוח את חלון Google. מחובר: הכול מוצג מהמטמון; "סנכרון עכשיו" `disabled` עם `account.sync.offline`; מתגי הפרטיות `disabled` עם `account.privacy.offline`; התנתקות זמינה (§3.6 מזהירה אם יש פעילויות לא מסונכרנות); מחיקה: שלב 2 `disabled` עם `account.delete.offline`. |
| **שגיאה: ההתחברות בוטלה** | חזרה שקטה למצב מנותק. **בלי הודעה ובלי Toast** (המשתמש בחר לבטל); מוכרז לקורא מסך בלבד (`account.error.cancelled.a11y`). |
| **שגיאה: רשת** | `Card soft` + `Icon info`: `account.error.network.*` + `Button secondary sm` "נסו שוב". הלמידה לא נחסמת. |
| **שגיאה: שרת** (5xx, Google token לא תקף, מכסת D1 יומית) | `Card soft` + `Icon info`: `account.error.server.*` או `account.error.google.body`; "נסו שוב". ההתקדמות המקומית לא נוגעת. |
| **שגיאה: אימייל לא מאומת** (`email_not_verified`) | `account.error.unverified`. |
| **web: הדפדפן חסם את חלון ההתחברות** | `account.error.popup`. |
| **web: סקריפט Google לא נטען** (אופליין או חסימה) | במקום הכפתור: `Card soft` `account.error.gis.load` + "נסו שוב" (טוען מחדש את הסקריפט). |
| **סנכרון ידני נכשל** | שורה ניטרלית (`textSecondary` + `Icon info`) `account.sync.failed`. בלי Toast, בלי אדום. סנכרון אוטומטי שנכשל לא מציג דבר מלבד זמן "סונכרן" ישן ([plan](../plans/2026-10-next-level.md) §3.3). |
| **מחיקה: בהמתנה** | `Button danger` ב-`loading`, שאר המסך לא פעיל. |
| **מחיקה: רשת / שרת / תוצאה לא ידועה** | `Card soft` עם `account.delete.error.network` / `.server` / `.unknown` ו"נסו שוב". ב-401 על `DELETE` (החשבון כבר לא קיים) מתייחסים להצלחה. |
| **מחיקה: הצלחה** | מסך סיום (§3.7), טוקנים נמחקו, מסד החשבון נשאר או נמחק לפי הבחירה. |

## 5. Interactions & motion
- **כפתור Google:** 3D press רגיל (80ms). בלי haptic מיוחד (`secondary`).
- **הצלחת התחברות:** `haptic.success` + `Toast success`. מעבר ל-"מחובר": crossfade 150ms בין המצבים (לא slide).
- **"סנכרון עכשיו":** `Button loading` עד החזרה (מינימום 400ms כדי שלא יהבהב), אחר כך השורה "סונכרן עכשיו" ב-crossfade 150ms. `haptic.light`.
- **מתגי פרטיות:** עדכון אופטימי מיידי + `PATCH /v1/me`; בכישלון חוזר לערך הקודם עם `Toast error` `account.privacy.error` ו-`haptic.error`. `haptic.light` בהחלפה.
- **Sheets/Modals:** פתיחה `sheet` (320ms, spring `sheet`); סגירה בלחיצה על scrim מותרת, **חוץ ממחיקה בשלב 2** (`confirm` הרסני).
- **מחיקה:** אין אנימציית חגיגה. מסך הסיום נכנס ב-crossfade 240ms.
- **Pull-to-refresh** על `/account` מחובר: `syncNow()` (כמו הכפתור).
- **Reduce motion:** החלפות מצב ב-crossfade 150ms (בלי תנועה מרחבית); `Star8` סטטי; 3D press נשאר (משוב תפקודי, 03 §6.6).

## 6. Copy (i18n)
פנייה בלשון רבים וניטרלית כברירת מחדל (כמו בשאר האפליקציה). כשהמגדר משנה את הצורה, כותבים `{זכר|נקבה}` והוא נפתר לפי `prefs.addressGender` דרך `heG`. אין צורות סלאש. אין ערבית בטקסטי המסך. בטבלאות `\|` הוא רק בריחה של Markdown: בקוד הסימון הוא `{מחובר|מחוברת}` עם pipe רגיל.

| key | טקסט |
|---|---|
| `account.title` | חשבון |
| `account.back` | חזרה |
| `account.card.signedOut.body` | שמרו את ההתקדמות והוסיפו חברים. |
| `account.card.signedIn.status` | {מחובר\|מחוברת} עם Google |
| `account.card.expired.title` | ההתחברות פגה |
| `account.expired.body` | התחברו שוב כדי להמשיך לסנכרן. ההתקדמות שלכם ממשיכה להישמר במכשיר. |
| `account.signedOut.title` | שמרו את ההתקדמות |
| `account.signedOut.body` | עם חשבון Google ההתקדמות נשמרת גם אם מחליפים טלפון, ואפשר להמשיך ממכשיר אחר. |
| `account.firstLesson.title` | שומרים את ההתקדמות? |
| `account.firstLesson.body` | סיימתם את השיעור הראשון! התחברות עם Google תשמור אותו גם אם תחליפו טלפון. |
| `account.firstLesson.skip` | לא עכשיו |
| `account.firstLesson.skipNote` | אפשר להתחבר בכל רגע מהפרופיל. |
| `account.benefit.backup.title` | גיבוי |
| `account.benefit.backup.body` | ההתקדמות לא הולכת לאיבוד כשמחליפים או מאפסים טלפון. |
| `account.benefit.devices.title` | כמה מכשירים |
| `account.benefit.devices.body` | ממשיכים מאותה נקודה בטלפון ובדפדפן. |
| `account.benefit.friends.title` | חברים |
| `account.benefit.friends.body` | עוקבים אחרי חברים ורואים את הרצף וההתקדמות שלהם. בלי צ'אט ובלי דירוגים. |
| `account.google.cta` | המשך עם Google |
| `account.privacy.line` | נשמור את ההתקדמות שלכם ואת השם, האימייל והתמונה מחשבון Google. בלי פרסומות ובלי מעקב. אפשר למחוק הכול בכל רגע. |
| `account.privacy.link` | מדיניות פרטיות |
| `account.optional.note` | אפשר להמשיך ללמוד גם בלי חשבון. |
| `account.signIn.success` | {מחובר\|מחוברת}. ההתקדמות נשמרת בחשבון. |
| `account.signIn.merged` | מצאנו התקדמות בחשבון ואיחדנו אותה עם המכשיר הזה. |
| `account.name.note` | השם שחברים רואים הוא השם שבראש הפרופיל. |
| `account.email.label` | אימייל |
| `account.handle.label` | שם משתמש |
| `account.handle.empty` | עוד לא נבחר |
| `account.handle.choose` | בחרו שם משתמש |
| `account.sync.title` | סנכרון |
| `account.sync.last` | סונכרן {ago} |
| `account.sync.never` | עוד לא סונכרן |
| `account.sync.syncing` | מסנכרנים… |
| `account.sync.now` | סנכרון עכשיו |
| `account.sync.offline` | אין חיבור. נסנכרן אוטומטית כשיחזור. |
| `account.sync.failed` | לא הצלחנו לסנכרן עכשיו. ננסה שוב אוטומטית. |
| `account.sync.pending.one` | פעילות אחת ממתינה לסנכרון |
| `account.sync.pending.other` | {n} פעילויות ממתינות לסנכרון |
| `account.friends.title` | פרטיות וחברים |
| `account.private.title` | חשבון פרטי |
| `account.private.note` | מי שרוצה לעקוב אחריכם צריך את האישור שלכם. מי שכבר עוקב ממשיך לעקוב. |
| `account.searchable.title` | אפשר למצוא אותי לפי שם משתמש |
| `account.searchable.note` | כבוי: רק מי שקיבל ממכם קישור הזמנה יכול לעקוב אחריכם. |
| `account.privacy.offline` | שינוי הגדרות פרטיות דורש חיבור לאינטרנט. |
| `account.privacy.error` | השינוי לא נשמר. נסו שוב. |
| `account.blocked.title` | משתמשים חסומים |
| `account.blocked.count` | {n} חסומים |
| `account.blocked.empty` | לא חסמתם אף אחד. |
| `account.blocked.unblock` | ביטול חסימה |
| `account.signOut.cta` | התנתקות |
| `account.signOut.title` | להתנתק? |
| `account.signOut.body` | ההתקדמות נשמרת בחשבון, ותחזרו אליה כשתתחברו שוב. |
| `account.signOut.keep.title` | להשאיר את ההתקדמות במכשיר הזה |
| `account.signOut.keep.note` | אפשר להמשיך ללמוד כאורחים. |
| `account.signOut.remove.title` | להסיר את ההתקדמות מהמכשיר הזה |
| `account.signOut.remove.note` | המכשיר יחזור למצב התחלתי. החשבון נשאר כמו שהוא. |
| `account.signOut.unsynced` | יש התקדמות שעוד לא נשמרה בחשבון. אם תסירו אותה עכשיו, היא תאבד. |
| `account.signOut.confirm` | התנתקות |
| `account.signOut.removeConfirm` | הסרה והתנתקות |
| `account.signOut.cancel` | ביטול |
| `account.about.guest` | ההתקדמות נשמרת רק במכשיר הזה. אפשר לשמור אותה בחשבון. |
| `account.about.signedIn` | ההתקדמות נשמרת במכשיר ובחשבון שלכם. |
| `account.delete.entry` | מחיקת חשבון |
| `account.delete.title` | מחיקת החשבון |
| `account.delete.intro` | המחיקה סופית ואי אפשר לשחזר אותה. |
| `account.delete.deleted.title` | מה יימחק |
| `account.delete.item.profile` | הפרופיל: שם, אימייל, תמונה ושם משתמש |
| `account.delete.item.progress` | ההתקדמות בענן: שיעורים, חזרות, רצף ו-XP |
| `account.delete.item.social` | העוקבים, מי שעוקבים אחריהם, בקשות וחסימות |
| `account.delete.item.invites` | קישורי ההזמנה |
| `account.delete.stays.title` | מה לא יימחק |
| `account.delete.stays.body` | חשבון Google שלכם לא נפגע. ההתקדמות שבמכשיר הזה נשארת, אלא אם תבחרו להסיר אותה. |
| `account.delete.device.title` | ומה עם המכשיר הזה? |
| `account.delete.device.keep` | להשאיר את ההתקדמות כאן, כאורחים |
| `account.delete.device.remove` | להסיר גם מהמכשיר הזה |
| `account.delete.next` | המשך |
| `account.delete.web` | אפשר למחוק את החשבון גם בלי האפליקציה, בדף באתר |
| `account.delete.confirm.title` | למחוק את החשבון? |
| `account.delete.confirm.body` | החשבון {email} יימחק לצמיתות, יחד עם כל ההתקדמות שבענן. אי אפשר לבטל. |
| `account.delete.confirm.cta` | כן, למחוק את החשבון |
| `account.delete.cancel` | לא, לשמור את החשבון |
| `account.delete.offline` | מחיקת חשבון דורשת חיבור לאינטרנט, כדי שנוכל לוודא שהיא הושלמה. |
| `account.delete.progress` | מוחקים… |
| `account.delete.done.title` | החשבון נמחק |
| `account.delete.done.body` | כל הנתונים שלכם נמחקו מהשרת. |
| `account.delete.done.cta` | חזרה ללמידה |
| `account.delete.error.network` | לא הצלחנו להגיע לשרת. בדקו את החיבור ונסו שוב. |
| `account.delete.error.server` | משהו השתבש והחשבון עדיין לא נמחק. נסו שוב בעוד כמה דקות. |
| `account.delete.error.unknown` | לא הצלחנו לוודא אם החשבון נמחק. נסו שוב, ואם הוא כבר נמחק נאשר זאת. |
| `account.error.network.title` | אין חיבור לאינטרנט |
| `account.error.network.body` | ההתחברות צריכה רשת. אפשר להמשיך ללמוד ולנסות שוב אחר כך. |
| `account.error.server.title` | משהו השתבש אצלנו |
| `account.error.server.body` | ההתקדמות שלכם שמורה במכשיר. נסו שוב בעוד כמה דקות. |
| `account.error.google.body` | ההתחברות עם Google לא הושלמה. נסו שוב. |
| `account.error.unverified` | כתובת האימייל בחשבון Google הזה לא מאומתת. אמתו אותה ב-Google ונסו שוב. |
| `account.error.popup` | הדפדפן חסם את חלון ההתחברות. אפשרו חלונות קופצים לאתר ונסו שוב. |
| `account.error.gis.load` | לא הצלחנו לטעון את כפתור ההתחברות של Google. בדקו את החיבור ונסו שוב. |
| `account.error.cancelled.a11y` | ההתחברות בוטלה |
| `account.error.retry` | נסו שוב |
| `account.deletedElsewhere` | החשבון נמחק. ההתקדמות נשארה במכשיר הזה, ואפשר להמשיך כאורחים. |
| `common.ago.now` | עכשיו |
| `common.ago.minute.one` | לפני דקה |
| `common.ago.minute.other` | לפני {n} דק' |
| `common.ago.hour.one` / `.two` / `.other` | לפני שעה / לפני שעתיים / לפני {n} שעות |
| `common.ago.day.one` / `.two` / `.other` | לפני יום / לפני יומיים / לפני {n} ימים |

`common.ago.*` הוא עזר משותף: `agoHe(then, now)` ב-`apps/mobile/src/features/account/syncLine.ts` (טהור, `now` מועבר מבחוץ, עם בדיקות לכל גבול: 59 שניות, 60 דקות, 24 שעות). המשפט הסופי מורכב כ"סונכרן {ago}" או "עודכן {ago}". כש-`now` קטן מ-`then` (שעון מכשיר לא מדויק) מציגים "עכשיו".

## 7. Accessibility
- סדר פוקוס מנותק: חזרה ← כותרת ← 3 היתרונות (קבוצה אחת: "יתרונות החשבון", שלוש שורות בתוכה) ← כפתור Google ← שורת הפרטיות ← "מדיניות פרטיות" ← הערה. במצב `first-lesson`: ... ← כפתור Google ← "לא עכשיו" (הפוקוס הראשוני נשאר בכותרת, לא על כפתור ההתחברות).
- `GoogleSignInButton`: `accessibilityRole="button"`, תווית "המשך עם Google", `accessibilityState.busy` בטעינה. בגרסת web התווית מגיעה מ-GIS (`locale: 'he'`).
- מצבי שגיאה: `Card` עם `accessibilityLiveRegion="polite"` ו-`announceForAccessibility` של הטקסט. ביטול התחברות: הכרזה בלבד.
- `PersonAvatar`: דקורטיבי (`accessibilityElementsHidden`); `AccountCard` בעל תווית מאוחדת: "חשבון, מחוברת עם Google, סונכרן לפני 3 דקות. לפתיחת ניהול החשבון". אימייל ו-handle עם תווית נקייה מתווי bidi ("אימייל: dana@gmail.com", "שם משתמש: dana_k").
- מתגים: `SwitchRow` עם `accessibilityState.checked` ו-`disabled` (אופליין), ההסבר ב-`note` מוקרא.
- Modal התנתקות: `Choice` הוא `radio` עם `selected`; הפוקוס נכנס לכותרת; הכפתור הראשי מוקרא לפי הבחירה ("הסרה והתנתקות").
- מחיקה: שלב 2 מכריז את הכותרת ואת האימייל; הפוקוס הראשוני על "לא, לשמור את החשבון".
- 48dp לכל שורה לחיצה (שורת מחיקה, "שם משתמש", "משתמשים חסומים"); ב-200% ה-Cards מתרחבים (`minHeight`), הערכים עוברים לשורה משנית.
- ניגודיות: `textSecondary`/`textTertiary` על `surface` ועל `bg` לפי 03 §2.4. טקסט שורת המחיקה הוא `error` על `bg`: 7.5:1 ב-dark (03 §2.4) ובבהיר כ-5.2:1 (חישוב מ-5.43 של `textInverse` על `error`; לאמת ב-PR). שניהם מעל 4.5.

## 8. Data
**כל ה-endpoints מסומנים proposed; מי שמממש הם WP A-06 (שרת) ו-A-08 עד A-11 (אפליקציה).**

- **Store slice `account`** (חדש, אחרי פיצול `store.ts` ב-A-02):
  - state: `status: 'guest' | 'signedIn' | 'expired'`, `user?: { id, displayName, email, handle|null, avatarUrl|null, visibility: 'followers'|'private', searchable }`, `sync: { state: 'idle'|'syncing'|'offline'|'error', lastSyncedAt?: ISO, pendingCount: number }`, `inviteCode?: string`.
  - actions: `signInWithGoogle(idToken) → 'ok' | 'network' | 'server' | 'unverified'`, `signOut({ keepLocal: boolean })`, `deleteAccount({ keepLocal: boolean })`, `syncNow()`, `updateProfile(patch)`.
- **Endpoints (proposed):**

| Endpoint | שימוש במסך |
|---|---|
| `POST /v1/auth/google {idToken}` ← `{ user, accessToken, refreshToken, isNewUser }` | התחברות. 401 `invalid_token`, 403 `email_not_verified`, 5xx |
| `POST /v1/auth/refresh`, `POST /v1/auth/logout` | חידוש טוקן; התנתקות (best effort, לא חוסמת) |
| `GET /v1/me` | רענון פרופיל בפתיחת `/account`; 404 `account_deleted` ← §4 |
| `PATCH /v1/me {displayName?, handle?, visibility?, searchable?}` | מתגי פרטיות, שם, handle ([add-friend.md](add-friend.md)) |
| `DELETE /v1/me` ← 204 | מחיקה: מוחק כל שורה של המשתמש |
| `POST /v1/sync` | "סנכרון עכשיו" ושורת "סונכרן" (פרוטוקול ב-ADR 0007 §3) |
| `GET /v1/blocks`, `DELETE /v1/blocks/:id` | רשימת חסומים וביטול חסימה (נוספו על ידי המסמך הזה; ראו [friend-profile.md](friend-profile.md) §8) |

- **מקומי:**
  - טוקנים: `expo-secure-store` (מפתחות `auth.access`, `auth.refresh`); web: `localStorage` מרחב `arabic.auth`.
  - `account_prefs` (נסנכרן): שם, מגדר פנייה, יעד יומי וכו' (ADR 0007 §3); `device_prefs` (לא מסונכרן): `savePromptSeen`. קישור הזמנה שהגיע לפני שאפשר היה להשתמש בו (`invite.pending`, קוד וזמן) נשמר ב-kv של החשבון ולא באחסון ההתקדמות ([add-friend.md](add-friend.md) §2); אחרי ההתחברות במסך הזה הוא נפתח פעם אחת, אם אין להתחברות יעד משלה (`returnTo`) וה-onboarding הסתיים.
  - קבצי מסד: `arabic.<userId>.db` ו-`arabic.db` (הקובץ הראשי של המכשיר, שבו משחק אורח; אין `arabic.guest.db`); התנתקות עם "להשאיר" ממשיכה עם ההתקדמות כאורח; "להסיר" מוחקת את קובץ החשבון ומתחילה מצב אורח חדש (onboarding שוב). המכניקה בפועל של A-10.
  - `AccountRepo` (proposed): `getSession()`, `setSession()`, `clearSession()`, `unsyncedCount()`, `removeAccountData(userId)`.
- **כללי נתונים:** בלי אירועי analytics (ADR 0001 §7). בלי נתונים אישיים בלוגים (ADR 0007 §7). שם התצוגה נשלח ב-`PATCH /v1/me` כש-`NameField` נשמר; אם ריק נשלח `{לומד|לומדת}` לפי מגדר הפנייה.
- **מצב רשת:** `useOnline()` (proposed, `features/network/useOnline.ts`): native `useNetworkState()` של `expo-network` (`isInternetReachable ?? isConnected`), web `navigator.onLine` ואירועי `online`/`offline`. זו הערכה בלבד: כש-`useOnline()` אמת והבקשה נכשלת, חלים מצבי השגיאה. כל מצבי ה"אופליין" במסכים החברתיים ובמסך האחסון נשענים עליו.
- **תלות:** ספריית ההתחברות נקבעת ב-D-04. המסך תלוי רק בחוזה `GoogleSignInButton` (§3.5).

## 9. Acceptance tests (Maestro)
(מול backend מדומה או `wrangler dev` עם JWKS מדומה של Google.)
1. התקנה חדשה: onboarding ושיעור 1 ← "סיום" ← `/account?from=first-lesson` עם "שומרים את ההתקדמות?", "המשך עם Google" ו"לא עכשיו". `tapOn: לא עכשיו` ← Learn. הפעלה מחדש והשלמת שיעור 2 ← המסך לא מופיע שוב.
2. Profile ← `tapOn: חשבון` ← 3 היתרונות ושורת הפרטיות. `tapOn: המשך עם Google` (טוקן מדומה) ← `Toast` "מחובר. ההתקדמות נשמרת בחשבון." ובמסך: שם, אימייל ו"סונכרן…".
3. מחובר: `tapOn: סנכרון עכשיו` ← "מסנכרנים…" ואז "סונכרן עכשיו". מצב טיסה ← הכפתור `disabled` ו"אין חיבור. נסנכרן אוטומטית כשיחזור."
4. התנתקות: `tapOn: התנתקות` ← Modal עם שתי בחירות, "להשאיר" נבחר כברירת מחדל. אישור ← Profile מציג מצב מנותק, השיעורים שהושלמו נשארו. חזרה: התחברות מחדש ← "סונכרן".
5. ביטול התחברות (המדומה מחזיר `cancelled`): נשארים במסך, **אין** טקסט שגיאה ו**אין** Toast, והכפתור חוזר למצב רגיל.
6. מצב טיסה ומנותק: `tapOn: המשך עם Google` ← `Card` "אין חיבור לאינטרנט" ו"נסו שוב"; טאב למידה ושיעור עדיין עובדים.
7. מחיקה: `tapOn: מחיקת חשבון` ← רשימת "מה יימחק" ← "המשך" ← Modal עם האימייל ← "כן, למחוק את החשבון" ← "החשבון נמחק" ← "חזרה ללמידה". בצד השרת כל שורות המשתמש נמחקו. במצב טיסה: שלב 2 `disabled` עם "מחיקת חשבון דורשת חיבור לאינטרנט…".
8. web (`export:web`): כפתור GIS מוצג (`testID: account-google-web`), ובחירת טוקן מדומה מובילה לאותם מצבים; ה-`localStorage` מכיל מרחב `arabic.<userId>` נפרד ואחרי התנתקות עם "להסיר" הוא ריק.
