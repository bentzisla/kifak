# Screen Spec · Friend Profile (פרופיל חבר)

> **נבדק מול הקוד ב-2026-10-15** (`apps/mobile/src/features/friends/{FriendProfileScreen,ActivityChart,DayBars,LevelScale,WeekDots,parts}.tsx`, `display.ts`, `packages/sync-protocol/src/friends.ts`, `backend/api/src/routes/{users,friends,reports}.ts`). תוקנו: סיכום הרמה (שיעורים, לא יחידות), סיבות הדיווח, מבנה ה-wire, רכיבי ה-UI בפועל והמטמון.

> **היקף (ADR 0007 §6):** מסך קריאה בלבד על אדם אחר, ופעולות עקיבה. אין צ'אט, תגובות, ריאקציות, השוואה למספרים של המשתמש ("אתה מול דנה") ואין דירוג. **ה-XP מופיע קטן** בתחתית כרטיס הסטטיסטיקה; הלמידה מובילה: רצף, מילים שהתחזקו, פעילות ורמה ([ADR 0008](../adr/0008-retention-and-challenge.md) §7). אין התראות על מעקב. **[ADR 0010](../adr/0010-friend-day-chart-and-nudges.md) מוסיף** שורת 7 הימים כעמודות של XP ושיעורים לאותו אדם (`DayBars`); עדיין בלי XP ברשימת החברים, בלי דירוג ובלי השוואה. **ADR 0010 §2 מוסיף גם עידוד** לחבר הדדי שעוד לא למד היום (§3.4 למטה).
>
> **בלי backend מוגדר** המסך לא נגיש (הטאב והמסכים החברתיים מוסתרים).

**Tier:** T2 · **מקורות:** [ADR 0007](../adr/0007-accounts-backend-sync-friends.md) §6, §7 · [plan 2026-10](../plans/2026-10-next-level.md) §3.5 · [03-design-system](../03-design-system.md) · [friends.md](friends.md) · [profile.md](profile.md) · [learn-path.md](learn-path.md)

**רכיבים:** `Screen`, `Card`, `Button`, `AppText`, `Icon`, `Choice` (`features/onboarding`); `PersonAvatar` (`features/account`); `WeekDots`, `ActivityChart`, `DayBars`, `LevelScale`, ו-`parts.tsx` (`IconButton`, `Overlay`, `SheetRow`, `ConfirmBody`, `StatePanel`, `SkeletonBlock`, `Chip`, `RetryButton`) ו-`toast.tsx` ב-`features/friends`. ה-`Stat` מקומי ל-`FriendProfileScreen` (לא מיוצא מ-`features/profile/parts`). הפעילות ב-7 וב-30 הימים היא `ActivityChart` (שורת 7 הימים: עמודות `DayBars` של XP ושיעורים; 30 הימים: ריבועי ימים, בלי XP), לא שינוי של `ProgressHistory` (הפרופיל של הלומד עצמו משתף את `DayBars`, [profile.md](profile.md)). `LevelScale` הוא סרגל חמש הרמות בלבד; הסרגל של הלומד עצמו חי ב-`LevelCard`. אייקונים דרך `FriendsIcon` (`more`, `ban`…) והדיווח משתמש ב-`flag` הקיים.

## 1. Purpose
להציג אדם שאני עוקב אחריו (או שמצאתי) בצורה מעודדת וקצרה: מי הוא, כמה הוא עקבי ובאיזו נקודה הוא במסלול, ולאפשר לעקוב, להפסיק לעקוב, לחסום ולדווח.

