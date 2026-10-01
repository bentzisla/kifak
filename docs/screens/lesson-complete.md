# Screen Spec · Lesson Complete (סיום שיעור)

**Tier:** T2 · **מקורות:** [01-product-spec §3, §4](../01-product-spec.md), [03-design-system §6, §8, §11](../03-design-system.md)

## 1. Purpose
לחגוג את ההשלמה, להציג את מה שנלמד ולהשאיר רצון ל"עוד שיעור אחד" — ללא אשמה, גם כשהדיוק נמוך.

## 2. Entry / Exit
- **כניסה:** `/lesson/[lessonId]/complete` (replace של נגן השיעור). מקבל `LessonResult` מ-`session.finish()`: `{ xp, accuracy, durationMs, newItemsLearned[], srsUpdates[], events[], crownsEarned, streakBefore, streakAfter, dailyGoal{done,goal}, speakCount, perfect }`.
- **יציאה:** "המשך" → `/(tabs)/learn` (אנימציית ההתקדמות בצומת, [learn-path.md §5]); ב-`onboarding` → `/(onboarding)/save-progress`; ב-`review` → `/(tabs)/practice`. "עוד שיעור" (כפתור משני) → השיעור הבא ישירות. "תרגול הטעויות" (אם היו) → `/lesson/mistakes` (P1).
- אסור לחזור לנגן (gesture disabled); back = "המשך".

## 3. Layout
מסך מורכב מ"קלפים" ברצף (`CompletePager`): כל קלף מסך מלא, מתקדם אוטומטית/בלחיצה "המשך". קלפים מוצגים רק אם רלוונטיים.
```
קלף 1 · חגיגה
┌──────────────────────────────────────────┐
│  [קונפטי "x" ו"+" — Skia, 1.6s]           │
│   CharacterAvatar celebrate (lg 200)      │
│   heDisplay  "שיעור הושלם!"               │
│   heBody     "דיברתם 3 משפטים בערבית"      │
│  ┌ Card ┐ ┌ Card ┐ ┌ Card ┐                │
│  │+15   │ │ 92%  │ │ 3:41 │   ← Stat ×3    │
│  │XPBadge│ │דיוק  │ │זמן   │                │
│  └──────┘ └──────┘ └──────┘                │
│  [ Button primary lg: המשך ]               │
└──────────────────────────────────────────┘
קלף 2 · מילים חדשות שלמדת (אם newItemsLearned ≥ 1)
│ heH2 "מילים חדשות שלמדת"                   │
│ Card raised ×N (≤ 7): ArabicText arM (tier)│
│   + תרגום heSmall + AudioButton inline     │
│   + "הוסף למילים שלי" IconButton           │
│ [ המשך ]                                   │
קלף 3 · רצף (רק בשיעור הראשון של היום)
│ StreakFlame lg 96  + "N" גדול (extending)  │
│ heH2 "N ימים ברצף!"                        │
│ שורת 7 ימים: ● ● ● ○ ○ ○ ○ (היום מודגש)    │
│ GoalRing: "יעד יומי: 10/10 XP ✓"           │
│ [ המשך ]                                   │
קלף 4 · הישג / ליגה (P1, אם יש)
│ Badge איור (כוכב-שמונה) + "הישג חדש!"       │
```
- **לוח אחד אם אין קלפים נוספים:** קלף 1 בלבד, כפתור "המשך" ישירות.
- כפתור משני "עוד שיעור" (`secondary`, מתחת ל"המשך") מופיע בקלף האחרון.
- **רקע:** `bg`; בקלף 1 גרדיאנט עדין `primarySoft`→`bg` (50%/100% גובה) + StitchBorder עליון 8dp; בקלף 3 `warningSoft`→`bg`.
- דמות לפי הקשר: סמירה כברירת מחדל; דמות היחידה (אבו סמיר ביחידת שוק) בשיעורי "מהחיים".

### 3.1 תוכן לפי ביצוע
| תנאי | כותרת קלף 1 | Avatar | XP |
|---|---|---|---|
| `accuracy ≥ 100%` (perfect) | "מושלם!" | celebrate + קונפטי מלא | 10 + 5 בונוס |
| `accuracy ≥ 80%` | "שיעור הושלם!" | celebrate | 10 + 2/דיבור |
| `accuracy 60–79%` | "עשיתם את זה!" | happy (קונפטי מופחת) | 10 |
| `accuracy < 60%` | "סיימתם! כל חזרה מחזקת" | happy + `heBody` "הדברים שטעיתם יחזרו בתרגול" | 10 (**XP לא מופחת על טעויות**) |
אין "לא עברת": כל השלמה = הצלחה. כתר `crownsEarned` מוצג כעיגול ★ ליד הכותרת אם התקבל.

