# Screen Spec · Practice (תרגול)

**Tier:** T2 · **מקורות:** [01-product-spec §5](../01-product-spec.md), [02-architecture §3](../02-architecture.md), [03-design-system](../03-design-system.md), [ADR 0002](../adr/0002-v1-reliability-first.md)

> **v1 (ADR 0002):** בטאב התרגול יש **רק "חזרה חכמה" (SRS)**, הבנויה מפריטים שכבר נלמדו. כרטיסים נוספים (המילים שלי, מאמן דיבור, תרגול טעויות, שיחה עם דמות, מד חוזק זיכרון, תרגול חופשי) מחוץ להיקף v1 ואינם מוצגים — גם לא כ"בקרוב". הטאב הוא **תרגול חוזר אופציונלי** ([ADR 0003](../adr/0003-typing-speech-guided-path.md)): חימומי השיעורים ורענון סוף ה-Section ([ADR 0009](../adr/0009-refresh-unseen-items.md)) כבר מחזירים פריטים, ולכן אין חובה להיכנס לכאן. ("המשך" אינו מתחיל חזרה לפי ספירת due: ההוראה הזו בוטלה ב-2026-10-07.) תרגילים שנוצרים לפריט בלי תרגיל כתוב, חימומים ודירוג לפי חשיבות מתוארים ב-[ADR 0008](../adr/0008-retention-and-challenge.md) וב-[ADR 0012](../adr/0012-mastery-aware-repetition.md).

## 1. Purpose
לאפשר חזרה חכמה של מה שכבר נלמד, בלחיצה אחת, ולהראות למשתמש מה מחכה לחזרה.

## 2. Entry / Exit
- **כניסה:** טאב שני `/(tabs)/practice`. Deep link: `arabicduolingo://practice`.
- **יציאה:**
  - "חזרה חכמה" → `/lesson/review?mode=review` (נגן שיעור, 10–15 תרגילים מפריטי FSRS שזמנם הגיע).
  - סיום חזרה → [lesson-complete.md](lesson-complete.md) → חוזר ל-Practice.

## 3. Layout
```
┌──────────────────────────────────────────┐
│ heH1 "תרגול"          [StreakFlame sm]    │
├──────────────────────────────────────────┤
│ ┌ Card hero (3D pressable, primary) ───┐  │
│ │ CharacterAvatar sm (סמירה happy)     │  │
│ │ heH2 "חזרה חכמה"                     │  │
│ │ heBody "12 פריטים מחכים לחזרה"        │  │
│ │ [ Chip: כ-4 דקות ]   [ XPBadge +10 ] │  │
│ │ [ Button ember lg: בואו נתרגל ]       │  │
│ └───────────────────────────────────────┘  │
│ ┌ Card raised: 📖 המילים שלמדת          ‹ ┐  │
│ │ 183 מילים וביטויים · חיפוש, האזנה…    │  │
│ └───────────────────────────────────────┘  │
└──────────────────────────────────────────┘
 TabBar
```
- **Hero card:** `Card pressable` 3D, פנים `primary`, depth `primaryDepth`, טקסט `textInverse`; כפתור `ember` בתוכו. כשאין פריטים לחזרה → הכרטיס עובר למצב "הכול מעודכן" (§4).
- **כרטיס "המילים שלמדת" (UX 1.4.1):** מתחת ל-Hero ולפני הכוכב. `Card raised` לחיץ (`testID="open-words"`, `accessibilityRole="button"`) → `/words` ([words.md](words.md)). בשורה: אייקון `book` (`primary`) בהתחלה; `heH3` "המילים שלמדת" ומתחתיו `heSmall textSecondary` "{n} מילים וביטויים · חיפוש, האזנה ותרגול עצמי"; chevron בסוף. `n` נספר באותו מקור כמו הרשימה עצמה (`features/words/learned.ts`). כשאין מילים עדיין: "המילים יופיעו כאן אחרי השיעור הראשון", הכרטיס מושבת (צבע `disabledText`, ללא chevron, לא לחיץ).
- שטח הכוכב נשאר `flex: 1` ולכן הכרטיס לא דוחף אותו ואת הכפתורים התחתונים מחוץ למסך נמוך. אין כרטיסים נוספים מלבד Hero וכרטיס המילים.

## 4. States
| מצב | תוכן |
|---|---|
| **טעינה** | `Skeleton`: Hero; < 300ms (נתונים מקומיים). |
| **יש פריטים לחזרה** | Hero עם מספר (`practice.review.count`), כפתור פעיל. מספר מוגבל ל-15 לסשן ("12 מחכים, נתרגל 12" / "30 מחכים, נתרגל 15"). |
| **כרטיס המילים — אין מילים עדיין** | כרטיס "המילים שלמדת" מושבת (`disabledText`, בלי chevron, `accessibilityState.disabled`) עם "המילים יופיעו כאן אחרי השיעור הראשון"; אחרי השיעור הראשון הוא פעיל עם הספירה. |
| **ריק — הכול מעודכן** | Hero → `Card soft`: `CharacterAvatar` happy + "הכול מעודכן! חזרו מחר". אין כפתור פעולה נוסף. |
| **ריק — משתמש חדש (אפס פריטים)** | `EmptyState`: איור ברוש + "עוד אין מה לתרגל. סיימו שיעור ראשון ונתחיל" + `Button primary` "לשיעור הראשון" → Learn. |
| **שגיאה** | `ErrorState generic` "לא הצלחנו לטעון את התרגול" + "נסו שוב" (קריאה ל-SQLite נכשלה — נדיר). |
| **אופליין** | אין מצב נפרד: הכול מקומי, כולל דיבור (הקלט והשווה). |
| **הצלחה** | חזרה אחרי שיעור חזרה: ספירה מתעדכנת עם אנימציית מספר (`base`) + Toast `success` "נתרגלתם {n} פריטים". |