## 2. Entry / Exit
- **Route:** `/friend/[userId]` (`app/friend/[userId].tsx`, Stack מעל הטאבים; שורת "חזרה" כמו ב-`WordsScreen`). `userId` הוא מזהה אטום מהשרת (לא אימייל ולא `sub` של Google).
- **Deep link:** אין. מזהי משתמשים לא משותפים; הזמנות עוברות דרך `/add/<code>` ([add-friend.md](add-friend.md) §3.3).
- **כניסה:** שורה בטאב חברים ([friends.md](friends.md)); שורה בתוצאות חיפוש ובהודעת הזמנה ([add-friend.md](add-friend.md)); שורה ב-`FollowersSheet`.
- **יציאה:** "חזרה" ← המסך הקודם. אם `userId` הוא המשתמש עצמו: `router.replace('/(tabs)/profile')`. חסימה מוצלחת: נשארים במסך (מצב "חסמתם") עם Toast "נחסם"; הרשימה בטאב חברים מתרעננת ברקע. בלי היסטוריה: `/(tabs)/friends`.

## 3. Layout
> האלמנט הראשון בכל שורה הוא בצד **start** (ימין).
```
┌──────────────────────────────────────────┐
│ ‹ חזרה                    [IconButton ⋯]  │  ← overflow → Sheet (§3.3)
│          [PersonAvatar xl 120]            │
│ heH1   דנה כהן                            │
│ heSmall @dana_k  [Chip info: מהעוקבים שלכם] │  ← הצ'יפ רק אם followsMe
│ [ Button lg fullWidth: עקבו ]             │  ← §3.1
├──────────────────────────────────────────┤
│ ┌ Card raised · סטטיסטיקה ─────────────┐ │
│ │ Stat: [flame] 12  ימים ברצף           │ │
│ │ Stat: 30  הרצף הארוך ביותר            │ │
│ │ Stat: 7   מילים התחזקו השבוע          │ │
│ │ WeekDots + אותיות ימים (א׳…ש׳)         │ │
│ │ heCaption textTertiary: סה״כ XP 12,340│ │  ← קטן, בתחתית
│ └──────────────────────────────────────┘ │
│ ┌ Card flat · הרמה ────────────────────┐ │
│ │ heCaption הרמה בערבית מדוברת          │ │
│ │ heH2 primary A2   40% בדרך ל-B2   │ │
│ │ LevelScale (חמש רמות + סמן)           │ │
│ │ heSmall כרגע: יחידה 7 · בשוק           │ │
│ │ heSmall 42 שיעורים הושלמו             │ │
│ │ heCaption פעילות אחרונה: אתמול        │ │
│ └──────────────────────────────────────┘ │
│ ActivityChart  (7 ימים: DayBars · 30 ימים) │
│ heCaption  עודכן לפני 2 דק'                │
└──────────────────────────────────────────┘
```
- **כותרת:** `PersonAvatar xl` (תמונה רק כשהקשר פעיל: ראו [account.md](account.md) §3.5), שם `heH1`, handle `heSmall` עם `bidi.ltr`. ללא פעולות מתחת לשם מלבד כפתור העקיבה. **שם ריק:** חשבון חדש יכול להיות בלי שם תצוגה (`displayName: ''`); בכל מקום שמוצג אדם (גם שורות חברים, עוקבים, בקשות, חיפוש, נחיתת ההזמנה וכרטיס החשבון) מוצג השם, ובלעדיו `@handle` (פעם אחת, בלי שורת ה-handle הנפרדת), ובלעדיו "ללא שם"; האות באווטאר באה מאותו מקור (`personName`, `personInitialSource` ב-`display.ts`).
- **כרטיס סטטיסטיקה:** שלוש `Stat` בשורה מתעטפת (`flexWrap`, `minWidth: 120` כמו בפרופיל). הרצף מחושב `friendStreakNow` ([friends.md](friends.md) §3.1). "מילים שהתחזקו" = `strengthenedWeek` אחרי `friendWeek`. ה-XP הוא שורת `heCaption` ב-`textTertiary` בלי הדגשה, בלי `XPBadge`, ובלי השוואה.
- **רמה:** `friendLevel(completedLessons, sections)` (אותו `levelEstimate` של `LevelCard`; `completedLessons` מגיע מהשרת, אין `completedStepIds` ב-wire) ← `level` ו-`position` ל-`LevelScale`, ו"{pct} בדרך ל-{next}". השורות: "כרגע: יחידה {n} · {title}" (או "כרגע: {title}" לסקשן 0, "כרגע: בתחילת הדרך"), **"{n} שיעורים הושלמו"** ("שיעור אחד הושלם" / "עוד לא הושלמו שיעורים") — לא ספירת יחידות — ו"פעילות אחרונה: …".
- **`ActivityChart`** (`features/friends/ActivityChart.tsx`, במקום `ProgressHistory variant="friend"`): `Card flat` "פעילות לפי יום" עם שתי שורות. **"7 הימים האחרונים"** הם `DayBars` ([ADR 0010](../adr/0010-friend-day-chart-and-nudges.md)): שבע עמודות, הישנה בהתחלה (כמו `WeekDots`) והיום בסוף. בכל עמודה: ה-XP של היום למעלה (`heCaption`, ספרות טבלאיות; ריק כשהוא 0), פס בגובה `xp / max(XP של שבעת הימים, 20)` מתוך מסלול של 72dp (לפחות 4dp כשיש XP; מילוי `primary` על מסלול `bgSunken`), אות היום מתחת (`primary` להיום, `textTertiary` לשאר) ומתחתיה מספר השיעורים עם `Icon book` קטן ב-`textSecondary` ("·" כשאין). **היום** מסומן בטבעת `primary` של 2dp סביב המסלול, כך שהמצב נאמר בצורה ולא בצבע בלבד. הכותרת מראה "{XP} XP · {n} שיעורים" לשבעת הימים (`friend.activity.weekTotals`), ומתחת לגרף השורה "שיעורים כולל תרגולים וחזרות" (`friend.activity.dayBars.legend`): שיעור כאן הוא כל סשן, מכל סוג. **"30 הימים האחרונים"** נשארים שלוש שורות של עשרה ריבועים 20dp **בלי XP**, עם "N מתוך M ימים": יום עם פעילות = ריבוע מלא, יום בלי = ריבוע ריק על רקע שקוע עם מסגרת דקה, והיום = טבעת נוספת. הנתונים: `recentDays` של `GET /v1/users/:id/summary` ל-`DayBars` (`{ d, xp, n }` לימים עם סשן מתוך 7 הימים שנגמרים ב-`lastActiveDay`; `recentDayBars` ב-`display.ts` ממפה אותם ל-7 הימים שנגמרים ב"היום" של המציג, ויום אחרי `lastActiveDay` או יום שאינו ברשימה הוא 0), ו-`activity30` לריבועים (הימים עם סשן מתוך 30 הימים שנגמרים ב-`lastActiveDay`; `activityDays`). הנקודות של השבוע הנוכחי (`WeekDots`) נשארות בכרטיס הסטטיסטיקה. **שרת ישן** שלא שולח `recentDays`: שורת 7 הימים נשארת שבעה ריבועים כמו קודם, עם "N מתוך 7 ימים" ובלי XP. כששרת ישן לא שולח `activity30`, אין גרף: נשארת הערה `friend.activityNote` ("הנתונים הם של השבוע הנוכחי."). `DayBars` הוא רכיב עצמאי שמקבל `DayBar[]` (שבעה ימים, הישן ראשון) כדי שאפשר יהיה להשתמש בו גם בפרופיל של המשתמש עצמו. הערה: הימים הם ימי החבר לפי אזור הזמן שלו, ולכן העמודה האחרונה יכולה לסטות ביום אחד ממי שנמצא באזור זמן רחוק.

