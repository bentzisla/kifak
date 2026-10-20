# Screen Spec · Friends (חברים)

> **נבדק מול הקוד ב-2026-10-15** (`apps/mobile/src/features/friends/*`, `src/app/(tabs)/{_layout,friends}.tsx`, `packages/sync-protocol/src/friends.ts`, `backend/api/src/routes/{friends,nudges,users}.ts`). הממשק ברובו תואם; תוקנו: אייקון ההגדרות והנתיב `/friends/settings`, מבנה ה-wire האמיתי, מטמון הקבצים, והבדלי פרטים (שורת עוקבים רק כשיש עוקבים, אישור בקשה בלי Toast).

> **עיצוב R8 (1.9.47, [תוכנית העיצוב](../plans/2026-10-ui-redesign.md) §6):** רשימת העוקבים היא כרטיס אחד עם שורות וקווי שיער ביניהן, במקום כרטיס לכל אדם (`friends-list`; כפתור הדחיפה בתוך השורה, מתחתיה); מצבי ריק ושגיאה עם קשת אבן ובה האייקון במקום הכוכב; הגיליונות (`Overlay` תחתון) עם פינות `xl`, ידית ו-`surfaceRaised`; שלד הטעינה עם קו שיער.

> **היקף (ADR 0007 §6):** מעקב חד-כיווני בלבד. הרשימה ממוינת לפי **פעילות אחרונה, אף פעם לא לפי XP**, ונתוני ה-XP בכלל לא נשלחים בשורת הרשימה (הסוג `FriendRow` בנוי בלי שדה כזה, כך ששום UI לא יכול לדרג לפיו). אין צ'אט, ליגות, לוחות מובילים, תגובות וריאקציות, **התראות על חברים** (גם לא נקודת badge על הטאב; החריג היחיד הוא ה**עידודים** של [ADR 0010](../adr/0010-friend-day-chart-and-nudges.md) §2, שמוצגים רק על מסך הלמידה, ראו §10) והשוואה למספרים של המשתמש עצמו. המספרים שמובילים הם מספרי למידה ([ADR 0008](../adr/0008-retention-and-challenge.md) §7): מילים שהתחזקו, רצף ופעילות שבועית.
>
> **בלי backend מוגדר** הטאב מוסתר (`href: null`). הטאב דורש חשבון, ולכן מנותק רואה קריאה להתחברות ולא "שגיאה". הלמידה אינה תלויה במסך הזה.

**Tier:** T2 · **מקורות:** [ADR 0007](../adr/0007-accounts-backend-sync-friends.md) §6, §7 · [ADR 0008](../adr/0008-retention-and-challenge.md) §7 · [plan 2026-10](../plans/2026-10-next-level.md) §3.5, §5.5 · [03-design-system](../03-design-system.md) · [account.md](account.md) · [learn-path.md](learn-path.md)

**רכיבים:** `Screen`, `Card`, `Button`, `AppText`, `Icon`, `SwitchRow`, `SectionTitle`; `PersonAvatar` מ-`features/account`. ב-`features/friends/` (feature-local): `FriendListRow` (השורה), `WeekDots`, `RequestsCard`, `FollowersSheet`, `NudgeButton`/`NudgeSheet`/`NudgeCard`, ורכיבי עזר ב-`parts.tsx` — `IconButton`, `StatePanel` (מחליף `EmptyState`/`ErrorState`), `FriendsSkeleton`/`SkeletonBlock`, `Chip`, `Overlay`, `ConfirmBody`, `RetryButton` — ו-`toast.tsx` (`showToast` + `ToastHost`). אייקונים דרך `FriendsIcon` (Lucide: `friends`, `userPlus`, `cloudOff`, `settings`, `more`, `search`, `ban`…).

## 1. Purpose
לראות במבט אחד איך החברים שאני עוקב אחריהם מתקדמים השבוע (רצף, ימי פעילות, מילים שהתחזקו, מקום במסלול ורמה), ולנהל בקשות מעקב ועוקבים, בלי תחרות ובלי לחץ.