## 5. Interactions & motion
- לחיצה על Hero: 3D press (80ms) + `haptic.light`; מעבר ל-`fullScreenModal` (`sheet`).
- Hero: איור הדמות סטטי; ללא נשימה/אנימציה מתמשכת.
- מספר פריטים: `withTiming` count-up 400ms בכניסה ראשונה.
- Pull-to-refresh: חישוב מחדש של "due".
- **Reduce motion:** אין count-up; מעבר crossfade.
- **בניית שיעור חזרה** (לוגיקה, `packages/core`): 10–15 פריטים "due" לפי FSRS (או שלא נבדקו 60 יום, ADR 0009 §1), **פריטים שנלמדו בלבד**. התרגילים הם תרגילים **מוכנים (authored)** מהשיעורים שבהם הפריט נלמד, מתוך `enabledExerciseKinds` ובלי `intro_card`; פריט בלי תרגיל כתוב מקבל תרגיל בודד שנוצר מנתוני הלקסיקון (ADR 0008 §3), והבחירה מדורגת לפי `משקל חשיבות × (1 − יכולת שליפה)` ופריטים שנשלטים ([ADR 0012](../adr/0012-mastery-aware-repetition.md)) יורדים לסוף (הניסוח המקורי, [ADR 0002](../adr/0002-v1-reliability-first.md), אסר יצירה והזרקה). חימומים בתחילת שיעורים מזריקים עד 3 חזרות (ADR 0008).
- הגדרת "ללא מיקרופון" (Settings) מחליפה תרגילי `speak` כמו בנגן השיעור.

## 6. Copy (i18n)
| key | טקסט |
|---|---|
| `practice.title` | תרגול |
| `practice.review.title` | חזרה חכמה |
| `practice.review.count.other` | {n} פריטים מחכים לחזרה |
| `practice.review.count.one` | פריט אחד מחכה לחזרה |
| `practice.review.cta` | בואו נתרגל |
| `practice.review.duration` | כ-{m} דקות |
| `practice.review.cap` | נתרגל {n} מתוך {total} |
| `practice.done.title` | הכול מעודכן! |
| `practice.done.body` | חזרו מחר לחזרה הבאה. |
| `practice.new.title` | עוד אין מה לתרגל |
| `practice.new.body` | סיימו שיעור ראשון ונתחיל לחזור על מה שלמדתם. |
| `practice.new.cta` | לשיעור הראשון |
| `practice.words.title` | המילים שלמדת |
| `practice.words.note` | {n} מילים וביטויים · חיפוש, האזנה ותרגול עצמי |
| `practice.words.empty` | המילים יופיעו כאן אחרי השיעור הראשון |
| `practice.error.title` | לא הצלחנו לטעון את התרגול |
| `practice.done.toast` | תרגלתם {n} פריטים |

## 7. Accessibility
- סדר פוקוס: כותרת ← Hero (כפתור) ← כרטיס "המילים שלמדת" (כפתור, תווית "המילים שלמדת, {n} מילים וביטויים"; כשמושבת — "... המילים יופיעו כאן אחרי השיעור הראשון") ← כפתור החזרה ← TabBar.
- Hero: `accessibilityRole="button"`, תווית "חזרה חכמה, 12 פריטים מחכים, כ-4 דקות".
- אייקונים דקורטיביים מוסתרים; הטקסט נושא את המידע.
- יעדי מגע: Hero ≥ 160dp, כפתורים 56dp. 200%: Hero מתרחב (`minHeight`), בלי חיתוך טקסט.
- ניגודיות `textInverse` על `primary` 5.04; Chip על Hero מקבל `primaryDepth`/`textInverse` ≥ 4.5.

## 8. Data
- **קורא:** `item_state(itemId, fsrs_card_json, due)` ← ספירת due (`due ≤ now`); `lesson_progress` (לקביעת "אפס פריטים"); `user_prefs` (no-mic).
- **כותב:** בנגן השיעור (`item_state`, `xp_log`) — לא ב-Practice עצמו.
- **Zustand:** `practiceStore {dueCount, loadedAt}` (cache; מתרענן ב-focus).
- אין אירועי analytics ב-v1 (ADR 0002).

## 9. Acceptance tests (Maestro)
1. משתמש חדש (אפס פריטים) → טאב "תרגול" → `assertVisible: "עוד אין מה לתרגל"`; `tapOn: "לשיעור הראשון"` → Learn.
2. אחרי 2 שיעורים עם due פריטים (clock מוזז): `assertVisible: "פריטים מחכים לחזרה"`; `tapOn: "בואו נתרגל"` → נגן שיעור `mode=review`, ProgressBar גלוי.
3. השלמת חזרה → Lesson Complete → "המשך" → Practice מציג "הכול מעודכן!".
4. אין במסך שום כרטיס נוסף מלבד "חזרה חכמה" וכרטיס "המילים שלמדת" (`assertNotVisible: "המילים שלי"`, "מאמן דיבור", "תרגול טעויות").
5. מצב טיסה → Hero פעיל; פתיחת שיעור נטענת; אין Banner שגיאה.
6. 30 פריטים due → הכותרת "נתרגל 15 מתוך 30"; השיעור כולל ≤ 15 תרגילים.
7. Dynamic Type 200% → אין חיתוך טקסט.