### 3.1 כפתור העקיבה (מצב לפי `relation` ו-`private`)
| מצב | כפתור | פעולה |
|---|---|---|
| `none`, חשבון רגיל | `Button primary lg` `[Icon userPlus]` "עקבו" | `POST /v1/follows/:id` ← `active` |
| `none`, חשבון פרטי | `Button primary lg` "בקשת מעקב" | `POST` ← `pending` |
| `requested` | `Button secondary lg` "הבקשה נשלחה" + שורה `heSmall` "ממתינים לאישור. הקישו כדי לבטל." | `DELETE /v1/follows/:id` מיידי + `Toast` "הבקשה בוטלה" |
| `following` | `Button secondary lg` `[Icon userCheck]` "עוקבים" | `Modal confirm` "להפסיק לעקוב אחרי {name}?" ← `DELETE /v1/follows/:id` |
| `blockedByMe` | אין כפתור עקיבה. `Button secondary lg` "ביטול חסימה" | `DELETE /v1/blocks/:id` |

אם למשתמש אין handle: הכפתור הראשון פותח `HandleSheet` ([add-friend.md](add-friend.md) §3.4) ורק אחריו מבצע את הפעולה (השרת מחזיר 409 `handle_required` כגיבוי).

### 3.2 מצבי מסך
- **רגיל / עוקב:** כל הכרטיסים (§3).
- **נעול** (`locked`: אני לא עוקב פעיל): בכותרת שם, handle וכפתור; במקום שלושת הכרטיסים `Card variant="soft"` עם `Icon lock` (`friend-locked`). חשבון רגיל: `friend.locked.public` ("עקבו כדי לראות את הרצף וההתקדמות."). חשבון **פרטי** ([ADR 0007](../adr/0007-accounts-backend-sync-friends.md) §6): `friend.private.title` + `friend.private.body`. בשני המקרים אין סטטיסטיקה ואין גרף. אחרי עקיבה מוצלחת בחשבון רגיל הכרטיסים נטענים במקום (`GET` חוזר).
- **חסמתם:** כותרת + `Card soft` `friend.blocked.*` + "ביטול חסימה". בלי סטטיסטיקה.
- **לא נמצא** (404: לא קיים, נמחק, שינה שם, או **חסם אותי**; השרת לא מבדיל בין אלה): `StatePanel` `friend.notFound.*` + "חזרה". (404 שבו האדם נמצא ברשימת החסומים שלי מוצג כ"חסמתם"; מזהה שאינו תקין ← "לא נמצא" בלי בקשה.)

