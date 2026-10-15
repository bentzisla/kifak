# Screen Spec · Add Friend (הוספת חבר)

> **נבדק מול הקוד ב-2026-10-15** (`apps/mobile/src/features/friends/{AddFriendScreen,InviteLandingScreen,HandleSheet,FriendsSettingsScreen,share}.ts*`, `src/app/friends/*`, `src/app/add/[code].tsx`, `backend/api/src/routes/{users,invites,me}.ts`). הנקודות `proposed` נבנו; הסטיות מהמפרט המקורי תוקנו בגוף המסמך.

> **היקף (ADR 0007 §6):** מוסיפים חבר **רק** בשתי דרכים: חיפוש לפי **שם משתמש** (handle, אף פעם לא לפי אימייל או שם) או **קישור הזמנה**. אין ייבוא אנשי קשר (בלי הרשאת אנשי קשר), אין "אנשים שאולי אתם מכירים", אין QR בגרסה הראשונה, ואין פעולה שמודיעה לאדם אחר (אין התראות; מי שעוקב פשוט מופיע ברשימת העוקבים). המסך הזה הוא היחיד באפליקציה שדורש רשת ([plan](../plans/2026-10-next-level.md) §2), וגם הוא רק לחיפוש ולאישור הזמנה: קישור שכבר נוצר ניתן לשיתוף גם בלי רשת.
>
> **בלי backend מוגדר** המסך והנתיבים שלו מוסתרים.

**Tier:** T2 · **מקורות:** [ADR 0007](../adr/0007-accounts-backend-sync-friends.md) §6, §7 · [plan 2026-10](../plans/2026-10-next-level.md) §3.5 · [03-design-system](../03-design-system.md) · [friends.md](friends.md) · [friend-profile.md](friend-profile.md) · [account.md](account.md)

**רכיבים:** `Screen`, `Card`, `Button`, `AppText`, `Icon`, `SwitchRow`, `Choice` מ-`src/ui`/`features/profile`; `PersonAvatar` מ-`features/account`. ב-`features/friends/`: `HandleSheet` (על `Overlay`), `Toast` (`toast.tsx` + `ToastHost`), `IconButton`, `SkeletonBlock`, `StatePanel`, `FriendsIcon` (אייקוני Lucide של החברים: `search`, `userPlus`, `settings`, `more`, `cloudOff`…), וכרטיסי החיפוש/ההזמנה בתוך `AddFriendScreen` עצמו (אין רכיבים נפרדים `SearchResultRow`/`InviteCard`). `validateHandle` ב-`packages/sync-protocol` משותף לאפליקציה ול-Worker.

## 1. Purpose
למצוא אדם מסוים ולבקש לעקוב אחריו (חיפוש לפי שם משתמש), או להזמין חבר בקישור אחד שמשתפים דרך האפליקציה האהובה, ולבחור שם משתמש כדי שחברים יוכלו למצוא אותי.

## 2. Entry / Exit
- **Routes:** `/friends/add` (מסך הוספה) ו-`/add/[code]` (נחיתה מקישור הזמנה). קבצים: `app/friends/add.tsx` ו-`app/add/[code].tsx`. הטאב `(tabs)/friends.tsx` מקבל גם את `/friends`, ולכן **לא** יוצרים `app/friends/index.tsx`.
- **כניסה ל-`/friends/add`:** `IconButton` "הוספת חבר" בטאב חברים ([friends.md](friends.md)); ה-CTA "חיפוש לפי שם משתמש" במצב הריק ([friends.md](friends.md) §3.3).
- **כניסה ל-`/add/[code]`:**
  - Deep link `arabicduolingo://add/<code>` (הסכמה מ-`app.json`).
  - קישור `https://<host>/i/<code>`. הקישור מוגש על ידי ה-Worker כדף נחיתה קטן עם שני כפתורים: "פתיחה באפליקציה" (`arabicduolingo://add/<code>`) ו"להמשיך בדפדפן" (גרסת הרשת, `/add/<code>`). הדף עצמו הוא של ה-backend ולא מוגדר כאן. Universal Links / App Links מאומתים הם צעד מאוחר יותר.