## 2. Entry / Exit
- **Route:** `/(tabs)/friends`, **הטאב הרביעי**. סדר הטאבים: למידה · תרגול · חברים · פרופיל (פרופיל נשאר אחרון כמו היום). בקוד: `Tabs.Screen name="friends"` עם `title: 'חברים'`, `tabBarIcon: icon('friends')`, `tabBarButtonTestID: 'tab-friends'`.
- **Deep link:** `arabicduolingo://friends` (הסכמה מ-`app.json`).
- **יציאה:**
  - שורת חבר ← `/friend/[userId]` ([friend-profile.md](friend-profile.md)).
  - `IconButton` "הוספת חבר" (`friends-add`) בכותרת, ו-CTA במצב ריק ← `/friends/add` ([add-friend.md](add-friend.md)).
  - `IconButton` "חברים ופרטיות" (`friends-settings`, אייקון גלגל שיניים, בכותרת לצד "הוספת חבר") ← `/friends/settings` ([add-friend.md §3.6](add-friend.md)).
  - "התחברות" (מנותק) ← `/account?from=friends` ([account.md](account.md)).
  - שורת העוקבים (רק כשיש לפחות עוקב אחד) ← `FollowersSheet` (`Overlay` תחתון, לא route).
  - עידוד (`NudgeButton`) ← `NudgeSheet` (§10).
  - אישור או דחייה של בקשה: במקום, בלי ניווט.

## 3. Layout
> האלמנט הראשון בכל שורה הוא בצד **start** (ימין).

### 3.1 מחובר, יש חברים
```
┌──────────────────────────────────────────┐
│ heH1  חברים            [⚙] [IconButton userPlus] │  ← TopBar, IconButton 48dp
│ heCaption textTertiary  עודכן לפני 2 דק'   │
│ [Icon friends] 3 עוקבים                ›  │  ← שורה 48dp → FollowersSheet (רק כש-n ≥ 1)
├──────────────────────────────────────────┤
│ ┌ Card soft · בקשות מעקב (2) ──────────┐ │  ← רק כשיש בקשות
│ │ [PersonAvatar sm] שרה                 │ │
│ │                   @sara_h            │ │
│ │ [Button primary sm אישור] [secondary sm דחייה] │
│ │ ──────────────────────────────────── │ │
│ │ (שורה שנייה …)                        │ │
│ └──────────────────────────────────────┘ │
│ ┌ FriendRow ───────────────────────────┐ │
│ │ [PersonAvatar md] דנה כהן  [flame] 12 │ │
│ │                   @dana_k            │ │
│ │ WeekDots ●●●○●○○  7 מילים התחזקו השבוע │ │
│ │ יחידה 7 · בשוק   [Chip A2]  פעילות אחרונה: היום │ │
│ └──────────────────────────────────────┘ │
│ [🖐 עידוד]  (ghost sm, רק לחבר הדדי שעוד לא למד היום) │
│ ┌ FriendRow … ┐   (8dp בין שורות)         │
└──────────────────────────────────────────┘
 TabBar (למידה · תרגול · חברים · פרופיל)
```
- `Screen scroll` עם `RefreshControl` של RN (pull-to-refresh).
- **`FriendListRow`:** `Card variant="flat"` לחיץ (`accessibilityRole="button"`), `minHeight` 112dp (לא `height`), בלי תמונה גדולה ובלי XP. מבנה: `PersonAvatar md` ב-start, ולידו עמודה של ארבע שורות מלמעלה למטה: שורת שם (`heBodyStrong`) עם הרצף ב-end (`Icon flame` 18dp `streak` + מספר `streakText`, `fontVariant: tabular-nums`), שורת handle (`heCaption`, `textTertiary`, `ltr`; מוצגת רק כשיש גם שם), שורת `WeekDots` עם "מילים שהתחזקו" (`heSmall`), שורה אחרונה (`heCaption`): "יחידה {n} · {title}", `Chip` עם הרמה (`ltr`, למשל `A2`) ו"פעילות אחרונה: …" (או "עוד אין פעילות"). בשורה האחרונה הפריטים עוטפים בגופן גדול. **כפתור "עידוד" הוא אלמנט אח מתחת לכרטיס** (לא בתוכו, כדי לא לקנן כפתורים).
- **`WeekDots`** (`features/friends/WeekDots.tsx`, משמש גם ב-[friend-profile.md](friend-profile.md)): שבעה עיגולים 14dp ברווח 6dp, ראשון = יום א׳ בצד start (שבוע אזרחי א׳–ש׳ כמו `weekdaySun0` ב-`ProgressHistory`). **פעיל** = עיגול מלא `primary`; **לא פעיל** (יום שעבר) = טבעת 2dp `outline` על מילוי `bgSunken`; **עתידי** = טבעת דקה (1dp) `border` בלי מילוי; **היום** = טבעת חיצונית נוספת 2dp `primary` סביב העיגול. ההבדל מועבר בצורה (מלא, טבעת עבה, טבעת דקה), לא בצבע בלבד. האופציה `labels` מציגה אות יום מתחת (`heCaption`) ומשמשת רק בפרופיל.
- **כללי תצוגה של שורה** (עזרים טהורים ב-`apps/mobile/src/features/friends/display.ts`, עם `today` מועבר; לא ב-`packages/core`):
  - `friendStreakNow(row, viewerToday)`: הרצף חי רק אם `lastActiveDay >= viewerToday - 1`; אחרת 0. (סבילות של יום אחד כי הימים הם לפי אזור הזמן של החבר.)
  - `friendWeek(row, viewerToday)`: הנקודות נגזרות מ-`weekDaysMask` (ביט i = היום ה-i של שבוע החבר, ראשון = 0); אם `weekStart` מוקדם משבוע המציג, כל הנקודות ריקות ו-`strengthenedWeek` נחשב 0 (החבר לא סונכרן מאז שבוע קודם).
  - `lastActiveKind(row, viewerToday)` ← `today | yesterday | days(n) | month | none`.
  - `sortFriends(rows)`: `lastActiveDay` יורד (היום הקלנדרי של החבר; אין `lastActiveAt` ב-wire של הרשימה), `null` בסוף, שוויון לפי `displayName` (`localeCompare('he')`). אותה פונקציה מסדרת את תשובת השרת ואת המטמון, כדי שהסדר לא ישתנה בין אופליין לאונליין.
  - רמה: `friendLevel(row.completedLessons, sections)` (אותו חישוב `levelEstimate` של `LevelCard`, על שיעורים מתוכננים לפי הקורס אצל המציג).
  - יחידה: `currentStepId` ← יחידה דרך `unitInfoOf` (מספור לפי אינדקס הקורס אצל המציג) וכותרת היחידה. ביחידה 0 (סקשן 0) מציגים כותרת בלבד בלי מספר. בלי `currentStepId`: "בתחילת הדרך".

