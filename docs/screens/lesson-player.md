# Screen Spec · Lesson Player (נגן השיעור)

> **v1 (ADR 0002, מתוקן ב-[ADR 0003](../adr/0003-typing-speech-guided-path.md)):** השיעור רץ בדיוק כפי שנכתב; תשובה שגויה חוזרת בסוף. תרגילי הקלדה (`type_ar`, `listen_type`) חזרו, עם מתג שיטת קלט (ערבית / תעתיק) וסיוע בטעויות הקלדה קטנות. דיבור = בדיקת STT אופציונלית, תמיד עם "אמרתי נכון" ועם נפילה שקטה ל"הקלט והשווה".

> **סטטוס (2026-10-15):** הפסקה שלמעלה היא ניסוח v1; גוברים עליה [ADR 0004](../adr/0004-on-device-speech-recognition.md) (זיהוי דיבור במכשיר; אין `stt-proxy`), [ADR 0008](../adr/0008-retention-and-challenge.md) (עד 3 חימומי SRS בתחילת שיעור, טרנספורמציות קושי), [ADR 0014](../adr/0014-story-player.md) (תרגיל `story` ונגן סיפור; `dialogue` נשאר לתפקידים) ו-[ADR 0005](../adr/0005-learner-feedback-explanations-levels.md) (`tip_card`, `explainHe`). בדיקות הקבלה בסוף המסמך הן תרחישים לבדיקה ידנית ול-Playwright (`apps/mobile/e2e`); אין Maestro.

**Tier:** T2 · **מקורות:** [ADR 0002](../adr/0002-v1-reliability-first.md), [ADR 0003](../adr/0003-typing-speech-guided-path.md), [01-product-spec §3](../01-product-spec.md), [02-architecture §3, §5](../02-architecture.md), [05-content-schema §2](../05-content-schema.md), [04-curriculum §4](../04-curriculum.md), [03-design-system](../03-design-system.md)

## 1. Purpose
לאפשר למשתמש להשלים שיעור של 12–16 תרגילים (3–5 דקות) בזרימה רציפה: תרגיל → "בדיקה" → משוב מיידי → "המשך".

## 2. Entry / Exit
- **כניסה:** `/lesson/[lessonId]` (Expo Router, `fullScreenModal`, `gestureEnabled:false`). פרמטרים: `mode = normal | onboarding | review`. מ-Learn (שורת שיעור), Practice (חזרה חכמה), Onboarding (`onb.1`).
- `buildSession(lesson, userPrefs)` ([02 §3]) מחזיר את תרגילי השיעור **כפי שנכתבו**, אחרי החלפת no-mic/no-audio בלבד; אין הזרקת SRS ואין תרגילים מחושבים. מצב `review` מקבל רשימה מוכנה מ-Practice ([practice.md §5](practice.md)).
- **יציאה:** סיום → `/lesson/[lessonId]/complete` ([lesson-complete.md](lesson-complete.md)). יציאה ביוזמה → §6 "זרימת יציאה". Deep link: אין (פנימי בלבד).
- התקדמות באמצע נשמרת (`session_snapshot` ב-SQLite) ומאפשרת "המשך" ל-24 שעות.

## 3. Layout — מסגרת (`LessonChrome`)
```
┌──────────────────────────────────────────┐
│ [✕]  [════ ProgressBar lesson ═══════════] │  ← 56dp; ✕ בקצה start (ימין)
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
**הערה:** ✕ ב-RTL ממוקם בקצה **start (ימין)**, `ProgressBar` ממלא את שאר השורה (מימין לשמאל). הכותרת העליונה כוללת רק התקדמות ויציאה — אין מונה לבבות/אנרגיה (ADR 0001); הרצף מוצג ב-Learn ובמסך הסיום.

**מונה (UX 1.4):** בקצה ה-end (שמאל) של השורה, אחרי ה-`ProgressBar`, `heCaption textSecondary` עם `tabular-nums`: "{בוצעו}/{סה״כ}" של התרגילים הנבדקים (`completedGraded/totalGraded`, `testID="lesson-counter"`); מוסתר כשאין תרגילים נבדקים.
- אזור התוכן: `gutter` 20, מרווח עליון 16 מההנחיה.
- כפתור "בדיקה": `primary lg`, disabled עד שיש קלט תקף. אחרי בדיקה הוא מוחלף ב-`FeedbackSheet` (הכפתור שם הוא "המשך").
- **רקע במסך תרגיל:** `bg` נקי, ללא מרקם.
- כל ערבית ב-`ArabicText` (וריאנט לפי מתג התעתיק הגלובלי, [03 §10]); כל ערבית ניתנת ללחיצה להשמעה (`playable`), לחיצה ארוכה על מילה = popover (תרגום + תעתיק + שמע).

**ההסבר הקודם.** אחרי כרטיס שאינו תרגיל (`tip_card`, `grammar_tip`, `intro_card`) הנגן זוכר אותו (בלי לגעת במנוע). בתרגיל שמיד אחריו מופיע מעל התרגיל צ'יפ `ההסבר הקודם` (בכרטיס היכרות: `הכרטיס הקודם`; בלי חץ, כי הצ'יפ לא מנווט אחורה אלא פותח את הכרטיס לקריאה בלבד), ובשורה העליונה, בין ✕ לפס ההתקדמות, מופיע כפתור נורה (`lightbulb`, 48dp) בכל תרגיל מאוחר יותר בשיעור. שניהם פתוחים רק במצב מענה, לא בזמן משוב. לחיצה פותחת גיליון תחתון (`ExplanationSheet`) שמציג את הכרטיס לקריאה בלבד, עם השמעה פעילה, וכפתור "הבנתי, ממשיכים" מקובע מתחת לאזור הגלילה ומעל סרגל הניווט של המערכת. Android Back סוגר את הגיליון ולא את השיעור. סגירה לא משנה דבר: לא המיקום, לא ההתקדמות, לא הדיוק ולא הניסיונות. חלון התרגום של מילה נסגר כל עוד הגיליון פתוח.

---

## 3.1 פריסות לפי סוג תרגיל (P0)

### A. `intro_card`
```
        [ CharacterAvatar sm (אופציונלי, talking בזמן שמע) ]
   ┌───────────── Card raised ─────────────┐
   │   (תג "חדש!" Chip xp — פינה start)     │
   │            كيفك؟            ← arXL     │
   │          כִּיפַכּ؟          ← trL      │  (מוצג כשמתג התעתיק מופעל)
   │          מה שלומך?         ← heBodyStrong
   │   [AudioButton normal 64] [slow 48]    │
   │   (אם byGender: שורת "לזכר/לנקבה" Chip) │
   │   (אם msaContrast: Card "🚫 בספרותית…") │
   └────────────────────────────────────────┘
   [ המשך ]   ← במקום "בדיקה"; אין משוב
