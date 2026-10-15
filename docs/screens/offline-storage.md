# Screen Spec · Storage & Offline (אחסון ואופליין)

> **היקף (ADR 0007 §4):** התוכן מגיע מה-backend כ"חבילות יחידה" (JSON + צרור שמע, מוגשים כקבצים סטטיים ללא הגבלה), אבל **סקשן 1 (U01 עד U08) והמילון מצורפים לאפליקציה** ותמיד עובדים. האפליקציה שומרת במכשיר: כל יחידה שהתחילו בה (חזרות צריכות את התרגילים שלה), את היחידה הנוכחית ואת **שתי הבאות**. כל חבילה נבדקת ב-hash ומוחלפת אטומית, ובכל כשל חוזרים לתוכן המצורף. המסך הזה לא דורש חשבון: גם אורחים מורידים חבילות.
>
> **בלי backend מוגדר** (`extra.apiBaseUrl` חסר) כל התוכן מצורף: השורה "אחסון ואופליין" והמסך מוסתרים, ושום אינדיקטור הורדה לא מוצג ב-Learn.

**Tier:** T2 · **מקורות:** [ADR 0007](../adr/0007-accounts-backend-sync-friends.md) §4, §5 · [plan 2026-10](../plans/2026-10-next-level.md) §3.4 · [03-design-system](../03-design-system.md) · [profile.md](profile.md) · [learn-path.md](learn-path.md)

**רכיבים:** קיימים: `Screen`, `Card`, `Button`, `AppText`, `Icon`, `ProgressBar`, `SwitchRow`, `SegmentedRow`, `SectionTitle`, `Divider`. מ-03 §11.1 שעדיין לא בקוד: `Skeleton`, `ErrorState`, `Chip`, `Toast`, `Modal`, `IconButton`. **חדשים כאן:** `UnitPackRow`, `StorageSummary` (`features/storage/`) ו-`UnitPackBadge` (`features/learn/`). **אייקונים חדשים ל-`ICONS` ב-`src/ui/Icon.tsx` (Lucide):** `download: Download`, `cloudOff: CloudOff`, `trash: Trash`. (`clock`, `checkCircle`, `check`, `info`, `chevron`, `close` קיימים.)

## 1. Purpose
להסביר למשתמש מה נשמר אצלו במכשיר כדי שיוכל ללמוד בלי חיבור, ולתת שליטה מינימלית: הורדה בנתונים סלולריים, מגבלת מקום, הורדה ומחיקה של יחידות. בנוסף, להגדיר את אינדיקטור ההורדה בכרטיס היחידה ב-Learn.

## 2. Entry / Exit
- **Route:** `/settings/storage` (`app/settings/storage.tsx`, Stack מעל הטאבים; שורת "חזרה" כמו ב-`WordsScreen`).
- **כניסה:** שורה "אחסון ואופליין" ב-Card ההגדרות של `ProfileScreen` (הגדרות הפרופיל חיות היום inline בפרופיל ואין route `/settings`; השורה היא `Pressable` 56dp עם chevron וסיכום "{n} יחידות במכשיר · {size}"). אין deep link.
- **יציאה:** "חזרה" ← פרופיל. הורדה, ביטול ומחיקה מתבצעות במקום, בלי ניווט.
- **Learn:** האינדיקטור בכרטיס היחידה (§3.3) מפעיל הורדה ישירות ואינו מנווט לכאן.

## 3. Layout
> האלמנט הראשון בכל שורה הוא בצד **start** (ימין).