### 3.2 מנותק
```
┌──────────────────────────────────────────┐
│ heH1  חברים                               │
│        [קשת 104 · Icon friends]          │
│ heH2   חברים לומדים יחד                   │
│ heBody התחברו כדי לעקוב אחרי חברים ולראות │
│        את הרצף וההתקדמות שלהם. אין צ'אט    │
│        ואין דירוגים.                      │
│ [ Button primary lg: התחברות ]            │
│ heCaption הלמידה עצמה לא דורשת חשבון.     │
└──────────────────────────────────────────┘
```
### 3.3 מחובר, אין עדיין חברים
`EmptyState` (קשת אבן `ArchFrame` 104 עם `Icon friends`, המקום של דמות עד R9; מ-1.9.47 במקום `Star8`): כותרת `friends.empty.title`, גוף `friends.empty.body`, `Button primary lg` "שיתוף קישור הזמנה" (פותח את גיליון השיתוף של המערכת מיד, לפי [add-friend.md](add-friend.md) §3.2) ו-`Button secondary lg` "חיפוש לפי שם משתמש" ← `/friends/add`. שורת העוקבים ובקשות המעקב מוצגות אם יש (גם כשאין חברים ברשימה).

### 3.4 `FollowersSheet`
`Modal` מסוג `bottomSheet`, כותרת "עוקבים", רשימת שורות (`PersonAvatar sm`, שם, handle, `IconButton more` ← "הסרת עוקב" / "חסימה"), מצב ריק "עוד אין עוקבים". הסרה: `Modal confirm` (§6). מקור: `GET /v1/followers`.

