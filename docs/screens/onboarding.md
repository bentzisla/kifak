# Screen Spec · Onboarding

> **ADR 0007 (2026-10-05):** חשבון אופציונלי (Sign in with Google) נוסף. כל מקום במסמך הזה שאומר "אין חשבון" מתייחס למצב אורח; מסך החשבון, הגיבוי והחברים מוגדרים ב-[account.md](account.md), [friends.md](friends.md) ו-[offline-storage.md](offline-storage.md).

> **v1 (ADR 0002):** כמה שאלות ואז ישר לשיעור הראשון; בלי חשבון, בלי מבחן מיקום (השאלה "כמה ערבית את/ה יודע/ת?" רק קובעת אם סקשן 0 על המסלול), בלי אנימציות Rive, ובלי analytics. התזכורת היומית היא התראה מקומית אחת בשעה שהמשתמש בוחר.

**Tier:** T2 · **מקורות:** [ADR 0002](../adr/0002-v1-reliability-first.md), [01-product-spec §2](../01-product-spec.md), [03-design-system.md](../03-design-system.md)

## 1. Purpose
להביא משתמש חדש מהפתיחה ועד **המשפט הראשון שלו בערבית ("مرحبا، كيفك؟") תוך 90 שניות**, בלי הרשמה ובלי חשבון.

## 2. Entry / Exit
- **כניסה:** הפעלה ראשונה (אין `user_prefs.onboardingDone`). מסך splash → `/(onboarding)/welcome`.
- **יציאה:** אחרי שלב 8 → `/(tabs)/learn` (עם חגיגת "היום הראשון" ב-Learn). אין שלב חשבון: הבחירות נשמרות במכשיר בלבד.
- **נתיבים (Expo Router):**
  `/(onboarding)/welcome` → `/why` → `/gender` → `/level` → `/goal` → `/first-lesson` (נגן שיעור במצב `onboarding`, route `/lesson/onb.1?mode=onboarding`) → `/notifications`.
- **חזרה:** חץ-חזרה (מהופך RTL) בשלבים 2–5; אין חזרה אחרי שיעור. נתוני בחירה נשמרים ב-Zustand `onboardingStore` ונכתבים ל-`user_prefs` רק בסוף שלב 5 (גם אם נסגרה האפליקציה — נשמרים כל שלב).

## 3. Layout
מבנה משותף לשלבים 2–5 (`OnboardingStep`): חץ-חזרה + `ProgressBar thin` (5 קטעים) למעלה; `CharacterAvatar` סמירה `md` עם `SpeechBubble`; תוכן; `Button primary lg` "המשך" קבוע תחתון (disabled עד בחירה).

**3.1 Welcome**
```
┌──────────────────────────────────┐
│  StitchBorder (8dp)               │
│                                   │
│        ⌒ קשת אבן (arch frame)     │
│       [ CharacterAvatar Samira    │
│            hero 280  · talking, סטטי ] │
│                                   │
│   ArabicText Hero  أهلين!         │
│   (fontArDisplay 56, T3 translit  │
│    "אַהְלֵין!" trL)                │
│   heH1  "יאללה, בואו נדבר ערבית"  │
│   heBody "ערבית מדוברת, כמו שמדברים בגליל ובעיר. מהשיעור הראשון." │
│                                   │
│  [ Button primary lg: בואו נתחיל ]│
└──────────────────────────────────┘
```
**3.2 Why** — כותרת `heH2` "למה את/ה לומד/ת ערבית?" + 5 `Chip choice` גדולים (כל אחד כ-`OptionCard` 64dp עם אייקון): עבודה / שכנים וחברים / משפחה / טיול / סתם מסקרנות. בחירה יחידה. סמירה מגיבה בבועה לפי בחירה.
**3.3 Gender** — "איך לפנות אליך?" שני `OptionCard` גדולים: "בלשון זכר" (`كيفَك`) / "בלשון נקבה" (`كيفِك`), כל אחד עם `ArabicText` T3 + `AudioButton inline`. הסבר קטן: "משפיע על הפנייה בערבית. אפשר לשנות בהגדרות."
**3.4 Level** — "כמה ערבית את/ה יודע/ת?": 2 `OptionCard`: "מתחיל/ה מאפס", "מכיר/ה את האותיות". שתי הבחירות נכנסות לאותו שיעור ראשון (`onb.1`). הבחירה קובעת רק את **המסלול ב-Learn** ([learn-path.md](learn-path.md)): "מתחיל/ה מאפס" ← סקשן 0 (צלילים) נכנס למסלול ראשון; "מכיר/ה את האותיות" ← המסלול מתחיל ביחידה 1. נשמר ב-`user_prefs.startLevel`, ללא שינוי בהמשך. אין מבחן מיקום ואין דילוג קדימה ([ADR 0003](../adr/0003-typing-speech-guided-path.md)).
**3.5 Goal** — "מה היעד היומי?": 4 `OptionCard` 5 / 10 / 15 / 20 דקות, עם תווית "רגוע / סטנדרטי / רציני / אינטנסיבי"; ברירת-מחדל נבחרת: 10.
**3.6 First lesson** — נגן שיעור מלא ([lesson-player.md](lesson-player.md)) במצב `onboarding`: 6 תרגילים, ללא "יציאה" מלבד Modal ("לצאת? אפשר להמשיך מאוחר יותר"), מסתיים ב-`speak` "مرحبا، كيفك؟". סדר: `intro_card` (مرحبا) → `listen_select` → `intro_card` (كيفك؟) → `translate_select` → `tile_build` (مرحبا، كيفك؟) → `speak`.
**3.7 First sentence** (אחרי Lesson Complete קצר של 1.5s):
```
 CharacterAvatar celebrate md
 heH1 "הרגע אמרת את המשפט הראשון שלך בערבית!"
 [Button primary: המשך]
```
**3.8 Notifications** — `Card tip` עם `StreakFlame md`: "נזכיר לך לשמור על הרצף — פעם ביום, לא יותר." בורר שעה (time picker של המערכת, ברירת מחדל 20:00). כפתור "כן, תזכירו לי" (מפעיל את בקשת ההרשאה של המערכת ותזכורת **מקומית** יומית אחת בשעה שנבחרה) / "לא עכשיו".