- **יציאה:** תוצאת חיפוש ← `/friend/[userId]` ([friend-profile.md](friend-profile.md)). עקיבה מוצלחת מהזמנה ← `/(tabs)/friends` עם `Toast`. שורת "פרטיות" ← `/friends/settings` (§3.6). "התחברות" בנחיתה (מנותק) ← `/account?from=invite&returnTo=/add/<code>` (`SignInPrompt`). "חזרה" ← המסך הקודם (או `/learn` כשנכנסו מקישור בלי היסטוריה).
- **קישור שהגיע לפני onboarding או בלי התחברות:** כש-`/add/<code>` נפתח בזמן ש-`prefs.onboarded` שקר או שהמשתמש מנותק, הקוד נשמר באחסון ברמת המכשיר של החשבון (`features/account/pendingInvite.ts`, מפתח `invite.pending` ב-kv של החשבון: Keychain/Keystore בנייטיב, `localStorage` תחת `account.` באתר; לא חנות ההתקדמות, ולכן "איפוס התקדמות" לא נוגע בו), תוקף 7 ימים, קוד אחד (חדש מחליף ישן). הנחיתה עצמה ממשיכה לעבוד כרגיל. אחרי שהמשתמש סיים onboarding **ומחובר**, `/add/<code>` נפתח **פעם אחת**: מיד אחרי ההתחברות במסך החשבון (כשלהתחברות אין יעד משלה, `returnTo`), או כשהוא נכנס לטאב חברים מחובר. הקוד נמחק אחרי שנפתח, אחרי פקיעה, אחרי "לא עכשיו", אחרי שהנחיתה הוצגה למשתמש מחובר שסיים onboarding, ואחרי עקיבה מוצלחת.

## 3. Layout
> האלמנט הראשון בכל שורה הוא בצד **start** (ימין).

### 3.1 `/friends/add`
```
┌──────────────────────────────────────────┐
│ ‹ חזרה                                    │
│ heH1  הוספת חבר                           │
│ ┌ Card soft · רק אם אין שם משתמש ──────┐ │  ← HandleCard
│ │ heH3 בחרו שם משתמש                    │ │
│ │ heSmall כדי שחברים ימצאו אתכם, ולפני  │ │
│ │   שאפשר לעקוב אחרי מישהו.             │ │
│ │ [ Button primary sm: בחירה ]          │ │
│ └──────────────────────────────────────┘ │
│ heH3  חיפוש לפי שם משתמש                  │
│ ┌ TextInput [Icon search] שם משתמש ────┐ │  ← 56dp
│ heCaption  הקלידו לפחות 3 תווים.          │
│ ┌ SearchResultRow ─────────────────────┐ │
│ │ [PersonAvatar sm] דנה כהן             │ │
│ │                   @dana_k             │ │
│ │                   [Button sm: עקבו]   │ │
│ └──────────────────────────────────────┘ │
│ ┌ InviteCard · Card raised ────────────┐ │
│ │ heH3 הזמנת חבר                         │ │
│ │ heBody שלחו קישור אישי. מי שיפתח אותו… │ │
│ │ ┌ bgSunken pill: https://…/i/Ab3xK9 ┐ │ │  ← LTR, בחירה/העתקה בלחיצה ארוכה
│ │ [ Button primary lg: [share] שיתוף קישור הזמנה ] │
│ │ [ Button ghost: העתקת הקישור ]         │ │  ← web בלי navigator.share בלבד
│ │ [ Button ghost: קישור חדש ]            │ │  ← רק כשיש קישור
│ └──────────────────────────────────────┘ │
│ ┌ Card flat pressable ─────────────────┐ │
│ │ פרטיות                              ›│ │
│ │ heSmall  החשבון פתוח · אפשר למצוא אתכם │ │
│ └──────────────────────────────────────┘ │
└──────────────────────────────────────────┘
```
- **שדה החיפוש:** `TextInput` (`testID="add-search-input"`) בסגנון שדה ה-onboarding (`minHeight: 56`, `borderRadius: radius.lg`, `borderWidth: 2`, `border`/`surface`), `Icon search` בצד start, `autoCapitalize="none"`, `autoCorrect={false}`, `spellCheck={false}`, `textAlign="auto"`, `writingDirection="auto"` (שמות משתמש יכולים להיות בלטינית או בעברית), `returnKeyType="search"`, כפתור ניקוי (`Icon close`, 48dp) כשיש טקסט. מסירים `@` מוביל אם הוקלד.
- **שורת תוצאה** (`result-<id>`, בתוך `AddFriendScreen`): `Card flat`, `PersonAvatar sm` (ראשי תיבות בלבד, בלי תמונה), שם `heBodyStrong`, handle `heCaption` עם `bidi.ltr`, ובצד end `Button size="sm"` לפי `relation` (טבלה ב-§3.5). לחיצה על גוף השורה ← `/friend/[userId]`.
- **כרטיס ההזמנה** (`add-invite-card`): הקישור מוצג כשיש קוד שמור (עטוף ב-`bidi.ltr`, שורה אחת עם `ellipsizeMode="middle"`, `selectable`). אם עדיין אין קוד והמכשיר אופליין, הכפתור `disabled` עם `addFriend.invite.offline`. אין קישור להצגה לפני שנוצר קוד.
- **שורת הפרטיות** (`add-privacy`): מסכמת את המצב הנוכחי (`visibility`, `searchable` של `GET /v1/me`) בשורה `heSmall` ופותחת את `/friends/settings`.
- **סדר:** `HandleCard` (אם צריך), חיפוש ותוצאותיו, הזמנה, פרטיות. כשהמקלדת פתוחה והתוצאות מוצגות, ה-`ScrollView` מגלגל אליהן (`keyboardShouldPersistTaps="handled"`).