### 3.1 `/settings/storage`
```
┌──────────────────────────────────────────┐
│ ‹ חזרה                                    │
│ heH1  אחסון ואופליין                      │
│ ┌ StorageSummary · Card raised ────────┐ │
│ │ heBodyStrong בשימוש: 48 MB מתוך 500 MB │ │
│ │ ProgressBar thin                      │ │
│ │ heSmall 12 יחידות במכשיר · 8 מובנות   │ │
│ │ (רק אם חורג) Icon info + heSmall      │ │
│ │   היחידות שהתחלתם תופסות יותר…        │ │
│ └──────────────────────────────────────┘ │
│ ┌ Card soft · נשמר אוטומטית ───────────┐ │
│ │ [Icon check] יחידות שהתחלתם           │ │
│ │ [Icon check] היחידה הנוכחית           │ │
│ │ [Icon check] השתיים הבאות             │ │
│ │ heSmall  יורדות לבד כשיש Wi-Fi.       │ │
│ └──────────────────────────────────────┘ │
│ ┌ Card flat · הגדרות ──────────────────┐ │
│ │ SwitchRow הורדה בנתונים סלולריים      │ │
│ │ Divider                               │ │
│ │ SegmentedRow מגבלת אחסון              │ │
│ │  [250 MB][500 MB][1 GB][ללא הגבלה]    │ │
│ │ heSmall note                          │ │
│ └──────────────────────────────────────┘ │
│ heH3  היחידות                             │
│ SectionTitle  סקשן 1 · השיחה הראשונה      │
│ ┌ UnitPackRow ─────────────────────────┐ │
│ │ heCaption יחידה 1                     │ │
│ │ heBodyStrong שלום! מה נשמע?           │ │
│ │ [Icon check] מובנית באפליקציה         │ │
│ └──────────────────────────────────────┘ │
│ SectionTitle  סקשן 2 · …                  │
│ ┌ UnitPackRow ─────────────────────────┐ │
│ │ heCaption יחידה 9      [Chip: הנוכחית]│ │
│ │ heBodyStrong בשוק            [IconButton trash] │
│ │ [Icon checkCircle] במכשיר · 3.2 MB    │ │
│ └──────────────────────────────────────┘ │
│ [ Button secondary: מחיקת כל מה שהורד ]   │
└──────────────────────────────────────────┘
```
- `Screen scroll`, בלי virtualization (עד כמה עשרות כרטיסים, כמו Learn). היחידות בסדר הקורס, מקובצות לפי סקשן. מוצגות רק יחידות שיש להן חבילה ב-`manifest` (יחידות "בקרוב" לא מופיעות).
- **גדלים:** `formatBytes` ב-`apps/mobile/src/features/storage/labels.ts` (טהור): מתחת ל-1 MB בקילובייט שלם ("850 KB"), עד 10 MB ספרה אחת אחרי הנקודה ("3.2 MB"), מעל זה מספר שלם, מ-1024 MB ב-GB ("1.2 GB"). תמיד עטוף ב-`bidi.ltr`.
- **שורה "מובנית":** בלי גודל וללא פעולה (לא ניתנת למחיקה); אם קיימת לה גרסה חדשה שירדה, הגודל שלה נכלל בסיכום, והמחיקה הכללית מסירה אותה וחוזרת לגרסה המצורפת.
- **`StorageSummary`:** `ProgressBar thin` מוצג רק כשיש מגבלה (`ratio = usage / cap`); בלי מגבלה רק הטקסט. מונה "מובנות" הוא מספר יחידות הבסיס.

