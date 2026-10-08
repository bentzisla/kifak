# Screen Spec · Profile (פרופיל)

> **ADR 0007 (2026-10-05):** חשבון אופציונלי (Sign in with Google) נוסף. כל מקום במסמך הזה שאומר "אין חשבון" מתייחס למצב אורח; מסך החשבון, הגיבוי והחברים מוגדרים ב-[account.md](account.md), [friends.md](friends.md) ו-[offline-storage.md](offline-storage.md).

> **v1 (ADR 0002):** אין הישגים, הקפאות/תיקון רצף, הגדרת מדרגות תעתיק, "הרצף בסכנה" כהתראה או analytics. הרצף = יום מקומי אחד עם שיעור אחד לפחות. תעתיק = מתג אחד גלובלי. תזכורת = התראה מקומית יומית אחת בשעה שהמשתמש בוחר.

**Tier:** T2 · **מקורות:** [ADR 0002](../adr/0002-v1-reliability-first.md), [01-product-spec §4, §10](../01-product-spec.md), [04-curriculum §4](../04-curriculum.md), [02-architecture §4, §7](../02-architecture.md), [03-design-system](../03-design-system.md)

## 1. Purpose
להציג את ההתקדמות והרצף של המשתמש בצורה מעודדת, ולתת שליטה בהגדרות (מגדר פנייה, תעתיק, שמע/מיקרופון, תזכורת יומית). כל הנתונים מקומיים במכשיר — אין חשבון ([ADR 0001](../adr/0001-no-business-features.md)).

## 2. Entry / Exit
- **כניסה:** טאב שלישי `/(tabs)/profile` (P0). Deep link: `yalla://profile`. נחיתה מ-GoalRing/XP ב-Learn.
- **יציאה:** `/settings` (מסך מלא, מקובץ ל-Sections), `/settings/name` (עריכת שם מקומי), `/streak` (Sheet).
- ב-P0 כפתור ⚙️ בכותרת פותח `/settings`; אין עריכת תמונה; השם (אופציונלי) נשמר במכשיר בלבד.

## 3. Layout
```
┌──────────────────────────────────────────┐
│                          [IconButton ⚙]   │
│   ⌒ arch frame ⌒                          │
│  [CharacterAvatar daniel/a lg · idle, סטטי]     │
│  heH1  דניאל                              │  ← שם מקומי (`user_prefs.displayName`; ברירת מחדל: "לומד/ת")
│  heSmall  לומד/ת ערבית מ-אוקטובר 2026      │
│  [ Chip: בלשון זכר ]                      │
├──────────────────────────────────────────┤
│ Card raised: סטטיסטיקות (2×2 Stat)        │
│  [🔥 StreakFlame md  12 ימים ברצף]        │
│  [XPBadge  1,240 XP]                      │
│  [מילים שנלמדו 183]   [שיעורים 42]        │
├──────────────────────────────────────────┤
│ Card: יעד שבועי — 7 נקודות יום (●●●○○○○)  │
│       GoalRing יומי                       │
├──────────────────────────────────────────┤
│ heH3 הגדרות                                │
│ ┌ LevelCard: הרמה שלך בערבית מדוברת ───┐  │
│ │ B1 · סולם 5 צעדים                     │  │
│ │ [ הצגת ההתקדמות ל-B2 ]  (נפתח בלחיצה) │  │
│ └───────────────────────────────────────┘  │
│ הגדרות מהירות:                            │
│  ⚬ מגדר פנייה ................ [זכר ▾]   │
│  ⚬ תעתיק עברי ................. [Switch]   │
│  ⚬ שמע ומיקרופון ................ [›]      │
│  ⚬ בדיקת דיבור אוטומטית ........ [Switch]   │
│  ⚬ תזכורת יומית ..... [Switch · 20:00]    │
│  ⚬ מצב כהה ...................  [Switch]   │
│  ⚬ כל ההגדרות ................  [›]        │
└──────────────────────────────────────────┘
 TabBar
```
### 3.1 מסך הגדרות (`/settings`) — [01 §10]
קבוצות `Card` עם שורות `SettingRow` (גובה 56dp, אייקון, תווית `heBody`, ערך `textSecondary`, chevron מהופך):
1. **לימוד:** מגדר פנייה (זכר/נקבה — Sheet בחירה); **תעתיק עברי** (`Switch` יחיד, מופעל/כבוי, חל על כל המסלול; כל עוד לא נבחר — ברירת המחדל של הסקשן הנוכחי, [03 §10.1]; עם תצוגה מקדימה חיה של `ArabicText` "كيفك؟"); גודל גופן ערבי (סליידר 4 צעדים ×0.9/1.0/1.15/1.3 + תצוגה מקדימה); יעד יומי (5/10/15/20).
2. **שמע ומיקרופון:** קול מועדף (גבר/אישה — `AudioButton` לדוגמה); מהירות שמע (רגיל/איטי כברירת מחדל); מיקרופון on/off (כבוי = no-mic קבוע); **בדיקת דיבור אוטומטית** (`Switch`, ברירת מחדל: **מופעל**; כבוי = "הקלט והשווה" בלבד, ללא שליחת אודיו; `user_prefs.speechCheck`; עם הערה "ההקלטה נשלחת לבדיקה ונמחקת מיד", ואפשר תמיד להשתמש ב"אמרתי נכון"); שמע on/off (כבוי = no-audio קבוע); אפקטים קוליים; הפטיקה.
3. **תצוגה:** מצב כהה (אוטומטי/בהיר/כהה); הפחתת אנימציות (מערכת/כבוי/דלוק).
4. **התראות:** תזכורת יומית on/off + שעה שהמשתמש בוחר (`time picker`). התראה מקומית אחת ביום; אין תזמון חכם ואין שרת.
5. **פרופיל:** שם (נשמר במכשיר בלבד); **P2:** גיבוי — ייצוא/ייבוא קובץ מקומי (ביוזמת המשתמש). אין התחברות, חשבון או מחיקת חשבון; הקלטות קול אינן נשמרות.
6. **אודות:** גרסה, הצהרת נגישות, תנאים ופרטיות, יצירת קשר, משוב.
כל שינוי נכנס לתוקף מיידית (ללא "שמירה"), עם Toast קצר רק לשינויים עם השפעה לא-ברורה (מגדר: "נעדכן את הפנייה בערבית").

