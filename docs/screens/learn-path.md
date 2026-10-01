# Screen Spec · Learn (רשימת הלמידה)

**Tier:** T2 · **מקורות:** [01-product-spec §1,§4](../01-product-spec.md), [04-curriculum §1,§5](../04-curriculum.md), [03-design-system §11](../03-design-system.md), [ADR 0002](../adr/0002-v1-reliability-first.md), [ADR 0003](../adr/0003-typing-speech-guided-path.md)

> **v1 (ADR 0003):** המסך הוא **מסלול ליניארי קבוע אחד** (סקשנים ← יחידות ← שיעורים לפי סדר הקורס). רק השיעור הבא זמין, השאר נעולים, והושלמו ניתנים לתרגול חוזר. כפתור **"המשך"** בולט אחד מחליט מה הצעד הבא. אין מסלול מתפתל (Skia), כתרים, מצב legendary, מבחן מיקום או דילוג קדימה — מחוץ להיקף v1.

## 1. Purpose
להראות לאן המשתמש הגיע ולהכניס אותו לשיעור הבא בלחיצה אחת ("עוד שיעור אחד"), בלי שהמשתמש צריך להחליט מה ללמוד.

## 2. Entry / Exit
- **כניסה:** טאב ראשון (`/(tabs)/learn`), נחיתה ראשית אחרי Onboarding/פתיחת אפליקציה.
- **יציאה:**
  - כפתור **"המשך"** → הצעד הבא לפי §5.1 (חזרה / שיעור הבא / צ'קפוינט).
  - `LessonRow` במצב `current` או `completed` → `/lesson/[lessonId]` (מודאלי מסך-מלא, `presentation: 'fullScreenModal'`, אנימציית עלייה `sheet`); `locked` → Toast בלבד.
  - שורת `checkpoint` (אתגר דיבור) → `/lesson/[unitId].checkpoint`; זמינה רק אחרי שכל שיעורי היחידה הושלמו.
  - לחיצה על `UnitHeader` (כפתור "מדריך") → `/unit/[unitId]` (Sheet קריאה: מטרה "אחרי היחידה תוכל/י…", Grammar tip, כרטיסי תרבות).
  - אייקוני עליון: רצף → Sheet רצף (`/streak`), GoalRing/XP → Profile.
- **Deep link:** `yalla://learn`, `yalla://learn?unit=u03` (גולל ליחידה).

## 3. Layout
מסך RTL; רשימה גוללת אנכית (`SectionList`/`FlatList`) — כותרת סקשן, מתחתיה `UnitHeader` ואז `LessonRow`ים של היחידה. ללא גיאומטריה מיוחדת, ללא צמתים וללא קווי חיבור.
```
┌──────────────────────────────────────────┐
│ [StreakFlame sm 12]  [GoalRing]           │  ← TopBar 56dp
├──────────────────────────────────────────┤
│ [ המשך ]  Button primary lg, רוחב מלא      │  ← sticky מתחת ל-TopBar
├──────────────────────────────────────────┤
│ heH2  סקשן 1 · השיחה הראשונה              │  ← כותרת סקשן
│ ┌ UnitHeader ───────────────[ספר/טיפ 📖]┐ │
│ │  יחידה 1 · שלום! מה נשמע?             │ │
│ └────────────────────────────────────────┘ │
│ ┌ LessonRow  ✓ שיעור 1 · כ-4 דק' ───────┐ │  ← completed (תרגול חוזר)
│ ┌ LessonRow  ★ שיעור 2 · כ-4 דק' ───────┐ │  ← current (השיעור הבא, היחיד הזמין)
│ ┌ LessonRow  🔒 שיעור 3 · כ-4 דק' ──────┐ │  ← locked
│ ┌ LessonRow  🔒 אתגר דיבור ──────────────┐ │  ← checkpoint (נעול עד סיום שיעורי היחידה)
│ ... יחידה 2 · "אני ..."                   │
└──────────────────────────────────────────┘
 TabBar (למידה · תרגול · פרופיל)
```
- **רקע:** `bg`; לכל סקשן רצועת "טון" עדינה מאחורי הכותרת (`primarySoft` 30% בסקשן 1, זית-בהיר בסקשן 2…). אין רקמה מאחורי השורות.
- **TopBar:** `StreakFlame sm` + מספר (`streakText`), `GoalRing` (יעד יומי 36dp). לחיצה על כל אחד פותחת Sheet מתאים.
- **UnitHeader:** `Card flat`, כותרת `heH2` ("יחידה 1 · שלום! מה נשמע?"), משנה `heSmall`, `IconButton soft` "מדריך היחידה". אין צבע לפי סקשן ואין StitchBorder (אופציונלי: `StitchBorder` 8dp בראש כותרת הסקשן).
- **כפתור "המשך":** `Button primary lg` יחיד, בולט, sticky מתחת ל-TopBar; הפעולה הראשית במסך. תווית משנה `heSmall` מתחתיו מתארת את הצעד: "שיעור 3 · כ-4 דק'" / "חזרה קצרה" / "אתגר דיבור".
- **LessonRow:** ראו [03 §11.2.3](../03-design-system.md): `locked` / `current` / `completed`; מרווח 8dp בין שורות, 24dp בין יחידות.
- **המסלול הליניארי:** רק **השיעור הבא** (`current`) זמין — בדיוק אחד במסלול (או צ'קפוינט היחידה, כשכל שיעוריה הושלמו). כל מה שאחריו `locked`, וכל מה שלפניו `completed` וניתן לתרגול חוזר (לא משנה את מיקום המסלול). הצ'קפוינט הוא השלב האחרון ביחידה; היחידה הבאה נפתחת אחרי השלמתו. המצב נשמר כאינדקס יחיד של השלב הבא (`path.nextIndex`), ללא הסתעפויות.
- **סקשן 0 (צלילים):** על המסלול ומוצג ראשון רק אם נבחר "מתחיל/ה מאפס" ב-Onboarding ([onboarding.md §3.4](onboarding.md)); אם נבחר "מכיר/ה את האותיות" — המסלול מתחיל ביחידה 1 וסקשן 0 לא מוצג.
- דמות: `CharacterAvatar sm` סטטי ליד כותרת הסקשן הראשון או במצב ריק בלבד (דקורטיבי).

## 4. States
| מצב | התנהגות |
|---|---|
| **טעינה** | `Skeleton`: כותרת סקשן + UnitHeader + 4 שורות, עד 600ms; אם הנתונים כבר ב-SQLite — אין skeleton. |
| **ריק (משתמש חדש, אפס התקדמות)** | שיעור 1 `current` ו-"המשך" פעיל + `CharacterAvatar` סמירה `talking` (סטטי); בראש "היום הראשון שלך" `Card tip`. |
| **שגיאה** | כשל קריאת תוכן מצורף/SQLite: `ErrorState generic` "משהו השתבש בטעינת הרשימה" + "נסו שוב". |
| **אופליין** | אין מצב נפרד: התוכן והשמע מצורפים באפליקציה והכול פועל ללא רשת. |
| **הצלחה/התקדמות** | חזרה מ-Lesson Complete: השורה הופכת ל-`completed` (face → `success` ב-`pop`), `current` עובר לשורה הבאה (שנפתחה מנעילה), והרשימה גוללת אליה. |
| **סיום קורס** | אחרי השיעור האחרון הזמין: `Card` "יחידות נוספות בדרך" + איור `happy`; כל השורות `completed`; "המשך" מוצג רק כשיש ≥ 10 פריטי חזרה (מתחיל חזרה), אחרת מוסתר. |

## 5. Interactions & motion
- **גלילה:** scroll-to-current בפתיחה (`animated:false`) אם הוא מחוץ למסך. כפתור "המשך" נשאר גלוי תמיד (sticky), ולכן אין כפתור "קפוץ למיקום".
- **5.1 "המשך" — סדר עדיפויות:** (1) אם יש **≥ 10 פריטי SRS due** ← שיעור חזרה (`mode=review`, בנייה לפי [practice.md §5](practice.md)); (2) אחרת ← השיעור הבא במסלול; (3) אחרת (סיום שיעורי היחידה) ← צ'קפוינט היחידה. המשתמש לא בוחר. אחרי חזרה הוא חוזר ל-Learn וממשיך באותו כלל.
- **לחיצה על `current`:** haptic `light` ← פתיחת השיעור (כמו "המשך").
- **לחיצה על `completed`:** haptic `light` ← תרגול חוזר של השיעור; התקדמות המסלול אינה משתנה.
- **לחיצה על `locked`:** haptic `light` + `Toast` עדין "השלם/י קודם את השיעור הנוכחי" (3s, ללא shake, ללא צליל שגיאה); השורה לא נפתחת.
- **אחרי שיעור שהושלם:** (1) השורה הופכת ל-`completed` (`pop`), (2) השורה הבאה עוברת מ-`locked` ל-`current` (crossfade `fast`), (3) הגלילה נעה אליה 400ms. ≤ 1s.
- **StreakFlame:** בעלייה — `extending` (600ms).
- **Pull-to-refresh:** מחשב מחדש מצב מקומי (רצף, יעד יומי, שיעור הבא, ספירת חזרות due) — spinner קטן; haptic `light`.
- **Reduce motion:** אין גלילה מונפשת (קפיצה); `pop` מוחלף ב-crossfade 150ms.

## 6. Copy (i18n)
| key | טקסט |
|---|---|
| `learn.topbar.streak.a11y` | רצף של {n} ימים |
| `learn.section.title` | סקשן {n} · {name} |
| `learn.unit.title` | יחידה {n} · {title} |
| `learn.unit.guide` | מדריך היחידה |
| `learn.lesson.meta` | שיעור {i} מתוך {n} · כ-{m} דק' |
| `learn.lesson.xp` | {xp} XP |
| `learn.continue` | המשך |
| `learn.continue.lesson` | שיעור {i} · כ-{m} דק' |
| `learn.continue.review` | חזרה קצרה |
| `learn.continue.checkpoint` | אתגר דיבור |
| `learn.lesson.current` | השיעור הבא |
| `learn.lesson.locked` | נעול |
| `learn.lesson.locked.toast` | השלם/י קודם את השיעור הנוכחי |
| `learn.lesson.completed` | הושלם |
| `learn.lesson.practiceAgain` | תרגול חוזר |
| `learn.lesson.checkpoint` | אתגר דיבור |
| `learn.empty.title` | היום הראשון שלך |
| `learn.empty.body` | שיעור אחד קצר ותדברו ערבית. |
| `learn.error.title` | משהו השתבש בטעינת הרשימה |
| `learn.error.retry` | נסו שוב |
| `learn.end.title` | יחידות נוספות בדרך |
| `learn.dailyGoal.a11y` | יעד יומי: {done} מתוך {goal} XP |

## 7. Accessibility
- סדר פוקוס: TopBar (רצף ← יעד) ← "המשך" ← כותרת סקשן ← UnitHeader ← שורות **בסדר הקורס** ← TabBar. `accessibilityRole="button"` לשורות, `header` לכותרות סקשן ויחידה.
- תוויות שורה: "שיעור 3 מתוך 5, יחידה שלום מה נשמע, השיעור הבא, 10 XP" / "…הושלם, לחצו לתרגול חוזר" / "…נעול, השלימו קודם את השיעור הנוכחי". "המשך": `accessibilityRole="button"`, תווית כוללת את הצעד ("המשך, שיעור 3" / "המשך, חזרה קצרה"), הוא הפוקוס הראשון אחרי TopBar. ה-Toast מוכרז (`liveRegion=polite`). הסטטוס מועבר בטקסט, לא בצבע בלבד.
- 48dp: שורה ≥ 64dp. ניגודיות לפי [03 §2.4].
- 200%: שורות ו-UnitHeader מתרחבות (`minHeight`), TopBar נשברת לשתי שורות ב-≥ 150%.

## 8. Data
- **קורא:** תוכן מצורף (unit/lesson מטא), `lesson_progress(lessonId, bestAccuracy, completedAt)` (מהן נגזר אינדקס השלב הבא), `item_state` (ספירת due לכלל "המשך"), `user_prefs.startLevel`, `streaks` (מקומי), `user_prefs.dailyGoalMin`, XP היומי מ-`xp_log`.
- **כותב:** אין (קריאה בלבד); פותח lesson session.
- **Zustand:** `pathStore {scrollOffset, nextIndex}` (נגזר, UI בלבד).
- אין אירועי analytics ב-v1 (ADR 0002); רק דיווח קריסות (Sentry).

## 9. Acceptance tests (Maestro)
1. משתמש חדש: רק השיעור הראשון `current` ("השיעור הבא"), השאר נעולים; `tapOn: "המשך"` → נפתח נגן שיעור.
2. השלמת שיעור 1 → חזרה ל-Learn; שיעור 1 `completed`, שיעור 2 `current`, שיעור 3 נעול.
3. `tapOn` שיעור נעול → Toast "השלם/י קודם את השיעור הנוכחי"; לא נפתח כלום. `tapOn` שיעור `completed` → נפתח לתרגול חוזר.
4. "המשך" — עדיפויות: עם 10 פריטי due → נפתח שיעור חזרה; עם 9 → השיעור הבא; בסוף שיעורי יחידה → צ'קפוינט.
4א. onboarding "מתחיל/ה מאפס" → סקשן 0 ראשון במסלול; "מכיר/ה את האותיות" → המסלול מתחיל ביחידה 1 (סקשן 0 לא מוצג).
5. מצב טיסה → כל הרשימה והשיעורים פועלים; אין Banner.
6. `tapOn` "מדריך היחידה" → Sheet עם "אחרי היחידה תוכל/י…".
7. הפעלת Reduce Motion → אין גלילה מונפשת (בדיקת screenshot יציבה פעמיים).
8. Dynamic Type 200% → TopBar בשתי שורות, שום טקסט לא נחתך.
