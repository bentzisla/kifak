# Screen Spec · Lesson Player (נגן השיעור)

**Tier:** T2 · **מקורות:** [01-product-spec §3](../01-product-spec.md), [02-architecture §3, §5](../02-architecture.md), [05-content-schema §2](../05-content-schema.md), [04-curriculum §4](../04-curriculum.md), [03-design-system](../03-design-system.md)

## 1. Purpose
לאפשר למשתמש להשלים שיעור של 12–16 תרגילים (3–5 דקות) בזרימה רציפה: תרגיל → "בדיקה" → משוב מיידי → "המשך".

## 2. Entry / Exit
- **כניסה:** `/lesson/[lessonId]` (Expo Router, `fullScreenModal`, `gestureEnabled:false`). פרמטרים: `mode = normal | onboarding | review | mistakes`. מ-Learn (צומת), Practice (חזרה חכמה), Onboarding (`onb.1`).
- `buildSession(lesson, srsState, userPrefs)` ([02 §3]) מחזיר רשימת תרגילים אחרי: הזרקת SRS בעמדות 4, 8, 12; החלפת no-mic/no-audio; חישוב tier תעתיק לכל פריט.
- **יציאה:** סיום → `/lesson/[lessonId]/complete` ([lesson-complete.md](lesson-complete.md)). יציאה ביוזמה → §6 "זרימת יציאה". Deep link: אין (פנימי בלבד).
- התקדמות באמצע נשמרת (`session_snapshot` ב-SQLite) ומאפשרת "המשך" ל-24 שעות.

## 3. Layout — מסגרת (`LessonChrome`)
```
┌──────────────────────────────────────────┐
│ [✕]  [════ ProgressBar lesson ══════]  [♥5]│  ← 56dp; ✕ בקצה start (ימין)
├──────────────────────────────────────────┤
│  heH3  הנחיית התרגיל (יישור start)        │
│                                          │
│            אזור תרגיל (גולל אם צריך)       │
│                                          │
├──────────────────────────────────────────┤  ← bar תחתון קבוע, bg + safe-bottom
│ [ Button lg: בדיקה ]   (disabled→primary) │
└──────────────────────────────────────────┘
        ↑ FeedbackSheet עולה מעל התחתון
```
**הערה:** ✕ ב-RTL ממוקם בקצה **start (ימין)**, ה-`HeartCounter` בקצה `end` (שמאל), `ProgressBar` ביניהם (ממלא מימין לשמאל). `HeartCounter` מוסתר ב-`onboarding` וב-P0 (מוצג מ-P1).
- אזור התוכן: `gutter` 20, מרווח עליון 16 מההנחיה.
- כפתור "בדיקה": `primary lg`, disabled עד שיש קלט תקף. אחרי בדיקה הוא מוחלף ב-`FeedbackSheet` (הכפתור שם הוא "המשך").
- **רקע במסך תרגיל:** `bg` נקי, ללא מרקם.
- כל ערבית ב-`ArabicText` (tier לפי פריט); כל ערבית ניתנת ללחיצה להשמעה (`playable`), לחיצה ארוכה על מילה = popover (תרגום + תעתיק + "הוסף למילים שלי").

---

## 3.1 פריסות לפי סוג תרגיל (P0)

### A. `intro_card`
```
        [ CharacterAvatar sm (אופציונלי, talking בזמן שמע) ]
   ┌───────────── Card raised ─────────────┐
   │   (תג "חדש!" Chip xp — פינה start)     │
   │            كيفك؟            ← arXL     │
   │          כִּיפַכּ؟          ← trL      │  (T3/T2 חדש = גלוי; T1/T0 חדש = גלוי כי פריט חדש)
   │          מה שלומך?         ← heBodyStrong
   │   [AudioButton normal 64] [slow 48]    │
   │   (אם byGender: שורת "לזכר/לנקבה" Chip) │
   │   (אם msaContrast: Card "🚫 בספרותית…") │
   └────────────────────────────────────────┘
   [ המשך ]   ← במקום "בדיקה"; אין משוב
```
- שמע אוטומטי **פעם אחת** בכניסה (אלא אם `no-audio` או reduce-voice).
- אין נכון/שגוי; כפתור "המשך" פעיל מיד. הפריט נרשם "נחשף" (FSRS: first exposure, לא review).
- כרטיס "🚫 בספרותית…" (msaContrast) = `Card soft`, אייקון 🚫 דקורטיבי + טקסט, ללא ערבית ספרותית בגוף (רק ב-`msaContrast.ar` כמסומן) — [00 §3.4].