## 4. States
| מצב | התנהגות |
|---|---|
| **טעינה** | אין (נתונים מקומיים, חישוב < 100ms). `finish()` מחזיר לפני ניווט. |
| **ריק** | אין מילים חדשות → דילוג על קלף 2. אין רצף (לא שיעור ראשון היום) → דילוג על קלף 3. |
| **שגיאה (שמירה/סנכרון)** | התקדמות נשמרת מקומית תמיד; כשל סנכרון: אין חסימה, Toast שקט רק אם נכשל > 3 פעמים: "נשמור ברגע שיהיה חיבור". |
| **אופליין** | זהה — אירועים בתור (`event_queue`), רמז קטן "נשמר במכשיר" (אייקון ענן-חצוי 16dp) בפינה; אין חסימה. |
| **onboarding** | קלף 1 קצר (1.5s אוטומטי), בלי Stat, ללא קלפים נוספים → save-progress. |
| **מצב שקט (no-mic/no-audio)** | מציג "שיעור שקט" ללא "דיברתם X משפטים" (מחליף: "בניתם X משפטים"). |
| **רצף נשבר/הוקפא** | קלף 3 מציג `StreakFlame frozen` + "הקפאת רצף שימשה אתמול" (P1). |

## 5. Interactions & motion — כוריאוגרפיה (ציר זמן)
| t (ms) | אירוע | טוקן |
|---|---|---|
| 0 | מסך נכנס (fade 150), הפטיקה `success`, `sfx.lessonComplete` מתחיל | `fast` |
| 0–300 | `CharacterAvatar` נכנס (scale 0.6→1, `pop`) + trigger `celebrate` | `pop` |
| 150 | כותרת "שיעור הושלם!" `pop` | |
| 300–1100 | קונפטי "x"/"+" בצבעי `xp`/`secondary`/`primary`/`success`, 60 חלקיקים, Skia, פיזיקה פשוטה | `confetti` 1600 |
| 500 | 3 `Stat` נכנסים בהחלקה אחד אחרי השני (stagger 120ms, `pop`) | |
| 600–1200 | מונה XP סופר מ-0 ל-N (`withTiming` 600ms `standard`, tabular-nums), טיק `sfx.tick` כל 3 XP (מוגבל ל-8 טיקים), `haptic.selection` כל 5 XP | |
| 1200 | כפתור "המשך" נכנס (`pop`), פעיל מיד (אפשר לדלג על חגיגה בלחיצה בכל רגע) | |
| מעבר קלף | slide מימין 240ms | `base` |
| קלף מילים | כרטיסים נכנסים stagger 60ms; אין ניגון אוטומטי של שורות; השמעה בלחיצה בלבד, וכפתור "השמע הכל" (`Button secondary sm`) מנגן ברצף עם הדגשה | |
| קלף רצף | להבה scale 0.6→1.15→1 (`pop`) 600ms + ספירה N−1→N; נקודת היום "נצבעת" ב-`xp` | `sfx.streak`, `haptic.success` |
| שיא רצף חדש (7, 30, 100…) | קונפטי מוגדל + בועת סמירה "יש!" | |
- **Reduce motion:** אין קונפטי; Avatar בתמונה סטטית happy; מונה XP מציג את הערך הסופי מיד; כוכב סטטי `scale 0.95→1` (150ms); הכל מתחלף ב-crossfade; להבה סטטית עם מספר חדש.
- ביצועים: Skia canvas יחיד, ≤ 60 חלקיקים, מסיים ומוסר מהעץ (`unmount`) אחרי 1600ms.
- קול: `sfx.lessonComplete` 1800ms; מושתק כשאין SFX.

