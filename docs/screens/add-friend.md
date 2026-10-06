# Screen Spec · Add Friend (הוספת חבר)

> **היקף (ADR 0007 §6):** מוסיפים חבר **רק** בשתי דרכים: חיפוש לפי **שם משתמש** (handle, אף פעם לא לפי אימייל או שם) או **קישור הזמנה**. אין ייבוא אנשי קשר (בלי הרשאת אנשי קשר), אין "אנשים שאולי אתם מכירים", אין QR בגרסה הראשונה, ואין פעולה שמודיעה לאדם אחר (אין התראות; מי שעוקב פשוט מופיע ברשימת העוקבים). המסך הזה הוא היחיד באפליקציה שדורש רשת ([plan](../plans/2026-10-next-level.md) §2), וגם הוא רק לחיפוש ולאישור הזמנה: קישור שכבר נוצר ניתן לשיתוף גם בלי רשת.
>
> **בלי backend מוגדר** המסך והנתיבים שלו מוסתרים.

**Tier:** T2 · **מקורות:** [ADR 0007](../adr/0007-accounts-backend-sync-friends.md) §6, §7 · [plan 2026-10](../plans/2026-10-next-level.md) §3.5 · [03-design-system](../03-design-system.md) · [friends.md](friends.md) · [friend-profile.md](friend-profile.md) · [account.md](account.md)

**רכיבים:** קיימים: `Screen`, `Card`, `Button`, `AppText`, `Icon`, `SwitchRow`, `Choice`. מ-03 §11.1 שעדיין לא בקוד: `Skeleton`, `ErrorState`, `Toast`, `Modal`, `IconButton`. מ-[account.md](account.md): `PersonAvatar`. **חדשים כאן (`features/friends/`):** `SearchResultRow`, `InviteCard`, `HandleSheet`, ועזר טהור `validateHandle` ב-`packages/sync-protocol` (משותף לאפליקציה ול-Worker). **אייקונים חדשים ל-`ICONS` ב-`src/ui/Icon.tsx` (Lucide):** `search: Search`, `share: Share2`, `copy: Copy`, `userPlus: UserPlus`, `userCheck: UserCheck`.

## 1. Purpose
למצוא אדם מסוים ולבקש לעקוב אחריו (חיפוש לפי שם משתמש), או להזמין חבר בקישור אחד שמשתפים דרך האפליקציה האהובה, ולבחור שם משתמש כדי שחברים יוכלו למצוא אותי.

## 2. Entry / Exit
- **Routes:** `/friends/add` (מסך הוספה) ו-`/add/[code]` (נחיתה מקישור הזמנה). קבצים: `app/friends/add.tsx` ו-`app/add/[code].tsx`. הטאב `(tabs)/friends.tsx` מקבל גם את `/friends`, ולכן **לא** יוצרים `app/friends/index.tsx`.
- **כניסה ל-`/friends/add`:** `IconButton` "הוספת חבר" בטאב חברים; ה-CTA "חיפוש לפי שם משתמש" במצב הריק ([friends.md](friends.md) §3.3).
- **כניסה ל-`/add/[code]`:**
  - Deep link `arabicduolingo://add/<code>` (הסכמה מ-`app.json`).
  - קישור `https://<host>/i/<code>`. הקישור מוגש על ידי ה-Worker כדף נחיתה קטן עם שני כפתורים: "פתיחה באפליקציה" (`arabicduolingo://add/<code>`) ו"להמשיך בדפדפן" (גרסת הרשת, `/add/<code>`). הדף עצמו הוא של ה-backend ולא מוגדר כאן. Universal Links / App Links מאומתים הם צעד מאוחר יותר.