**UX 1.4.1 · רמה ומילים:** בחלק הסטטיסטיקה אין עוד כרטיס "המילים שלמדת" (הוא עבר לטאב התרגול, [practice.md](practice.md) ו-[words.md](words.md)) ואין מפת רמה. כרטיס `LevelCard` (`testID="profile-level-map"`) הוא הפריט **הראשון** מתחת לכותרת "הגדרות", מעל שאר ההגדרות, ואינו מופיע בשום מקום אחר באפליקציה (גם לא במסך הלמידה). הכרטיס (`Card flat`): כיתוב `heCaption` "הרמה שלך בערבית מדוברת"; הרמה ב-`heH1 primary` (`level-current`) עם `heSmall` ("בתחילת הדרך" / "הרמה שהגעת אליה"); משפט המשמעות `heBody`; סולם חמש הרמות (Pre-A1 עד B2) כשהצעד הנוכחי ב-`primary`. מתחת לסולם כפתור `Button secondary` ברוחב מלא (`testID="level-progress-toggle"`, `accessibilityState.expanded`): "הצגת ההתקדמות ל-B2" / "הסתרת ההתקדמות ל-B2". **רק אחרי לחיצה** נפתח הבלוק `level-progress` (אחוז, פס דק, "{k} מתוך {n} שיעורים במסלול · כ-{h} שעות", "עד {next}: עוד כ-{h} שעות") ומתחתיו הערכת הזמן (שורת הקצב, "עד {next}: בערך …", "אם תכפיל את הקצב …", "זו הערכה גסה …" והערת ה-CEFR). המצב מקומי: ברירת המחדל סגור והוא חוזר להיות סגור בכל כניסה למסך. פתיחה: `FadeIn` 200ms (סטטי ב-reduce motion).

**UX 1.4 · סדר ותוכן:** הגרף בא לפני כרטיס הסטטיסטיקה: מתחת ללמידה/חשבון בא `ProgressHistory` ואחריו כרטיס הסטטיסטיקה. בלשונית 7 הימים הגרף הוא `DayBars` המשותף עם פרופיל החבר (XP לכל יום; בפרופיל העצמי אין עדיין ספירת שיעורים לפי יום, ולכן שורת השיעורים מוסתרת); לשונית 30 הימים ללא שינוי. בכרטיס הסטטיסטיקה לכל נתון אייקון (`flame` ו-`trophy` בצבע `streak`, `star` ו-`target` בצבע `xp`, `book` ב-`primary`), ומתחתיו שורת `heSmall textSecondary`: "עוד {k} ימים לרצף של {next}" כש-`next` הוא הראשון מבין 3, 7, 14, 30, 50, 100, 200, 365 מעל הרצף הנוכחי, ו-"רצף של {n}, כל הכבוד!" מ-365 ומעלה.

