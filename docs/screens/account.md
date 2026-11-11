# Screen Spec · Account (חשבון)

> **נבדק מול הקוד ב-2026-10-15** (`apps/mobile/src/features/account/*`, `src/app/account/*`, `features/friends/FriendsSettingsScreen.tsx`, `backend/api/src/routes/{auth,me,friends}.ts`). הקוד הוא המקור. עיקר השינויים: השם, ה-handle, מתגי הפרטיות והחסומים עברו מ-`/account` ל-`/friends/settings` ([add-friend.md §3.6](add-friend.md)); אין `Toast` במסך (הצלחת ההתחברות היא כרטיס מידע); נתיבי ה-API "proposed" קיימים; ההתחברות ב-web היא redirect ולא callback.

> **היקף (ADR 0007):** חשבון הוא **אופציונלי**. האפליקציה נפתחת ישר ל-onboarding ולשיעור הראשון, ואף שיעור, מסך או סנכרון לא ממתינים להתחברות או לרשת. החשבון נותן שלושה דברים: גיבוי, כמה מכשירים וחברים. התחברות רק עם **Google** (Sign in with Apple נדחה עד build ל-iOS; iPhone משתמשים בגרסת הרשת). אין תשלומים, צ'אט, ליגות או התראות על חברים ([ADR 0001](../adr/0001-no-business-features.md) §1, §3, §7 נשארים בתוקף).
>
> **בלי backend מוגדר** (`extra.apiBaseUrl` חסר ב-`app.json`) כל המסכים והשורות במסמך הזה מוסתרים והאפליקציה פועלת כמו היום: מצב אורח ואופליין מלא ([ADR 0007](../adr/0007-accounts-backend-sync-friends.md), "Consequences").

**Tier:** T2 · **מקורות:** [ADR 0007](../adr/0007-accounts-backend-sync-friends.md) §1, §3, §5, §7 · [plan 2026-10](../plans/2026-10-next-level.md) §3.2, §3.3 · [03-design-system](../03-design-system.md) §5, §11 · [profile.md](profile.md) · [lesson-complete.md](lesson-complete.md)

**רכיבים:** קיימים ב-`apps/mobile/src/ui`: `Screen`, `Card`, `Button`, `AppText`, `Icon`, `ProgressBar`, `Star8`. קיימים ב-`features/profile/parts.tsx` ו-`features/onboarding`: `SwitchRow`, `SectionTitle`, `Divider`, `Choice`. המסכים משתמשים ב-`Modal` של RN (כמו `ResetProgress`) ובכרטיס `InfoCard` למצבי שגיאה; אין `Toast` ב-`/account` (ה-`Toast` שייך ל-`features/friends/toast.tsx`). ב-`features/account/`: `PersonAvatar` (גדלים `sm 40`, `md 56`, `lg 88`, `xl 120`; גם ב-friends), `GoogleSignInButton` (+ `.web.tsx`), `GoogleMark` (SVG רשמי של Google), `AccountIcon` (Lucide: `cloud`, `phone`, `friends`, `trash`), `AccountCard`, `SyncCard`, `SignOutModal`, `DeleteAccountScreen`, `BackRow`/`Benefits`/`InfoCard` ב-`AccountParts.tsx`.

## 1. Purpose
להציע לשמור את ההתקדמות בחשבון Google (פעם אחת אחרי השיעור הראשון, ובכל רגע מהפרופיל), ולהציג ולנהל את החשבון: סנכרון, כניסה ל"חברים ופרטיות", התנתקות ומחיקה. המשתמש לא נדרש להתחבר כדי ללמוד, והמסך לא מעכב אותו.

## 2. Entry / Exit
- **Routes (Expo Router):** `/account` ו-`/account/remove` (Stack מעל הטאבים; בלי header מובנה: שורת "חזרה" כמו ב-`WordsScreen`). המסך נקרא `remove` ולא `delete` כי ה-Worker עונה בעצמו ב-`/account/delete` בדף הציבורי של מחיקת חשבון (הקישור של Google Play), ולכן מסך באפליקציה בשם הזה לא היה נטען ברענון באתר (סקירת האבטחה, F17).
- **פרמטרים של `/account`:** `from=first-lesson | profile | friends | invite | onboarding` (קובע כותרת ויציאה), `returnTo` (נתיב פנימי מתוך רשימה סגורה: `/add/<code>`, `/friends/add`, `/(tabs)/friends`; כל ערך אחר מתעלמים ממנו). כל פרמטר אחר מתעלמים ממנו (גם `section=privacy` הישן: הגדרות הפרטיות נמצאות ב-`/friends/settings`).
- **כניסה:**