- **יציאה:** תוצאת חיפוש ← `/friend/[userId]` ([friend-profile.md](friend-profile.md)). עקיבה מוצלחת מהזמנה ← `/(tabs)/friends` עם `Toast`. "הגדרות פרטיות" ← `/account?from=profile&section=privacy`. "המשך עם Google" בנחיתה ← `/account?from=invite&returnTo=/add/<code>`. "חזרה" ← המסך הקודם (או `/learn` כשנכנסו מקישור בלי היסטוריה).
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
│ │ [ Button ghost: [copy] העתקת הקישור ]  │ │  ← web בלי navigator.share בלבד
│ └──────────────────────────────────────┘ │
│ ┌ Card flat pressable ─────────────────┐ │
│ │ פרטיות                              ›│ │
│ │ heSmall  החשבון פתוח · אפשר למצוא אתכם │ │
│ └──────────────────────────────────────┘ │
└──────────────────────────────────────────┘
```
- **שדה החיפוש:** `TextInput` בסגנון שדה ה-onboarding (`minHeight: 56`, `borderRadius: radius.lg`, `borderWidth: 2`, `border`/`surface`), `Icon search` בצד start, `autoCapitalize="none"`, `autoCorrect={false}`, `spellCheck={false}`, `textAlign="auto"`, `writingDirection="auto"` (שמות משתמש יכולים להיות בלטינית או בעברית), `returnKeyType="search"`, כפתור ניקוי (`Icon close`, 48dp) כשיש טקסט. מסירים `@` מוביל אם הוקלד.
- **`SearchResultRow`:** `Card flat`, `PersonAvatar sm` (ראשי תיבות בלבד, בלי תמונה), שם `heBodyStrong`, handle `heCaption` עם `bidi.ltr`, ובצד end `Button size="sm"` לפי `relation` (טבלה ב-§3.5). לחיצה על גוף השורה ← `/friend/[userId]`.
- **`InviteCard`:** הקישור מוצג תמיד (עטוף ב-`bidi.ltr`, שורה אחת עם `ellipsizeMode="middle"`, `selectable`). אם עדיין אין קוד והמכשיר אופליין, הכפתור `disabled` עם `addFriend.invite.offline`.
- **שורת הפרטיות:** מסכמת את המצב הנוכחי (`account.user.visibility`, `searchable`) בשורה `heSmall`.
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
| **מנותק** | אותה כותרת (שם המזמין ללא handle וללא תמונה), גוף `addFriend.landing.signedOut.body`, `Button primary lg` "התחברות" ← `/account?from=invite&returnTo=/add/<code>` (שם מוצגים היתרונות ושורת הפרטיות לפני ההסכמה, ואחרי ההתחברות חוזרים לכאן), ו"לא עכשיו" ← `/learn`. |
| **מחובר, אין לי handle** | לחיצה על "עקבו" פותחת `HandleSheet` (§3.4) ואחריו מבצעת את העקיבה אוטומטית. |
| **מחובר, תקף** | המסך למעלה. "עקבו אחרי {name}" (או "שלחו בקשת מעקב" בחשבון פרטי) ← `POST /v1/invites/:code/accept` ← `Toast` והחזרה לטאב חברים. |
| **כבר עוקב** | `addFriend.landing.already` + `Button primary` "לפרופיל". |
| **זה הקישור שלי** | `addFriend.landing.self`, `Button` "חזרה". |
| **קוד לא תקף, פג או נחסם** | `ErrorState generic` `addFriend.landing.invalid.*`. לא מבדילים בין "לא קיים" ל"חסום". |
| **אופליין** | `addFriend.landing.offline` ו"נסו שוב". |

### 3.4 `HandleSheet` (בחירת שם משתמש)
`Modal` מסוג `bottomSheet`. נפתח: (א) אוטומטית **פעם אחת** בכניסה ראשונה ל-`/friends/add` בלי handle (`device_prefs.handlePromptSeen`); (ב) בלחיצה על "בחירה" ב-`HandleCard`; (ג) מ-"שם משתמש" ב-[account.md](account.md) §3.3; (ד) לפני עקיבה כשאין handle (כאן ובפרופיל חבר).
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
- **כללים** (`validateHandle`, טהור, אותו קוד בשרת): אחרי `trim` ו-NFC; אותיות לטיניות מומרות לאותיות קטנות (השם מוצג ונשמר באותיות קטנות; ייחודיות ללא תלות ברישיות). שתי צורות חוקיות בלבד: `^[a-z][a-z0-9_]{2,19}$` (לטיני, מתחיל באות) או `^[א-ת]{3,20}$` (עברית בלבד). כלומר 3 עד 20 תווים, בלי רווחים, **בלי ערבוב עברית ולטינית** ובלי שם שכולו ספרות או קו תחתון. (שני האילוצים האחרונים נוספו על ידי המסמך הזה כדי למנוע התחזות וכיווניות מבלבלת; יש לאשר ב-T1.)
- **בדיקה מקומית חיה** (בלי רשת): `short`, `long`, `chars`, `mixed`. הכפתור "שמירה" `disabled` עד שהפורמט חוקי.
- **בדיקת שרת בלחיצה:** `PATCH /v1/me { handle }`. 409 `handle_taken`, 422 `handle_blocked` (רשימה שחורה ושמות שמורים כמו שם האפליקציה), 429 (מגבלת קצב). אין בדיקת זמינות בזמן הקלדה (נקודת קצה כזאת תאפשר גילוי משתמשים).
- **הצלחה:** `Toast success` `addFriend.handle.saved`, `haptic.success`, סגירת ה-Sheet וחזרה לפעולה שהתחילה אותו.

### 3.5 מצב כפתור העקיבה בשורת חיפוש
| `relation`, `private` | כפתור | פעולה |
|---|---|---|
| `none`, רגיל | `Button primary sm` "עקבו" | `POST /v1/follows/:id` ← "עוקבים" |
| `none`, פרטי | `Button primary sm` "בקשת מעקב" | `POST` ← "הבקשה נשלחה" |
| `requested` | `Button secondary sm` "הבקשה נשלחה" (לא פעיל, מקבל `accessibilityState.disabled`) | ביטול בפרופיל החבר |
| `following` | `Button secondary sm` "עוקבים" עם `Icon check` (לא פעיל) | הפסקת מעקב בפרופיל החבר |

## 4. States
| מצב | התנהגות |
|---|---|
| **התחלה** | שדה ריק, `addFriend.search.hint`, בלי בקשת רשת. |
| **פחות מ-3 תווים** | רק ההנחיה. אין בקשת רשת. |
| **3 או 4 תווים** | בקשה אחת; השרת מחפש **רק את שם המשתמש המדויק** (F8: חיפוש תחילית רק מ-5 תווים, כדי שחיפוש קצר לא ימנה את כולם). מעל התוצאות שורת `addFriend.search.hint.exact`; אם אין התאמה: `addFriend.search.empty.exact`. |
| **5 תווים ומעלה** | התאמה מדויקת ראשונה ואחריה שמות שמתחילים כך (עד 10 מהשרת). |
| **מחפש** | אחרי 400ms debounce: `Skeleton` של 2 שורות. בקשה קודמת בדרך מבוטלת (`AbortController`). |
| **תוצאות** | עד 8 שורות: התאמה מדויקת ראשונה, אחריה התאמות תחילית; משתמשים עם `searchable = false` לא מופיעים; אני וחסומים (בכל כיוון) לא מופיעים. |
| **ריק** | `addFriend.search.empty`. |
| **אופליין** | `Card soft` `addFriend.search.offline` מתחת לשדה. אפשר להקליד, אבל לא נשלחת בקשה; כשהחיבור חוזר והטקסט באורך 3 ומעלה, החיפוש רץ. "שיתוף קישור" עובד אם יש קוד שמור. |
| **שגיאת שרת** | `addFriend.search.error` ו"נסו שוב" (בלי אדום). |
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
**Endpoints (proposed; מממשים S-01, S-02 ב-backend ו-S-06, S-07 באפליקציה). "נוסף" = לא ברשימה שבתקציר העבודה.**

| Endpoint | שימוש |
|---|---|
| `GET /v1/users/search?handle=<q>` ← `{ results: SearchRow[] }` | החיפוש. אורך `q` 3 עד 20 אחרי נרמול; עד 8 תוצאות; מדויק ראשון ואז תחילית; `searchable` בלבד; בלי אני ובלי חסומים בשני הכיוונים; מגבלת קצב לכל משתמש (429) |
| `POST /v1/follows/:id` | עקיבה מתוצאה ([friend-profile.md](friend-profile.md) §8) |
| `POST /v1/invites` ← `{ code, url }` | יוצר או מחזיר את הקוד הקבוע של המשתמש (אידמפוטנטי). מצריך התחברות |
| `GET /v1/invites/:code` ← `{ valid: boolean, inviter?: { displayName: string } }` | נחיתה (נוסף). בלי התחברות; מחזיר רק שם תצוגה (בלי handle ובלי תמונה); מגבלת קצב לכל IP |
| `POST /v1/invites/:code/accept` ← `{ userId, status: 'active' \| 'pending' }` | אישור הזמנה = עקיבה. אידמפוטנטי; 409 `handle_required` אצל המבקש; 409 `self_invite`; 404 לקוד לא תקף או חסום |
| `PATCH /v1/me { handle }` | שמירת שם משתמש; 409 `handle_taken`, 422 `handle_invalid` / `handle_blocked`, 429 |
| `GET /i/:code` (עמוד HTML של ה-Worker, לא API) | דף הנחיתה של הקישור המשותף (§2) |

```ts
// packages/sync-protocol (proposed). PersonRow is defined in friends.md §8.
type SearchRow = Omit<PersonRow, 'avatarUrl'> & {
  relation: 'none' | 'following' | 'requested';
  private: boolean;
};
function validateHandle(input: string):
  | { ok: true; handle: string }                      // normalised: trimmed, NFC, Latin lower-cased
  | { ok: false; reason: 'short' | 'long' | 'chars' | 'mixed' };
