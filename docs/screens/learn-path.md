# Screen Spec · Learn (רשימת הלמידה)

**Tier:** T2 · **מקורות:** [01-product-spec §1,§4](../01-product-spec.md), [04-curriculum §1,§5](../04-curriculum.md), [03-design-system §11](../03-design-system.md), [ADR 0002](../adr/0002-v1-reliability-first.md)

> **v1 (ADR 0002):** המסך הוא רשימה אנכית פשוטה של סקשנים ← יחידות ← שיעורים. **הכול פתוח**, והשיעור המומלץ הבא מודגש. אין מסלול מתפתל (Skia), נעילות, כתרים, מצב legendary, מבחן מיקום או מבחני סקשן — מחוץ להיקף v1.

## 1. Purpose
להראות לאן המשתמש הגיע ולהכניס אותו לשיעור הבא בלחיצה אחת ("עוד שיעור אחד"), בלי חסימות.

## 2. Entry / Exit
- **כניסה:** טאב ראשון (`/(tabs)/learn`), נחיתה ראשית אחרי Onboarding/פתיחת אפליקציה.
- **יציאה:**
  - `LessonRow` (כל מצב) → `/lesson/[lessonId]` (מודאלי מסך-מלא, `presentation: 'fullScreenModal'`, אנימציית עלייה `sheet`).
  - שורת `checkpoint` (אתגר דיבור) → `/lesson/[unitId].checkpoint`; פתוחה לכולם.
  - לחיצה על `UnitHeader` (כפתור "מדריך") → `/unit/[unitId]` (Sheet קריאה: מטרה "אחרי היחידה תוכל/י…", Grammar tip, כרטיסי תרבות).
  - אייקוני עליון: רצף → Sheet רצף (`/streak`), GoalRing/XP → Profile.
- **Deep link:** `yalla://learn`, `yalla://learn?unit=u03` (גולל ליחידה).

## 3. Layout
מסך RTL; רשימה גוללת אנכית (`SectionList`/`FlatList`) — כותרת סקשן, מתחתיה `UnitHeader` ואז `LessonRow`ים של היחידה. ללא גיאומטריה מיוחדת, ללא צמתים וללא קווי חיבור.
```
┌──────────────────────────────────────────┐
│ [StreakFlame sm 12]  [GoalRing]           │  ← TopBar 56dp
├──────────────────────────────────────────┤
│ heH2  סקשן 1 · השיחה הראשונה              │  ← כותרת סקשן
│ ┌ UnitHeader ───────────────[ספר/טיפ 📖]┐ │
│ │  יחידה 1 · שלום! מה נשמע?             │ │
│ └────────────────────────────────────────┘ │
│ ┌ LessonRow  ✓ שיעור 1 · כ-4 דק' ───────┐ │  ← completed
│ ┌ LessonRow  ★ שיעור 2 · כ-4 דק'  [מומלץ הבא] ┐ │  ← recommended (מודגש)
│ ┌ LessonRow  ☆ שיעור 3 · כ-4 דק' ───────┐ │  ← default
│ ┌ LessonRow  🎤 אתגר דיבור ──────────────┐ │  ← checkpoint
│ ... יחידה 2 · "אני ..."                   │
└──────────────────────────────────────────┘
 TabBar (למידה · תרגול · פרופיל)
```
- **רקע:** `bg`; לכל סקשן רצועת "טון" עדינה מאחורי הכותרת (`primarySoft` 30% בסקשן 1, זית-בהיר בסקשן 2…). אין רקמה מאחורי השורות.
- **TopBar:** `StreakFlame sm` + מספר (`streakText`), `GoalRing` (יעד יומי 36dp). לחיצה על כל אחד פותחת Sheet מתאים.
- **UnitHeader:** `Card flat`, כותרת `heH2` ("יחידה 1 · שלום! מה נשמע?"), משנה `heSmall`, `IconButton soft` "מדריך היחידה". אין צבע לפי סקשן ואין StitchBorder (אופציונלי: `StitchBorder` 8dp בראש כותרת הסקשן).
- **LessonRow:** ראו [03 §11.2.3](../03-design-system.md): `default` / `recommended` / `completed`; מרווח 8dp בין שורות, 24dp בין יחידות.
- **שיעור מומלץ:** בדיוק אחד בכל הרשימה — השיעור הלא-מושלם הראשון לפי סדר הקורס. אם כל השיעורים הושלמו — אין מומלץ (מצב §4 "סיום קורס").
- סקשן 0 (צלילים) מוצג ראשון ואופציונלי (אין חסימה בדילוג עליו).
- דמות: `CharacterAvatar sm` סטטי ליד כותרת הסקשן הראשון או במצב ריק בלבד (דקורטיבי).