## 4. States
| מצב | תוכן |
|---|---|
| **טעינה** | `Skeleton`: אווטאר+שורות Stat (< 300ms). |
| **משתמש חדש (0 XP)** | Stats מציגים 0; רצף "0 — התחילו היום"; Card אפור "השיעור הראשון מחכה" + כפתור "ללמידה". |
| **שגיאה** | כשל בקריאת נתונים: `ErrorState` + "נסו שוב"; הגדרות מקומיות תמיד זמינות. |
| **אופליין** | הכול זמין (הכול מקומי). |
| **רצף בסכנה** | `StreakFlame at-risk` + שורת "למדו היום כדי לשמור על הרצף" (ללא אשמה). |

## 5. Interactions & motion
- `StreakFlame md` לחיצה → Sheet רצף: לוח חודש (ימים צבועים `xp`) ושיא (`longest`). הרצף פשוט: יום לוח מקומי אחד = לפחות שיעור אחד; אין הקפאה ואין תיקון רצף.
- שורות הגדרה: לחיצה → Sheet בחירה (`sheet` 320ms) עם `haptic.selection` בכל שינוי; Switch: `haptic.light`, מעבר 150ms.
- שינוי מתג התעתיק/גודל גופן: התצוגה המקדימה מתעדכנת בחיות (crossfade 150ms).
- מצב כהה: מעבר צבעים crossfade 240ms (סטטי ב-reduce-motion).
- Pull-to-refresh: חישוב מחדש של הסטטיסטיקה המקומית.
- Avatar: איור סטטי; `happy` בכניסה כשיש שיא חדש (החלפת איור, crossfade 150ms).
- **Reduce motion:** ללא count-up, ללא נשימה; מעברים מיידיים/crossfade.

## 6. Copy (i18n)
| key | טקסט |
|---|---|
| `profile.title` | פרופיל |
| `profile.joined` | לומד/ת ערבית מ-{month} |
| `profile.name.default` | לומד/ת |
| `profile.gender.m` / `.f` | בלשון זכר / בלשון נקבה |
| `profile.stats.streak` | ימים ברצף |
| `profile.stats.streak.zero` | התחילו היום |
| `profile.stats.xp` | XP |
| `profile.stats.words` | מילים שנלמדו |
| `profile.stats.lessons` | שיעורים |
| `profile.week.title` | השבוע שלך |
| `profile.quick.title` | הגדרות מהירות |
| `profile.level.caption` | הרמה שלך בערבית מדוברת |
| `profile.level.show` | הצגת ההתקדמות ל-B2 |
| `profile.level.hide` | הסתרת ההתקדמות ל-B2 |
| `profile.level.progress` | ההתקדמות ל-B2 |
| `profile.level.estimate` | זו הערכה גסה לפי זמן לימוד באפליקציה, לא מדידה. כדי להגיע ל-B2 צריך גם הרבה שיחה אמיתית עם דוברי ערבית מחוץ לאפליקציה. |
| `profile.level.cefr` | הסולם הוא לפי CEFR לדיבור יומיומי (לא לקריאה ולכתיבה בערבית ספרותית). |
| `profile.new.body` | השיעור הראשון מחכה לכם |
| `profile.new.cta` | ללמידה |
| `profile.streak.atRisk` | למדו היום כדי לשמור על הרצף |
| `profile.error.title` | לא הצלחנו לטעון את הפרופיל |
| `settings.title` | הגדרות |
| `settings.section.learning` | לימוד |
| `settings.gender.title` | מגדר פנייה |
| `settings.gender.note` | משפיע על הפנייה בערבית |
| `settings.gender.toast` | נעדכן את הפנייה בערבית |
| `settings.translit.title` | תעתיק עברי |
| `settings.translit.note` | מציג תעתיק עברי מתחת לערבית. אפשר לשנות בכל רגע. |
| `settings.arabicFont.title` | גודל הגופן הערבי |
| `settings.dailyGoal.title` | יעד יומי |
| `settings.section.audio` | שמע ומיקרופון |
| `settings.voice.title` | קול מועדף |
| `settings.voice.male` / `.female` | גבר / אישה |
| `settings.audioSpeed.title` | מהירות שמע |
| `settings.mic.title` | מיקרופון ודיבור |
| `settings.speechCheck.title` | בדיקת דיבור אוטומטית |
| `settings.speechCheck.note` | בודק את ההגייה אחרי ההקלטה. ההקלטה נשלחת לבדיקה ונמחקת מיד. אפשר תמיד להמשיך עם "אמרתי נכון". |
| `settings.audio.title` | שמע |
| `settings.sfx.title` | אפקטים קוליים |
| `settings.haptics.title` | רטט |
| `settings.section.display` | תצוגה |
| `settings.darkMode.title` | מצב כהה |
| `settings.darkMode.auto` / `.light` / `.dark` | אוטומטי / בהיר / כהה |
| `settings.reduceMotion.title` | הפחתת אנימציות |
| `settings.section.notifications` | התראות |
| `settings.notif.daily` | תזכורת יומית |
| `settings.notif.time` | שעה |
| `settings.section.profile` | פרופיל |
| `settings.profile.name` | שם |
| `settings.profile.backup` | גיבוי: ייצוא וייבוא (P2) |
| `settings.section.about` | אודות |
| `settings.about.version` | גרסה {v} |
| `settings.about.accessibility` | הצהרת נגישות |
| `settings.about.terms` | תנאי שימוש |
| `settings.about.privacy` | מדיניות פרטיות |
| `settings.about.contact` | יצירת קשר |
| `streak.sheet.title` | הרצף שלך |
| `streak.sheet.longest` | השיא שלך: {n} ימים |