## 4. States
| מצב | התנהגות |
|---|---|
| **מנותק** (`account.status = 'guest'`) | 3.2. אין קריאת רשת. |
| **התחברות פגה** (`'expired'`) | כמו מנותק עם הטקסט `friends.expired` במקום הגוף. |
| **טעינה ראשונה** (אין מטמון) | `FriendsSkeleton` (שורות בגובה שורת חבר) עד שהבקשה חוזרת. עם מטמון: בלי skeleton, מציגים מיד ומרעננים ברקע. |
| **רשימה** | 3.1. הכותרת מציגה "עודכן {ago}" ([account.md](account.md) §6 `common.ago.*`) לפי `fetchedAt`, תמיד (לא רק באופליין). |
| **ריק** | 3.3. |
| **בקשות מעקב** | בראש הרשימה, רק כש-`requests.length > 0` (חשבון פרטי). אישור/דחייה: הכרזה לקורא מסך ("הבקשה אושרה"/"הבקשה נדחתה") ו-haptic קל; בכישלון `Toast error` `friends.action.error`. |
| **אופליין עם מטמון** | הרשימה מהמטמון, ובראשה `Card soft` + `Icon cloudOff`: `friends.offline.banner` ("אין חיבור. עודכן {ago}"). בלי שגיאה אדומה. אישור/דחייה/הסרה מושבתים עם `friends.offline.actions`. |
| **אופליין בלי מטמון** | `StatePanel` (אייקון ענן): `friends.offline.empty.*` + "נסו שוב". |
| **שגיאת שרת עם מטמון** | הרשימה מהמטמון + שורה שקטה `friends.refresh.failed` (`textSecondary`, בלי אדום). |
| **שגיאת שרת בלי מטמון** | `StatePanel` `friends.error.title` + "נסו שוב". |
| **401 / טוקן שנשלל** | `account.status ← 'expired'` והמסך עובר למצב "התחברות פגה" (`SignInPrompt` עם `friends.expired`), בלי Toast. |
| **חבר ששינה את החשבון לפרטי אחרי שעקבתי** | נשאר ברשימה (המעקב פעיל); אין שינוי. |
| **חבר שחסם אותי או מחק חשבון** | נעלם מהרשימה ברענון הבא (השרת לא מחזיר אותו). אין הודעה. |
| **חבר בלי פעילות** | נקודות ריקות, "עוד אין פעילות" ב-`textTertiary`, 0 מילים ב-`textTertiary`. **בלי** הודעות אשמה ובלי "מתי יחזור". |

## 5. Interactions & motion
- **לחיצה על שורה:** `haptic.light` ← `/friend/[userId]` (push, `base` 240, `enter`).
- **Pull-to-refresh:** `refresh({force: true})`, spinner קטן, `haptic.light` בהתחלה.
- **טריגרים לרענון אוטומטי:** כניסה לטאב (focus) או חזרת האפליקציה לחזית כש-`lastFetchedAt` ישן מ-5 דקות (`STALE_MS`); אחרי כל פעולת עקיבה ([friend-profile.md](friend-profile.md)); אחרי אישור/דחייה. מקסימום בקשה אחת לכל טריגר (תקציב ה-Worker: כ-2 רענוני חברים למשתמש פעיל ביום). אחרי כישלון: backoff מעריכי (60 שניות, מוכפל עד תקרה של 15 דקות; `BACKOFF_BASE_MS`/`BACKOFF_MAX_MS`). חזרת הרשת מפעילה רענון כפוי אחד.
- **סדר השורות** מתעדכן בלי אנימציית ערבוב (יציבות קריאה): החלפה מיידית של הרשימה.
- **אישור בקשה:** `haptic.light`, השורה נעלמת, ומונה העוקבים עולה. **דחייה:** כמו אישור, בלי הודעה לצד השני (ראו [friend-profile.md](friend-profile.md) §8).
- **`FollowersSheet`:** נפתח כ-`Overlay` תחתון וטוען את הרשימה בפתיחה; כפתור "עוד פעולות" בשורה פותח במקום "הסרה מהעוקבים" / "חסימה", ואישור כרטיס `soft` בתוך השורה (בלי Modal נוסף) ← `Toast success` `friends.followers.removed` / "נחסם".
- **Reduce motion:** fade מוחלף בהחלפה מיידית; ה-spinner של ה-pull נשאר.

## 6. Copy (i18n)
הפנייה למשתמש: רבים וניטרלית. **הטקסטים על החברים ניטרליים לגמרי**: למערכת אין את מגדר החבר, ולכן אין צורות מגדריות כמו "למד", "פעילה" או "הוא". אין ערבית בטקסטי המסך. `\|` בטבלה הוא בריחה של Markdown בלבד.