```
- שמע אוטומטי **פעם אחת** בכניסה (אלא אם `no-audio` או reduce-voice).
- **פריט דקדוק עם רשימת דוגמאות** (`text.ar` ו-`heTranslit` מחוברים ב-" · "): ההסבר העברי מעל, ואז שורה לכל דוגמה (`arM`, מילים לחיצות, התעתיק של אותה דוגמה מתחתיה). אם מספר התעתיקים לא תואם, מוצג שורת תעתיק אחת מחוברת אחרי הרשימה. הפיצול ב-`introExamples.ts`; פריט בלי " · " נראה כרגיל (`arXL`). השמע לא משתנה.
- **פירוש מילה בשורת דוגמה.** כשהפריט כולל `heExamples`, שורה של מילה אחת (גם צמד עם לוכסן כמו `رايح/رايحة`) מקבלת את הפירוש מהשורה עצמה ולא מחיפוש במילון: הערבית של השורה, העברית שלה (`heExamples[i]`, בלשון הלומד) והתעתיק של אותה שורה, גם כשמתג התעתיק כבוי (`exampleRowGloss` ב-`introExamples.ts`). כך שתי צורות הנכתבות אותו דבר, כמו `كتبت` ("כתבתי" ו"היא כתבה"), לא מתבלבלות. שורה של כמה מילים, או שורה בלי עברית משלה, נשארת עם פירוש לכל מילה מהמילון.
- **חלון הפירוש.** מילה שנלחצה מסומנת לפי המקום שלה במסך ולא לפי הכתיב: רק היא מודגשת, גם אם אותה מילה מופיעה שוב במסך, ולחיצה חוזרת עליה סוגרת את החלון (`glossHint.ts`). מילה שנכתבת אותו דבר בכמה פריטים שכבר הוצגו ובעלי פירוש שונה (`lookupHomographGlosses` ב-`packages/core`) מציגה את כולם, עד שלושה, כל אחד עם התעתיק שלו, לפי סדר ההצגה בשיעורים; אם אחד מהם הוא התשובה המבוקשת בתרגיל, לא מוצג דבר.
- אין נכון/שגוי; כפתור "המשך" פעיל מיד. הפריט נרשם "נחשף" (FSRS: first exposure, לא review).
- כרטיס "🚫 בספרותית…" (msaContrast) = `Card soft`, אייקון 🚫 דקורטיבי + טקסט, ללא ערבית ספרותית בגוף (רק ב-`msaContrast.ar` כמסומן) — [00 §3.4].

### B. `listen_select` (שמע → בחירת עברית)
```
  heH3 "מה שמעתם?"
  [      AudioButton normal  96dp (מרכז)      ]
  [ 🐢 slow 48 ]
  OptionCard (he) ×3–4  — עמודה, 8dp
```
- שמע מתנגן אוטומטית פעם אחת; האפשרויות בעברית (`heBody`). בחירה = `selected`; "בדיקה" פעיל.
- ב-`no-audio`: מוחלף ב-`read_select` (מציג את הערבית `ArabicText` במקום AudioButton).

### C. `translate_select` (עברית → בחירת ערבית)
```
  heH3 "איך אומרים:"   heH2 "מה שלומך?" (עם AudioButton קטן? לא — אין שמע בהנחיה)
  OptionCard (ar) ×3–4 : ArabicText arM + תעתיק לפי מתג התעתיק, בלחיצה על האייקון inline: שמע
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
- כשהתעתיק מופעל Tile ערבי מציג תעתיק קטן (`trS`) מתחת באותו face (גובה 72); כשכבוי — ללא.
- סדר הערבוב קבוע (seed=exerciseId). RTL: ראו [03 §9.3].
- `tile_build_he` (P1): מבנה זהה, הפוך (Tiles בעברית, `heBody`, הנחיה ערבית עם AudioButton).

