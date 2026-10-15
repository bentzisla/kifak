# Screen Spec · Lesson Complete (סיום שיעור)

> **v1 (ADR 0002):** המסך מציג XP, דיוק ומילים חדשות שנלמדו (+ רצף יומי). אין כתרים, הישגים, הקפאות רצף, קונפטי או מבחנים — מחוץ להיקף v1.

**Tier:** T2 · **מקורות:** [ADR 0002](../adr/0002-v1-reliability-first.md), [01-product-spec §3, §4](../01-product-spec.md), [03-design-system §6, §8, §11](../03-design-system.md)

## 1. Purpose
לחגוג את ההשלמה, להציג את מה שנלמד ולהשאיר רצון ל"עוד שיעור אחד" — ללא אשמה, גם כשהדיוק נמוך.

## 2. Entry / Exit
- **כניסה:** `/lesson/[lessonId]/complete` (replace של נגן השיעור). מקבל `LessonResult` מ-`session.finish()`: `{ xp, accuracy, durationMs, newItemsLearned[], srsUpdates[], streakBefore, streakAfter, dailyGoal{done,goal}, speakCount, perfect }`.
- **יציאה:** "המשך" → `/(tabs)/learn` (עדכון השורה והדגשת השיעור הבא, [learn-path.md §5]); ב-`onboarding` → `/(tabs)/learn` (חגיגת "היום הראשון"); ב-`review` → `/(tabs)/practice`. "עוד שיעור" (כפתור משני) → השיעור הבא ישירות.
- אסור לחזור לנגן (gesture disabled); back = "המשך".

## 3. Layout
מסך מורכב מ"קלפים" ברצף (`CompletePager`): כל קלף מסך מלא, מתקדם אוטומטית/בלחיצה "המשך". קלפים מוצגים רק אם רלוונטיים.
```
קלף 1 · חגיגה
┌──────────────────────────────────────────┐
│   CharacterAvatar celebrate (lg 200, סטטי) │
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
│ Card raised ×N (≤ 7): ArabicText arM      │
│   + תרגום heSmall + AudioButton inline     │
│ [ המשך ]                                   │
קלף 3 · רצף (רק בשיעור הראשון של היום)
│ StreakFlame lg 96  + "N" גדול (extending)  │
│ heH2 "N ימים ברצף!"                        │
│ שורת 7 ימים: ● ● ● ○ ○ ○ ○ (היום מודגש)    │
│ GoalRing: "יעד יומי: 10/10 XP ✓"           │
│ [ המשך ]                                   │
```
- **לוח אחד אם אין קלפים נוספים:** קלף 1 בלבד, כפתור "המשך" ישירות.
- כפתור משני "עוד שיעור" (`secondary`, מתחת ל"המשך") מופיע בקלף האחרון.
- **רקע:** `bg`; בקלף 1 גרדיאנט עדין `primarySoft`→`bg` (50%/100% גובה) + StitchBorder עליון 8dp; בקלף 3 `warningSoft`→`bg`.
- דמות לפי הקשר: סמירה כברירת מחדל; דמות היחידה (אבו סמיר ביחידת שוק) בשיעורי "מהחיים".

### 3.1 תוכן לפי ביצוע
> עמודת ה-XP להלן היא כללי v1. ה-XP שנצבר בפועל נקבע לפי **XP v2** ([ADR 0008](../adr/0008-retention-and-challenge.md) §5; `lessonXpV2` ב-`packages/core/src/progress/xp.ts`): 10, +5 ב-100%, +1 לכל תרגיל הפקה נכון בניסיון ראשון (עד +5), ו-2 על חזרה על שיעור שהושלם לפני פחות מ-24 שעות ב-95% ומעלה. טקסט הקלפים לא השתנה.