| key | טקסט |
|---|---|
| `friends.title` | חברים |
| `friends.add.a11y` | הוספת חבר |
| `friends.updated` | עודכן {ago} |
| `friends.offline.banner` | אין חיבור. עודכן {ago} |
| `friends.offline.actions` | פעולות עקיבה דורשות חיבור לאינטרנט. |
| `friends.offline.empty.title` | אין חיבור |
| `friends.offline.empty.body` | כשהחיבור יחזור נציג את החברים שלכם. |
| `friends.refresh.failed` | לא הצלחנו לרענן עכשיו. מציגים את המידע האחרון. |
| `friends.error.title` | לא הצלחנו לטעון את החברים |
| `friends.error.retry` | נסו שוב |
| `friends.action.error` | הפעולה לא הצליחה. נסו שוב. |
| `friends.expired` | ההתחברות פגה. התחברו שוב כדי לראות חברים. |
| `friends.signedOut.title` | חברים לומדים יחד |
| `friends.signedOut.body` | התחברו כדי לעקוב אחרי חברים ולראות את הרצף וההתקדמות שלהם. אין צ'אט ואין דירוגים. |
| `friends.signedOut.cta` | התחברות |
| `friends.signedOut.note` | הלמידה עצמה לא דורשת חשבון. |
| `friends.empty.title` | עוד אין חברים כאן |
| `friends.empty.body` | הזמינו חבר, או חפשו אותו לפי שם משתמש. כל אחד לומד בקצב שלו. |
| `friends.empty.invite` | שיתוף קישור הזמנה |
| `friends.empty.add` | חיפוש לפי שם משתמש |
| `friends.followers.zero` | עוד אין עוקבים |
| `friends.followers.one` | עוקב אחד |
| `friends.followers.other` | {n} עוקבים |
| `friends.followers.title` | עוקבים |
| `friends.followers.empty` | עוד אין עוקבים. |
| `friends.followers.remove` | הסרה מהעוקבים |
| `friends.followers.remove.title` | להסיר את {name} מהעוקבים? |
| `friends.followers.remove.body` | הפעילות שלכם לא תוצג יותר ל-{name}. אפשר לבקש לעקוב שוב. |
| `friends.followers.remove.confirm` | הסרה |
| `friends.followers.removed` | הוסר מהעוקבים |
| `friends.requests.title` | בקשות מעקב ({n}) |
| `friends.requests.row` | בקשת מעקב מ-{name} |
| `friends.requests.approve` | אישור |
| `friends.requests.decline` | דחייה |
| `friends.row.streak.a11y` | רצף של {n} ימים |
| `friends.row.week.a11y` | השבוע: {n} ימי פעילות מתוך 7 |
| `friends.row.strengthened.zero` | עוד לא התחזקו מילים השבוע |
| `friends.row.strengthened.one` | מילה אחת התחזקה השבוע |
| `friends.row.strengthened.other` | {n} מילים התחזקו השבוע |
| `friends.row.unit` | יחידה {n} · {title} |
| `friends.row.unit.s0` | {title} |
| `friends.row.unit.none` | בתחילת הדרך |
| `friends.row.level.a11y` | רמה {level} |
| `friends.row.last.today` | פעילות אחרונה: היום |
| `friends.row.last.yesterday` | פעילות אחרונה: אתמול |
| `friends.row.last.days` | פעילות אחרונה: לפני {n} ימים |
| `friends.row.last.month` | פעילות אחרונה: לפני יותר מחודש |
| `friends.row.last.none` | עוד אין פעילות |