### 3.2 שיתוף קישור
- **native:** `Share.share({ message })` של RN (`message` = `addFriend.invite.message` עם ה-`url`) (גיליון השיתוף של המערכת: WhatsApp, SMS וכו'). `Button` ב-`loading` רק בזמן יצירת הקוד הראשונה.
- **web:** `navigator.share({ text, url })` אם קיים; אחרת `navigator.clipboard.writeText(url)` ו-`Toast success` `addFriend.invite.copied`, והכפתור "העתקת הקישור" גלוי. אין תלות חדשה (`expo-clipboard` לא נוסף).
- **הקוד:** `POST /v1/invites` בפעם הראשונה בלבד ← נשמר במטמון הלא-מקוון של חברים (`FriendsCache.invite`) ולכן אחר כך השיתוף עובד גם אופליין. הקוד קבוע לחשבון עד שמחליפים אותו ובעל לפחות 64 ביט אנטרופיה.
- **קישור חדש (סיבוב, סקירת האבטחה F10):** ב-`InviteCard`, מתחת לשיתוף, כפתור `ghost` "קישור חדש" (רק כשיש קישור; `disabled` אופליין עם `addFriend.invite.rotate.offline`). הוא פותח `Overlay` של אישור: "ליצור קישור הזמנה חדש?" / "הקישור הקודם יפסיק לעבוד. מי שכבר עוקב נשאר." / "יצירת קישור חדש" / "ביטול". אישור ← `DELETE /v1/invites` ואז `POST /v1/invites`, והקישור השמור מתעדכן. הקישור הקודם נשכח ברגע שהשרת הסיר אותו: אם היצירה השנייה נכשלת, `addFriend.invite.rotate.error.dropped` ואין קישור שמור (השיתוף הבא ייצור אחד). אם הסרת הקישור הקודם נכשלה, `addFriend.invite.rotate.error` והקישור הקודם נשאר. הצלחה ← `Toast` `addFriend.invite.rotated`.
- **ההודעה:** `addFriend.invite.message` היא מחרוזת רגילה (בלי סימון `{ar:}`, כי היא נשלחת לאפליקציות אחרות).

### 3.3 נחיתה `/add/[code]`
```
┌──────────────────────────────────────────┐
│ ‹ חזרה                                    │
│      [PersonAvatar xl · ראשי תיבות]       │
│ heH1   הזמנה מ-דנה                        │
│ heBody כשתעקבו תראו את הרצף וההתקדמות     │
│        של דנה.                            │
│ [ Button primary lg: עקבו אחרי דנה ]      │
│ [ Button ghost lg: לא עכשיו ]             │
└──────────────────────────────────────────┘
```
מצבים (`GET /v1/invites/:code`, ואז מצב החשבון):

| מצב | תוכן |
|---|---|
| **מנותק** | כותרת "הזמנה מחבר" (שם המזמין לא נטען לפני ההתחברות: `titleAnonymous`; אין תמונה), גוף `addFriend.landing.signedOut.body` (דרך `SignInPrompt` עם `from=invite`), `Button primary lg` "התחברות" ← `/account?from=invite&returnTo=/add/<code>` (שם מוצגים היתרונות ושורת הפרטיות לפני ההסכמה, ואחרי ההתחברות חוזרים לכאן), ו"לא עכשיו" ← `/learn`. |
| **מחובר, אין לי handle** | לחיצה על "עקבו" פותחת `HandleSheet` (§3.4) ואחריו מבצעת את העקיבה אוטומטית. |
| **מחובר, תקף** | המסך למעלה. "עקבו אחרי {name}" (או "שלחו בקשת מעקב" בחשבון פרטי) ← `POST /v1/invites/:code/accept` ← `Toast` והחזרה לטאב חברים. |
| **כבר עוקב / כבר ביקש** | `addFriend.landing.already` ("אתם כבר עוקבים אחרי {name}.") או, כשהבקשה ממתינה, `addFriend.landing.alreadyRequested` ("כבר שלחתם בקשת מעקב ל-{name}. ממתינים לאישור."), + `Button primary` "לפרופיל" (`router.replace` ל-`/friend/<id>`). |
| **זה הקישור שלי** | `addFriend.landing.self`, `Button` "חזרה". |
| **קוד לא תקף, פג או נחסם** | `StatePanel` `addFriend.landing.invalid.*` + כפתור "חזרה". לא מבדילים בין "לא קיים" ל"חסום". |
| **אופליין / שגיאת שרת** | `StatePanel` ("אין חיבור" + `addFriend.landing.offline`, או "לא הצלחנו לטעון את החברים") ו"נסו שוב". עם נחיתה תקפה ואין חיבור: "עקבו" מושבת והשורה `addFriend.landing.offline` מתחתיו. בזמן הטעינה: `Skeleton`. |

### 3.4 `HandleSheet` (בחירת שם משתמש)
`Modal` מסוג `bottomSheet`. נפתח: (א) אוטומטית **פעם אחת** בכניסה ראשונה ל-`/friends/add` בלי handle (`device_prefs.handlePromptSeen`); (ב) בלחיצה על "בחירה" ב-`HandleCard`; (ג) מהשורה "שם משתמש" ב-`/friends/settings` (§3.6); (ד) לפני עקיבה כשאין handle (כאן ובפרופיל חבר).
```
 heH2  בחירת שם משתמש
 TextInput  (56dp, textAlign auto)
 heSmall   כך יופיע: @dana_k                 ← תצוגה מקדימה, bidi.ltr
 heCaption  3 עד 20 תווים. אותיות לטיניות, ספרות וקו תחתון,
            או אותיות בעברית, בלי לערבב.
 heCaption error  (שגיאת פורמט או שרת, מתחת לשדה)
 heCaption  שם המשתמש גלוי לעוקבים ולמי שמחפש.
 [ Button primary lg: שמירה ]   [ Button ghost: ביטול ]
```
- **כללים** (`validateHandle` ב-`packages/sync-protocol/src/friends.ts`, טהור, אותו קוד בשרת): אחרי נרמול (`trim`, NFC, אותיות לטיניות לאותיות קטנות) — אותיות לטיניות מותרות רק באחד משני תבניות: לטיני שמתחיל באות (`a–z`, ספרות וקו תחתון, 3 עד 20 תווים) או עברית בלבד (`א–ת`, 3 עד 20, בלי ניקוד). **בלי ערבוב עברית ולטינית**, בלי רווחים, ובלי שם לטיני שאינו מתחיל באות (נחשב "chars"). הרשימה השחורה ושמות שמורים נאכפים רק בשרת (`handleBlocklist.ts`).
- **בדיקה מקומית חיה** (בלי רשת): `short`, `long`, `chars`, `mixed`. הכפתור "שמירה" `disabled` עד שהפורמט חוקי.
- **בדיקת שרת בלחיצה:** `PATCH /v1/me { handle }`. 409 `handle_taken` ("השם הזה תפוס…"), `handle_invalid` ("השם הזה לא מתאים…"; רשימה שחורה ושמות שמורים), 429 ("ביקשתם הרבה פעולות…"), בלי חיבור ("אין חיבור לאינטרנט…"). אין בדיקת זמינות בזמן הקלדה (נקודת קצה כזאת תאפשר גילוי משתמשים).
- **הצלחה:** `Toast success` `addFriend.handle.saved`, סגירת ה-Sheet וחזרה לפעולה שהתחילה אותו (`onSaved`). (ה-Sheet הוא `Overlay` תחתון של `features/friends/parts`, לא `Modal` של RN.)

### 3.5 מצב כפתור העקיבה בשורת חיפוש
| `relation`, `private` | כפתור | פעולה |
|---|---|---|
| `none`, רגיל | `Button primary sm` "עקבו" | `POST /v1/follows/:id` ← "עוקבים" |
| `none`, פרטי | `Button primary sm` "בקשת מעקב" | `POST` ← "הבקשה נשלחה" |
| `requested` | `Button secondary sm` "הבקשה נשלחה" (לא פעיל, מקבל `accessibilityState.disabled`) | ביטול בפרופיל החבר |
| `following` | `Button secondary sm` "עוקבים" (לא פעיל) | הפסקת מעקב בפרופיל החבר |

### 3.6 `/friends/settings` (חברים ופרטיות)
מסך נוסף (`app/friends/settings.tsx`, `FriendsSettingsScreen`) שאליו מובילים: אייקון ההגדרות בכותרת טאב חברים, שורת "פרטיות" במסך ההוספה והשורה "חברים ופרטיות" במסך החשבון ([account.md](account.md)). הוא מחזיק את מה שבגרסה המקורית של המפרט היה ב-`/account`. מנותק או בבנייה בלי backend: `SignInPrompt` בלבד. הכול דורש רשת (אופליין: המתגים והכפתורים מושבתים והשורה "שינוי ההגדרות דורש חיבור לאינטרנט."). לפי הסדר:
- **שם משתמש:** `@handle` (או "עוד לא נבחר שם משתמש"), "השם גלוי…" וכפתור "בחירה"/"שינוי" שפותח את `HandleSheet` (§3.4). (`settings-handle`, `settings-handle-edit`)
- **פרטיות** (כרטיס): `SwitchRow` "חשבון פרטי" (`settings-private`: "מי שרוצה לעקוב צריך אישור שלכם. מי שכבר עוקב ממשיך לעקוב.") ו"אפשר למצוא אותי בחיפוש" (`settings-searchable`: "אנשים מוצאים אתכם לפי שם המשתמש בלבד. לעולם לא לפי אימייל או שם."). כישלון שמירה: Toast "השינוי לא נשמר. נסו שוב.".
- **עידודים** ([friends.md §10.4](friends.md)): מתג "לקבל עידודים מחברים" (`settings-nudges`); שבע לחיצות מהירות על הכותרת פותחות מתג מוסתר "הודעה משלך בעידוד".
- **משתמשים חסומים:** רשימה (אווטאר ראשי תיבות, שם, handle, "ביטול חסימה" עם Toast "החסימה בוטלה"), מצב ריק "אין משתמשים חסומים." והערה "חסימה מסתירה אתכם זה מזה, ומסירה כל מעקב ביניכם."
- שגיאת טעינה: `StatePanel` "לא הצלחנו לטעון את החברים" + "לא הצלחנו לטעון את ההגדרות. נסו שוב.".

## 4. States
| מצב | התנהגות |
|---|---|
| **התחלה** | שדה ריק, `addFriend.search.hint`, בלי בקשת רשת. |
| **פחות מ-3 תווים** | רק ההנחיה. אין בקשת רשת. |
| **3 או 4 תווים** | בקשה אחת; השרת מחפש **רק את שם המשתמש המדויק** (F8: חיפוש תחילית רק מ-5 תווים, כדי שחיפוש קצר לא ימנה את כולם). מעל התוצאות שורת `addFriend.search.hint.exact`; אם אין התאמה: `addFriend.search.empty.exact`. |
| **5 תווים ומעלה** | התאמה מדויקת ראשונה ואחריה שמות שמתחילים כך (עד 10 מהשרת). |
| **מחפש** | אחרי 400ms debounce: `Skeleton` של 2 שורות. תשובה של בקשה ישנה מתעלמים ממנה (מונה בקשות, לא `AbortController`). |
| **תוצאות** | עד 8 שורות: התאמה מדויקת ראשונה, אחריה התאמות תחילית; משתמשים עם `searchable = false` לא מופיעים; אני וחסומים (בכל כיוון) לא מופיעים. |
| **ריק** | `addFriend.search.empty`. |
| **אופליין** | `Card soft` `addFriend.search.offline` מתחת לשדה. אפשר להקליד, אבל לא נשלחת בקשה; כשהחיבור חוזר והטקסט באורך 3 ומעלה, החיפוש רץ. "שיתוף קישור" עובד אם יש קוד שמור. |
| **שגיאת שרת** | שורה ניטרלית `addFriend.search.error` (בלי אדום ובלי כפתור; הקלדה נוספת מחפשת שוב). |
| **429 (מגבלת קצב)** | `addFriend.search.slow` ב-`textSecondary`; ניסיון חוזר אוטומטי אחרי 5 שניות. |
| **בלי handle** | `HandleCard` מוצג; חיפוש ושיתוף עובדים. עקיבה מצריכה handle (§3.4). |
| **נחיתה** | טבלת §3.3. |
| **פעולה נכשלה** | `Toast error` `friends.action.error`, הכפתור חוזר למצבו הקודם. |
| **שיתוף בוטל** | שום הודעה. |

## 5. Interactions & motion
- **חיפוש:** הקלדה ← debounce 400ms ← בקשה. `haptic` אין בהקלדה. תוצאות נכנסות ב-fade 150ms (בלי תזוזה).
- **עקיבה:** עדכון אופטימי של הכפתור (crossfade 150ms), `haptic.success` בהצלחה. עקיבה בחשבון פרטי: `haptic.light`.
- **שיתוף:** `haptic.light` בלחיצה; בלי אנימציה נוספת. ב-web `Toast success` בהעתקה.
- **`HandleSheet`:** פתיחה `sheet` 320ms; שגיאות מופיעות מתחת לשדה ללא shake (זו הנחיה ולא טעות). מוקד המקלדת על השדה בפתיחה.
- **נחיתה:** כניסה `base` 240ms (slide מימין, `enter`); `PersonAvatar` ללא אנימציה.
- **Reduce motion:** fade ו-slide מוחלפים בהחלפה מיידית.

## 6. Copy (i18n)
הפנייה למשתמש: רבים וניטרלית. הטקסטים על האדם האחר ניטרליים (אין מגדר). אין ערבית בטקסטי המסך. `{name}` ו-`{url}` הם משתנים.

| key | טקסט |
|---|---|
| `addFriend.title` | הוספת חבר |
| `addFriend.back` | חזרה |
| `addFriend.search.title` | חיפוש לפי שם משתמש |
| `addFriend.search.placeholder` | שם משתמש |
| `addFriend.search.hint` | הקלידו את שם המשתמש של החבר, לפחות 3 תווים. |
| `addFriend.search.hint.exact` | עם 3 או 4 תווים נמצא רק שם משתמש זהה בדיוק. מ-5 תווים נציג גם שמות שמתחילים כך. |
| `addFriend.search.empty` | לא מצאנו אף אחד עם שם משתמש כזה. בדקו את האיות, או שלחו קישור הזמנה. |
| `addFriend.search.empty.exact` | לא מצאנו שם משתמש זהה בדיוק. עם 3 או 4 תווים נמצא רק שם מלא, אז הקלידו את כולו, או שלחו קישור הזמנה. |
| `addFriend.invite.rotate` | קישור חדש |
| `addFriend.invite.rotate.title` | ליצור קישור הזמנה חדש? |
| `addFriend.invite.rotate.body` | הקישור הקודם יפסיק לעבוד. מי שכבר עוקב נשאר. |
| `addFriend.invite.rotate.confirm` | יצירת קישור חדש |
| `addFriend.invite.rotated` | נוצר קישור חדש. הקישור הקודם הפסיק לעבוד. |
| `addFriend.invite.rotate.error` | לא הצלחנו ליצור קישור חדש. הקישור הקודם נשאר כמו שהיה. נסו שוב. |
| `addFriend.invite.rotate.error.dropped` | הקישור הקודם הפסיק לעבוד, אבל לא הצלחנו ליצור קישור חדש. הקישו על שיתוף כדי ליצור אותו. |
| `addFriend.invite.rotate.offline` | יצירת קישור חדש דורשת חיבור לאינטרנט. |
| `addFriend.search.offline` | חיפוש דורש חיבור לאינטרנט. |
| `addFriend.search.error` | החיפוש לא הצליח. נסו שוב. |
| `addFriend.search.slow` | בדקו שוב בעוד רגע. |
| `addFriend.search.clear` | ניקוי החיפוש |
| `addFriend.result.follow` | עקבו |
| `addFriend.result.follow.private` | בקשת מעקב |
| `addFriend.result.following` | עוקבים |
| `addFriend.result.requested` | הבקשה נשלחה |
| `addFriend.invite.title` | הזמנת חבר |
| `addFriend.invite.body` | שלחו קישור אישי. מי שיפתח אותו יוכל לעקוב אחריכם. |
| `addFriend.invite.share` | שיתוף קישור הזמנה |
| `addFriend.invite.copy` | העתקת הקישור |
| `addFriend.invite.copied` | הקישור הועתק |
| `addFriend.invite.message` | בואו ללמוד ערבית מדוברת יחד! {url} |
| `addFriend.invite.offline` | יצירת הקישור הראשונה דורשת חיבור לאינטרנט. |
| `addFriend.invite.error` | לא הצלחנו ליצור קישור. נסו שוב. |
| `addFriend.handle.card.title` | בחרו שם משתמש |
| `addFriend.handle.card.body` | כדי שחברים ימצאו אתכם, ולפני שאפשר לעקוב אחרי מישהו. |
| `addFriend.handle.card.cta` | בחירה |
| `addFriend.handle.title` | בחירת שם משתמש |
| `addFriend.handle.preview` | כך יופיע: {handle} |
| `addFriend.handle.rules` | 3 עד 20 תווים. אותיות לטיניות, ספרות וקו תחתון, או אותיות בעברית, בלי לערבב. |
| `addFriend.handle.visible` | שם המשתמש גלוי לעוקבים ולמי שמחפש. |
| `addFriend.handle.error.short` | צריך לפחות 3 תווים. |
| `addFriend.handle.error.long` | עד 20 תווים. |
| `addFriend.handle.error.chars` | אפשר רק אותיות לטיניות, ספרות וקו תחתון, או אותיות בעברית. |
| `addFriend.handle.error.mixed` | אי אפשר לערבב עברית ולטינית. |
| `addFriend.handle.error.taken` | השם הזה תפוס. נסו שם אחר. |
| `addFriend.handle.error.blocked` | השם הזה לא מתאים. נסו שם אחר. |
| `addFriend.handle.error.network` | אין חיבור לאינטרנט. נסו שוב כשיחזור. |
| `addFriend.handle.save` | שמירה |
| `addFriend.handle.cancel` | ביטול |
| `addFriend.handle.saved` | שם המשתמש נשמר |
| `addFriend.privacy.title` | פרטיות |
| `addFriend.privacy.summary.open` | החשבון פתוח · אפשר למצוא אתכם |
| `addFriend.privacy.summary.hidden` | החשבון פתוח · לא מופיעים בחיפוש |
| `addFriend.privacy.summary.private` | חשבון פרטי · בקשות מעקב מחכות לאישור שלכם |
| `addFriend.landing.title` | הזמנה מ-{name} |
| `addFriend.landing.body` | כשתעקבו תראו את הרצף וההתקדמות של {name}. |
| `addFriend.landing.follow` | עקבו אחרי {name} |
| `addFriend.landing.follow.private` | שלחו בקשת מעקב |
| `addFriend.landing.notNow` | לא עכשיו |
| `addFriend.landing.signedOut.body` | כדי לעקוב צריך חשבון. הלמידה עצמה לא דורשת חשבון. |
| `addFriend.landing.signedOut.cta` | התחברות |
| `addFriend.landing.already` | אתם כבר עוקבים אחרי {name}. |
| `addFriend.landing.viewProfile` | לפרופיל |
| `addFriend.landing.self` | זה הקישור שלכם. שלחו אותו לחברים. |
| `addFriend.landing.invalid.title` | הקישור לא תקף |
| `addFriend.landing.invalid.body` | הקישור פג או הוסר. אפשר לבקש קישור חדש מהחבר. |
| `addFriend.landing.offline` | אישור הזמנה דורש חיבור לאינטרנט. הקישור נשמר, ואפשר לנסות שוב כשיחזור. |
| `addFriend.landing.success` | אתם עוקבים עכשיו אחרי {name} |
| `addFriend.landing.success.private` | הבקשה נשלחה ל-{name} |

## 7. Accessibility
- **סדר פוקוס:** חזרה ← כותרת ← `HandleCard` (אם קיים) ← שדה חיפוש ← תוצאות ← כרטיס ההזמנה (קישור, שיתוף, העתקה) ← פרטיות. בנחיתה: חזרה ← כותרת ← גוף ← כפתור ראשי ← "לא עכשיו".
- **שדה החיפוש:** `accessibilityLabel` "חיפוש לפי שם משתמש", `accessibilityHint` "הקלידו את שם המשתמש של החבר, לפחות 3 תווים". תוצאות מוכרזות ב-`accessibilityLiveRegion="polite"`: "נמצאו 2 תוצאות" / "לא נמצאו תוצאות".
- **`SearchResultRow`:** גוף השורה `button` ("פתיחת הפרופיל של דנה כהן, שם משתמש dana_k"); כפתור העקיבה נפרד עם תווית מלאה ("עקבו אחרי דנה כהן"); handle בלי `@` ובלי תווי bidi בתווית. `PersonAvatar` דקורטיבי.
- **`HandleSheet`:** הפוקוס הראשוני על השדה; שגיאה מוכרזת ב-`accessibilityLiveRegion="assertive"` ומקושרת לשדה; כללי הכתיבה מוקראים כ`accessibilityHint`. התצוגה המקדימה בלי תווי bidi.
- **שיתוף:** `Button` עם תווית "שיתוף קישור הזמנה". ה-pill של הקישור הוא טקסט `selectable` ומוסתר מקורא המסך (`accessibilityElementsHidden`), כי כפתורי השיתוף וההעתקה הם החלופה; בלי זה הקורא היה מקריא כתובת אות-אות.
- **נחיתה:** הכותרת היא `header` והפוקוס הראשוני עליה; הכפתור הראשי מוקרא עם שם המזמין ("עקבו אחרי דנה").
- 48dp לכל פקד (כפתורי `sm` 48dp, כפתור ניקוי 48dp); ב-200% שורות התוצאה עוברות לשתי שורות (כפתור מתחת לשם), בלי חיתוך.
- ניגודיות: שגיאות בשדה הן `error` על `bg` עם `Icon info` ואותו טקסט (לא צבע בלבד).

## 8. Data
**Endpoints (קיימים ב-`backend/api/src/routes/`; "נוסף" = נוסף על ידי המסמך הזה לתקציר העבודה המקורי):**

| Endpoint | שימוש |
|---|---|
| `GET /v1/users/search?handle=<q>` ← `{ results: SearchRow[] }` | החיפוש. אורך `q` 3 עד 20 אחרי נרמול; עד 8 תוצאות; מדויק ראשון ואז תחילית; `searchable` בלבד; בלי אני ובלי חסומים בשני הכיוונים; מגבלת קצב לכל משתמש (429) |
| `POST /v1/follows/:id` | עקיבה מתוצאה ([friend-profile.md](friend-profile.md) §8) |
| `POST /v1/invites` ← `{ code, url }` | יוצר או מחזיר את הקוד הקבוע של המשתמש (אידמפוטנטי). מצריך התחברות |
| `GET /v1/invites/:code` ← `{ valid: boolean, inviter?: { displayName: string } }` | נחיתה (נוסף). בלי התחברות; מחזיר רק שם תצוגה (בלי handle ובלי תמונה); מגבלת קצב לכל IP |
| `POST /v1/invites/:code/accept` ← `{ userId, status: 'active' \| 'pending' }` | אישור הזמנה = עקיבה. אידמפוטנטי; 409 `handle_required` אצל המבקש; 409 `self_invite`; 404 לקוד לא תקף או חסום |
| `PATCH /v1/me { handle }` | שמירת שם משתמש; 409 `handle_taken`, `handle_invalid` (רשימה שחורה ושמות שמורים), 429 |
| `DELETE /v1/invites` | "קישור חדש": מסיר את הקוד הנוכחי (§3.2) |
| `GET /i/:code` (עמוד HTML של ה-Worker, לא API) | דף הנחיתה של הקישור המשותף (§2) |

```ts
// packages/sync-protocol/src/friends.ts. PersonRow is defined in friends.md §8.
type SearchRow = Omit<PersonRow, 'avatarUrl'> & {
  relation: 'none' | 'following' | 'requested' | 'follows_you';
  private: boolean;
};
function validateHandle(input: string):
  | { ok: true; handle: string }                      // normalised: trimmed, NFC, Latin lower-cased
  | { ok: false; reason: 'short' | 'long' | 'chars' | 'mixed' };
```
- **Store:** `useFriendsStore` (`features/friends/store.ts`: `me`, `invite`, `handlePromptSeen`; החיפוש הוא state מקומי של המסך, לא נשמר) ו-`useAccountStore`: `user.handle`. אין `account.inviteCode` ו-`device_prefs` נפרדים. הקישור שמחכה (`invite.pending`: קוד וזמן) ב-kv של החשבון, ראו §2.
- **פרטיות:** חיפוש לפי handle בלבד (לא אימייל, לא שם). `avatarUrl` לא מוחזר בתוצאות חיפוש ובנחיתה. אין ייבוא אנשי קשר. בלי נתונים אישיים בלוגים.
- **מצב רשת:** `useOnline()` ([account.md](account.md) §8).
- אין analytics ואין התראות ללא פעולה של המשתמש.

## 9. Acceptance tests
1. משתמש מחובר בלי handle נכנס ל-`/friends/add` לראשונה ← `HandleSheet` נפתח לבד. מקלידים `ab` ← "צריך לפחות 3 תווים." ו"שמירה" `disabled`; `דנהdana` ← "אי אפשר לערבב עברית ולטינית."; `dana_k` ← "כך יופיע: @dana_k" ← "שמירה" ← Toast "שם המשתמש נשמר" ו-`HandleCard` נעלם. בכניסה שנייה ה-Sheet לא נפתח לבד.
2. שם תפוס (השרת המדומה מחזיר 409) ← "השם הזה תפוס. נסו שם אחר." והשדה נשאר עם הטקסט.
3. חיפוש: מקלידים `da` ← רק "הקלידו את שם המשתמש של החבר, לפחות 3 תווים." ובלי בקשת רשת; מקלידים `dan` ← אחרי כ-400ms בקשה אחת (גם אם הוקלד מהר) ו"עם 3 או 4 תווים נמצא רק שם משתמש זהה בדיוק…" מעל התוצאה (השרת מחפש רק שם מדויק); בלי התאמה ← "לא מצאנו שם משתמש זהה בדיוק…"; מקלידים 5 תווים או יותר ← גם שמות שמתחילים כך, ובלי התאמה "לא מצאנו אף אחד עם שם משתמש כזה…". מצב טיסה ← "חיפוש דורש חיבור לאינטרנט."
4. עקיבה מתוצאה: משתמש רגיל ← `tapOn: עקבו` ← "עוקבים"; חשבון פרטי ← "בקשת מעקב" ← "הבקשה נשלחה". `tapOn` על גוף השורה ← `/friend/<id>`. משתמש בלי handle שלוחץ "עקבו" ← `HandleSheet` ואחרי השמירה העקיבה מתבצעת.
5. שיתוף: `tapOn: שיתוף קישור הזמנה` ← גיליון השיתוף של המערכת עם `https://<host>/i/<code>` והודעה "בואו ללמוד ערבית מדוברת יחד!"; בלחיצה שנייה אותו קוד (נשמר ב-`account.inviteCode`); במצב טיסה עם קוד שמור השיתוף עובד, ובלי קוד שמור הכפתור `disabled` עם "יצירת הקישור הראשונה דורשת חיבור לאינטרנט."
6. deep link מחובר: `openLink: arabicduolingo://add/<code>` ← "הזמנה מ-דנה" ← `tapOn: עקבו אחרי דנה` ← Toast "אתם עוקבים עכשיו אחרי דנה" ← טאב חברים מציג אותה. אותו קוד פעם שנייה ← "אתם כבר עוקבים אחרי דנה."
7. deep link מנותק: אותו קישור ← "כדי לעקוב צריך חשבון…" ← `tapOn: התחברות` ← `/account` עם היתרונות ושורת הפרטיות ← "המשך עם Google" ← אחרי ההתחברות חוזרים אוטומטית לנחיתה ומבקשים אישור. משתמש חדש לגמרי שעוזב את הנחיתה בלי להתחבר: onboarding ושיעור ראשון קודם, והקוד נשמר (`invite.pending`) ומופעל פעם אחת אחרי ההתחברות; "לא עכשיו" מוחק אותו.
8. קוד לא תקף ← "הקישור לא תקף"; הקוד של המשתמש עצמו ← "זה הקישור שלכם. שלחו אותו לחברים."; שורת "פרטיות" ← `/friends/settings` ("חברים ופרטיות").

> אין חבילת Maestro במאגר; הרשימה היא תרחישי בדיקה ידנית (בדיקות היחידה של `features/friends`: `search`, `session`, `store`, `api`, `copy`).