## 7. Accessibility
- סדר פוקוס: הגדרות (⚙) → Avatar/שם → Stats → יעד שבועי → כרטיס הרמה (כפתור "הצגת ההתקדמות" עם `expanded`) → הגדרות מהירות → TabBar. כותרות אזור `header`.
- Stat: תווית מאוחדת "12 ימים ברצף". נקודות השבוע: "השבוע: למדתם 3 ימים מתוך 7" (ולא 7 אלמנטים נפרדים), כל נקודה מסומנת גם בצורה (מלא/ריק) — לא רק צבע.
- `SettingRow` `accessibilityRole="button"` (או `switch` עם `accessibilityState.checked`); תווית "תעתיק עברי, מופעל".
- מתג התעתיק: `switch` + `accessibilityState.checked`; תצוגה מקדימה עם `accessibilityLanguage="ar"` על הערבית.
- 48dp: שורות 56dp; Switch hit 48dp. 200%: Stats בעמודה, שורות מתרחבות (`minHeight`), ערכים עוברים לשורה משנית.
- ניגודיות: `streakText` על `surface` 4.99; Chip מגדר `onPrimarySoft`/`primarySoft` 6.81.
- פרטיות: הכול מקומי; טקסט ברור בעברית ללא "dark patterns".

## 8. Data
- **קורא:** `user_prefs` (כולל `displayName`, `genderForAddress`), `streaks` (current, longest, last_day), סכום `xp_log`, ספירת `item_state` (ללא "culture"), ספירת `lesson_progress` מושלמים, `xp` יומי.
- **כותב:** `user_prefs` (כל שינוי הגדרה ושם — SQLite מקומי בלבד).
- אין אירועי analytics ב-v1 (ADR 0002); רק דיווח קריסות (Sentry).
- **Zustand:** `prefsStore` (מקור אמת לתצוגה; כותב ל-SQLite), `profileStore {stats}`.

## 9. Acceptance tests (Maestro)
1. טאב "פרופיל" → רואה שם, "ימים ברצף", "XP", "מילים שנלמדו".
2. `tapOn: ⚙` → `/settings`; שינוי "מגדר פנייה" ל"בלשון נקבה" → Toast "נעדכן את הפנייה בערבית"; חזרה, ה-Chip מציג "בלשון נקבה".
3. "תעתיק עברי" → כיבוי המתג → התצוגה המקדימה "كيفك؟" ללא תעתיק; פתיחת שיעור → גם intro_card וגם tile_build ללא תעתיק (לחיצה ארוכה על מילה עדיין מציגה תעתיק); הדלקה מחדש → התעתיק חוזר בכל המסכים.
4. הפעלת מצב כהה → צבעי `bg` משתנים ל-`#14110E` (screenshot); הפעלת Reduce Motion → אין אנימציית מעבר.
5. כיבוי "מיקרופון ודיבור" → שיעור `speak` מוחלף ב-`tile_build`.
5א. "בדיקת דיבור אוטומטית" מופעלת כברירת מחדל; כיבוי → בתרגיל `speak` אין מצב עיבוד ואין בקשת רשת, רק "הקלט והשווה"; הדלקה מחדש → STT חוזר. ההגדרה נשמרת אחרי הפעלה מחדש.
6. שינוי השם ב-`/settings/name` → הכותרת בפרופיל מתעדכנת; נשמר אחרי הפעלה מחדש של האפליקציה; אין שום פריט "חשבון"/"התחברות" בפרופיל או בהגדרות.
7. מצב טיסה → כל המסך והגדרות פועלים (הכול מקומי; בדיבור נפילה שקטה ל"הקלט והשווה").