## 4. States
| שלב | טעינה | ריק | שגיאה | אופליין | הצלחה |
|---|---|---|---|---|---|
| welcome | איור סמירה סטטי (מצורף בבינארי; ללא טעינה) | — | — | פועל | — |
| why/gender/level/goal | — | "המשך" disabled (`disabledFace`) | — | פועל | "המשך" פעיל |
| first-lesson | חבילת `onb.1` מצורפת בבינארי (offline-capable תמיד) | — | כשל מיקרופון → Mic denied flow (lesson-player §4.2) | **פועל מלא** (כולל "הקלט והשווה", ללא רשת) | → first-sentence |
| first-sentence | — | — | — | פועל | → notifications |
| notifications | — | — | הרשאה נדחתה: ממשיכים ללא התראות, שורה ב-Profile להפעלה מחדש | פועל | → `/(tabs)/learn` |

## 5. Interactions & motion
- כניסת מסך: slide מימין (`base` 240, `enter`). איור סמירה מופיע עם `pop` (איור `talking` סטטי) בפתיחה (עם שמע "أهلين" — הקלטה ילידית אחת, אוטומטי **פעם אחת** רק אחרי לחיצה על המסך הראשונה כדי לא להפתיע; אם האייפון מושתק — ללא שמע + כיתוב).
- בחירת `OptionCard`: haptic `light`, `sfx.tap`, face → `primarySoft`+מסגרת `primary` + ✓ בפינה (`pop`).
- "המשך": haptic `light`; מעבר שלב `base`.
- `ProgressBar thin` ממלא בין שלבים, `base`.
- סמירה: איור `happy` בבחירה, `talking` כשבועה נפתחת (החלפת איור סטטי, crossfade 150ms).
- **Reduce motion:** slide → crossfade 150ms; החלפת איור מיידית.
- ה-`speak` ב-first-lesson הוא "הקלט והשווה" ([lesson-player §3.1 G](lesson-player.md)); בסיום, איור `celebrate` + `haptic.success` + `sfx.lessonComplete` (גרסה קצרה).