| מאיפה | איך | `from` |
|---|---|---|
| אחרי השיעור הראשון שהושלם | "סיום" ב-`LessonCompleteScreen`, אם האפליקציה במצב אורח (`signed-out`) ומחוברת ל-backend, ההצעה עוד לא הוצגה במכשיר (`auth.promptSeen`) והלומד השלים לכל היותר שיעור אחד (`shouldOfferSaveProgress`; לא חזרה/צ'קפוינט). `router.replace`, לא `push` | `first-lesson` |
| Onboarding, שלב 1 | הקישור "יש לי כבר חשבון" (`onb-sign-in`, רק כשיש חשבונות בגרסה והלומד מנותק). `router.replace` (audit UX-09) | `onboarding` |
| Profile | `AccountCard` בפרופיל (§3.4) | `profile` |
| טאב חברים | כפתור "התחברות" כשמנותקים ([friends.md](friends.md) §4) | `friends` |
| קישור הזמנה | נחיתה ב-`/add/<code>` כשמנותקים ([add-friend.md](add-friend.md) §3.3) | `invite` + `returnTo` |
| Add friend | שורת "פרטיות" ([add-friend.md](add-friend.md)) ← `/friends/settings`, **לא** `/account` | — |

- **יציאה:** `onboarding`: כותרת "כניסה לחשבון" בלי רשימת היתרונות; "חזרה" (וגם חזרה של אנדרואיד) ← `router.replace('/onboarding')`. אחרי ההתחברות המסך מביא את ההתקדמות (`account-restoring`, "מביאים את ההתקדמות שלך…": סנכרון עד שההיסטוריה הגיעה כולה). לחשבון שיש לו היסטוריה או הגדרות המכשיר נחשב כמי שעבר onboarding (`reloadAfterSync`) ← `/learn`; חשבון חדש ← `/onboarding` עם השורה "החשבון מחובר. עוד כמה שאלות קצרות ומתחילים." (`onb-signed-in`). כשל בסנכרון ← `account-restore-failed` עם "לנסות שוב" ו"להמשיך בינתיים" (← `/onboarding`). `destinationAfterRestore` ב-`navigation.ts`. בווב ה-redirect של Google חוזר ל-`/account`, והמסך חוזר ל-`?from=onboarding` לפי מה שנשמר לפני היציאה (`rememberAfterSignIn`).
- `first-lesson`: התחברות או "לא עכשיו" ← `router.replace('/learn')`. `returnTo` קיים ← `router.replace(returnTo)`. אחרת "חזרה" ← `router.back()` (ל-Profile). מחיקה מוצלחת ← מסך סיום ← `/learn`.
- **הצעה חד-פעמית:** `auth.promptSeen = '1'` (דגל מכשיר ב-kv של החשבון) נכתב ברגע שהמסך מוצג (גם אם האפליקציה נסגרה), ולכן הוא לא חוזר. אחרי הדילוג החשבון נשאר זמין **רק** ב-Profile. אין תזכורות נוספות ואין "בואו נשמור" חוזר.
- **Deep link:** אין. `/account` פנימי בלבד.
- **ממומש במסכים קיימים:** `LessonCompleteScreen` (כלל ה"סיום", ראו [lesson-complete.md §2](lesson-complete.md)); `ProfileScreen` (`AccountCard` מתחת לשדה השם, ושורת "אחסון ואופליין", [profile.md](profile.md); משפט הפרטיות ב"אודות" הוא "ההתקדמות נשמרת במכשיר ומגובה בחשבון שלך. לא נאספים נתוני שימוש." / "ההתקדמות נשמרת רק במכשיר הזה. החשבון אופציונלי, ולא נאספים נתוני שימוש."); `_layout.tsx` (אתחול החשבון, סנכרון בחזרה לחזית וברשת).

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
│ ┌ InfoCard · רק מיד אחרי התחברות ───────┐ │  ← "מחובר. ההתקדמות נשמרת בחשבון."
│ ┌ Card raised ─────────────────────────┐ │
│ │ [PersonAvatar lg]  דנה (heH3)        │ │
│ │                    dana@gmail.com     │ │  ← heSmall textSecondary, LTR
│ └──────────────────────────────────────┘ │
│ ┌ Card flat · סנכרון ──────────────────┐ │
│ │ סונכרן לפני 3 דק'                     │ │
│ │ (2 פעילויות ממתינות לסנכרון)          │ │
│ │ [Button secondary sm: סנכרון עכשיו]   │ │
│ └──────────────────────────────────────┘ │
│ ┌ Card flat · חברים ופרטיות        › ──┐ │  ← → /friends/settings
│ │ שם משתמש, חשבון פרטי וחסימות           │ │
│ └──────────────────────────────────────┘ │
│ [ Button secondary: התנתקות ]             │
│ [ שורה בצבע error: [Icon trash] מחיקת חשבון › ] │
└──────────────────────────────────────────┘
```
- השם בכרטיס הוא `prefs.name` (אותו שדה של `NameField` בפרופיל), ואם ריק: שם התצוגה של החשבון, אחריו `@handle`, ואחריו "ללא שם" (`personName`). אין עריכת שם במסך הזה (הוא נערך בפרופיל; `updateDisplayName` ב-store שולח `PATCH /v1/me`).
- **אין** במסך הזה שורת "שם משתמש", מתגי "חשבון פרטי"/"אפשר למצוא אותי" ורשימת חסומים (תוכננו ב-`/account`; בפועל חיים ב-`/friends/settings`, [add-friend.md §3.6](add-friend.md)). הכרטיס `account-friends-settings` מוביל אליהם.
- האימייל עטוף ב-`ltr` (`features/account/format.ts`) כדי שלא יתהפך ב-RTL.
- שורת מחיקה: `Pressable` 56dp, טקסט `error`, בלי רקע (לא `Button danger`: הכפתור האדום מופיע רק בשלב האישור הסופי). אין Pull-to-refresh.

### 3.4 `AccountCard` בפרופיל (מתחת לשדה השם)
`Card variant="flat"` לחיץ (`accessibilityRole="button"`), לוחץ ← `router.push('/account?from=profile')`.
```
מנותק:   │ [Icon user]  חשבון                      ›│
         │              שמרו את ההתקדמות והוסיפו חברים. │
מחובר:   │ [PersonAvatar md] דנה                    ›│
         │            מחוברת עם Google · סונכרן לפני 3 דק' │
פג:      │ [Icon info]  ההתחברות פגה               ›│
         │              התחברו שוב כדי להמשיך לסנכרן.   │
לא זמין: │ [Icon user]  חשבון (מושבת, אפור)           │
         │              שמירה בחשבון עדיין לא זמינה בגרסה הזאת. │  ← בבנייה בלי backend
```
("מחוברת" נבחר לפי מגדר הפנייה דרך `heG`; ראו `account.card.signedIn.status`.)

### 3.5 רכיבים חדשים
- **`PersonAvatar`** (`features/account/PersonAvatar.tsx`, לא `src/ui`; גדלים `sm 40`, `md 56`, `lg 88`, `xl 120`). עיגול עם **ראשי תיבות** (האות הראשונה של המילה הראשונה בשם, עברית או לטינית) ב-`heH3`/`heH2` לפי הגודל. צבע רקע/טקסט קבוע לכל `userId` מתוך שלישיית הטוקנים של `sectionTone` ב-`LearnScreen`: `primarySoft/onPrimarySoft`, `warningSoft/onWarningSoft`, `successSoft/onSuccessSoft` (hash יציב של ה-id). **תמונה:** אם יש `avatarUrl` ו-`expo-image` טעון בהצלחה, מוצגת במקום ראשי התיבות; כשל או אופליין חוזרים בשקט לראשי תיבות. **כלל פרטיות:** תמונה מוצגת רק לאדם שהקשר איתו כבר פעיל (עוקבים אחריו או הוא עוקב); בתוצאות חיפוש, בהזמנה ובבקשות מעקב מוצגים ראשי תיבות בלבד. דקורטיבי: `accessibilityElementsHidden` (השם מופיע בטקסט לידו).
- **`GoogleSignInButton`** (`features/account/`):
  - **native:** `Pressable` 56dp שנראה כמו כפתור `secondary` (פני `surface`, מסגרת, עומק `outline`; לא הרכיב `Button`) עם `GoogleMark` (SVG רשמי של Google, 20dp, בצד start) והתווית "המשך עם Google"; בזמן טעינה שלוש נקודות. הצבעים של `secondary` עומדים בהנחיות המותג של Google גם ב-dark.
  - **web (`GoogleSignInButton.web.tsx`, `testID="account-google-web"`):** קונטיינר שמציג את הכפתור הרשמי של Google Identity Services (`google.accounts.id.renderButton`, `type: 'standard'`, `theme: 'outline'`, `size: 'large'`, `text: 'continue_with'`, `locale: 'he'`). ההתחברות היא **redirect** (`ux_mode: 'redirect'`, `google.web.ts`), לא popup: הדף עובר ל-Google וחוזר דרך `POST /v1/auth/google/web-callback` של ה-Worker, שמשאיר את התוצאה ב-`sessionStorage` (`handoff.ts`); ה-store צורך אותה ב-`init()` (`justSignedIn`) ו-`onResult` אינו נקרא בגרסת ה-web. אין One Tap. כשהסקריפט לא נטען: כרטיס `account.error.gis.load` + "נסו שוב" (`account-google-web-retry`).
  - החוזה המשותף: `onResult({ ok: true, idToken } | { ok: false, reason: 'cancelled' | 'network' | 'unavailable' })` (native).

### 3.6 Sheets ו-Modals
- **התנתקות** (`SignOutModal`, `Modal` של RN מסוג `confirm`, כמו `ResetProgress`; נסגר בלחיצה על מקש חזרה/ביטול):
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
באישור "להסיר" נשלח קודם כל מה שלא סונכרן (עד 6 שניות, כולל המתנה ל-429 קצר). אם משהו לא הגיע לחשבון, לא קורה כלום: הלומד נשאר מחובר, ההתקדמות נשארת, וה-Modal נשאר פתוח עם `account.signOut.notSent` (כמה פעילויות לא נשלחו; אודיט DATA-02).
בכרטיס הסנכרון (§3.3): אירועים שהשרת דחה לתמיד (למשל יותר מדי פעילויות ביום) מוצגים בשורה `account.sync.rejected` עם "הבנתי" עד שהלומד ראה אותה (אודיט DATA-04).
- **משתמשים חסומים** ו-**`HandleSheet`**: לא ב-`/account` אלא ב-`/friends/settings` ו-[add-friend.md](add-friend.md) §3.4 / §3.6.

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
שלב 2: `Modal` של RN מסוג `confirm` מעל שלב 1: כותרת "למחוק את החשבון?", גוף עם האימייל (`ltr`), `Button danger` "כן, למחוק את החשבון" (`delete-confirm`, מושבת אופליין עם הערה) ו-`Button ghost` "לא, לשמור את החשבון". אחרי הצלחה: מסך סיום `Star8` + "החשבון נמחק" + `Button primary` "חזרה ללמידה" (`router.replace('/learn')`). **לא מחובר** (קישור ישיר או סשן שהסתיים): "כדי למחוק חשבון צריך להתחבר אליו קודם." + כפתור "המשך עם Google" ל-`/account`. **התחברות פגה** בזמן המחיקה: כרטיס `account.delete.error.expired` ("ההתחברות פגה, ולכן לא ניתן היה לוודא את המחיקה. התחברו שוב עם Google ואז מחקו את החשבון.").

## 4. States
| מצב | התנהגות |
|---|---|
| **מנותק** | 3.1 או 3.2. הכפתור תמיד פעיל; בלי רשת: ראו "אופליין". |
| **מתחבר** | `GoogleSignInButton` במצב `loading` (שלוש נקודות, שומר רוחב), שאר המסך לא פעיל. נמשך עד `POST /v1/auth/google` (בדרך כלל < 2s). |
| **מיזוג** | אחרי שהטוקנים נשמרו: האירועים של האורח מצטרפים לחשבון (union לפי מזהה אירוע, בלי אובדן; **אין שאלה "איזו התקדמות לשמור"**). לא חוסם: ה-UI ממשיך מיד ו"מסנכרנים…" מופיע בשורת הסנכרון. |
| **הצלחה** | `InfoCard` `account-success` (אייקון `checkCircle`) "מחובר. ההתקדמות נשמרת בחשבון." (לפי מגדר הפנייה) בראש המסך, הכרזה לקורא מסך ו-haptic הצלחה (לא `Toast`); `first-lesson`/`returnTo`/הזמנה ממתינה ← יציאה לפי §2 (`destinationAfterSignIn`); אחרת נשארים ב-`/account` במצב מחובר. |
| **ההתקדמות מהחשבון אוחדה** (הסנכרון הראשון אחרי התחברות חדשה הביא אירועים שלא היו במכשיר: `report.pulled > 0`, `accountMerged` ב-`useAppStore`) | `AccountNotice` (`InfoCard` `account-notice`, אייקון `checkCircle`) `account.signIn.merged`, פעם אחת, במסך שבפוקוס כשהסנכרון מסתיים (`/account` או Learn): הדגל מתנקה מיד והכרטיס נשאר עד שהמסך מאבד פוקוס. פתיחת האפליקציה עם הסשן השמור, או התחברות מחדש לאותו חשבון שההתקדמות שלו כבר במכשיר, לא מציגות אותו. |
| **מחובר** | 3.3. |
| **התחברות פגה** (`status = 'expired'`: ה-refresh נכשל או נשלל) | האפליקציה ממשיכה לעבוד: כל ההתקדמות נכתבת למסד המקומי של החשבון ומסתנכרנת אחרי התחברות מחדש. ב-`AccountCard` ובראש `/account`: `Card soft` עם `Icon info` ו-`account.expired.*` + `GoogleSignInButton`. טאב חברים מציג את מצב ה"מנותק". |
| **החשבון נמחק ממכשיר אחר** (`GET /v1/me` או refresh מחזיר `account_deleted`) | הטוקנים נמחקים והאפליקציה עוברת למצב אורח עם ההתקדמות שבמכשיר (`deletedElsewhere` נקבע ב-`useAccountStore`). `AccountNotice` (`InfoCard` `account-notice`, אייקון `info`) מציג `account.deletedElsewhere` פעם אחת, במסך שבפוקוס (Learn או `/account`), ומנקה את הדגל; הוא קודם להודעת המיזוג. התחברות חדשה מנקה דגל שלא הוצג. |
| **אופליין** (`useOnline()` שקר, §8) | מנותק: מעל הכפתור שורת `account.error.network.body` ב-`textSecondary` (לא שגיאה אדומה). הכפתור **נשאר פעיל**, ולחיצה עליו מציגה מיד את כרטיס "אין חיבור לאינטרנט" בלי לפתוח את חלון Google. מחובר: הכול מוצג מהמטמון; "סנכרון עכשיו" `disabled` עם `account.sync.offline`; התנתקות זמינה (§3.6 מזהירה אם יש פעילויות לא מסונכרנות); מחיקה: שלב 2 `disabled` עם `account.delete.offline`. |
| **שגיאה: ההתחברות בוטלה** | חזרה שקטה למצב מנותק. **בלי הודעה** (המשתמש בחר לבטל); מוכרז לקורא מסך בלבד (`account.error.cancelled.a11y`). |
| **שגיאה: רשת** | `Card soft` + `Icon info`: `account.error.network.*` + `Button secondary sm` "נסו שוב". הלמידה לא נחסמת. |
| **שגיאה: שרת** (5xx, Google token לא תקף, מכסת D1 יומית) | `Card soft` + `Icon info`: "משהו השתבש אצלנו" (שרת) או "ההתחברות עם Google לא הושלמה. נסו שוב." (Google/אימות); "נסו שוב". ההתקדמות המקומית לא נוגעת. אין מצב "popup חסום" (ההתחברות ב-web היא redirect). |
| **שגיאה: אימייל לא מאומת** (401 `email_not_verified`: הטוקן תקין אבל Google לא אימת את האימייל; ב-web דף הכישלון חוזר ל-`/account?signInError=unverified`) | אותו כרטיס עם `account.error.unverified` ו"נסו שוב". ה-Worker מחזיר את הקוד הזה רק אחרי שכל שאר הבדיקות (חתימה, issuer, audience, תפוגה) עברו; כל טוקן פסול אחר הוא `invalid_token`. |
| **web: סקריפט Google לא נטען** (אופליין או חסימה) | במקום הכפתור: `Card soft` `account.error.gis.load` + "נסו שוב" (טוען מחדש את הסקריפט). |
| **התחברות מתבצעת** (`status = 'signing-in'`) | `GoogleSignInButton` במצב `loading` (שלוש נקודות). |
| **בלי backend** (`status = 'unavailable'`) | `/account` מציג רק כותרת וכרטיס "שמירה בחשבון עדיין לא זמינה בגרסה הזאת." (ה-`AccountCard` בפרופיל מושבת). |
| **סנכרון ידני נכשל** | שורה ניטרלית (`textSecondary` + `Icon info`) `account.sync.failed`. בלי Toast, בלי אדום. סנכרון אוטומטי שנכשל לא מציג דבר מלבד זמן "סונכרן" ישן ([plan](../plans/2026-10-next-level.md) §3.3). |
| **מחיקה: בהמתנה** | `Button danger` ב-`loading`, שאר המסך לא פעיל. |
| **מחיקה: רשת / שרת / תוצאה לא ידועה** | `Card soft` עם `account.delete.error.network` / `.server` / `.unknown` ו"נסו שוב". ב-401 על `DELETE` (החשבון כבר לא קיים) מתייחסים להצלחה. |
| **מחיקה: הצלחה** | מסך סיום (§3.7), טוקנים נמחקו, מסד החשבון נשאר או נמחק לפי הבחירה. |

## 5. Interactions & motion
- **כפתור Google:** 3D press רגיל (80ms). בלי haptic מיוחד (`secondary`).
- **הצלחת התחברות:** `haptic.success` (לא ב-web) + `InfoCard` והכרזה. אין crossfade בין המצבים (החלפה מיידית).
- **"סנכרון עכשיו":** `Button loading` עד החזרה (מינימום 400ms כדי שלא יהבהב), אחר כך השורה "סונכרן עכשיו". בלי haptic.
- **Modals:** `Modal` של RN עם `fade`; מקש החזרה סוגר (לא בזמן פעולה). אין spring `sheet`.
- **מחיקה:** אין אנימציית חגיגה. מסך הסיום נכנס ב-crossfade 240ms.
- **Pull-to-refresh:** אין (לא מומש).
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
| `account.email.label` | אימייל |
| `account.sync.title` | סנכרון |
| `account.sync.last` | סונכרן {ago} |
| `account.sync.never` | עוד לא סונכרן |
| `account.sync.syncing` | מסנכרנים… |
| `account.sync.now` | סנכרון עכשיו |
| `account.sync.offline` | אין חיבור. נסנכרן אוטומטית כשיחזור. |
| `account.sync.failed` | לא הצלחנו לסנכרן עכשיו. ננסה שוב אוטומטית. |
| `account.sync.pending.one` | פעילות אחת ממתינה לסנכרון |
| `account.sync.pending.other` | {n} פעילויות ממתינות לסנכרון |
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
| `account.error.gis.load` | לא הצלחנו לטעון את כפתור ההתחברות של Google. בדקו את החיבור ונסו שוב. |
| `account.error.cancelled.a11y` | ההתחברות בוטלה |
| `account.error.retry` | נסו שוב |
| `account.error.unverified` | כתובת האימייל בחשבון Google הזה לא מאומתת. אמתו אותה ב-Google ונסו שוב. |
| `account.deletedElsewhere` | החשבון נמחק. ההתקדמות נשארה במכשיר הזה, ואפשר להמשיך כאורחים. |
| `account.signIn.merged` | מצאנו התקדמות בחשבון ואיחדנו אותה עם המכשיר הזה. |
| `common.ago.now` | עכשיו |
| `common.ago.minute.one` | לפני דקה |
| `common.ago.minute.other` | לפני {n} דק' |
| `common.ago.hour.one` / `.two` / `.other` | לפני שעה / לפני שעתיים / לפני {n} שעות |
| `common.ago.day.one` / `.two` / `.other` | לפני יום / לפני יומיים / לפני {n} ימים |

`common.ago.*` ממומש פעמיים: `agoHe(then, now)` ב-`features/account/syncLine.ts` (שורת הסנכרון) וב-`features/friends/ago.ts` (טאב חברים), שניהם טהורים עם `now` מועבר מבחוץ. המשפט הסופי מורכב כ"סונכרן {ago}" או "עודכן {ago}". כש-`now` קטן מ-`then` מציגים "עכשיו".

**מפתחות שהיו במפרט המקורי ואינם קיימים בקוד** (הוסרו מהטבלה): `account.error.popup`, `account.about.*`, `account.name.note`. הטקסטים של שם המשתמש, החשבון הפרטי, החיפוש והחסומים נמצאים ב-`features/friends/copy.ts` תחת `settings`/`handle` ([add-friend.md §3.6](add-friend.md)). הטקסטים של שגיאות עדכון שם (`nameError.*`: "בשם צריך להיות לפחות אות או ספרה אחת, ולא יותר מ-40 תווים. נסו שם אחר." ועוד) קיימים ב-`copy.ts` של החשבון.

## 7. Accessibility
- סדר פוקוס מנותק: חזרה ← כותרת ← 3 היתרונות (קבוצה אחת: "יתרונות החשבון", שלוש שורות בתוכה) ← כפתור Google ← שורת הפרטיות ← "מדיניות פרטיות" ← הערה. במצב `first-lesson`: ... ← כפתור Google ← "לא עכשיו" (הפוקוס הראשוני נשאר בכותרת, לא על כפתור ההתחברות).
- `GoogleSignInButton`: `accessibilityRole="button"`, תווית "המשך עם Google", `accessibilityState.busy` בטעינה. בגרסת web התווית מגיעה מ-GIS (`locale: 'he'`).
- מצבי שגיאה: `Card` עם `accessibilityLiveRegion="polite"` ו-`announceForAccessibility` של הטקסט. ביטול התחברות: הכרזה בלבד.
- `PersonAvatar`: דקורטיבי (`accessibilityElementsHidden`); `AccountCard` בעל תווית מאוחדת: "חשבון, מחוברת עם Google, סונכרן לפני 3 דקות. לפתיחת ניהול החשבון". האימייל עם תווית נקייה מתווי bidi ("אימייל: dana@gmail.com").
- Modal התנתקות: `Choice` הוא `radio` עם `selected`; הפוקוס נכנס לכותרת; הכפתור הראשי מוקרא לפי הבחירה ("הסרה והתנתקות").
- מחיקה: שלב 2 מכריז את הכותרת ואת האימייל; הפוקוס הראשוני על "לא, לשמור את החשבון".
- 48dp לכל שורה לחיצה (שורת מחיקה, "חברים ופרטיות"); ב-200% ה-Cards מתרחבים (`minHeight`), הערכים עוברים לשורה משנית.
- ניגודיות: `textSecondary`/`textTertiary` על `surface` ועל `bg` לפי 03 §2.4. טקסט שורת המחיקה הוא `error` על `bg`: 7.5:1 ב-dark (03 §2.4) ובבהיר כ-5.2:1 (חישוב מ-5.43 של `textInverse` על `error`; לאמת ב-PR). שניהם מעל 4.5.

## 8. Data
- **Store `useAccountStore`** (`features/account/store.ts`, zustand): `status: 'unavailable' | 'signed-out' | 'signing-in' | 'signed-in' | 'expired'`, `user` (`PublicUser`: id, displayName, handle, avatarUrl, email מ-`GET /v1/me`), `initialized`, `justSignedIn`, `deletedElsewhere`. Actions: `init()`, `signInWithIdToken(idToken)` ← `{ ok } | { reason: 'network' | 'server' | 'google' | 'unverified' }`, `signOut({ removeLocal })`, `deleteAccount({ removeLocal })` ← `'ok' | 'network' | 'server' | 'unknown' | 'expired'`, `updateDisplayName(name)`, `refreshMe()`. הסנכרון והמצב המקומי חיים ב-`useAppStore` (`syncStatus`, `lastSyncAt`, `unsyncedCount`, `accountMerged` + `clearAccountMerged()`, `syncNow('manual')`).
- **Endpoints (קיימים ב-`backend/api/src/routes/`):**

| Endpoint | שימוש במסך |
|---|---|
| `POST /v1/auth/google {idToken}` ← `{ user, accessToken, refreshToken }` | התחברות (native). 401/403 ← "ההתחברות עם Google לא הושלמה", 5xx ← "משהו השתבש אצלנו" |
| `POST /v1/auth/google/web-callback` | redirect מ-Google ב-web (טופס עם `credential` ו-`g_csrf_token`) |
| `POST /v1/auth/refresh`, `POST /v1/auth/logout` | חידוש טוקן; התנתקות (best effort, עם דד-ליין, לא חוסמת) |
| `GET /v1/me` | רענון פרופיל בפתיחת האפליקציה/המסך; `account_deleted` ← מעבר לאורח |
| `PATCH /v1/me {displayName?, handle?, visibility?, searchable?}` | שם, handle ומתגי פרטיות ([add-friend.md §3.6](add-friend.md)) |
| `DELETE /v1/me` ← 204 | מחיקה: מוחק כל שורה של המשתמש |
| `POST /v1/sync` | "סנכרון עכשיו" ושורת "סונכרן" |
| `GET /account/delete` (עמוד HTML ציבורי של ה-Worker) | הקישור "מחיקה גם בלי האפליקציה" |

- **מקומי:**
  - טוקנים ופרופיל מטמון: `kv` — `expo-secure-store` ב-native, `localStorage` תחת הקידומת `account.` ב-web (לא `arabic.`, כדי ש"איפוס התקדמות" לא ינתק). שלושה מפתחות: `auth.tokens` (ערך אחד), `auth.profile`, `auth.promptSeen` (דגל מכשיר שאינו נמחק בהתנתקות/מחיקה). קישור הזמנה ממתין (`invite.pending`) באותו kv ([add-friend.md §2](add-friend.md)).
  - מסדי ההתקדמות (`data/stores.ts`): המסד הראשי של המכשיר (`arabic.db`, שבו משחק אורח) ומסד לכל חשבון נוסף (`arabic.<key>.db`; ב-web קידומת `arabic.<key>.`); המצביע לחנות הפעילה נשמר. התנתקות עם "להשאיר" ממשיכה עם ההתקדמות כאורח; "להסיר" מאפסת את ההתקדמות במכשיר.
- **כללי נתונים:** בלי אירועי analytics (ADR 0001 §7). בלי נתונים אישיים בלוגים (ADR 0007 §7). הקוד של החשבון מדווח שגיאות רק דרך `POST /v1/client-errors` (ללא PII).
- **מצב רשת:** `useOnline()` ב-`features/account/useOnline.ts`: native `expo-network` (מאזין + קריאה ראשונית; עד שהגיעה קריאה נחשב "מחובר"), web `navigator.onLine` ואירועי `online`/`offline`. זו הערכה בלבד: כש-`useOnline()` אמת והבקשה נכשלת, חלים מצבי השגיאה.
- **תלות:** התחברות native דרך `google.native.ts` (Google Sign-In), web דרך GIS (`google.web.ts`); המסך תלוי רק בחוזה `GoogleSignInButton` (§3.5). ללא `expo.extra.apiBaseUrl`/מזהי לקוח של Google: `unavailable`.

## 9. Acceptance tests
> אין חבילת Maestro במאגר. כיסוי אוטומטי: בדיקות vitest ב-`features/account/*.test.ts` (api, store, navigation, offer, syncLine, handoff, pendingInvite), ו-`pnpm --filter @app/api test` לצד השרת. הרשימה היא התנהגות מצופה (מול `wrangler dev` עם JWKS מדומה של Google).
1. התקנה חדשה: onboarding ושיעור 1 ← "סיום" ← `/account?from=first-lesson` עם "שומרים את ההתקדמות?", "המשך עם Google" ו"לא עכשיו". "לא עכשיו" ← Learn. הפעלה מחדש והשלמת שיעור 2 ← המסך לא מופיע שוב.
2. Profile ← כרטיס "חשבון" ← 3 היתרונות ושורת הפרטיות. "המשך עם Google" (טוקן מדומה) ← בראש המסך "מחובר. ההתקדמות נשמרת בחשבון." ובמסך: שם, אימייל וסנכרון.
3. מחובר: "סנכרון עכשיו" ← "מסנכרנים…" ואז "סונכרן עכשיו". מצב טיסה ← הכפתור `disabled` ו"אין חיבור. נסנכרן אוטומטית כשיחזור."
4. התנתקות: Modal עם שתי בחירות, "להשאיר" נבחר כברירת מחדל. אישור ← Profile מציג מצב מנותק, השיעורים שהושלמו נשארו. התחברות מחדש ← "סונכרן". "להסיר" עם פעילות לא מסונכרנת ← כרטיס האזהרה ו"הסרה והתנתקות".
5. ביטול התחברות: נשארים במסך, **אין** טקסט שגיאה, והכפתור חוזר למצב רגיל.
6. מצב טיסה ומנותק: "המשך עם Google" ← כרטיס "אין חיבור לאינטרנט" ו"נסו שוב"; טאב למידה ושיעור עדיין עובדים.
7. מחיקה: "מחיקת חשבון" ← "מה יימחק" ← "המשך" ← Modal עם האימייל ← "כן, למחוק את החשבון" ← "החשבון נמחק" ← "חזרה ללמידה". במצב טיסה: שלב 2 `disabled` עם "מחיקת חשבון דורשת חיבור לאינטרנט…".
8. web (`export:web`): כפתור GIS מוצג (`account-google-web`); ההתחברות מחזירה דרך redirect לאותם מצבים; אחרי התנתקות עם "להסיר" מרחב `arabic.<userId>.` ב-`localStorage` ריק.