### B. `listen_select` (שמע → בחירת עברית)
```
  heH3 "מה שמעתם?"
  [      AudioButton normal  96dp (מרכז)      ]
  [ 🐢 slow 48 ]  [ הצג תעתיק ] (אם tier≥T2: Chip)
  OptionCard (he) ×3–4  — עמודה, 8dp
```
- שמע מתנגן אוטומטית פעם אחת; האפשרויות בעברית (`heBody`). בחירה = `selected`; "בדיקה" פעיל.
- ב-`no-audio`: מוחלף ב-`read_select` (מציג את הערבית `ArabicText` במקום AudioButton).

### C. `translate_select` (עברית → בחירת ערבית)
```
  heH3 "איך אומרים:"   heH2 "מה שלומך?" (עם AudioButton קטן? לא — אין שמע בהנחיה)
  OptionCard (ar) ×3–4 : ArabicText arM + תעתיק לפי tier, בלחיצה על האייקון inline: שמע
```
- לחיצה על האפשרות = בחירה בלבד; **נגן מילולי נפרד** (`AudioButton inline` בתוך האפשרות, hit 48) מנגן ללא בחירה.

### D. `tile_build` (בניית משפט ערבי מ-Tiles)
```
  heH3 "תרגמו לערבית"
  [Avatar sm talking] ┌ SpeechBubble: heH2 "אני רוצה קפה" ┐ [AudioButton inline: —]
  ── AnswerRow ────────────────────────────── (שורות רקועות 2dp, גובה Tile 56)
  [ بدّي ][ قهوة ]                (Tile ראשון = ימני)
  ── TileBank ───────────────────── (bgSunken, radius lg, padding 12)
  [ شكراً ][ بدّي ][ قهوة ][ وين ][ لو سمحت ]
```
- מספר Tiles = מילות התשובה + `distractors` (עד 4). הדיסטרקטורים נראים זהה לחלוטין לנכונים.
- לחיצה על Tile בבנק → עף לשורת התשובה (`settle`) + `sfx.tilePlace` + `haptic.medium`; חריץ מנוקד נשאר. לחיצה על Tile בשורה → חוזר.
- גרירה אופציונלית (reorder בתוך AnswerRow); `Tile` בגרירה `scale 1.06 + shadowMd` + `haptic.selection` בכל החלפת עמדה.
- "בדיקה" פעיל כשיש ≥ 1 Tile. אין תקרת Tiles. תחת לחיצה אין הקראה אוטומטית של Tile; נגיעה ארוכה = popover תרגום.
- עם `tier ≥ T2` Tile ערבי מציג תעתיק קטן (`trS`) מתחת באותו face (גובה 72); ב-T1/T0 ללא.
- סדר הערבוב קבוע (seed=exerciseId). RTL: ראו [03 §9.3].
- `tile_build_he` (P1): מבנה זהה, הפוך (Tiles בעברית, `heBody`, הנחיה ערבית עם AudioButton).