### E. `type_translit` (הקלדת תעתיק עברי)
```
  heH3 "כתבו בתעתיק עברי"   [AudioButton normal]  /  ArabicText arXL
  ┌ TextField (RTL, heBody, bgSunken, radius md, 2dp border→primary בפוקוס) ┐
  [ לא יודע/ת → "דלגו" ghost ]
```
- תרגיל תעתיק בלבד, ללא מתג שיטת קלט (המשימה עצמה היא תעתיק). המקלדת (עברית של המערכת) מופיעה אוטומטית; ה"בדיקה" נעוץ מעל המקלדת (`KeyboardStickyView`).
- התאמה סלחנית לפי [05 §answer-match]: מקבל `almost` (≤ 1 עריכה ל-6 תווים) עם הצגת הפרש (`AnswerDiff`, ראו E2).
- כפתור "לא יודע/ת" ← נחשב `wrong` ללא ענישה נוספת + מציג תשובה (מפחית לחץ).

### E2. `type_ar` / `listen_type` (הקלדה בערבית או בתעתיק)
```
  heH3 "כתבו בערבית"  /  "מה שמעתם? כתבו"
  type_ar: Card soft heBody "מה שלומך?"     listen_type: [AudioButton normal 96] [🐢 slow 48]
  ┌ InputModeToggle (Segmented): [ ערבית | תעתיק ] ┐   ← 48dp, מוגדר "ערבית" כברירת מחדל
  ┌ TextField (bgSunken, radius md, 2dp border→primary בפוקוס) ┐
  │  ערבית: fontAr arM, RTL     /     תעתיק: heBody, RTL         │
  [ לא יודע/ת → "דלגו" ghost ]
  ── "בדיקה" נעוץ מעל המקלדת (KeyboardStickyView) ──
```
- **מתג שיטת קלט** (`InputModeToggle`, מעל השדה): "ערבית" (מקלדת ערבית של המערכת) / "תעתיק" (מקלדת עברית של המערכת). החלפה מנקה את השדה ומחליפה את המקלדת (`Keyboard.dismiss` ← פוקוס מחדש ≤ 150ms); `haptic.selection`. **השיטה האחרונה נשמרת** (`user_prefs.typingInputMode`: `ar` / `translit`) וחלה על כל תרגילי ההקלדה הבאים.
- **ללא מקלדת ערבית במכשיר:** התרגיל נפתח במצב "תעתיק" ומוצג **פעם אחת** `Card tip` מעל השדה: "אין לך מקלדת ערבית. אפשר להוסיף אחת בהגדרות המכשיר, או להמשיך בתעתיק." (+ "הבנתי"; ללא קישור חיצוני חוסם). הזיהוי מתבסס על רשימת המקלדות המותקנות במערכת. אחרי הסגירה לא מוצג שוב (`user_prefs.noArabicKbdTipShown`); המתג נשאר פעיל, ובחירה ב"ערבית" פשוט פותחת את מקלדת המערכת. אין מקלדת מותאמת בתוך האפליקציה.
- **בדיקה:** קלט ערבי מושווה ל-`answers` / `answersByGender` / `acceptedVariants`; קלט תעתיק מושווה ל-`heTranslit` של התשובות ([05 §answer-match]). נרמול (ניקוד, אותיות ערביות שקולות, רווחים, ניקוד עברי) ואז עד עריכה אחת לכל 6 תווים.
- **Verdict:** התאמה מדויקת = `correct`; בטווח הטעות = **`almost` ("כמעט, שימו לב לכתיב")** — נחשב נכון (+XP, ללא חזרה) ו-Sheet `almost` מציג **את מה שהקלדתם ואת התשובה הנכונה זו מעל זו, עם הפרש מודגש** (`AnswerDiff`; אותיות שונות ב-`warning` + קו תחתון, לא צבע בלבד). הדגשה זהה בשתי השיטות. מעבר לטווח = `wrong` (תשובה נכונה בערבית + תעתיק לפי מתג התעתיק, התרגיל חוזר בסוף).
- `listen_type`: אותו תהליך; ב-`no-audio` מוחלף ב-`type_ar` על אותו פריט (או `read_select`, לפי `buildSession`).
- `autoCorrect=false`, `autoCapitalize=none`, `spellCheck=false`; `textAlign: 'right'`, `writingDirection: 'rtl'`.
- כפתור "לא יודע/ת" ← `wrong` ללא ענישה נוספת + מציג תשובה.

### F. `match_pairs` (4–5 זוגות)
```
  heH3 "התאימו כל מילה לפירוש שלה"
  עמודה ימין (ערבית)      עמודה שמאל (עברית)
  [ ﻣﻨﻴﺢ  ]              [ בסדר גמור ]
  [ ﻛﺘﻴﺮ  ]              [ מאוד ]
  ...    ערבית: ArabicText arS + trS לפי מתג התעתיק   (Tile 56dp, 12dp בין שורות)
```
- אין כפתור "בדיקה": כל זוג נבדק מיד. בחירת שני Tiles (אחד מכל עמודה) → התאמה נכונה: שניהם `success` + ✓ + נעלמים (`pop`→fade 240ms), `sfx.matchPair`, `haptic.success`; שגויה: שניהם `error` + ✕ + shake קל 200ms, חוזרים אחרי 500ms, `haptic.error`.
- ללחיצה על Tile ערבי מנגן שמע (הבחירה נשארת פעילה).
- שגיאות בתרגיל: ספירה — **שגיאה ראשונה** = כבר "לא מושלם" (דיוק). אין עונש נוסף.
- נגמרו כל הזוגות → משוב קצר אוטומטי (`correct` Sheet) עם "המשך". אם היו שגיאות → Sheet `almost`/"סיימנו!" ללא הצגת תשובה.