| תנאי | כותרת קלף 1 | איור | XP |
|---|---|---|---|
| `accuracy ≥ 100%` (perfect) | "מושלם!" | celebrate | 10 + 5 בונוס |
| `accuracy ≥ 80%` | "שיעור הושלם!" | celebrate | 10 + 2/דיבור |
| `accuracy 60–79%` | "עשיתם את זה!" | happy | 10 |
| `accuracy < 60%` | "סיימתם! כל חזרה מחזקת" | happy + `heBody` "הדברים שנתקעתם בהם יחזרו בתרגול" | 10 (**XP לא מופחת על טעויות**) |
אין "לא עברת": כל השלמה = הצלחה.

## 4. States
| מצב | התנהגות |
|---|---|
| **טעינה** | אין (נתונים מקומיים, חישוב < 100ms). `finish()` מחזיר לפני ניווט. |
| **ריק** | אין מילים חדשות → דילוג על קלף 2. לא שיעור ראשון היום → דילוג על קלף 3. |
| **שגיאה (שמירה)** | התקדמות נשמרת מקומית (SQLite) בטרנזקציה אחת; כשל כתיבה: Toast `error` "השמירה נכשלה. נסו שוב." ו-retry אוטומטי; אין חסימה של "המשך". |
| **אופליין** | זהה — הכול מקומי; אין חסימה. |
| **onboarding** | קלף 1 קצר (1.5s אוטומטי), בלי Stat, ללא קלפים נוספים → Learn. |
| **מצב שקט (no-mic/no-audio)** | מציג "שיעור שקט" ללא "דיברתם X משפטים" (מחליף: "בניתם X משפטים"). |
| **רצף שנשבר** | קלף 3 מציג `StreakFlame` מתחיל מחדש: "היום הראשון ברצף שלכם" (ללא אשמה). |

## 5. Interactions & motion — כוריאוגרפיה (ציר זמן)
| t (ms) | אירוע | טוקן |
|---|---|---|
| 0 | מסך נכנס (fade 150), הפטיקה `success`, `sfx.lessonComplete` מתחיל | `fast` |
| 0–300 | איור הדמות נכנס (scale 0.6→1, `pop`) | `pop` |
| 150 | כותרת "שיעור הושלם!" `pop` | |
| 500 | 3 `Stat` נכנסים בהחלקה אחד אחרי השני (stagger 120ms, `pop`) | |
| 600–1200 | מונה XP סופר מ-0 ל-N (`withTiming` 600ms `standard`, tabular-nums), טיק `sfx.tick` כל 3 XP (מוגבל ל-8 טיקים), `haptic.selection` כל 5 XP | |
| 1200 | כפתור "המשך" נכנס (`pop`), פעיל מיד (אפשר לדלג על החגיגה בלחיצה בכל רגע) | |
| מעבר קלף | slide מימין 240ms | `base` |
| קלף מילים | כרטיסים נכנסים stagger 60ms; אין ניגון אוטומטי של שורות; השמעה בלחיצה בלבד, וכפתור "השמע הכל" (`Button secondary sm`) מנגן ברצף | |
| קלף רצף | להבה scale 0.6→1.15→1 (`pop`) 600ms + ספירה N−1→N; נקודת היום "נצבעת" ב-`xp` | `sfx.streak`, `haptic.success` |
- **Reduce motion:** איור סטטי; מונה XP מציג את הערך הסופי מיד; `scale 0.95→1` (150ms); הכל מתחלף ב-crossfade; להבה סטטית עם מספר חדש.
- **UX 1.4 · חגיגה:** מספר ה-XP בתג סופר מ-0 עד ערך השיעור ב-600ms (האטה בסוף, `tabular-nums` כדי שהרוחב לא יקפוץ), ו-`Celebration` פורס פעם אחת, מרגע העלייה, שתים-עשרה כוכבות `Star8` (צבעי `xp`, `primary`, `secondary`) שעפות מהתג ודועכות ב-700ms, יחד עם haptic הצלחה. בכישלון (נקודת ביקורת או מבחן יחידה שלא עברו) אין פיצוץ ואין haptic. ב-reduce motion: המספר הסופי מיד ואין כוכבות. שורת "הרצף הכי ארוך בשיעור" נשארת.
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
| `complete.streak.title.one` | יום אחד ברצף! |
| `complete.streak.title.other` | {n} ימים ברצף! |
| `complete.streak.first` | היום הראשון ברצף שלכם |
| `complete.streak.record` | שיא חדש! |
| `complete.goal.done` | היעד היומי הושלם: {done}/{goal} XP |
| `complete.goal.progress` | עוד {left} XP ליעד היומי |
| `complete.continue` | המשך |
| `complete.another` | עוד שיעור אחד |
| `complete.offlineSaved` | נשמר במכשיר |
| `complete.longestRun` | הרצף הכי ארוך בשיעור: {n} תשובות נכונות ברצף (מוצג מ-3 ומעלה, `heSmall` עם אייקון להבה, מתחת ל-Stat) |