### E. `type_ar` (הקלדה בערבית)
```
  heH3 "כתבו בערבית"   heH2 "תודה רבה"
  ┌ TextField (RTL, arM, bgSunken, radius md, 2dp border→primary בפוקוס) ┐
  [ ⌨ הצג מקשים ] (P1)   [ לא יודע/ת → "דלגו" ghost ]
```
- המקלדת מופיעה אוטומטית; ה"בדיקה" נעוץ מעל המקלדת (`KeyboardStickyView`). הנחיה "החליפו למקלדת ערבית" אם `Keyboard.getInputLanguage` אינו ערבית (Toast חד-פעמי).
- התאמה סלחנית לפי [05 §answer-match]: מקבל `almost` (≤ 1 עריכה ל-6 תווים) עם הצגת הפרש.
- כפתור "לא יודע/ת" → נחשב `wrong` ללא ענישה נוספת + מציג תשובה (מפחית לחץ).
- `type_translit` / `listen_type` (P1): אותה פריסה.

### F. `match_pairs` (4–5 זוגות)
```
  heH3 "התאימו כל מילה לפירוש שלה"
  עמודה ימין (ערבית)      עמודה שמאל (עברית)
  [ ﻣﻨﻴﺢ  ]              [ בסדר גמור ]
  [ ﻛﺘﻴﺮ  ]              [ מאוד ]
  ...    ערבית: ArabicText arS + trS לפי tier   (Tile 56dp, 12dp בין שורות)
```
- אין כפתור "בדיקה": כל זוג נבדק מיד. בחירת שני Tiles (אחד מכל עמודה) → התאמה נכונה: שניהם `success` + ✓ + נעלמים (`pop`→fade 240ms), `sfx.matchPair`, `haptic.success`; שגויה: שניהם `error` + ✕ + shake קל 200ms, חוזרים אחרי 500ms, `haptic.error`.
- ללחיצה על Tile ערבי מנגן שמע (הבחירה נשארת פעילה).
- שגיאות בתרגיל: ספירה — **שגיאה ראשונה** = כבר "לא מושלם" (דיוק); `heart` יורד פעם אחת לכל תרגיל, לא לכל זוג (P1).
- נגמרו כל הזוגות → משוב קצר אוטומטי (`correct` Sheet) עם "המשך". אם היו שגיאות → Sheet `almost`/"סיימנו!" ללא הצגת תשובה.

### G. `speak` (אמירה בקול)
```
  heH3 "אמרו בקול"
  ┌ Card raised ──────────────────────────┐
  │   مرحبا، كيفك؟     ← arXL              │
  │   מַרְחַבַּא, כִּיפַכּ?  ← trL (לפי tier)   │
  │   "שלום, מה שלומך?"  ← heSmall         │
  │   [AudioButton normal] [slow]          │
  └───────────────────────────────────────┘
        [ MicButton lg  80dp ]       ← מצבים [03 §11.2.1]
     "לחצו, אמרו, לחצו שוב"  heSmall
     [ לא יכול/ה לדבר עכשיו ]  ghost (§4.1)
```
- מצבים: `idle` → `listening` (VAD/8s) → `processing` (<1.5s p75) → `result-pass` / `result-almost` / `result-fail`.
- `pass` (≥ 0.8): FeedbackSheet `correct` (+2 XP דיבור). `almost` (0.5–0.8): Sheet `almost`, **מילים שלא זוהו** בתפר-רץ + "נסו שוב" או "המשך". `fail` (<0.5): "לא שמענו טוב — נסו שוב" (MicButton → idle); אחרי **2 כשלונות**: מופיעה הצעה "לדלג על דיבור ל-15 דקות?" (`Card` בין ה-Mic ל-"בדיקה") — [02 §5]; ללא ענישה.
- אחרי תוצאה אפשר "שמע את עצמך" (P1) והשוואה לדובר ילידי.
- **אין הקלטת אודיו שמורה** ללא opt-in (Privacy).