### G. `speak` (אמירה בקול — בדיקת STT עם נפילה ל"הקלט והשווה")
```
  heH3 "אמרו בקול"
  ┌ Card raised ──────────────────────────┐
  │   مرحبا، كيفك؟     ← arXL              │
  │   מַרְחַבַּא, כִּיפַכּ?  ← trL (אם מופעל)  │
  │   "שלום, מה שלומך?"  ← heSmall         │
  │   [AudioButton normal] [slow]          │
  └───────────────────────────────────────┘
        [ MicButton lg  80dp ]       ← idle / recording / processing [03 §11.2.1]
     "לחצו, אמרו, לחצו שוב"  heSmall
     [ לא יכול/ה לדבר עכשיו ]  ghost (§4.1)
  אחרי ההקלטה (תוצאת STT):
     SpeechResult:  ✓ מילים שזוהו   ·   ✕ מילים להשוואה (לפי מילות המשפט)
     [ ▶ דובר ילידי ]   [ ▶ השמע הקלטה שלי ]     ← תמיד מוצגים
     [ אמרתי נכון ]  Button success (תמיד)      [ לנסות שוב ]  Button secondary
```
- **תזרים (STT פעיל):** (1) השמעת הדובר הילידי; (2) `MicButton` `idle` ← `recording` (עצירה בלחיצה שנייה או אחרי 8s); (3) **`processing`** — המכשיר מזהה את הדיבור במקום (`expo-speech-recognition`, אין שרת; [02 §5](../02-architecture.md)); מצב עיבוד עם Spinner בתוך ה-MicButton ו-"בודקים…", **עד 3 שניות** (timeout); (4) **תוצאה:** `SpeechResult` מציג את מילות המשפט כשכל מילה מסומנת **זוהתה** (✓ `success`) או **הוחמצה** (✕ `error`, קו תחתון; הצבע לא לבדו), לפי הציון ב-[02 §5]. ציון מעל הסף = `FeedbackSheet correct` אוטומטי אחרי 600ms (+2 XP דיבור, אפשר לעצור ב"השמע הקלטה שלי"); מתחת לסף — נשארים במסך התוצאה עם הכפתורים.
- **תמיד נוכחים בכל מסך תוצאה:** "השמע הקלטה שלי" (`AudioButton recording`) ו-**"אמרתי נכון"**, שמקבל את התשובה כנכונה (`FeedbackSheet correct`, +2 XP) גם כשה-STT סבר אחרת. STT לעולם לא חוסם. "לנסות שוב" מוחק את ההקלטה הקודמת וחוזר ל-`idle` (ללא הגבלת ניסיונות וללא ענישה).
- **נפילה שקטה ל"הקלט והשווה"** (ללא הודעת שגיאה): אופליין, שגיאת שרת/רשת או timeout של 3s ← אין `processing` מתמשך ואין `SpeechResult`; מוצגים רק "דובר ילידי", "השמע הקלטה שלי", "אמרתי נכון", "לנסות שוב" (השוואה עצמית — כמו כשהמתג כבוי).
- **אחרי 2 ניסיונות STT כושלים ברצף** (שגיאה/timeout/אופליין, בכל תרגיל speak באותה הפעלה; מתאפס בהצלחה או במעבר מסך) — Sheet קצר: "בדיקת הדיבור נראית לא עובדת. לעבור לבדיקה עצמית?" — "כן, עברו" (מכבה את `user_prefs.speechCheck`) / "לא, נמשיך לנסות". מוצג פעם אחת בהפעלה.
- **`user_prefs.speechCheck` כבוי** (Settings → "בדיקת דיבור אוטומטית", [profile.md](profile.md)): אין זיהוי דיבור אוטומטי; תזרים "הקלט והשווה" בלבד (שלבים 1–2, ואז השוואה ו"אמרתי נכון"/"לנסות שוב").
- "בדיקה" אינו בשימוש בתרגיל זה. אין `almost` בדיבור.
- **אין הקלטת אודיו שמורה** — ההקלטה בזיכרון/קובץ זמני בלבד ונמחקת ביציאה מהתרגיל. האפליקציה לא שולחת אודיו לשום שרת: הזיהוי הוא של שירות הדיבור שבמכשיר (Privacy, [ADR 0004](../adr/0004-on-device-speech-recognition.md)).
- `speak_respond`: אותו תזרים, עם שאלה בשמע (`AudioButton`) ותגובה מוקלטת.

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
- שורות דמות מתנגנות אוטומטית ברצף (הבועה המתנגנת מודגשת כולה, ללא סנכרון פר-מילה); שורת משתמש = משימה (בשורת `speak`: תזרים G); **משוב אחרי כל שורה משתמש** קצר (✓/✗ במקום Sheet מלא — `Toast`-שורה בתוך השיחה), ו-**Sheet מלא רק בסיום הדיאלוג** עם סיכום שורות ("2 מתוך 3").
- שגיאה בשורת משתמש: מציג תשובה נכונה בבועה ומתקדם (לא חוזר) ; התרגיל כולו מוחזר בסוף אם ≥ 1 שגיאה.
- התצוגה: הבועה האחרונה ב-`arM`; הקודמות מתכווצות ל-`arS` כדי לחסוך גלילה.

### I. `what_would_you_say` (מה תגיד?)
```
  heH3 "מה תגידו?"
  Card soft (סיטואציה): [Avatar char sm]  heBody "הכנסתם לבית קפה וביקשו מכם להזמין. מבקשים קפה."
  OptionCard (ar) ×3–4 : ArabicText arM + תעתיק לפי מתג התעתיק + inline AudioButton
```
- לאחר בדיקה — Sheet מסביר **למה** האפשרויות האחרות לא מתאימות כשיש (`why`).