## 6. Copy (i18n)
| key | טקסט |
|---|---|
| `complete.title.perfect` | מושלם! |
| `complete.title.great` | שיעור הושלם! |
| `complete.title.good` | עשיתם את זה! |
| `complete.title.low` | סיימתם! כל חזרה מחזקת |
| `complete.subtitle.spoke` | דיברתם {n} משפטים בערבית |
| `complete.subtitle.built` | בניתם {n} משפטים בערבית |
| `complete.subtitle.low` | הדברים שנתקעתם בהם יחזרו בתרגול |
| `complete.stat.xp` | XP |
| `complete.stat.accuracy` | דיוק |
| `complete.stat.time` | זמן |
| `complete.xp.bonus` | בונוס מושלם +5 |
| `complete.words.title` | מילים חדשות שלמדת |
| `complete.words.playAll` | השמעת הכול |
| `complete.words.add` | הוסיפו למילים שלי |
| `complete.words.added` | נוסף למילים שלי |
| `complete.streak.title.one` | יום אחד ברצף! |
| `complete.streak.title.other` | {n} ימים ברצף! |
| `complete.streak.first` | היום הראשון ברצף שלכם |
| `complete.streak.record` | שיא חדש! |
| `complete.goal.done` | היעד היומי הושלם: {done}/{goal} XP |
| `complete.goal.progress` | עוד {left} XP ליעד היומי |
| `complete.continue` | המשך |
| `complete.another` | עוד שיעור אחד |
| `complete.mistakes` | תרגול הטעויות |
| `complete.offlineSaved` | נשמר במכשיר |
| `complete.crown.a11y` | התקבל כתר {n} |

## 7. Accessibility
- סדר פוקוס: כותרת (header) → Stat ×3 → (מילים/רצף) → "המשך" → "עוד שיעור". הפוקוס עובר לכותרת בכל קלף.
- הכרזה בעת כניסה: `announceForAccessibility("שיעור הושלם. הרווחתם {xp} XP, דיוק {acc} אחוז")`.
- מונה XP: `accessibilityLabel` קבוע של הערך הסופי (לא מוקרא בספירה).
- קונפטי/Avatar: `importantForAccessibility="no-hide-descendants"`.
- כרטיס מילה: "ערבית: {translit}, פירוש: {he}" + כפתור שמע (תווית "השמעה"); `accessibilityLanguage="ar"` על הטקסט הערבי.
- אין תוכן שנעלם אוטומטי; ללא טיימר. כל ה-Stat ≥ 48dp לא נדרש (לא אינטראקטיבי), כפתורים 56/48.
- ניגודיות: `onXp` על `xp` 9.74; מספר `streakText` על `warningSoft` נבדק ≥ 4.5.
- 200%: Stat ×3 נערמים עמודה; קלף גולל.

## 8. Data
- **קורא:** `LessonResult` מה-session; `streaks`; `user_prefs.dailyGoalMin` + XP היומי; `characters.yaml`.
- **כותב (לפני הצגה, טרנזקציה אחת):** `lesson_progress` (crowns, bestAccuracy, completedAt), `item_state` (FSRS), `event_queue` (`xp_event {amount, source:'lesson', clientId}` אידמפוטנטי), עדכון `streaks` מקומי (יום מקומי לפי TZ מכשיר), פתיחת השיעור הבא.
- **אירועים:** `lesson_completed {lessonId, xp, accuracy, durationMs, perfect, speakCount, newItems}`, `streak_extended {n}`, `daily_goal_reached`, `complete_word_played {itemId}`, `complete_word_added`, `complete_continue_tapped`, `complete_another_tapped`.
- אחסון ההישג/ליגה: P1.

## 9. Acceptance tests (Maestro)
1. סיום שיעור עם 100% → `assertVisible: "מושלם!"` ו-"+15" (או 15 XP) ו-"100%".
2. סיום עם 50% דיוק → `assertVisible: "סיימתם! כל חזרה מחזקת"`; XP = 10 (לא פחות).
3. שיעור עם 3 פריטים חדשים → קלף "מילים חדשות שלמדת" עם 3 שורות; `tapOn` AudioButton → playing.
4. שיעור ראשון היום → קלף רצף מציג "יום אחד ברצף!" ו"היום הראשון ברצף שלכם"; שיעור שני באותו יום → אין קלף רצף.
5. `tapOn: "המשך"` → נחיתה ב-Learn; הצומת הושלם והבא `current`.
6. מצב טיסה: מציג "נשמר במכשיר"; אין שגיאה; XP נכתב ל-`event_queue`.
7. Reduce Motion: אין קונפטי (assert אין Skia canvas), XP מוצג סופי מיד.
8. onboarding: מציג חגיגה קצרה ועובר אוטומטית ל"הרגע אמרת את המשפט הראשון שלך".