### H. `dialogue` (תפקידים)
```
  heH3 "שיחה עם אבו סמיר"
  [Avatar abu_samir md · talking]
  ┌ SpeechBubble char (start): ArabicText + AudioButton ┐
  ┌ SpeechBubble user pending (end, מקווקו): ...      ┐
  ── אזור משימת המשתמש (לפי userTask) ──
  select: OptionCard ×2–3 (ar)   tile_build: TileBank   speak: MicButton
  ── אחרי כל תור: הבועה "מתיישבת" והשיחה גוללת
```
- שורות דמות מתנגנות אוטומטית ברצף (karaoke הדגשה לפי מילה); שורת משתמש = משימה; **משוב אחרי כל שורה משתמש** קצר (✓/✗ במקום Sheet מלא — `Toast`-שורה בתוך השיחה), ו-**Sheet מלא רק בסיום הדיאלוג** עם סיכום שורות ("2 מתוך 3").
- שגיאה בשורת משתמש: מציג תשובה נכונה בבועה ומתקדם (לא חוזר) ; התרגיל כולו מוחזר בסוף אם ≥ 1 שגיאה.
- התצוגה: הבועה האחרונה ב-`arM`; הקודמות מתכווצות ל-`arS` כדי לחסוך גלילה.

### I. `what_would_you_say` (מה תגיד?)
```
  heH3 "מה תגידו?"
  Card soft (סיטואציה): [Avatar char sm]  heBody "הכנסתם לבית קפה וביקשו מכם להזמין. מבקשים קפה."
  OptionCard (ar) ×3–4 : ArabicText arM + תעתיק לפי tier + inline AudioButton
```
- לאחר בדיקה — Sheet מסביר **למה** האפשרויות האחרות לא מתאימות כשיש (`why`).

### פריסות P1 (קצר)
`read_select` = B עם ערבית כתובה במקום שמע; `fill_gap` = משפט ערבי עם "חריץ" (`WordTile ghost`) + 3 אפשרויות Tile מתחת; `speak_respond` = `AudioButton` שאלה + MicButton; `tile_build_he`, `type_translit`, `listen_type` לפי D/E.

---

## 4. States