### 3.2 סטטוסים של `UnitPackRow`
| סטטוס | אייקון | טקסט | פעולה |
|---|---|---|---|
| `bundled` | `check` (`textTertiary`) | מובנית באפליקציה | אין |
| `downloaded` | `checkCircle` (`success`) | במכשיר · {size} | `IconButton` `trash` "מחיקה" (48dp, ללא אישור; `Toast` `storage.deleted`) |
| `downloading` | `download` (`primary`) | מורידים… {pct}% ובשורה מתחת `ProgressBar thin` | `Button ghost sm` "ביטול" |
| `queued` | `clock` (`textSecondary`) | ממתינה להורדה, ועוד משפט הסיבה (למטה) | `Button ghost sm` "ביטול" |
| `notDownloaded` | `cloudOff` (`textTertiary`) | לא במכשיר · {size} | `Button secondary sm` "הורדה" |
- **סיבות ל-`queued`** (שורה `heSmall` `textSecondary`): `storage.queued.wifi` (מחכה ל-Wi-Fi), `storage.queued.network` (מחכה לחיבור), `storage.queued.cap` (אין מקום לפי המגבלה), `storage.queued.turn` (מחכה לתור: יורדת חבילה אחת בכל רגע).
- **כשל** נשאר בסטטוס `notDownloaded` עם שורת שגיאה מתחת (`error` + `Icon info`, לא צבע בלבד) והכפתור "נסו שוב" במקום "הורדה".
- **תגית סיבה** (`Chip info`, לפי `unitsToKeep`), רק ליחידות בקבוצת השמירה: `storage.reason.completed` "התחלתם אותה", `storage.reason.current` "היחידה הנוכחית", `storage.reason.next` "מהשתיים הבאות".
- שורה אחרונה: `Button secondary` "מחיקת כל מה שהורד" (`disabled` כשאין מה למחוק, עם `storage.deleteAll.none`).

### 3.3 אינדיקטור ההורדה בכרטיס היחידה ב-Learn
העיקרון: **מסמנים רק את מה שאינו זמין בפשטות.** יחידה שעובדת אופליין (מצורפת או שירדה) נראית כמו היום. `UnitPackBadge` נכנס לכותרת של `UnitCard` ב-`LearnScreen.tsx`.