```
- **Store:** slice `friends` (חיפוש: state מקומי של המסך, לא נשמר) ו-slice `account`: `account.user.handle`, `account.inviteCode`. `device_prefs`: `handlePromptSeen`. הקישור שמחכה (`invite.pending`: קוד וזמן) ב-kv של החשבון, ראו §2.
- **פרטיות:** חיפוש לפי handle בלבד (לא אימייל, לא שם). `avatarUrl` לא מוחזר בתוצאות חיפוש ובנחיתה. אין ייבוא אנשי קשר. בלי נתונים אישיים בלוגים.
- **מצב רשת:** `useOnline()` ([account.md](account.md) §8).
- אין analytics ואין התראות ללא פעולה של המשתמש.

## 9. Acceptance tests (Maestro)
1. משתמש מחובר בלי handle נכנס ל-`/friends/add` לראשונה ← `HandleSheet` נפתח לבד. מקלידים `ab` ← "צריך לפחות 3 תווים." ו"שמירה" `disabled`; `דנהdana` ← "אי אפשר לערבב עברית ולטינית."; `dana_k` ← "כך יופיע: @dana_k" ← "שמירה" ← Toast "שם המשתמש נשמר" ו-`HandleCard` נעלם. בכניסה שנייה ה-Sheet לא נפתח לבד.
2. שם תפוס (השרת המדומה מחזיר 409) ← "השם הזה תפוס. נסו שם אחר." והשדה נשאר עם הטקסט.
3. חיפוש: מקלידים `da` ← רק "הקלידו את שם המשתמש של החבר, לפחות 3 תווים." ובלי בקשת רשת; מקלידים `dan` ← אחרי כ-400ms בקשה אחת (גם אם הוקלד מהר) ו"עם 3 או 4 תווים נמצא רק שם משתמש זהה בדיוק…" מעל התוצאה (השרת מחפש רק שם מדויק); בלי התאמה ← "לא מצאנו שם משתמש זהה בדיוק…"; מקלידים 5 תווים או יותר ← גם שמות שמתחילים כך, ובלי התאמה "לא מצאנו אף אחד עם שם משתמש כזה…". מצב טיסה ← "חיפוש דורש חיבור לאינטרנט."
4. עקיבה מתוצאה: משתמש רגיל ← `tapOn: עקבו` ← "עוקבים"; חשבון פרטי ← "בקשת מעקב" ← "הבקשה נשלחה". `tapOn` על גוף השורה ← `/friend/<id>`. משתמש בלי handle שלוחץ "עקבו" ← `HandleSheet` ואחרי השמירה העקיבה מתבצעת.
5. שיתוף: `tapOn: שיתוף קישור הזמנה` ← גיליון השיתוף של המערכת עם `https://<host>/i/<code>` והודעה "בואו ללמוד ערבית מדוברת יחד!"; בלחיצה שנייה אותו קוד (נשמר ב-`account.inviteCode`); במצב טיסה עם קוד שמור השיתוף עובד, ובלי קוד שמור הכפתור `disabled` עם "יצירת הקישור הראשונה דורשת חיבור לאינטרנט."
6. deep link מחובר: `openLink: arabicduolingo://add/<code>` ← "הזמנה מ-דנה" ← `tapOn: עקבו אחרי דנה` ← Toast "אתם עוקבים עכשיו אחרי דנה" ← טאב חברים מציג אותה. אותו קוד פעם שנייה ← "אתם כבר עוקבים אחרי דנה."
7. deep link מנותק: אותו קישור ← "כדי לעקוב צריך חשבון…" ← `tapOn: התחברות` ← `/account` עם היתרונות ושורת הפרטיות ← "המשך עם Google" ← אחרי ההתחברות חוזרים אוטומטית לנחיתה ומבקשים אישור. משתמש חדש לגמרי שעוזב את הנחיתה בלי להתחבר: onboarding ושיעור ראשון קודם, והקוד נשמר (`invite.pending`) ומופעל פעם אחת אחרי ההתחברות; "לא עכשיו" מוחק אותו.
8. קוד לא תקף ← "הקישור לא תקף"; הקוד של המשתמש עצמו ← "זה הקישור שלכם. שלחו אותו לחברים."; שורת "פרטיות" ← `/account` גלול לכרטיס "פרטיות וחברים".