## 6. Copy (i18n)
| key | טקסט |
|---|---|
| `onboarding.welcome.title` | יאללה, בואו נדבר ערבית |
| `onboarding.welcome.subtitle` | ערבית מדוברת, כמו שמדברים בגליל ובעיר. מהשיעור הראשון. |
| `onboarding.welcome.cta` | בואו נתחיל |
| `onboarding.why.title` | למה את/ה לומד/ת ערבית? |
| `onboarding.why.work` | עבודה |
| `onboarding.why.neighbors` | שכנים וחברים |
| `onboarding.why.family` | משפחה |
| `onboarding.why.travel` | טיול |
| `onboarding.why.curious` | סתם מסקרנות |
| `onboarding.why.samira.reply` | מעולה! נתחיל מהדברים שהכי שימושיים. |
| `onboarding.gender.title` | איך לפנות אליך? |
| `onboarding.gender.m` | בלשון זכר |
| `onboarding.gender.f` | בלשון נקבה |
| `onboarding.gender.note` | משפיע על הפנייה בערבית. אפשר לשנות בהגדרות. |
| `onboarding.level.title` | כמה ערבית את/ה יודע/ת? |
| `onboarding.level.zero` | מתחיל/ה מאפס |
| `onboarding.level.letters` | מכיר/ה את האותיות |
| `onboarding.goal.title` | מה היעד היומי? |
| `onboarding.goal.5` | 5 דקות · רגוע |
| `onboarding.goal.10` | 10 דקות · סטנדרטי |
| `onboarding.goal.15` | 15 דקות · רציני |
| `onboarding.goal.20` | 20 דקות · אינטנסיבי |
| `onboarding.next` | המשך |
| `onboarding.exit.title` | לצאת מהשיעור? |
| `onboarding.exit.body` | אפשר להמשיך אחר כך מאותה נקודה. |
| `onboarding.firstSentence.title` | הרגע אמרת את המשפט הראשון שלך בערבית! |
| `onboarding.notif.title` | נזכיר לך לשמור על הרצף |
| `onboarding.notif.body` | פעם ביום, לא יותר. |
| `onboarding.notif.yes` | כן, תזכירו לי |
| `onboarding.notif.no` | לא עכשיו |
| `onboarding.notif.time` | באיזו שעה להזכיר? |

## 7. Accessibility
- סדר פוקוס: חזרה → progress (קריאה בלבד) → כותרת → אפשרויות (ימין→שמאל, מעלה→מטה) → "המשך".
- `OptionCard` = `accessibilityRole="radio"`, `accessibilityState.selected`; הקבוצה `radiogroup` עם תווית הכותרת.
- ערבית בשלב Gender/Welcome: `accessibilityLanguage="ar"`; תווית "ערבית: כִּיפַכּ, פירוש: מה שלומך (זכר)".
- הרשאת מיקרופון: מסבירים לפני ההרשאה ([lesson-player §4.2]), כיתוב `NSMicrophoneUsageDescription` בעברית.
- כל יעדי המגע ≥ 48dp; `OptionCard` גובה 64dp. 200% Dynamic Type: כרטיסים גדלים, "המשך" נשאר נראה (תחתון sticky; התוכן גולל).
- צלילי שמע: לא מתנגנים אוטומטית כשקורא מסך פעיל.

## 8. Data
- **כותב:** `user_prefs {reason, genderForAddress, startLevel, dailyGoalMin, notifTime, notifEnabled, onboardingDone}` (SQLite); ללא שרת וללא חשבון.
- **קורא:** חבילת `onb.1` (מצורפת), `characters.yaml` (סמירה).
- אין אירועי analytics ב-v1 (ADR 0002). יעד ה-90 שניות ([01 §2]) נבדק בבדיקות שמישות ידניות, לא בטלמטריה.

## 9. Acceptance tests (Maestro)
1. הפעלה נקייה → רואה "יאללה, בואו נדבר ערבית" ו"أهلين!" → `tapOn: "בואו נתחיל"`.
2. בחירת "עבודה" → "המשך" מופעל; `tapOn: "המשך"`. בשלב מגדר בחירת "בלשון נקבה" → "המשך".
3. בחירת "מתחיל/ה מאפס" ויעד "10 דקות" → ההפעלה מתחילה שיעור: `assertVisible: "مرحبا"`.
4. השלמת 6 התרגילים (הרשאת מיקרופון מאושרת; הקלטה ← "אמרתי נכון") → מסך "הרגע אמרת את המשפט הראשון שלך".
5. `tapOn: "המשך"` → בקשת התראות (בורר שעה, ברירת מחדל 20:00) → `tapOn: "לא עכשיו"` → נחיתה ב-Learn, `assertVisible: LessonNode current`.
6. תרחיש מיקרופון נדחה: ההרשאה נדחית → התרגיל האחרון מוחלף ב-`tile_build` ואפשר להשלים; Learn נטען.
7. תרחיש אופליין (מצב טיסה): כל הצעדים מושלמים, מסך "המשפט הראשון" ובקשת ההתראות מוצגים; אין מסך חשבון בשום שלב.
8. פתיחה מחדש באמצע (kill app אחרי שלב 3) → חוזרים לשלב 4 עם הבחירות שנשמרו.