### 3.3 Sheet "עוד פעולות" (`Overlay` תחתון, מ-`IconButton more`, `friend-more`)
שורות 56dp: "הסרה מהעוקבים" (רק אם האדם עוקב אחריי: `relation === 'follows_you'` או שהוא ברשימת העוקבים הטעונה), "חסימה" (`Icon ban`), "דיווח" (`Icon flag`). אין "הסתר", "השתק" או "שתף פרופיל". כל השורות מושבתות אופליין.
- **חסימה:** `ConfirmBody` `friend.block.*` (מרכז המסך), כפתור `danger` "חסימה"; גוף: "…אפשר לבטל אותה בכל רגע במסך חברים ופרטיות."
- **דיווח:** `Choice` ל-3 סיבות — "שם המשתמש לא מתאים" (`handle`), "השם המוצג לא מתאים" (`name`), "אחר" (`other`) — ו-`Button primary` "שליחת דיווח" (פעיל אחרי בחירה). אחרי שליחה `Toast success` "תודה, הדיווח נשלח.". אין תיבת טקסט חופשי (ה-wire תומך ב-`note` אך הממשק לא שולח).
- **הסרה מהעוקבים:** `ConfirmBody` כמו ב-[friends.md](friends.md) §3.4.

### 3.4 עידוד (ADR 0010 §2)
מתחת לכפתור העקיבה, רק כשהחבר הדדי (`mutual` בשורת הרשימה):
- עוד לא למד היום (לפי הפעילות האחרונה העדכנית מבין הפרופיל והרשימה) ולא נשלח לו עידוד היום: `Button ghost sm` "עידוד" עם אייקון יד (`nudge-{id}`) ← `NudgeSheet` (ראו [friends.md](friends.md) §10).
- נשלח היום: אותו כפתור, מושבת, "נשלח היום ✓".
- למד היום: כיתוב "למדו היום ✓" (`friend-studied-today`) במקום כפתור.
- לא הדדי: כלום, בלי רמז. הנוסח על החבר ניטרלי/רבים.