### פריסות P1 (קצר)
`read_select` = B עם ערבית כתובה במקום שמע; `fill_gap` = משמעות המשפט בעברית (`meaningHe`, כרטיס `soft`, לא לחיץ כדי לא לחשוף את התשובה; נעלם כשאין) מעל משפט ערבי עם "חריץ" (`WordTile ghost`) + 3 אפשרויות Tile מתחת; `speak_respond` = `AudioButton` שאלה + תזרים G; `tile_build_he` לפי D; `type_translit` לפי E.

---

## 4. States

### 4.1 מצב "ללא מיקרופון" / "ללא שמע"
זמינים כפתורי ghost **בתוך** תרגילי speak / שמע: "לא יכול/ה לדבר עכשיו" ו"לא יכול/ה להקשיב עכשיו" ([01 §3]). בלחיצה: Sheet אישור קצר "כבה דיבור ל: [15 דק' / שעה / עד שאחזור להגדרות]" (ברירת מחדל 15 דק'). `user_prefs.noMicUntil` / `noAudioUntil`.
| מצב | החלפה (מה ש-`buildSession` מבצע) |
|---|---|
| **no-mic** | `speak` → `tile_build` (אותו target, Tiles ערביים; אם 1 מילה → `translate_select`); `speak_respond` → `what_would_you_say`; `dialogue` userTask `speak` → `select`/`tile_build`. אין XP-דיבור (2 XP) — מוחלף ב-0, אך לא נוקשה על 10 XP לשיעור. **המחוון** "מצב ללא דיבור" נשאר ב-chrome (אייקון מיקרופון חצוי 24dp, לחיצה → הפעלה מחדש). |
| **no-audio** | `listen_select` → `read_select`; AudioButton מוסתר/מושבת (אייקון חצוי); `intro_card` ללא ניגון אוטומטי. SFX גם כבויים. |
| **שניהם** | נשאר תוכן קריאה/בנייה בלבד; מוצג Banner חד-פעמי "שיעור שקט — מתאים לכל מקום". |
`דיוק` ו-SRS: תרגילים שהוחלפו נרשמים כ-`review` רגילים אך מסומנים `mode:'silent'` (בלי להעלות קושי FSRS "speak").

### 4.2 הרשאת מיקרופון
- לפני בקשת הרשאה (תרגיל speak ראשון): Modal `info` עם הסבר ערך: "כדי להקליט את עצמכם ולבדוק את ההגייה. ההקלטה לא נשמרת." → "אפשר" (פותח הרשאת מערכת) / "לא עכשיו" (מפעיל no-mic ל-15 דק').
- **נדחתה:** MicButton `denied`; לחיצה → Modal "ההרשאה כבויה. פתחו הגדרות או המשיכו בלי דיבור" (`Button primary` "פתיחת הגדרות" + `ghost` "המשך בלי דיבור").

### 4.3 מצבי נגן כלליים
| מצב | התנהגות |
|---|---|
| **טעינה** | פתיחה < 300ms; Skeleton של הנחיה+אזור אם > 300ms. טעינת שמע ברקע; AudioButton `loading` אם לא מוכן. |
| **שגיאת שמע** | AudioButton `error` + Toast "אין שמע לפריט הזה. אפשר להמשיך." (תרגיל לא נחסם). TTS fallback מסומן "קול סינתטי" ([00 §3.7]). |
| **אופליין** | אין מצב נפרד ואין Banner: התוכן והשמע מצורפים באפליקציה; ב-`speak` נפילה שקטה ל"הקלט והשווה" (§3 G). |
| **STT איטי/נכשל** | מעבר שקט ל"הקלט והשווה" אחרי timeout של 3s או שגיאה; אחרי 2 כשלונות ברצף — הצעה לעבור לבדיקה עצמית (§3 G). |
| **כשל הקלטה** | MicButton → idle + Toast "ההקלטה לא הצליחה. נסו שוב" + `haptic.error`; התרגיל לא נחסם, ואפשר "לא יכול/ה לדבר עכשיו". |
| **רקע/חזרה** | האפליקציה לרקע → השהיה, שמע נעצר; חזרה מציגה את התרגיל באותו מצב (Tiles שנבחרו נשמרים). |
| **אחרון** | אחרי תרגיל אחרון (כולל חזרות של שגויים) → Lesson Complete. |
| **הצלחה** | `session.finish()` → events → מסך סיום. |

### 4.4 טעויות ללא עלות
טעות (`wrong`) אינה עולה דבר: אין לבבות, אנרגיה או נעילה — התרגיל חוזר בסוף השיעור (§5) והמשתמש ממשיך ללא הגבלה. `almost` — אין עונש. ראו [ADR 0001](../adr/0001-no-business-features.md).

---

## 5. Feedback Sheet (משוב) — הזרימה המלאה
1. המשתמש לוחץ **"בדיקה"** → הקלט ננעל (`locked`), הכפתור מוחלף בשלב ההערכה (≤ 80ms).
2. `session.submit(answer)` → `{ verdict, feedback, correctAnswer }`.
3. `FeedbackSheet` עולה (`sheet` 320ms): וריאנט לפי verdict ([03 §11.2.2]), `sfx`+`haptic` תואמים ([03 §7, §8]), `CharacterAvatar` (אם מוצג) → `happy`/`sad`.
4. **שגוי:** shake של AnswerRow/OptionCard (240ms), תשובה נכונה מוצגת (`ArabicText` + שמע), "למה?" אם קיים; התרגיל נדחף לסוף התור (**אחרי** השאר), מוצג סימון "עוד ננסה שוב" `heSmall`.
5. **כמעט:** נחשב נכון (+XP); `AnswerDiff` מציג את הקלט של המשתמש ואת התשובה הנכונה עם הפרש מודגש; אין חזרה.
6. **נכון:** + "+1" מנצנץ ליד ProgressBar, ProgressBar מתקדם.
7. "המשך" → Sheet יורד (`exit` 150), תרגיל הבא נכנס (`base` slide מימין). אם זה האחרון — מעבר ל-Complete.
- **רצף נכונות:** 3 נכון ברצף → כותרת חגיגית ("שלוש ברצף!" בסיבוב); 5 → שינוי קל של Avatar `happy` ארוך. לא שוברים קצב; אין הודעות אשמה.
- **דיווח על בעיה ([ADR 0011](../adr/0011-problem-reports.md)):** למשתמש **מחובר** בלבד, בפינה העליונה של `FeedbackSheet` (ובכל סוג סשן: שיעור, חזרה קצרה, חזרה, מחסום, רענון), בצד הנגדי לכותרת התשובה (בשמאל, כשהכותרת עם ה-✓/✗ מימין), מופיע אייקון דגל קטן ושקט (`testID="report-link"`, אייקון `flag` בגודל 22 בצבע הטקסט של הגיליון בשקיפות מופחתת, יעד מגע 44×44dp, `accessibilityLabel="דיווח על בעיה"`; לא מופיע כשהתשובה דולגה). מתחת לכפתור "המשך" אין שום דבר. (2026-10-10: הקישור הפך לאייקון פינתי אחרי דיווח הבעלים על לחיצות בטעות.) הוא פותח גיליון תחתון (`report-sheet`, אותה בנייה כמו `ExplanationSheet`: `Modal fade`, בלי `entering` של Reanimated, הכפתורים מחוץ ל-ScrollView ומעל ה-inset, והמקלדת מרימה את הגיליון) עם סיבה אחת לבחירה (`marked_wrong` רק אחרי "שגוי"/"כמעט"), הערה אופציונלית (עד 300 תווים, מונה), שורה אחת על מה שנשלח, "שליחה" ו"ביטול". שליחה סוגרת את הגיליון מיד, מציגה הודעה קצרה ("תודה, הדיווח נשלח" / "הדיווח יישלח כשיהיה חיבור") ולא משנה דבר בסשן. הנגן גם רושם בפני `reports/registry` מה על המסך, כך שדיווח מסך (צביטה בארבע אצבעות, Alt+Shift+B ברשת) בתוך שיעור נושא את השיעור והתרגיל. סימוני ה-`prompt` בדיווח: `✓` = התשובה הנכונה לפי התוכן, `◀` = בחירת הלומד.
- `almost` קיים בתרגילי הקלדה בלבד (`type_translit`, `type_ar`, `listen_type`); בתרגילי בחירה ובדיבור לא קיים (בדיבור — מילים שזוהו/הוחמצו).

---

## 6. זרימת יציאה
- **✕** (כפתור יציאה, 48dp) → `Modal confirm` (לא נסגר בלחיצה על scrim):
  - כותרת: "לצאת מהשיעור?" ; גוף: "ההתקדמות בשיעור הזה תישמר ל-24 שעות." (אם ≥ 1 תרגיל הושלם) / "לא תפסידו כלום." (אם 0).
  - כפתורים: `Button primary` "אני נשאר/ת" (default, ממוקד) ; `Button danger ghost-style` "צא".
  - ב-`onboarding`: גוף "אפשר להמשיך בכל רגע." — "צא" מחזיר ל-`welcome` ומשמר את הבחירות.
- **Android back / החלקת-חזרה iOS:** מושבת (`gestureEnabled:false`), מפעיל את אותו Modal.
- יציאה בפועל: `session_snapshot` נשמר (אינדקס, תור חזרות, תשובות), חזרה ל-Learn **בלי** קנס XP/רצף (רצף לא נשבר).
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
| `lesson.backToTip` | ההסבר הקודם |
| `lesson.backToCard` | הכרטיס הקודם |
| `lesson.explanation.a11y` | ההסבר האחרון |
| `lesson.explanation.close` | הבנתי, ממשיכים |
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
| `lesson.prompt.typeTranslit` | כתבו בתעתיק עברי |
| `lesson.prompt.typeAr` | כתבו בערבית |
| `lesson.prompt.listenType` | מה שמעתם? כתבו |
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
| `lesson.mic.error` | ההקלטה לא הצליחה. נסו שוב. |
| `lesson.input.mode.label` | שיטת הקלדה |
| `lesson.input.mode.ar` | ערבית |
| `lesson.input.mode.translit` | תעתיק |
| `lesson.input.placeholder.ar` | כתבו בערבית |
| `lesson.input.placeholder.translit` | כתבו בתעתיק עברי |
| `lesson.input.tip.noArabicKbd` | אין לך מקלדת ערבית. אפשר להוסיף אחת בהגדרות המכשיר, או להמשיך בתעתיק. |
| `lesson.input.tip.dismiss` | הבנתי |
| `lesson.speak.native` | דובר ילידי |
| `lesson.speak.mine` | ההקלטה שלי |
| `lesson.speak.playMine` | השמע הקלטה שלי |
| `lesson.speak.processing` | בודקים… |
| `lesson.speak.matched` | מילים שזוהו |
| `lesson.speak.missed` | מילים להשוואה |
| `lesson.speak.switchSelf.title` | בדיקת הדיבור נראית לא עובדת. לעבור לבדיקה עצמית? |
| `lesson.speak.switchSelf.yes` | כן, עברו |
| `lesson.speak.switchSelf.no` | לא, נמשיך לנסות |
| `lesson.speak.correct` | אמרתי נכון |
| `lesson.speak.retry` | לנסות שוב |
| `lesson.mic.cantSpeak` | לא יכול/ה לדבר עכשיו |
| `lesson.mic.cantListen` | לא יכול/ה להקשיב עכשיו |
| `lesson.mic.permission.title` | נשתמש במיקרופון |
| `lesson.mic.permission.body` | כדי להקליט את עצמכם ולבדוק את ההגייה. ההקלטה לא נשמרת. |
| `lesson.mic.permission.allow` | אפשר |
| `lesson.mic.permission.later` | לא עכשיו |
| `lesson.mic.denied.title` | ההרשאה כבויה |
| `lesson.mic.denied.body` | פתחו הגדרות או המשיכו בלי דיבור. |
| `lesson.mic.denied.open` | פתיחת הגדרות |
| `lesson.mic.denied.continue` | המשך בלי דיבור |
| `lesson.silentMode.banner` | שיעור שקט, מתאים לכל מקום |
| `lesson.noMic.chip` | מצב ללא דיבור |
| `lesson.feedback.correct.1..4` | נכון! / בול! / מצוין! / יפה מאוד! |
| `lesson.feedback.almost.title` | כמעט! |
| `lesson.feedback.almost.diff` | שימו לב לכתיב: |
| `lesson.feedback.almost.yours` | מה שכתבתם: |
| `lesson.feedback.almost.correct` | הנכון: |
| `lesson.feedback.wrong.1..3` | לא בדיוק / כמעט שם / עוד נתקן את זה |
| `lesson.feedback.correctAnswer` | התשובה הנכונה: |
| `lesson.feedback.why` | למה? |
| `lesson.feedback.retryLater` | עוד ננסה את זה שוב בהמשך |
| `lesson.feedback.streak3` | שלוש ברצף! |
| `lesson.feedback.streak5` | חמש ברצף, אש! 🔥 |
| `lesson.feedback.streak10` | עשר ברצף, אין עליך! |
| `lesson.feedback.streakN` | {n} ברצף! (15, 20, 25… כל כפולה של 5 מ-10) |
| `lesson.feedback.dialogueSummary` | {ok} מתוך {total} שורות נכונות |

**חגיגת רצף:** תשובה נכונה שמשלימה רצף של 3, 5 או כל כפולה של 5 מ-10 תשובות נכונות ברצף (`SessionState.correctRun`; טעות מאפסת, "כמעט" משאירה את המונה) מחליפה את כותרת ה-Sheet בכותרת הרצף ומוסיפה `StreakBurst`: תג "🔥 {n}" שקופץ פנימה (scale 0.6→1, spring) ושישה כוכבים קטנים שמתפזרים ונמוגים תוך 600ms, ופטיקה `success` ואחריה `impact medium` אחרי 120ms. בהפחתת תנועה התג סטטי וללא כוכבים. החגיגה לא חוסמת ולא מעכבת את "המשך". ב-`match_pairs` ובדיאלוג הכותרת נשארת כפי שהיא.

## 9. Accessibility
- **סדר פוקוס:** ✕ → ProgressBar (value) → הנחיה → [אזור תרגיל, בסדר קריאה RTL] → "בדיקה". אחרי בדיקה הפוקוס עובר לכותרת ה-Sheet; אחרי "המשך" — להנחיית התרגיל החדש.
- **תוויות:** הנחיה `accessibilityRole="header"`. `OptionCard` `radio` + `selected`. `WordTile` `button`, תווית "{translit-he}, ערבית. פירוש: {he}"; במצב ממוקם: "…, במקום {n} מתוך {m}". AnswerRow `accessibilityLabel` "תשובה: …" ומתעדכן. כל טקסט ערבי: `accessibilityLanguage="ar"` (כשמוצג כטקסט) — ללא תווי בקרה.
- **Sheet:** `liveRegion=assertive` + `announceForAccessibility("נכון")`/"לא בדיוק. התשובה הנכונה: …"; הצבע לא לבדו (✓/≈/✕ + טקסט).
- **גרירה:** חלופה — tap (תמיד); קורא מסך: Tile ב-bank "לחצו פעמיים להוספה לתשובה"; ב-AnswerRow "לחצו פעמיים להסרה".
- **MicButton:** לחיצה=התחל, לחיצה=סיום (ללא החזקה), הכרזה "מקליט"; במצב עיבוד הכרזה "בודקים" (`busy`). `SpeechResult`: כל מילה מוקראת עם מצבה ("מרחבא, זוהתה" / "…, הוחמצה") — לא רק צבע. כפתורי ההשוואה: "דובר ילידי, השמעה" / "השמע הקלטה שלי".
- **InputModeToggle:** `accessibilityRole="tablist"`/כל חצי `tab` + `selected`, תווית "שיטת הקלדה: ערבית" ; החלפה מוכרזת ("מקלדת ערבית" / "מקלדת עברית, תעתיק"). שדה ההקלטה: `accessibilityLanguage="ar"` במצב ערבית. `AnswerDiff`: קורא מסך מקבל "מה שכתבתם: …, הנכון: …, ההבדל באות {n}"; ההדגשה כוללת קו תחתון ולא רק צבע.
- **Dynamic Type 200%:** הנחיה/Tile מתרחבים; TileBank גולל אנכית; ה"בדיקה" נשאר sticky תחתון; הערבית בתקרה ×1.6; פס עליון נשבר ל-2 שורות מ-150%.
- **מצב תנועה מופחתת, צבע-עיוורון:** לפי [03 §2.5, §6.6].
- **יעדי מגע:** כל Tile ≥ 56dp, אפשרויות ≥ 64dp, ✕ 48dp.
- **שמע אוטומטי:** כשקורא-מסך פעיל — אין ניגון אוטומטי; כפתור שמע ייעודי.

## 10. Data
- **קורא:** `content_pack` (lesson, lexicon), `item_state` (FSRS), `user_prefs {noMicUntil, noAudioUntil, hapticsOn, sfxOn, genderForAddress, arabicFontScale, translit, typingInputMode, noArabicKbdTipShown, speechCheck}`, `session_snapshot`.
- **כותב:** `session_snapshot` (אחרי כל "המשך"), `xp_log`, `exercise_attempts` (מקומי), `item_state` (FSRS review: correct=Good, correct בפחות מ-2 שניות=Easy, almost=Hard, wrong=Again; `speak` — "אמרתי נכון"=correct), `lesson_progress` בסיום. אין טבלת ניסיונות דיבור והאודיו לא נשמר. תוצאת STT לא נשמרת מעבר לתרגיל. `user_prefs.typingInputMode` ו-`noArabicKbdTipShown` נכתבים בהחלפת מתג / סגירת הטיפ.
- **Zustand `lessonSessionStore`:** `{ queue, index, answer, verdict, locked, correctCount, startedAt, sttFailStreak }`.
- **רשת:** אין קריאת רשת מנגן השיעור: התוכן והשמע מצורפים או מורדים כחבילות, ובדיקת הדיבור רצה במכשיר ([ADR 0004](../adr/0004-on-device-speech-recognition.md)). סנכרון התקדמות של חשבון מחובר קורה מחוץ לנגן ([ADR 0007](../adr/0007-accounts-backend-sync-friends.md)).
- אין אירועי analytics ב-v1 (ADR 0002); רק דיווחי שגיאות שהאפליקציה שולחת ל-`POST /v1/client-errors` של ה-Worker (ללא Sentry ובלי SDK חיצוני; [02-architecture §1](../02-architecture.md)).

## 11. Acceptance tests (Maestro)
1. פתיחת שיעור: `assertVisible: ProgressBar`; `intro_card` → `tapOn: "המשך"` מתקדם ללא "בדיקה".
2. `tile_build`: לחיצה על 2 Tiles נכונים בסדר → "בדיקה" פעיל → `tapOn: "בדיקה"` → `assertVisible: "נכון!"|"בול!"|…` ו-Sheet ירוק עם ✓.
3. `tile_build` שגוי: סדר הפוך → Sheet `wrong` מציג "התשובה הנכונה:"; אחרי "הבנתי" התרגיל מופיע שוב בסוף השיעור.
4. `listen_select`: לחיצה על AudioButton → מצב playing; בחירה שגויה → Sheet; `no-audio` → תרגיל מוצג כ-`read_select` (אין AudioButton).
5. `speak` (STT פעיל, mock): `tapOn: MicButton` → `assertVisible: "מקליט"` → `tapOn` שוב → מצב עיבוד "בודקים…" (≤ 3s) → מסך תוצאה עם מילים שזוהו/הוחמצו ועם "השמע הקלטה שלי" ו-"אמרתי נכון" → `tapOn: "אמרתי נכון"` → Sheet `correct`.
6. `speak` מצב טיסה / timeout / שגיאת שרת: אין הודעת שגיאה; מוצגים "השמע הקלטה שלי" ו-"אמרתי נכון" ללא `SpeechResult`; `tapOn: "אמרתי נכון"` → `correct`. `tapOn: "לנסות שוב"` → MicButton חוזר ל-idle, ההקלטה הקודמת נמחקה.
6א. שני כשלונות STT ברצף → Sheet "לעבור לבדיקה עצמית?"; "כן, עברו" → ב-Settings "בדיקת דיבור אוטומטית" כבוי ובתרגיל הבא אין מצב עיבוד ואין בקשת רשת.
6ב. `type_ar` במצב "ערבית": הקלדת התשובה המדויקת → `correct`; הקלדה עם אות אחת שגויה → Sheet `almost` ("כמעט!") עם `AnswerDiff` (מה שכתבתם / הנכון, אות מודגשת); הקלדה שונה בהרבה → `wrong` והתרגיל חוזר בסוף.
6ג. `type_ar`: `tapOn: "תעתיק"` → המקלדת מתחלפת לעברית; הקלדת `heTranslit` נכון → `correct`; שגיאה קלה → `almost` עם הדגשה. יציאה וחזרה לתרגיל הקלדה אחר → השיטה האחרונה נבחרה מראש.
6ד. מכשיר ללא מקלדת ערבית: תרגיל הקלדה נפתח במצב "תעתיק" עם Card "אין לך מקלדת ערבית…"; אחרי "הבנתי" ובתרגיל הבא — הטיפ לא מוצג שוב.
7. מיקרופון נדחה → `denied` + Modal; "המשך בלי דיבור" → כל ה-`speak` בשיעור מוחלפים.
8. יציאה: `tapOn: ✕` → Modal; "אני נשאר/ת" סוגר; "צא" → Learn; חזרה לשיעור מציעה "להמשיך".
9. RTL: Tile ראשון שנבחר מופיע בצד ימין של AnswerRow (screenshot).
10. 200% Dynamic Type + Reduce Motion: שיעור שלם ניתן להשלמה; "בדיקה" גלוי בכל תרגיל; אין shake (הבהוב מסגרת).