| סטטוס | אינדיקטור בכרטיס | התנהגות |
|---|---|---|
| `bundled` | אין | רגיל |
| `downloaded` | אין (התווית הנגישה מוסיפה "זמינה בלי חיבור") | רגיל |
| `downloading` | מתחת לכותרת: `Icon download` + "מורידים… {pct}%" + `ProgressBar thin` (רוחב 96dp) | הכרטיס לא ניתן להרחבה עד שהחבילה מוכנה |
| `queued` | `Icon clock` + "ממתינה להורדה" (עם הסיבה הקצרה: "ל-Wi-Fi", "לחיבור", "אין מקום") | לא ניתן להרחבה |
| `notDownloaded` | pill "לא זמינה בלי חיבור" עם `Icon cloudOff`, ומתחתיו `Button ghost sm` "הורדה" (מוצג רק ליחידה בקבוצת השמירה או ליחידה שהמשתמש הגיע אליה) | אונליין: מתחילה הורדה. אופליין: הכפתור `disabled`, ולחיצה על הכרטיס מציגה `Toast` `learn.unit.pack.missing.toast` |
```
┌ UnitCard · downloading ───────────────────┐
│ heCaption  יחידה 12                        │
│ heH3  בדרך                                 │
│ [Icon download] מורידים… 42%               │
│ ProgressBar thin ▓▓▓▓▓░░░░░                │
└───────────────────────────────────────────┘
┌ UnitCard · notDownloaded, offline ────────┐
│ heCaption  יחידה 12     [pill + Icon cloudOff: לא זמינה בלי חיבור] │
│ heH3  בדרך                                 │
│ [Button ghost sm · disabled: הורדה]        │
└───────────────────────────────────────────┘
```
- **שינויים נדרשים ב-`LearnScreen`:** (1) `UnitState` מקבל ערך חדש `'missing'` (חבילה לא במכשיר). היום `statusOf` מחזיר `'soon'` כשאין `items`, וזה יציג יחידה שקיימת בשרת כ"בקרוב"; `'soon'` נשאר רק ליחידה ללא תוכן שפורסם. (2) ה-`Node` של `'missing'` הוא `surface` עם מסגרת `border` ו-`Icon cloudOff` 12dp. (3) **תנאי מקדים ל-C-03:** אינדקס הקורס המצורף חייב לכלול את מזהי השיעורים של כל יחידה (`lesson:u12.l1` וכו') בלי החבילה, כדי שמסלול הצעדים, `nextIndex` ו"סיימת את כל השיעורים" לא יתעוותו כשיחידה חסרה (אחרת הודעת הסיום תופיע בטעות אופליין).
- **`ContinuePath`:** אם הצעד הבא נמצא ביחידה `missing` והמכשיר אופליין: "המשך" פותח חזרה כש-`dueCount > 0`, אחרת `Toast` `learn.unit.pack.missing.toast`; שורת המשנה אומרת `learn.continue.needsDownload`. אסור לחסום חזרות.

## 4. States
| מצב | התנהגות |
|---|---|
| **טעינה** | קריאת `unit_packs` מקומית, מהירה; `Skeleton` של שלושה כרטיסים רק אם עולה על 300ms. |
| **רגיל** | §3.1. |
| **רק תוכן מצורף** (התקנה חדשה) | שורות U01 עד U08 "מובנית באפליקציה", "בשימוש: 0 MB", "מחיקת כל מה שהורד" `disabled` עם "אין מה למחוק". |
| **מוריד / בתור** | §3.2; התקדמות מתעדכנת עד פעם בשנייה (לא בכל chunk). |
| **אופליין** | הרשימה והמחיקה עובדות. "הורדה" `disabled` עם `storage.offline.note` בראש הרשימה. הורדות בתור נשארות בתור ("מחכה לחיבור") וממשיכות כשהרשת חוזרת. |
| **סלולרי, המתג כבוי** | הורדות אוטומטיות מחכות ל-Wi-Fi (`storage.queued.wifi`). לחיצה ידנית על "הורדה" ← `Modal confirm` `storage.cellular.confirm.*` עם הגודל; "הורדה עכשיו" מאפשרת את ההורדה הזאת בלבד, "להמתין ל-Wi-Fi" משאירה בתור. |
| **המגבלה חורגת** | הורדות הבאות והידניות מחכות (`storage.queued.cap`). יחידות שהתחילו ויחידה נוכחית **לא נמחקות לעולם אוטומטית**; אם הן לבדן עוברות את המגבלה: `storage.cap.exceeded` בכרטיס הסיכום. |
| **כשל הורדה** (רשת, 5xx) | הורדה נוספת נבדקת מחדש ב-backoff מעריכי (דקה עד 6 שעות) ובכל כניסה לאפליקציה; במסך: שורת `storage.error.failed` ו"נסו שוב". תוכן מצורף או גרסה קודמת נשארים בשימוש; שום שיעור לא נחסם. |
| **כשל אימות** (hash או `schemaVersion` לא תואמים) | החבילה שירדה נמחקת ולא בשימוש; `storage.error.verify` ו"נסו שוב". הגרסה הקודמת או המצורפת פעילה. |
| **אין מקום פנוי במכשיר** | `storage.error.noSpace`; ההורדה נעצרת, קבצים חלקיים נמחקים. |
| **ביטול** | מוחק את הקובץ החלקי; הסטטוס חוזר ל-`notDownloaded`. |
| **web** | `Card soft` עם `storage.web.body` בלבד: אין הורדה ידנית, מגבלה או מתג סלולרי (התוכן נטען מהאתר ונשמר במטמון הדפדפן; service worker מלא הוא WP מאוחר, W-03). |
| **backend לא מוגדר** | השורה והמסך לא קיימים. |

## 5. Interactions & motion
- **מדיניות ההורדה האוטומטית (`prefetch`):**
  - מתי: בפתיחת האפליקציה, אחרי כל שיעור או יחידה שהושלמו, וכשהרשת חוזרת.
  - מה: `unitsToKeep` (טהור, ב-`packages/core`): יחידות עם צעד שהושלם, היחידה הנוכחית, ושתי היחידות הבאות. סדר ההורדה: נוכחית, הבאה, הבאה אחריה, ואז יחידות שהושלמו שחסרות.
  - איפה: ברירת מחדל Wi-Fi בלבד (`contentCellular = false`).
  - המגבלה חלה על הורדות של "הבאות" ושל הורדות ידניות; יחידות שהושלמו והנוכחית תמיד נשמרות.
  - **מחיקה ידנית** מסמנת `user_removed` והורדה אוטומטית של היחידה הזאת נעצרת. היחידה הנוכחית תמיד נטענת כשצריך לשחק בה (אונליין). הורדה ידנית או הגעה אליה מנקות את הסימון.
  - אחרי החלפה אטומית של גרסה נמחקות הגרסאות הישנות, ובכל הפעלה נמחקים קבצים חלקיים יתומים.
- **הורדה ידנית:** `haptic.light`, הסטטוס עובר ל-`queued` ואז ל-`downloading` ב-crossfade 150ms. חבילה אחת בכל רגע (תור), יחידה ואז צרור השמע שלה, וההתקדמות משותפת. סיום: `haptic.success` ו-`Toast` `storage.downloaded` רק להורדה ידנית.
- **מחיקת יחידה:** `haptic.light`, מיידית, `Toast`. **מחיקת הכול:** `Modal confirm` עם כמות וגודל; אחריו `Toast` `storage.deleted`.
- **מתג סלולרי:** `haptic.light`; הדלקה מתחילה מיד הורדות שמחכות ל-Wi-Fi. **מגבלה:** `SegmentedRow` עם `haptic.selection`; שינוי חל מיד על הורדות הבאות, ולא מוחק דבר.
- **Pull-to-refresh:** `contentStore.checkManifest()` (הורדת `manifest` מחדש, מטמון 5 דקות) ובדיקת הורדות שמחכות.
- **Reduce motion:** בלי הנפשת מילוי של `ProgressBar` (קפיצה בין ערכים), בלי crossfade בין סטטוסים.

## 6. Copy (i18n)
פנייה ברבים וניטרלית. אין ערבית בטקסטי המסך. `{size}`, `{pct}`, `{n}`, `{cap}` הם משתנים (`{size}` מגיע מ-`formatBytes`).

| key | טקסט |
|---|---|
| `settings.storage.row` | אחסון ואופליין |
| `settings.storage.summary` | {n} יחידות במכשיר · {size} |
| `storage.title` | אחסון ואופליין |
| `storage.back` | חזרה |
| `storage.usage` | בשימוש: {size} מתוך {cap} |
| `storage.usage.unlimited` | בשימוש: {size} |
| `storage.summary.units` | {n} יחידות במכשיר · {b} מובנות באפליקציה |
| `storage.auto.title` | נשמר אוטומטית |
| `storage.auto.completed` | יחידות שהתחלתם. החזרות צריכות את התרגילים שלהן. |
| `storage.auto.current` | היחידה הנוכחית |
| `storage.auto.next` | השתיים הבאות |
| `storage.auto.note` | יורדות לבד כשיש Wi-Fi. |
| `storage.cellular.title` | הורדה בנתונים סלולריים |
| `storage.cellular.note` | כבוי: ההורדות האוטומטיות מחכות ל-Wi-Fi. |
| `storage.cap.title` | מגבלת אחסון |
| `storage.cap.250` / `.500` / `.1000` | 250 MB / 500 MB / 1 GB |
| `storage.cap.none` | ללא הגבלה |
| `storage.cap.note` | המגבלה חלה על הורדות חדשות. יחידות שהתחלתם נשמרות תמיד, כי חזרות צריכות אותן. |
| `storage.cap.exceeded` | היחידות שהתחלתם תופסות יותר מהמגבלה. הן נשמרות בכל זאת, כי חזרות צריכות אותן. |
| `storage.units.title` | היחידות |
| `storage.section` | סקשן {n} · {name} |
| `storage.section.0` | פתיחה · {name} |
| `storage.unit.number` | יחידה {n} |
| `storage.reason.completed` | התחלתם אותה |
| `storage.reason.current` | היחידה הנוכחית |
| `storage.reason.next` | מהשתיים הבאות |
| `storage.status.bundled` | מובנית באפליקציה |
| `storage.status.downloaded` | במכשיר · {size} |
| `storage.status.downloading` | מורידים… {pct}% |
| `storage.status.queued` | ממתינה להורדה |
| `storage.status.notDownloaded` | לא במכשיר · {size} |
| `storage.queued.wifi` | מחכה ל-Wi-Fi |
| `storage.queued.network` | מחכה לחיבור |
| `storage.queued.cap` | אין מקום לפי המגבלה |
| `storage.queued.turn` | מחכה לתור |
| `storage.action.download` | הורדה |
| `storage.action.cancel` | ביטול |
| `storage.action.retry` | נסו שוב |
| `storage.action.delete` | מחיקה |
| `storage.downloaded` | היחידה ירדה ופועלת גם בלי חיבור |
| `storage.deleteAll` | מחיקת כל מה שהורד |
| `storage.deleteAll.none` | אין מה למחוק |
| `storage.deleteAll.title` | למחוק את כל ההורדות? |
| `storage.deleteAll.body` | יימחקו {n} יחידות ({size}). היחידות המובנות באפליקציה נשארות. אפשר להוריד שוב בכל רגע, וחזרות על יחידות שנמחקו יצטרכו חיבור עד שיורדו שוב. |
| `storage.deleteAll.confirm` | מחיקה |
| `storage.deleted` | נמחקו {size} |
| `storage.cellular.confirm.title` | להוריד בנתונים סלולריים? |
| `storage.cellular.confirm.body` | ההורדה היא כ-{size}. אפשר להמתין ל-Wi-Fi. |
| `storage.cellular.confirm.now` | הורדה עכשיו |
| `storage.cellular.confirm.wait` | להמתין ל-Wi-Fi |
| `storage.offline.note` | אין חיבור. ההורדות ימשיכו כשיחזור. |
| `storage.error.failed` | ההורדה נכשלה. נסו שוב. |
| `storage.error.verify` | הקובץ שירד לא עבר בדיקה, ולכן לא השתמשנו בו. נסו שוב. |
| `storage.error.noSpace` | אין מספיק מקום פנוי במכשיר. |
| `storage.web.body` | בגרסת הרשת אין הורדה ידנית. התוכן נטען מהאתר ונשמר בזיכרון של הדפדפן. |
| `learn.unit.pack.downloading` | מורידים… {pct}% |
| `learn.unit.pack.queued` | ממתינה להורדה |
| `learn.unit.pack.queued.wifi` | ממתינה ל-Wi-Fi |
| `learn.unit.pack.queued.network` | ממתינה לחיבור |
| `learn.unit.pack.queued.cap` | אין מקום |
| `learn.unit.pack.missing` | לא זמינה בלי חיבור |
| `learn.unit.pack.download` | הורדה |
| `learn.unit.pack.missing.toast` | היחידה עוד לא ירדה. התחברו לרשת כדי להוריד אותה. |
| `learn.unit.pack.offlineReady.a11y` | זמינה בלי חיבור |
| `learn.continue.needsDownload` | היחידה הבאה צריכה הורדה |

## 7. Accessibility
- **סדר פוקוס:** חזרה ← כותרת ← סיכום ← "נשמר אוטומטית" ← מתג סלולרי ← מגבלה ← יחידות לפי הסדר (כותרת הסקשן היא `header`) ← "מחיקת כל מה שהורד".
- **`UnitPackRow`** הוא אלמנט אחד עם תווית מאוחדת: "יחידה 9, בשוק. נשמרת אוטומטית: היחידה הנוכחית. במכשיר, 3.2 מגהבייט", ועם פעולות נגישות (`accessibilityActions`) "מחיקה" / "הורדה" / "ביטול". הסטטוס מועבר בטקסט ובאייקון, לא בצבע בלבד. גדלים מוקראים במילים ("3.2 מגהבייט"), לא כ-"MB" לטיני.
- `ProgressBar` ב-`downloading`: `accessibilityRole="progressbar"` עם `accessibilityValue={{ min: 0, max: 100, now: pct }}`, ועדכון מוכרז כל 25% (לא כל שנייה).
- `SwitchRow` עם `accessibilityState.checked`; `SegmentedRow` כ-`radio`.
- אינדיקטור Learn: תווית הכרטיס כוללת את המצב ("יחידה 12, בדרך, מורידים 42 אחוז" / "…לא זמינה בלי חיבור. לחצו להורדה"), והסטטוס `downloaded`/`bundled` מוסיף "זמינה בלי חיבור".
- 48dp לכל פקד (`IconButton` מחיקה, כפתורי `sm`); ב-200% השורות מתרחבות (`minHeight`) והפעולה עוברת לשורה משלה, בלי חיתוך.
- ניגודיות: `success` משמש לסמל בלבד והטקסט לידו הוא `text`/`textSecondary`; שורת כשל היא `error` על `bg` עם אייקון וטקסט (לא צבע בלבד).

## 8. Data
**מממשים: C-03, C-04 (store ועקרונות), C-05 (שמע), C-06 (המסך). כל הנתיבים proposed.**

- **Store slice `content`** (חדש; `contentStore` ב-C-03): `{ manifest?: { contentVersion, units: Record<UnitId, { hash, size, audio: { hash, size } }> }, packs: Record<UnitId, PackState>, usageBytes, cap: number | null, cellular: boolean }`, כש-`PackState = { status: 'bundled'|'downloaded'|'downloading'|'queued'|'notDownloaded', progress?: number, version?: string, sizeBytes?: number, queuedReason?: 'wifi'|'network'|'cap'|'turn', lastError?: 'network'|'verify'|'noSpace'|'server', userRemoved?: boolean }`. Actions: `downloadUnit(unitId, { allowCellular? })`, `cancel(unitId)`, `deleteUnit(unitId)`, `deleteAllDownloaded()`, `setCellular(on)`, `setCap(bytes | null)`, `prefetch(reason)`, `checkManifest()`. Selector: `useUnitPackStatus(unitId)` (ל-`UnitPackBadge`).
- **Endpoints (proposed; קבצים סטטיים, ללא אימות):** `GET /v1/content/manifest` (קטן, מטמון 5 דקות, `{ contentVersion, schemaVersion, minAppVersion, lexicon, units }`); `GET /content/units/uNN.<hash>.json`; `GET /content/audio/uNN.<hash>.bin`; `GET /content/lexicon.<hash>.json`. מבני ה-manifest כפי שב-[plan](../plans/2026-10-next-level.md) §3.4.
- **מקומי:**
  - קבצים: `FileSystem.documentDirectory/content/` (חבילות מאומתות, מחליפים אטומית; קבצי `.part` זמניים; קטעי שמע בתיקיית המשנה `audio/`). **פר מכשיר, לא פר חשבון**: תוכן אינו נתוני משתמש, ולכן לא נמחק בהתנתקות.
  - טבלת `unit_packs(unit_id PRIMARY KEY, version_hash, status, size_bytes, audio_size_bytes, user_removed, last_error, updated_at)` במסד המכשיר.
  - `device_prefs` (לא מסונכרן, ADR 0007 §3): `contentCellular` (ברירת מחדל `false`), `storageCapBytes` (ברירת מחדל 500 MB; `null` = ללא הגבלה).
- **Core (טהור, `now` מועבר):** `unitsToKeep(completedStepIds, currentStepId, courseIndex) → { completed, current, next }`; `packStatusView(packState, net)` לתצוגה; `formatBytes`.
- **תלויות חדשות (נקבעות ב-C-03/C-04, לא כאן):** `expo-file-system` לקבצים ו-`expo-network` (`getNetworkStateAsync().type`, מזהה סלולרי); `npx expo install`. ב-web סוג הרשת לא ידוע ולכן מתייחסים אליו כאל Wi-Fi, והמסך במצב המצומצם (§4).
- **מצב רשת וסוג הרשת:** `useOnline()` ([account.md](account.md) §8) לאופליין; סוג הרשת (סלולרי או Wi-Fi) מ-`expo-network` בלבד.
- **שגיאות ו-fallback:** `getLesson`, `getUnit` ו-`course` שומרים על החתימות (ADR 0007 §4). כל כשל חוזר לגרסה הקודמת או לתוכן המצורף.
- אין analytics. בלי נתונים אישיים בבקשות התוכן (קבצים סטטיים, בלי cookies ובלי כותרות מזהות).

## 9. Acceptance tests (Maestro)
1. התקנה חדשה (תוכן מצורף בלבד): פרופיל ← `tapOn: אחסון ואופליין` ← "בשימוש: 0 MB מתוך 500 MB", יחידות 1 עד 8 עם "מובנית באפליקציה" וללא כפתור מחיקה, ו"מחיקת כל מה שהורד" `disabled` עם "אין מה למחוק".
2. Wi-Fi: אחרי השלמת יחידה 8, היחידות 9, 10 ו-11 עוברות ל-`queued` ואז ל-`downloading` ("מורידים… N%") ואז "במכשיר · X MB", עם תגיות "היחידה הנוכחית" ו"מהשתיים הבאות". בסוף, מצב טיסה ופתיחת שיעור 9 עובדים.
3. סלולרי: המתג כבוי ← ההורדות האוטומטיות אומרות "מחכה ל-Wi-Fi". `tapOn: הורדה` ביחידה שלא במכשיר ← Modal "להוריד בנתונים סלולריים?" עם הגודל; "הורדה עכשיו" מורידה רק אותה. הדלקת המתג ← כל השאר מתחילות.
4. מגבלה: בחירת 250 MB (עם manifest בדיקה של חבילות גדולות) ← הורדות "הבאות" ממתינות עם "אין מקום לפי המגבלה", ואף יחידה שהושלמה לא נמחקת; כשהיחידות שהושלמו לבדן חורגות מופיעה "היחידות שהתחלתם תופסות יותר מהמגבלה…".
5. מחיקת יחידה: `tapOn: מחיקה` ביחידה שהורדה ← `Toast` "נמחקו …", השורה "לא במכשיר · …" עם "הורדה", והיא **לא** יורדת שוב לבד עד שמגיעים אליה או מורידים ידנית.
6. מחיקת הכול: "מחיקת כל מה שהורד" ← Modal עם מספר וגודל והמשפט "היחידות המובנות באפליקציה נשארות" ← "מחיקה" ← היחידות המובנות לא השתנו, ושיעור 1 עדיין עובד במצב טיסה.
7. אינדיקטורים ב-Learn: מצב טיסה ויחידה 12 לא במכשיר ובקבוצת השמירה ← הכרטיס מציג "לא זמינה בלי חיבור" ו"הורדה" `disabled`, ו-`tapOn` על הכרטיס מציג את ה-`Toast`; "המשך" פותח חזרה כשיש פריטים. אונליין ← מוצג "מורידים… N%" עם `ProgressBar`. ליחידה 1 (מצורפת) וליחידה שירדה אין אינדיקטור.
8. כשל אימות: חבילה עם hash שגוי ← השורה מציגה "הקובץ שירד לא עבר בדיקה, ולכן לא השתמשנו בו. נסו שוב." והשיעורים של אותה יחידה ממשיכים לעבוד מהגרסה הקודמת או המצורפת.