## 7. Accessibility
- סדר פוקוס: כותרת (header) → Stat ×3 → (מילים/רצף) → "המשך" → "עוד שיעור". הפוקוס עובר לכותרת בכל קלף.
- הכרזה בעת כניסה: `announceForAccessibility("שיעור הושלם. הרווחתם {xp} XP, דיוק {acc} אחוז")`.
- מונה XP: `accessibilityLabel` קבוע של הערך הסופי (לא מוקרא בספירה).
- איור הדמות: `importantForAccessibility="no-hide-descendants"`.
- כרטיס מילה: "ערבית: {translit}, פירוש: {he}" + כפתור שמע (תווית "השמעה"); `accessibilityLanguage="ar"` על הטקסט הערבי.
- אין תוכן שנעלם אוטומטי; ללא טיימר. כל ה-Stat ≥ 48dp לא נדרש (לא אינטראקטיבי), כפתורים 56/48.
- ניגודיות: `onXp` על `xp` 9.74; מספר `streakText` על `warningSoft` נבדק ≥ 4.5.
- 200%: Stat ×3 נערמים עמודה; קלף גולל.

## 8. Data
- **קורא:** `LessonResult` מה-session; `streaks` (current, longest, last_day); `user_prefs.dailyGoalMin` + XP היומי; `characters.yaml`.
- **כותב (לפני הצגה, טרנזקציה אחת):** `lesson_progress` (bestAccuracy, completedAt), `item_state` (FSRS), `xp_log` (`{amount, source:'lesson', clientId}` אידמפוטנטי), עדכון `streaks` מקומי (יום מקומי לפי TZ מכשיר), פתיחת השיעור הבא.
- אין אירועי analytics ב-v1 (ADR 0002); רק דיווחי שגיאות שהאפליקציה שולחת ל-`POST /v1/client-errors` של ה-Worker (ללא Sentry ובלי SDK חיצוני; [02-architecture §1](../02-architecture.md)).

## 9. Acceptance tests (Maestro)
1. סיום שיעור עם 100% → `assertVisible: "מושלם!"` ו-"+15" (או 15 XP) ו-"100%".
2. סיום עם 50% דיוק → `assertVisible: "סיימתם! כל חזרה מחזקת"`; XP = 10 (לא פחות).
3. שיעור עם 3 פריטים חדשים → קלף "מילים חדשות שלמדת" עם 3 שורות; `tapOn` AudioButton → playing.
4. שיעור ראשון היום → קלף רצף מציג "יום אחד ברצף!" ו"היום הראשון ברצף שלכם"; שיעור שני באותו יום → אין קלף רצף.
5. `tapOn: "המשך"` → נחיתה ב-Learn; השיעור הושלם והשיעור הבא הופך ל-`current` (השאר נעולים).
6. מצב טיסה: אין שגיאה; XP נכתב ל-`xp_log` המקומי.
7. Reduce Motion: XP מוצג סופי מיד, ללא מעברי slide.
8. onboarding: מציג חגיגה קצרה ועובר אוטומטית ל"הרגע אמרת את המשפט הראשון שלך" ומשם ל-Learn.