## 4. States
| מצב | התנהגות |
|---|---|
| **טעינה** | אם יש מטמון לאדם הזה: מציגים אותו מיד ומרעננים ברקע. אחרת `SkeletonBlock`ים (עיגול אווטאר, שורת שם, שני כרטיסים). |
| **רגיל / נעול / חסמתם / לא נמצא** | §3.2. |
| **אופליין עם מטמון** | הכול מהמטמון + שורת "עודכן {ago}" ב-`textSecondary`. כפתור העקיבה והפעולות ב-Sheet `disabled` עם `friend.offline.actions`. |
| **אופליין בלי מטמון** | `StatePanel` ("אין חיבור") + "נסו שוב". |
| **שגיאת שרת** | עם מטמון: שורה שקטה `friends.refresh.failed`. בלי מטמון: `StatePanel` ("לא הצלחנו לטעון את החברים") + "נסו שוב". |
| **פעולה נכשלה** | `Toast error` "הפעולה לא הצליחה. נסו שוב." (או 429: "ביקשתם הרבה פעולות בזמן קצר…"; אופליין: "פעולות עקיבה דורשות חיבור לאינטרנט."; מגבלת עוקבים: "הגעתם למספר המקסימלי…"); הכפתור ב-`loading` עד תשובת השרת, בלי עדכון אופטימי. |
| **טוקן נשלל (401)** | `account.status ← 'expired'` ← המסך עובר ל-`SignInPrompt` במצב "התחברות פגה" ([account.md](account.md) §4). |
| **אני בעצמי** | `router.replace` לפרופיל. |

## 5. Interactions & motion
- **עקיבה:** הכפתור ב-`loading` עד תשובת השרת, אז `haptic.success` ו-`Toast success` `friend.follow.done` / `friend.follow.requested`; בחשבון רגיל הפרופיל נטען מחדש וחושף את הכרטיסים. אין הנפשות.
- **הפסקת מעקב / ביטול בקשה:** `haptic.light`; בהפסקת מעקב `Modal confirm` (§3.1), הכרטיסים נעלמים וחוזר המצב הנעול.
- **Pull-to-refresh:** `GET /v1/users/:id/summary`. רענון אוטומטי בכניסה כשהמטמון ישן מ-5 דקות.
- **Sheets/Modals:** `Overlay` (תחתון לתפריט ולדיווח, מרכזי לאישורים). סגירה בלחיצה על ה-scrim מותרת, חוץ מ-`confirm` של חסימה, של הפסקת מעקב בחשבון פרטי, ובזמן פעולה.
- **Reduce motion:** ה-crossfades מוחלפים בהחלפה מיידית; הגרף נטען בלי אנימציית גידול.

## 6. Copy (i18n)
הפנייה למשתמש: רבים וניטרלית. **הטקסטים על האדם האחר ניטרליים לגמרי** (למערכת אין את המגדר שלו). אין ערבית בטקסטי המסך.

