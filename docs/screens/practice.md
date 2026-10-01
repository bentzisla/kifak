# Screen Spec · Practice (תרגול)

**Tier:** T2 · **מקורות:** [01-product-spec §5](../01-product-spec.md), [02-architecture §3](../02-architecture.md), [03-design-system](../03-design-system.md)

## 1. Purpose
לאפשר חזרה חכמה של מה שכבר נלמד, בלחיצה אחת, ולהראות למשתמש מה מחכה לחזרה. **P0 = "חזרה חכמה" בלבד**; שאר הכרטיסים מוצגים כ"בקרוב" או מוסתרים (§4).

## 2. Entry / Exit
- **כניסה:** טאב שני `/(tabs)/practice`. Deep link: `yalla://practice`; התראת "חזרה מחכה" ← אותו מסך.
- **יציאה:**
  - "חזרה חכמה" → `/lesson/review?mode=review` (נגן שיעור, 10–15 תרגילים מפריטי FSRS שזמנם הגיע).
  - "המילים שלי" (P1) → `/practice/words`. "מאמן דיבור" (P1) → `/practice/speaking`. "תרגול טעויות" (P1) → `/lesson/mistakes?mode=mistakes`.
  - סיום שיעור חזרה → [lesson-complete.md](lesson-complete.md) → חוזר ל-Practice.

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
│ heH3 "עוד דרכים להתאמן"                   │
│ ┌ Card pressable ┐ ┌ Card pressable ┐    │
│ │ 📚 המילים שלי    │ │ 🎤 מאמן דיבור    │    │  ← 2×2 grid, gap 12
│ │ 48 פריטים        │ │ 10 משפטים        │    │
│ └─────────────────┘ └─────────────────┘    │
│ ┌ Card pressable ┐ ┌ Card pressable ┐    │
│ │ ✎ תרגול טעויות   │ │ 💬 שיחה עם דמות   │    │
│ │ 7 מ-7 הימים      │ │ Super · בקרוב     │    │
│ └─────────────────┘ └─────────────────┘    │
│ heH3 "החוזק שלך"  [ מד חוזק זיכרון: 4 פסים ]│
└──────────────────────────────────────────┘
 TabBar