## 7. Accessibility
- **סדר פוקוס:** כותרת ← "הוספת חבר" ← שורת העוקבים ← בקשות מעקב (כותרת, ואז כל בקשה: שם ← אישור ← דחייה) ← שורות החברים בסדר המוצג ← TabBar. כותרת כל אזור היא `header`.
- **`FriendRow`** הוא אלמנט אחד עם תווית מאוחדת, בלי 7 נקודות נפרדות: "דנה כהן, שם משתמש dana_k. רצף של 12 ימים. השבוע: 4 ימי פעילות מתוך 7. 7 מילים התחזקו השבוע. יחידה 7, בשוק. רמה A2. פעילות אחרונה: היום. לחצו לפתיחת הפרופיל". ה-handle בלי `@` ובלי תווי bidi.
- `WeekDots`: `accessibilityRole="image"` עם התווית של השבוע (למשל "השבוע: 4 ימי פעילות מתוך 7"); המצב מועבר בצורה (מלא/טבעת) ולא בצבע בלבד.
- `PersonAvatar` דקורטיבי. `Chip` רמה: מוקרא כחלק מהתווית של השורה, לא כפקד נפרד.
- בקשות מעקב: `accessibilityLabel` "בקשת מעקב מ-שרה. אישור" / "…דחייה" לכל כפתור; אחרי הפעולה `announceForAccessibility` ("הבקשה אושרה" / "הבקשה נדחתה") והפוקוס עובר לשורה הבאה.
- באנר אופליין: `accessibilityLiveRegion="polite"`.
- 48dp: שורת העוקבים, `IconButton`, כפתורי `sm` (48dp). ב-200% ה-`FriendRow` גדל (`minHeight`), הרמה וה"פעילות האחרונה" עוברות לשורות נפרדות, שום טקסט לא נחתך.
- ניגודיות: `streakText` על `surface` 4.99; `textTertiary` על `surface` ≥ 4.5 (03 §2.4); `Chip info`: `onPrimarySoft` על `primarySoft` 6.81.

## 8. Data
**Endpoints (קיימים ב-`backend/api/src/routes/friends.ts`, `users.ts`, `nudges.ts`, `invites.ts`):**

| Endpoint | שימוש |
|---|---|
| `GET /v1/following` ← `FollowingResponse` | הרשימה, הבקשות ומונה העוקבים בקריאה אחת. חבר פעיל בלבד, בלי חסומים. עד 200 (אין pagination ב-v1) |
| `GET /v1/followers` ← `{ followers: PersonRow[], nextCursor? }` | `FollowersSheet`; עמוד של עד 200, `?cursor=` לעמוד הבא (האפליקציה מציגה את הראשון) |
| `POST /v1/followers/:id/approve` ← 204 | אישור בקשה |
| `DELETE /v1/followers/:id` ← 204 | דחיית בקשה או הסרת עוקב, שניהם אידמפוטנטיים |
| `POST /v1/blocks/:id`, `DELETE /v1/blocks/:id`, `GET /v1/blocks` | חסימה (גם מתוך `FollowersSheet`), ביטול חסימה ורשימת החסומים ([friend-profile.md](friend-profile.md) §8, [add-friend.md §3.6](add-friend.md)) |
| `POST /v1/nudges`, `GET /v1/nudges`, `POST /v1/nudges/seen` | עידודים (§10) |

```ts
// packages/sync-protocol/src/friends.ts. Note: no XP field anywhere in the list payload.
type FriendRow = {
  id: string;                     // opaque id, never the email or the Google sub
  displayName: string;
  handle: string | null;
  avatarUrl: string | null;       // only for active relations
  streakCurrent: number;
  lastActiveDay: string | null;   // the friend's local day, YYYY-MM-DD; the sort key
  weekDaysMask: number;           // 0..127, bit i = day i of the friend's week (Sunday = 0)
  weekStart: string;              // the friend's local Sunday
  strengthenedWeek: number;       // ADR 0008 §7: words whose retrievability rose this week
  currentStepId: string | null;   // e.g. "lesson:u07.l3"
  completedLessons: number;       // the client derives the level label from it
  mutual?: boolean;               // ADR 0010: they follow back; optional for older servers
};
type PersonRow = { id: string; displayName: string; handle: string | null; avatarUrl: string | null };
type RequestRow = PersonRow & { /* requestedAt not on the wire */ };
type FollowingResponse = { following: FriendRow[]; requests: RequestRow[]; followersCount: number };
```
- **IDOR:** השרת מחזיר שורה רק אם קיים `follows(follower=me, followee=x, status='active')` ואין חסימה בשום כיוון. בקשות מעקב מוחזרות רק לבעל החשבון ה"נעקב".
- **Store** `useFriendsStore` (`features/friends/store.ts`): `{ status: 'idle'|'loading'|'ready'|'error', following, requests, followersCount, lastFetchedAt, offline, refreshFailed, followers, blocked, me, invite, summaries, nudgedToday, … }`; actions: `enter(userId)`, `refresh({force?})`, `approve`, `decline`, `removeFollower`, `loadFollowers`, `block`/`unblock`, `followFlow`, `search`, `createInvite`/`rotateInvite`, `saveHandle`…
- **מטמון מקומי:** blob JSON אחד לכל חשבון (`friends-cache-<userId>.json` בתיקיית המסמכים ב-native; `localStorage` המפתח `friends.cache.<userId>` ב-web, לא תחת `arabic.`), עם גרסה; שורות שלא עוברות את סכימת ה-wire נזרקות. מחזיק את הרשימה, הבקשות, מספר העוקבים, עד 40 פרופילים אחרונים, הקישור ומונה העידודים; נמחק בהתנתקות ובמחיקת חשבון (`cache.ts`).
- **טהור (עם בדיקות, ב-`display.ts`):** `friendStreakNow`, `friendWeek`, `lastActiveKind`, `sortFriends`, `friendLevel`.
- **מצב רשת:** `useOnline()` ([account.md](account.md) §8).
- **אין** אירועי analytics (ADR 0001 §7), **אין** התראות push או badges על חברים.