| key | טקסט |
|---|---|
| `friend.back` | חזרה |
| `friend.followsMe` | מהעוקבים שלכם |
| `friend.follow` | עקבו |
| `friend.follow.private` | בקשת מעקב |
| `friend.following` | עוקבים |
| `friend.requested` | הבקשה נשלחה |
| `friend.requested.hint` | ממתינים לאישור. הקישו כדי לבטל. |
| `friend.follow.done` | אתם עוקבים עכשיו אחרי {name} |
| `friend.follow.requested` | הבקשה נשלחה ל-{name} |
| `friend.requested.cancelled` | הבקשה בוטלה |
| `friend.unfollow.title` | להפסיק לעקוב אחרי {name}? |
| `friend.unfollow.body.public` | {name} ייעלם מרשימת החברים שלכם. אפשר לעקוב שוב בכל רגע. |
| `friend.unfollow.body.private` | החשבון הזה פרטי, ולכן תצטרכו לבקש אישור מחדש. |
| `friend.unfollow.confirm` | הפסקת מעקב |
| `friend.unfollow.cancel` | ביטול |
| `friend.stats.streak` | ימים ברצף |
| `friend.stats.longest` | הרצף הארוך ביותר |
| `friend.stats.strengthened` | מילים התחזקו השבוע |
| `friend.stats.xp` | סה״כ XP: {n} |
| `friend.level.title` | הרמה בערבית מדוברת |
| `friend.level.toTarget` | {pct} בדרך ל-{target} |
| `friend.unit.current` | כרגע: יחידה {n} · {title} |
| `friend.lessons.zero` | עוד לא הושלמו שיעורים |
| `friend.lessons.one` | שיעור אחד הושלם |
| `friend.lessons.other` | {n} שיעורים הושלמו |
| `friend.week.title` | פעילות השבוע |
| `friend.blocked.unblocked` | החסימה בוטלה |
| `friend.activity.title` | פעילות לפי יום |
| `friend.activity.7.title` / `friend.activity.30.title` | 7 הימים האחרונים / 30 הימים האחרונים |
| `friend.activity.count` | {n} מתוך {m} ימים |
| `friend.activity.a11y` | פעילות ב-{n} מתוך {m} הימים האחרונים |
| `friend.activity.legend` | ריבוע מלא הוא יום עם פעילות. הימים הם לפי השעון של החבר. |
| `friend.activity.weekTotals` | {xp} XP · {n} שיעורים ("שיעור אחד" כש-n=1) |
| `friend.activity.dayBars.legend` | שיעורים כולל תרגולים וחזרות |
| `friend.activity.dayBars.day` | {יום בשבוע}: {xp} XP, {n} שיעורים (למשל "יום ראשון: 35 XP, 3 שיעורים") |
| `friend.activity.dayBars.none` | אין פעילות |
| `friend.activityNote` | הנתונים הם של השבוע הנוכחי. (רק כששרת ישן לא שולח `activity30`) |
| `friend.locked.public` | עקבו כדי לראות את הרצף וההתקדמות. |
| `friend.private.title` | חשבון פרטי |
| `friend.private.body` | כדי לראות את הפעילות צריך לעקוב ולקבל אישור. |
| `friend.blocked.title` | חסמתם את המשתמש הזה |
| `friend.blocked.body` | אתם לא רואים אחד את השני. אפשר לבטל את החסימה בכל רגע. |
| `friend.blocked.unblock` | ביטול חסימה |
| `friend.more.a11y` | עוד פעולות |
| `friend.more.removeFollower` | הסרה מהעוקבים |
| `friend.more.block` | חסימה |
| `friend.more.report` | דיווח |
| `friend.block.title` | לחסום את {name}? |
| `friend.block.body` | החסימה מסירה את המעקב בין שניכם ומסתירה אתכם מהחיפוש של {name}. אפשר לבטל אותה בכל רגע במסך חברים ופרטיות. |
| `friend.block.confirm` | חסימה |
| `friend.block.done` | נחסם |
| `friend.report.title` | דיווח |
| `friend.report.reason.handle` | שם המשתמש לא מתאים |
| `friend.report.reason.name` | השם המוצג לא מתאים |
| `friend.report.reason.other` | אחר |
| `friend.report.send` | שליחת דיווח |
| `friend.report.sent` | תודה, הדיווח נשלח. |
| `friend.updated` | עודכן {ago} |
| `friend.offline.actions` | פעולות עקיבה דורשות חיבור לאינטרנט. |
| `friend.notFound.title` | המשתמש לא נמצא |
| `friend.notFound.body` | ייתכן ששם המשתמש השתנה או שהחשבון הוסר. |
| `friend.error.action` | הפעולה לא הצליחה. נסו שוב. |
| `friend.error.tooMany` | ביקשתם הרבה פעולות בזמן קצר. נסו שוב בעוד רגע. |