### 4.1 מצב "ללא מיקרופון" / "ללא שמע"
זמינים כפתורי ghost **בתוך** תרגילי speak / שמע: "לא יכול/ה לדבר עכשיו" ו"לא יכול/ה להקשיב עכשיו" ([01 §3]). בלחיצה: Sheet אישור קצר "כבה דיבור ל: [15 דק' / שעה / עד שאחזור להגדרות]" (ברירת מחדל 15 דק'). `user_prefs.noMicUntil` / `noAudioUntil`.
| מצב | החלפה (מה ש-`buildSession` מבצע) |
|---|---|
| **no-mic** | `speak` → `tile_build` (אותו target, Tiles ערביים; אם 1 מילה → `type_ar`); `speak_respond` → `what_would_you_say`; `dialogue` userTask `speak` → `select`/`tile_build`. אין XP-דיבור (2 XP) — מוחלף ב-0, אך לא נוקשה על 10 XP לשיעור. **המחוון** "מצב ללא דיבור" נשאר ב-chrome (אייקון מיקרופון חצוי 24dp, לחיצה → הפעלה מחדש). |
| **no-audio** | `listen_select` → `read_select`; `listen_type` → `type_ar` עם הנחיה עברית; AudioButton מוסתר/מושבת (אייקון חצוי); `intro_card` ללא ניגון אוטומטי. SFX גם כבויים. |
| **שניהם** | נשאר תוכן קריאה/בנייה בלבד; מוצג Banner חד-פעמי "שיעור שקט — מתאים לכל מקום". |
`דיוק` ו-SRS: תרגילים שהוחלפו נרשמים כ-`review` רגילים אך מסומנים `mode:'silent'` (בלי להעלות קושי FSRS "speak").

### 4.2 הרשאת מיקרופון
- לפני בקשת הרשאה (תרגיל speak ראשון): Modal `info` עם הסבר ערך: "כדי לבדוק את ההגייה שלכם. ההקלטה לא נשמרת." → "אפשר" (פותח הרשאת מערכת) / "לא עכשיו" (מפעיל no-mic ל-15 דק').
- **נדחתה:** MicButton `denied`; לחיצה → Modal "ההרשאה כבויה. פתחו הגדרות או המשיכו בלי דיבור" (`Button primary` "פתיחת הגדרות" + `ghost` "המשך בלי דיבור").

### 4.3 מצבי נגן כלליים
| מצב | התנהגות |
|---|---|
| **טעינה** | פתיחה < 300ms; Skeleton של הנחיה+אזור אם > 300ms. טעינת שמע ברקע; AudioButton `loading` אם לא מוכן. |
| **שגיאת שמע** | AudioButton `error` + Toast "אין שמע לפריט הזה. אפשר להמשיך." (תרגיל לא נחסם). TTS fallback מסומן "קול סינתטי" ([00 §3.7]). |
| **אופליין** | שיעור שהורד פועל; `speak` מוחלף אוטומטית (no-mic זמני "ללא רשת") עם Banner קטן "אין רשת — דיבור מושבת זמנית". |
| **שגיאת STT/timeout** | MicButton → idle + Toast "לא הצלחנו לבדוק. נסו שוב". אחרי 2 — הצעת דילוג. |
| **רקע/חזרה** | האפליקציה לרקע → השהיה, שמע נעצר; חזרה מציגה את התרגיל באותו מצב (Tiles שנבחרו נשמרים). |
| **אחרון** | אחרי תרגיל אחרון (כולל חזרות של שגויים) → Lesson Complete. |
| **הצלחה** | `session.finish()` → events → מסך סיום. |

### 4.4 לבבות (P1) ואינסוף
טעות (`wrong`) = −1 לב (`sfx.heartLoss`, `HeartCounter` lost). `almost` — אין. 0 לבבות → Modal "נגמרו הלבבות" עם שלושה כפתורים: `primary` "תרגול חזרה להרוויח לב" (ללמוד כדי להרוויח), `secondary` "המשך מאוחר יותר" (שומר snapshot), ו-`ghost` "המשך בכל זאת" — **זמין תמיד בסקשנים 1–2** (אין חסימת התקדמות בליבה, [01 §4]); בסקשן 3+ הוא מוסתר עד Super/הרווחת לב.

---

## 5. Feedback Sheet (משוב) — הזרימה המלאה
1. המשתמש לוחץ **"בדיקה"** → הקלט ננעל (`locked`), הכפתור מוחלף בשלב ההערכה (≤ 80ms).
2. `session.submit(answer)` → `{ verdict, feedback, correctAnswer }`.
3. `FeedbackSheet` עולה (`sheet` 320ms): וריאנט לפי verdict ([03 §11.2.2]), `sfx`+`haptic` תואמים ([03 §7, §8]), `CharacterAvatar` (אם מוצג) → `happy`/`sad`.
4. **שגוי:** shake של AnswerRow/OptionCard (240ms), תשובה נכונה מוצגת (`ArabicText` + שמע), "למה?" אם קיים; התרגיל נדחף לסוף התור (**אחרי** השאר), מוצג סימון "עוד ננסה שוב" `heSmall`.
5. **כמעט:** נחשב נכון (+XP), הפרש מודגש; אין חזרה.
6. **נכון:** + "+1" מנצנץ ליד ProgressBar, ProgressBar מתקדם.
7. "המשך" → Sheet יורד (`exit` 150), תרגיל הבא נכנס (`base` slide מימין). אם זה האחרון — מעבר ל-Complete.
- **רצף נכונות:** 3 נכון ברצף → כותרת חגיגית ("שלוש ברצף!" בסיבוב); 5 → שינוי קל של Avatar `happy` ארוך. לא שוברים קצב; אין הודעות אשמה.
- הדיווח "🚩" (P1): Sheet קטן "התשובה שלי צריכה להתקבל" / "טעות בתוכן" → `report_answer` ([04 §7.5]).
- `almost` בתרגילי בחירה: לא קיים (רק הקלדה/דיבור).

---

## 6. זרימת יציאה
- **✕** (כפתור יציאה, 48dp) → `Modal confirm` (לא נסגר בלחיצה על scrim):
  - כותרת: "לצאת מהשיעור?" ; גוף: "ההתקדמות בשיעור הזה תישמר ל-24 שעות." (אם ≥ 1 תרגיל הושלם) / "לא תפסידו כלום." (אם 0).
  - כפתורים: `Button primary` "אני נשאר/ת" (default, ממוקד) ; `Button danger ghost-style` "צא".
  - ב-`onboarding`: גוף "אפשר להמשיך בכל רגע." — "צא" מחזיר ל-`welcome` ומשמר את הבחירות.
- **Android back / החלקת-חזרה iOS:** מושבת (`gestureEnabled:false`), מפעיל את אותו Modal.
- יציאה בפועל: `session_snapshot` נשמר (אינדקס, תור חזרות, תשובות), `lesson_abandoned` נשלח, חזרה ל-Learn **בלי** קנס XP/רצף (רצף לא נשבר).
- **סגירת אפליקציה/קריסה:** `session_snapshot` נכתב אחרי כל "המשך"; פתיחה מחדש מציעה "להמשיך את השיעור?" כ-`Card` ב-Learn.

---

## 7. Interactions & motion — סיכום
| רכיב | אינטראקציה | הפטיקה | צליל | תנועה | Reduce-motion |
|---|---|---|---|---|---|
| Tile → שורה | tap / drag | `medium` | `tilePlace` | `settle` ~320ms | crossfade 150 |
| OptionCard בחירה | tap | `light` | `tap` | `pop` | ללא overshoot |
| בדיקה | tap | `light` | — | 3D press 80ms | נשמר |
| נכון | — | `success` | `correct` | Sheet `sheet` | crossfade Sheet |
| כמעט | — | `warning` | `almost` | Sheet | idem |
| שגוי | — | `error` | `wrong` | Sheet + shake 240ms | הבהוב 2×120ms |
| Mic start/stop | tap | `medium` | `micOn/micOff` | טבעות פועמות | טבעת סטטית + גל-קול סטטי |
| מעבר תרגיל | — | — | — | slide 240ms | crossfade 150 |
| התקדמות | — | — | — | פס 240ms + shimmer | פס מיידי |

## 8. Copy (i18n)
| key | טקסט |
|---|---|
| `lesson.check` | בדיקה |
| `lesson.continue` | המשך |
| `lesson.gotIt` | הבנתי |
| `lesson.skip` | דלגו |
| `lesson.dontKnow` | לא יודע/ת |
| `lesson.exit.title` | לצאת מהשיעור? |
| `lesson.exit.body.progress` | ההתקדמות בשיעור הזה תישמר ל-24 שעות. |
| `lesson.exit.body.none` | לא תפסידו כלום. |
| `lesson.exit.stay` | אני נשאר/ת |
| `lesson.exit.leave` | צא |
| `lesson.prompt.listenSelect` | מה שמעתם? |
| `lesson.prompt.translateSelect` | איך אומרים: |
| `lesson.prompt.tileBuild` | תרגמו לערבית |
| `lesson.prompt.typeAr` | כתבו בערבית |
| `lesson.prompt.matchPairs` | התאימו כל מילה לפירוש שלה |
| `lesson.prompt.speak` | אמרו בקול |
| `lesson.prompt.whatWouldYouSay` | מה תגידו? |
| `lesson.prompt.dialogue` | שיחה עם {name} |
| `lesson.intro.new` | חדש! |
| `lesson.intro.msaContrast` | בספרותית אומרים {ar}. בדיבור לא. |
| `lesson.audio.play` | השמעה |
| `lesson.audio.slow` | השמעה איטית |
| `lesson.audio.error` | אין שמע לפריט הזה. אפשר להמשיך. |
| `lesson.audio.synthetic` | קול סינתטי |
| `lesson.mic.tapToStart` | לחצו, אמרו, לחצו שוב |
| `lesson.mic.listening` | מקליט |
| `lesson.mic.processing` | בודק את ההגייה |
| `lesson.mic.retry` | לא שמענו טוב, נסו שוב |
| `lesson.mic.error` | לא הצלחנו לבדוק. נסו שוב. |
| `lesson.mic.skipOffer` | לדלג על דיבור ל-15 דקות? |
| `lesson.mic.cantSpeak` | לא יכול/ה לדבר עכשיו |
| `lesson.mic.cantListen` | לא יכול/ה להקשיב עכשיו |
| `lesson.mic.permission.title` | נשתמש במיקרופון |
| `lesson.mic.permission.body` | כדי לבדוק את ההגייה שלכם. ההקלטה לא נשמרת. |
| `lesson.mic.permission.allow` | אפשר |
| `lesson.mic.permission.later` | לא עכשיו |
| `lesson.mic.denied.title` | ההרשאה כבויה |
| `lesson.mic.denied.body` | פתחו הגדרות או המשיכו בלי דיבור. |
| `lesson.mic.denied.open` | פתיחת הגדרות |
| `lesson.mic.denied.continue` | המשך בלי דיבור |
| `lesson.silentMode.banner` | שיעור שקט, מתאים לכל מקום |
| `lesson.noMic.chip` | מצב ללא דיבור |
| `lesson.offline.noSpeak` | אין רשת. דיבור מושבת זמנית. |
| `lesson.feedback.correct.1..4` | נכון! / בול! / מצוין! / יפה מאוד! |
| `lesson.feedback.almost.title` | כמעט! |
| `lesson.feedback.almost.diff` | שימו לב לכתיב: |
| `lesson.feedback.wrong.1..3` | לא בדיוק / כמעט שם / עוד נתקן את זה |
| `lesson.feedback.correctAnswer` | התשובה הנכונה: |
| `lesson.feedback.why` | למה? |
| `lesson.feedback.retryLater` | עוד ננסה את זה שוב בהמשך |
| `lesson.feedback.streak3` | שלוש ברצף! |
| `lesson.feedback.dialogueSummary` | {ok} מתוך {total} שורות נכונות |
| `lesson.hearts.empty.title` | נגמרו הלבבות |
| `lesson.hearts.empty.practice` | תרגול חזרה להרוויח לב |
| `lesson.hearts.empty.later` | המשך מאוחר יותר |
| `lesson.hearts.empty.continue` | המשך בכל זאת |
| `lesson.report.title` | דיווח על התרגיל |
| `lesson.report.accept` | התשובה שלי צריכה להתקבל |
| `lesson.report.error` | טעות בתוכן |
| `lesson.word.addToMine` | הוסיפו למילים שלי |

## 9. Accessibility
- **סדר פוקוס:** ✕ → ProgressBar (value) → הנחיה → [אזור תרגיל, בסדר קריאה RTL] → "בדיקה". אחרי בדיקה הפוקוס עובר לכותרת ה-Sheet; אחרי "המשך" — להנחיית התרגיל החדש.
- **תוויות:** הנחיה `accessibilityRole="header"`. `OptionCard` `radio` + `selected`. `WordTile` `button`, תווית "{translit-he}, ערבית. פירוש: {he}"; במצב ממוקם: "…, במקום {n} מתוך {m}". AnswerRow `accessibilityLabel` "תשובה: …" ומתעדכן. כל טקסט ערבי: `accessibilityLanguage="ar"` (כשמוצג כטקסט) — ללא תווי בקרה.
- **Sheet:** `liveRegion=assertive` + `announceForAccessibility("נכון")`/"לא בדיוק. התשובה הנכונה: …"; הצבע לא לבדו (✓/≈/✕ + טקסט).
- **גרירה:** חלופה — tap (תמיד); קורא מסך: Tile ב-bank "לחצו פעמיים להוספה לתשובה"; ב-AnswerRow "לחצו פעמיים להסרה".
- **MicButton:** לחיצה=התחל, לחיצה=סיום (ללא החזקה), הכרזה "מקליט"/"בודק".
- **Dynamic Type 200%:** הנחיה/Tile מתרחבים; TileBank גולל אנכית; ה"בדיקה" נשאר sticky תחתון; הערבית בתקרה ×1.6; פס עליון נשבר ל-2 שורות מ-150%.
- **מצב תנועה מופחתת, צבע-עיוורון:** לפי [03 §2.5, §6.6].
- **יעדי מגע:** כל Tile ≥ 56dp, אפשרויות ≥ 64dp, ✕ 48dp.
- **שמע אוטומטי:** כשקורא-מסך פעיל — אין ניגון אוטומטי; כפתור שמע ייעודי.

## 10. Data
- **קורא:** `content_pack` (lesson, lexicon), `item_state` (FSRS, `translitTier`), `user_prefs {noMicUntil, noAudioUntil, hapticsOn, sfxOn, genderForAddress, arabicFontScale, translitLock}`, `session_snapshot`.
- **כותב:** `session_snapshot` (אחרי כל "המשך"), `event_queue` (`xp_event`, `exercise_attempt`), `item_state` (FSRS review: correct=Good, correct בפחות מ-2 שניות=Easy, almost=Hard, wrong=Again), `speech_attempts` (transcript+score; אודיו רק opt-in), `lesson_progress` בסיום.
- **Zustand `lessonSessionStore`:** `{ queue, index, answer, verdict, locked, hearts, correctCount, startedAt }`.
- **אירועים:** `lesson_started`, `exercise_shown {kind, itemId, tier}`, `exercise_answered {kind, verdict, ms, attempts}`, `audio_played {itemId, speed}`, `speak_attempt {score, passed}`, `speak_skip_offered/accepted`, `no_mic_enabled {minutes}`, `no_audio_enabled`, `word_long_press {itemId}`, `word_added_to_mine`, `report_answer {exerciseId, type}`, `lesson_abandoned {index}`, `lesson_completed`.

## 11. Acceptance tests (Maestro)
1. פתיחת שיעור: `assertVisible: ProgressBar`; `intro_card` → `tapOn: "המשך"` מתקדם ללא "בדיקה".
2. `tile_build`: לחיצה על 2 Tiles נכונים בסדר → "בדיקה" פעיל → `tapOn: "בדיקה"` → `assertVisible: "נכון!"|"בול!"|…` ו-Sheet ירוק עם ✓.
3. `tile_build` שגוי: סדר הפוך → Sheet `wrong` מציג "התשובה הנכונה:"; אחרי "הבנתי" התרגיל מופיע שוב בסוף השיעור.
4. `listen_select`: לחיצה על AudioButton → מצב playing; בחירה שגויה → Sheet; `no-audio` → תרגיל מוצג כ-`read_select` (אין AudioButton).
5. `speak`: `tapOn: MicButton` → `assertVisible: "מקליט"` → `tapOn` שוב → `processing` → תוצאה (mock STT = pass) → Sheet `correct`.
6. `speak` כשל ×2 → מופיעה "לדלג על דיבור ל-15 דקות?"; אישור → התרגיל מוחלף ב-`tile_build`.
7. מיקרופון נדחה → `denied` + Modal; "המשך בלי דיבור" → כל ה-`speak` בשיעור מוחלפים.
8. יציאה: `tapOn: ✕` → Modal; "אני נשאר/ת" סוגר; "צא" → Learn; חזרה לשיעור מציעה "להמשיך".
9. RTL: Tile ראשון שנבחר מופיע בצד ימין של AnswerRow (screenshot).
10. 200% Dynamic Type + Reduce Motion: שיעור שלם ניתן להשלמה; "בדיקה" גלוי בכל תרגיל; אין shake (הבהוב מסגרת).