## 9. Acceptance tests
> אין חבילת Maestro במאגר; הרשימה היא תרחישי בדיקה ידנית מול שרת מדומה (בדיקות היחידה: `features/friends/*.test.ts` — display, store, cache, session, nudgeRules, copy).
1. מנותק: `tapOn: חברים` ← "חברים לומדים יחד" ו"אין צ'אט ואין דירוגים". `tapOn: התחברות` ← `/account` עם "שמרו את ההתקדמות".
2. מחובר ובלי חברים: מוצגים "עוד אין חברים כאן", "שיתוף קישור הזמנה" ו"חיפוש לפי שם משתמש". `tapOn: חיפוש לפי שם משתמש` ← `/friends/add`.
3. שלושה חברים מדומים עם פעילות אחרונה שונה: הסדר הוא מהאחרון לראשון. חבר עם `totalXp` גבוה אך פעילות ישנה מופיע **אחרון**, ובשום שורה אין מספר XP.
4. שורה אחת: רצף, שבע נקודות (מספר המלאות כמו בביטים של `weekDaysMask`), "7 מילים התחזקו השבוע", "יחידה 7 · …", צ'יפ רמה ו"פעילות אחרונה: אתמול". `tapOn` על השורה ← `/friend/<id>`.
5. חשבון פרטי עם 2 בקשות: מוצג "בקשות מעקב (2)". `tapOn: אישור` ← השורה נעלמת ומונה העוקבים עולה ב-1. `tapOn: דחייה` ← נעלמת, והמונה לא משתנה.
6. טעינה מוצלחת ואז מצב טיסה: הרשימה נשארת, מופיע "אין חיבור. עודכן לפני …", אישור/דחייה מושבתים, ולא מוצגת שום הודעת שגיאה אדומה.
7. מחובר: pull-to-refresh ← "עודכן עכשיו". אחרי 6 דקות ללא פעולה ובחזרה לטאב ← רענון אוטומטי.
8. שורת העוקבים (כשיש עוקבים) ← גיליון "עוקבים"; "עוד פעולות" ← "הסרה מהעוקבים" ← כרטיס אישור בתוך השורה ← "הסרה" ← העוקב נעלם והמונה יורד.


## 10. עידודים (nudges, [ADR 0010](../adr/0010-friend-day-chart-and-nudges.md) §2)

עידוד הוא הודעה קצרה, אחת מ-6 קבועות, בין שני אנשים ש**עוקבים זה אחר זה** (עקיבה פעילה בשני הכיוונים, בלי חסימה): "יאללה, הגיע הזמן ללמוד". אין שרשור, אין תשובה, אין ריאקציה ואין היסטוריה אצל המקבל מעבר ל"נראה". אין badge על הטאב, אין פיד, ואין push (ADR נפרד יוכל להוסיף).

### 10.1 חוקים
- הכפתור מופיע רק כש-`row.mutual === true` וכש**החבר עוד לא למד היום** (`lastActiveDay === null || lastActiveDay < היום של השולח`). חבר שאינו הדדי: אין כפתור ואין רמז.
- לכל היותר עידוד אחד לכל זוג ביום (לפי היום המקומי של השולח), ולכל היותר 20 ביום לכל החברים יחד. השרת אוכף; האפליקציה רק משקפת.
- הטקסט נשלח כמזהה (`wake_up`, `alone`, `five_min`, `streak`, `coffee`, `missing`) ומוצג במכשיר של המקבל לפי **מגדר הפנייה של המקבל** (`heG`). ברשימת הבחירה של השולח הניסוח לפי המגדר של השולח עצמו (אין לו דרך לדעת את של המקבל).
- הנוסח על האדם האחר נשאר ניטרלי/רבים (האפליקציה לא יודעת את מגדרו).