## 7. Accessibility
- **סדר פוקוס:** חזרה ← עוד פעולות ← שם (כותרת) ← handle ← כפתור העקיבה ← כרטיס הסטטיסטיקה ← הרמה ← הגרף. הכרטיסים הם `header` + קבוצות; כפתור העקיבה הוא הפעולה הראשית (מוקרא עם מצבו: "עקבו אחרי דנה" / "עוקבים אחרי דנה. הקישו להפסקת מעקב" / "הבקשה נשלחה. הקישו לביטול").
- `Stat`: תווית מאוחדת ("12 ימים ברצף"). `WeekDots`: תווית אחת לשבוע ("השבוע: 4 ימי פעילות מתוך 7"), והמצב בצורה ולא בצבע בלבד.
- `ActivityChart`: כל אחד משני הגרפים הוא `accessibilityRole="image"` אחד. `DayBars` (7 הימים) מקריא את הימים עם פעילות בלבד, מהישן לחדש: "יום ראשון: 35 XP, 3 שיעורים; יום שלישי: 5 XP, שיעור אחד", ו"אין פעילות" כשכולם 0. ריבועי 30 הימים (וגם ריבועי 7 הימים מול שרת ישן): "פעילות ב-12 מתוך 30 הימים האחרונים", בלי מספרי XP בתווית.
- `LevelScale`: תווית "הרמה הנוכחית A2" (כמו ב-`LevelCard`); `bidi.ltr` על שמות הרמות.
- Sheet: שורות `button` 56dp; `Modal confirm` של חסימה מכריז כותרת וגוף, הפוקוס הראשוני על "ביטול". דיווח: `Choice` הוא `radio`.
- 48dp לכל פקד; ב-200% הכרטיסים מתרחבים (`minHeight`), ה-`Stat`ים נערמים לעמודה אחת.
- ניגודיות: `textTertiary` לשורת ה-XP על `surface` ≥ 4.5 (03 §2.4); `streakText` על `surface` 4.99.

## 8. Data
**Endpoints (קיימים ב-`backend/api/src/routes/users.ts`, `friends.ts`, `reports.ts`):**

| Endpoint | שימוש |
|---|---|
| `GET /v1/users/:id/summary` ← `UserSummary` | הכותרת והכרטיסים. 404 לא קיים, נמחק, או חסם אותי |
| `POST /v1/follows/:id` ← `{ relation: 'following' \| 'requested' }` | עקיבה (פרטי ← `requested`). 409 `handle_required` אצל המבקש; 404 חסום; 429 |
| `DELETE /v1/follows/:id` ← 204 | הפסקת מעקב וגם ביטול בקשה; אידמפוטנטי |
| `POST /v1/blocks/:id`, `DELETE /v1/blocks/:id`, `GET /v1/blocks` ← `{ blocked: PersonRow[] }` | חסימה (מוחק מעקב בשני הכיוונים ובקשות ממתינות, ומסתיר אותי מהחיפוש שלו), ביטול חסימה, רשימת החסומים ב-`/friends/settings` |
| `DELETE /v1/followers/:id` ← 204 | הסרת עוקב ודחיית בקשה ([friends.md](friends.md) §8). דחייה שקטה: המבקש לא מקבל הודעה |
| `POST /v1/reports { userId, reason: 'handle' \| 'name' \| 'other', note? }` | דיווח. טבלת `reports`; מגבלת קצב יומית לכל מדווח (429); הטיפול ידני אצל הבעלים |