## 4. States
| מצב | התנהגות |
|---|---|
| **טעינה** | `Skeleton`: כותרת סקשן + UnitHeader + 4 שורות, עד 600ms; אם הנתונים כבר ב-SQLite — אין skeleton. |
| **ריק (משתמש חדש, אפס התקדמות)** | שיעור 1 `recommended` + `CharacterAvatar` סמירה `talking` (סטטי); בראש "היום הראשון שלך" `Card tip`. |
| **שגיאה** | כשל קריאת תוכן מצורף/SQLite: `ErrorState generic` "משהו השתבש בטעינת הרשימה" + "נסו שוב". |
| **אופליין** | אין מצב נפרד: התוכן והשמע מצורפים באפליקציה והכול פועל ללא רשת. |
| **הצלחה/התקדמות** | חזרה מ-Lesson Complete: השורה הופכת ל-`completed` (face → `success` ב-`pop`), `recommended` עובר לשורה הבאה, והרשימה גוללת אליה. |
| **סיום קורס** | אחרי השיעור האחרון הזמין: `Card` "יחידות נוספות בדרך" + איור `happy`. |

## 5. Interactions & motion
- **גלילה:** scroll-to-recommended בפתיחה (`animated:false`) אם הוא מחוץ למסך; כפתור צף "↓ המשך כאן" (`Chip`, מופיע כשהמומלץ מחוץ למסך, `pop`).
- **לחיצה על שורה (כל מצב):** haptic `light` ← פתיחה ישירה של השיעור. אין Popover, אין נעילה, אין Toast חסימה.
- **אחרי שיעור שהושלם:** (1) השורה הופכת ל-`completed` (`pop`), (2) הדגשת `recommended` עוברת לשורה הבאה (crossfade `fast`), (3) הגלילה נעה אליה 400ms. ≤ 1s.
- **StreakFlame:** בעלייה — `extending` (600ms).
- **Pull-to-refresh:** מחשב מחדש מצב מקומי (רצף, יעד יומי, שיעור מומלץ) — spinner קטן; haptic `light`.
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
| `learn.lesson.recommended` | מומלץ הבא |
| `learn.lesson.completed` | הושלם |
| `learn.lesson.practiceAgain` | תרגול חוזר |
| `learn.lesson.checkpoint` | אתגר דיבור |
| `learn.jumpToCurrent` | המשך כאן |
| `learn.empty.title` | היום הראשון שלך |
| `learn.empty.body` | שיעור אחד קצר ותדברו ערבית. |
| `learn.error.title` | משהו השתבש בטעינת הרשימה |
| `learn.error.retry` | נסו שוב |
| `learn.end.title` | יחידות נוספות בדרך |
| `learn.dailyGoal.a11y` | יעד יומי: {done} מתוך {goal} XP |

## 7. Accessibility
- סדר פוקוס: TopBar (רצף ← יעד) ← כותרת סקשן ← UnitHeader ← שורות **בסדר הקורס** ← TabBar. `accessibilityRole="button"` לשורות, `header` לכותרות סקשן ויחידה.
- תוויות שורה: "שיעור 3 מתוך 5, יחידה שלום מה נשמע, מומלץ הבא, 10 XP" / "…הושלם" / "…" (ללא מצב). הסטטוס מועבר בטקסט, לא בצבע בלבד.
- 48dp: שורה ≥ 64dp. ניגודיות לפי [03 §2.4].
- 200%: שורות ו-UnitHeader מתרחבות (`minHeight`), TopBar נשברת לשתי שורות ב-≥ 150%.

## 8. Data
- **קורא:** תוכן מצורף (unit/lesson מטא), `lesson_progress(lessonId, bestAccuracy, completedAt)`, `streaks` (מקומי), `user_prefs.dailyGoalMin`, XP היומי מ-`xp_log`.
- **כותב:** אין (קריאה בלבד); פותח lesson session.
- **Zustand:** `pathStore {scrollOffset}` (UI בלבד).
- אין אירועי analytics ב-v1 (ADR 0002); רק דיווח קריסות (Sentry).

## 9. Acceptance tests (Maestro)
1. משתמש חדש: שיעור 1 מסומן "מומלץ הבא"; `tapOn` השורה → נפתח נגן שיעור.
2. השלמת שיעור 1 → חזרה ל-Learn; שיעור 1 `completed`, שיעור 2 "מומלץ הבא".
3. `tapOn` שיעור בסקשן/יחידה מאוחרים (שלא הושלמו הקודמים) → נפתח ישירות; אין נעילה או Toast.
4. גלילה למטה עד שהשיעור המומלץ מחוץ למסך → מופיע "המשך כאן"; לחיצה → נגלל חזרה.
5. מצב טיסה → כל הרשימה והשיעורים פועלים; אין Banner.
6. `tapOn` "מדריך היחידה" → Sheet עם "אחרי היחידה תוכל/י…".
7. הפעלת Reduce Motion → אין גלילה מונפשת (בדיקת screenshot יציבה פעמיים).
8. Dynamic Type 200% → TopBar בשתי שורות, שום טקסט לא נחתך.