```
- **Hero card:** `Card pressable` 3D, פנים `primary`, depth `primaryDepth`, טקסט `textInverse`; כפתור `ember` בתוכו. כשאין פריטים לחזרה → הכרטיס עובר למצב "הכול מעודכן" (§4).
- **רשת 2×2:** כל Card 156dp גובה, אייקון 32dp (Phosphor, לא אימוג'י), כותרת `heH3`, משנה `heSmall`. כרטיס P1 שלא זמין: `disabledFace`, Chip "בקרוב" + מנעול, **לא** לחיץ אך נגיש (תווית "בקרוב").
- **חוזק זיכרון (P0 קל):** `ProgressBar thin` מקוטע ל-4 פסים לפי התפלגות `item_state.stability`: חדש / מתחזק / יציב / בשל. שורת מקרא `heCaption`. P0: מוצג כסיכום בלבד (לא רשימה).

## 4. States
| מצב | תוכן |
|---|---|
| **טעינה** | `Skeleton`: Hero + 4 כרטיסים; < 300ms (נתונים מקומיים). |
| **יש פריטים לחזרה** | Hero עם מספר (`practice.review.count`), כפתור פעיל. מספר מוגבל ל-15 לסשן ("12 מחכים, נתרגל 12" / "30 מחכים, נתרגל 15"). |
| **ריק — הכול מעודכן** | Hero → `Card soft`: `CharacterAvatar` happy + "הכול מעודכן! חזרו מחר" + כפתור משני "תרגול חופשי" (שיעור 10 פריטים אקראיים מהנלמד, רק אם ≥ 10 פריטים; XP מופחת 5). |
| **ריק — משתמש חדש (אפס פריטים)** | `EmptyState`: איור ברוש + "עוד אין מה לתרגל. סיימו שיעור ראשון ונתחיל" + `Button primary` "לשיעור הראשון" → Learn. |
| **שגיאה** | `ErrorState generic` "לא הצלחנו לטעון את התרגול" + "נסו שוב" (קריאה ל-SQLite נכשלה — נדיר). |
| **אופליין** | Hero פועל במלואו (נתונים+חבילות מקומיים); דיבור → no-mic אוטומטי; Banner דק "אין חיבור" רק אם נחוצה רשת (מאמן דיבור, שיחה). |
| **P1 מוסתר** | ב-P0 הרשת מציגה 3 כרטיסים "בקרוב" + "תרגול טעויות" מופעל רק אם יש טעויות 7 ימים; אחרת "בקרוב". |
| **הצלחה** | חזרה אחרי שיעור חזרה: ספירה מתעדכנת עם אנימציית מספר (`base`) + Toast `success` "נתרגלתם {n} פריטים". |

## 5. Interactions & motion
- לחיצה על Hero/כרטיס: 3D press (80ms) + `haptic.light`; מעבר ל-`fullScreenModal` (`sheet`).
- Hero: Avatar `idle` (תמונת PNG סטטית אם מחוץ ל-viewport; Rive אחד בלבד במסך); כשיש ≥ 20 פריטים — "נשימה" עדינה (scale 1.02, 2000ms) לכפתור.
- מספר פריטים: `withTiming` count-up 400ms בכניסה ראשונה.
- פתיחת כרטיס נעול: `haptic.warning`, shake 180ms, Toast "זמין בקרוב".
- Pull-to-refresh: חישוב מחדש של "due" + סנכרון.
- **Reduce motion:** אין נשימה/count-up/shake; מעבר crossfade.
- **בניית שיעור חזרה** (לוגיקה, `packages/core`): 10–15 פריטים "due" לפי FSRS (עדיפות: overdue ביותר → חלש ביותר), תרגילים נוצרים מ-`generators` ([02 §3]): `listen_select`, `translate_select`, `tile_build`, `type_ar`, `speak`; ≥ 50% הפקה; `no-mic` מוחל.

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
| `practice.done.free` | תרגול חופשי |
| `practice.new.title` | עוד אין מה לתרגל |
| `practice.new.body` | סיימו שיעור ראשון ונתחיל לחזור על מה שלמדתם. |
| `practice.new.cta` | לשיעור הראשון |
| `practice.more.title` | עוד דרכים להתאמן |
| `practice.words.title` | המילים שלי |
| `practice.words.count` | {n} פריטים |
| `practice.speaking.title` | מאמן דיבור |
| `practice.speaking.count` | {n} משפטים |
| `practice.mistakes.title` | תרגול טעויות |
| `practice.mistakes.count` | {n} מ-7 הימים האחרונים |
| `practice.conversation.title` | שיחה עם דמות |
| `practice.conversation.sub` | Super · בקרוב |
| `practice.soon` | בקרוב |
| `practice.soon.toast` | זמין בקרוב |
| `practice.strength.title` | החוזק שלך |
| `practice.strength.new` / `.growing` / `.solid` / `.mastered` | חדש / מתחזק / יציב / בשל |
| `practice.error.title` | לא הצלחנו לטעון את התרגול |
| `practice.done.toast` | תרגלתם {n} פריטים |
| `practice.offline.banner` | אין חיבור. התרגול זמין, הדיבור מושבת זמנית. |

## 7. Accessibility
- סדר פוקוס: כותרת → Hero (כפתור) → כרטיסי הרשת (ימין→שמאל, מעלה→מטה) → מד החוזק → TabBar.
- Hero: `accessibilityRole="button"`, תווית "חזרה חכמה, 12 פריטים מחכים, כ-4 דקות". כרטיס "בקרוב": `accessibilityState={{disabled:true}}`, תווית "…בקרוב".
- מד חוזק: `accessibilityRole="progressbar"` + תיאור "חדש 5, מתחזק 12, יציב 20, בשל 11" (לא רק צבעים; כל פס עם מרקם שונה: פסים/נקודות/מלא).
- אייקונים דקורטיביים מוסתרים; הטקסט נושא את המידע.
- יעדי מגע: כרטיסים ≥ 120dp גובה, Hero ≥ 160dp, כפתורים 56dp. 200%: הרשת 1×N (עמודה אחת).
- ניגודיות `textInverse` על `primary` 5.04; Chip על Hero מקבל `primaryDepth`/`textInverse` ≥ 4.5.

## 8. Data
- **קורא:** `item_state(itemId, fsrs_card_json, due, translitTier)` → ספירת due (`due ≤ now`), התפלגות `stability`; `lesson_progress` (לקביעת "אפס פריטים"); `user_prefs` (no-mic); טעויות 7 ימים (`exercise_attempt` verdict=wrong, P1).
- **כותב:** בנגן השיעור (`item_state`, `xp_event`) — לא ב-Practice עצמו.
- **אירועים:** `practice_viewed {due, total}`, `practice_review_started {n}`, `practice_card_tapped {card}`, `practice_locked_tapped {card}`, `practice_free_started`, `practice_review_completed {n, accuracy}`.
- **Zustand:** `practiceStore {dueCount, strengthBuckets, loadedAt}` (cache; מתרענן ב-focus).

## 9. Acceptance tests (Maestro)
1. משתמש חדש (אפס פריטים) → טאב "תרגול" → `assertVisible: "עוד אין מה לתרגל"`; `tapOn: "לשיעור הראשון"` → Learn.
2. אחרי 2 שיעורים עם due פריטים (clock מוזז): `assertVisible: "פריטים מחכים לחזרה"`; `tapOn: "בואו נתרגל"` → נגן שיעור `mode=review`, ProgressBar גלוי.
3. השלמת חזרה → Lesson Complete → "המשך" → Practice מציג "הכול מעודכן!".
4. `tapOn: "המילים שלי"` (P0) → Toast "זמין בקרוב", לא מנווט.
5. מצב טיסה → Hero פעיל; פתיחת שיעור נטענת; אין Banner שגיאה.
6. 30 פריטים due → הכותרת "נתרגל 15 מתוך 30"; השיעור כולל ≤ 15 תרגילים.
7. Dynamic Type 200% → הרשת בעמודה אחת, אין חיתוך טקסט.