```ts
// packages/sync-protocol/src/friends.ts
type FullSummary = FriendRow & {          // FriendRow: friends.md §8
  private: boolean;
  relation: 'none' | 'following' | 'requested' | 'follows_you' | 'self';
  locked: false;
  streakLongest: number;
  totalXp: number;                         // a small caption on the profile; nothing sorts by it
  activity30?: string[];                   // days with a session among the 30 that end on lastActiveDay; omitted by an older server
  recentDays?: { d: string; xp: number; n: number }[];   // ADR 0010: the 7 days that end on lastActiveDay, only days with a session
};
type LockedSummary = { id: string; displayName: string; handle: string | null; private: boolean; relation: ...; locked: true };  // no stats, no avatar
type UserSummary = FullSummary | LockedSummary;
```
- **גישה (IDOR):** סטטיסטיקה רק לעוקב פעיל (או לעצמי). `avatarUrl` רק כשהקשר פעיל. אחרי חסימה בכל כיוון: 404. אין email ואין `sub` בשום שדה.
- **Store** `useFriendsStore` ([friends.md](friends.md) §8): `loadSummary(userId, { force? })` (מטמון של עד 40 פרופילים, רענון כשישן מ-5 דקות), `followFlow`, `unfollow`, `block`, `unblock`, `removeFollower`, `report`.
- **מטמון מקומי:** חלק מ-blob ה-JSON של החברים (`summaries`, [friends.md](friends.md) §8); נמחק עם החשבון/ההתנתקות.
- **טהור (`features/friends/display.ts`):** `friendStreakNow`, `friendWeek`, `friendLevel`, `unitInfoOf`, `activityDays`, `recentDayBars`.
- **מצב רשת:** `useOnline()` ([account.md](account.md) §8).
- אין אירועי analytics, אין התראות על פעולות עקיבה.

## 9. Acceptance tests
> אין חבילת Maestro במאגר; הרשימה היא תרחישי בדיקה ידנית מול שרת מדומה (בדיקות היחידה: `features/friends/display.test.ts`, `store.test.ts`, `cache.test.ts`).
1. מטאב חברים `tapOn` על חבר מדומה ← `/friend/<id>`: שם, handle, `Stat`ים של רצף, שיא ו"מילים התחזקו השבוע", שבע נקודות עם אותיות ימים, "הרמה בערבית מדוברת" עם סרגל, "N שיעורים הושלמו" ו"פעילות לפי יום": שורת 7 הימים כשבע עמודות של XP ושיעורים (`DayBars`, עם "{XP} XP · {n} שיעורים" ו"שיעורים כולל תרגולים וחזרות") ו-30 ריבועים בשלוש שורות, בלי XP (ובלי ההערה על השבוע הנוכחי). מול שרת ישן בלי `recentDays`: שבעה ריבועים במקום העמודות.
2. ה-XP מופיע רק כשורת `heCaption` קטנה ("סה״כ XP: …") בתחתית כרטיס הסטטיסטיקה, ואין בשום מקום במסך מספר שלי להשוואה, דירוג, או "אתם מול".
3. נעול ורגיל: מתוצאת חיפוש `tapOn` על משתמש ציבורי שאני לא עוקב אחריו ← כותרת ו"עקבו כדי לראות את הרצף וההתקדמות." בלי סטטיסטיקה. `tapOn: עקבו` ← הכפתור הופך ל"עוקבים" והכרטיסים נטענים.
4. חשבון פרטי: "בקשת מעקב" ← "הבקשה נשלחה" והכרטיסים נשארים מוסתרים עם "חשבון פרטי"; `tapOn: הבקשה נשלחה` ← Toast "הבקשה בוטלה" והכפתור חוזר ל"בקשת מעקב".
5. הפסקת מעקב: `tapOn: עוקבים` ← Modal "להפסיק לעקוב אחרי…?" ← "הפסקת מעקב" ← מצב נעול, ובחזרה לטאב חברים השורה נעלמה.
6. חסימה: `tapOn: ⋯` ← "חסימה" ← Modal ← "חסימה" ← "חסמתם את המשתמש הזה" ו"ביטול חסימה"; בטאב חברים הוא לא מופיע; בפרופיל ← חשבון ← "חברים ופרטיות" ← "משתמשים חסומים" הוא ברשימה, וביטול החסימה מחזיר את המצב.
7. דיווח: `tapOn: ⋯` ← "דיווח" ← בחירת "שם המשתמש לא מתאים" ← "שליחת דיווח" ← Toast "תודה, הדיווח נשלח."
8. אופליין: אחרי צפייה מוצלחת במסך, מצב טיסה ופתיחה חוזרת ← מציג את המטמון עם "עודכן לפני …", וכפתור העקיבה `disabled` עם "פעולות עקיבה דורשות חיבור לאינטרנט." משתמש שלא נצפה מעולם ← "אין חיבור".