### 10.2 כפתור "עידוד" (בשורת חבר ובפרופיל)
| מצב | מה רואים | `testID` |
|---|---|---|
| הדדי, עוד לא למד היום, לא נשלח היום | `Button ghost sm` "עידוד" עם אייקון יד | `nudge-{id}` |
| נשלח היום (נשמר גם אחרי הפעלה מחדש: `nudgedToday` במטמון החברים) | כפתור מושבת "נשלח היום ✓" | `nudge-{id}` |
| הדדי, למד היום | ברשימה: כלום. בפרופיל: "למדו היום ✓" | `friend-studied-today` |
| לא הדדי | כלום | |

הלחיצה פותחת את `NudgeSheet` (גיליון תחתון): "לשלוח עידוד ל{שם}", ששת המשפטים כבחירה יחידה (הראשון מסומן מראש, `nudge-option-{id}`) וכפתור "שלח" (`nudge-send`). הגיליון עצמו **אין בו שום מחווה נסתרת**. לאחר 201: הגיליון נסגר, toast "העידוד נשלח ל{שם}" ורטט קל. שגיאות: `already_active` ← "{שם} כבר למדו היום" ורענון הרשימה; `already_nudged` ← "כבר שלחת היום"; `nudge_limit` ← "מספיק עידודים להיום"; אופליין/אחר ← ה-toast הרגיל של הפיצ'ר.

### 10.3 קבלה: כרטיס על מסך הלמידה
`NudgeCard` (`testID="nudge-card"`) מעל כפתור "המשך": אווטאר השולח, "{שם}: {הודעה}" (או "{שם} ועוד {k} מחכים לך" עם ההודעה האחרונה כשיש כמה שולחים), כפתור ראשי "יאללה, לומדים" (`nudge-go`, אותה פעולה כמו "המשך") ו-× (`nudge-dismiss`, `accessibilityLabel="סגירה"`). שניהם מסמנים "נראה". סיום כל שיעור או חזרה מסמן "נראה" גם כן. הכרטיס מופיע רק למחובר שהעידודים מופעלים אצלו; מנותק לא מבצע שום בקשה.

האיסוף: `GET /v1/nudges` בעת הפעלת האפליקציה ובכל חזרה לקדמת הבמה (לכל היותר פעם ב-10 דקות), ובתום סנכרון (לכל היותר פעם בדקה). הרשימה בזיכרון בלבד.

### 10.4 הגדרות (חברים ופרטיות)
- מתג "לקבל עידודים מחברים" (`settings-nudges`, ברירת מחדל: פעיל). כבוי: הכרטיס לא מופיע ושום בקשה לא נשלחת. מצב מקומי למכשיר בלבד (kv), לא מסונכרן.
- קיימת פתיחה נסתרת של טקסט חופשי (`custom`, עד 80 תווים, שורה אחת), שנפתחת במכשיר ומציגה מתג "הודעה משלך בעידוד" וחלון הקלדה בגיליון. הפרטים בתוכנית ([plan 2026-10-ux-streaks-friends-nudges](../plans/2026-10-ux-streaks-friends-nudges.md)); שום דבר בממשק לא מזכיר אותה.

### 10.5 מפתחות הטקסט
`friends.nudge.button` "עידוד" · `friends.nudge.sentToday` "נשלח היום ✓" · `friends.nudge.studiedToday` "למדו היום ✓" · `friends.nudge.sheet.title` · `friends.nudge.send` "שלח" · `friends.nudge.sent` · `friends.nudge.alreadyActive` · `friends.nudge.alreadyNudged` · `friends.nudge.limit` · `friends.nudge.card.text` · `friends.nudge.card.many` · `friends.nudge.go` "יאללה, לומדים" · `friends.nudge.setting` "לקבל עידודים מחברים". המימוש: `apps/mobile/src/features/friends/nudgeCopy.ts`.
