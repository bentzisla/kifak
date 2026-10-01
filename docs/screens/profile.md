# Screen Spec · Profile (פרופיל)

**Tier:** T2 · **מקורות:** [01-product-spec §4, §10](../01-product-spec.md), [04-curriculum §4](../04-curriculum.md), [02-architecture §4, §7](../02-architecture.md), [03-design-system](../03-design-system.md)

## 1. Purpose
להציג את ההתקדמות והרצף של המשתמש בצורה מעודדת, ולתת שליטה בהגדרות (מגדר פנייה, תעתיק, שמע/מיקרופון, התראות). כל הנתונים מקומיים במכשיר — אין חשבון ([ADR 0001](../adr/0001-no-business-features.md)).

## 2. Entry / Exit
- **כניסה:** טאב שלישי `/(tabs)/profile` (P0). Deep link: `yalla://profile`. נחיתה מ-GoalRing/XP ב-Learn.
- **יציאה:** `/settings` (מסך מלא, מקובץ ל-Sections), `/settings/translit`, `/settings/notifications`, `/settings/name` (עריכת שם מקומי), `/streak` (Sheet), `/profile/achievements`.
- ב-P0 כפתור ⚙️ בכותרת פותח `/settings`; אין עריכת תמונה; השם (אופציונלי) נשמר במכשיר בלבד.

## 3. Layout
```
┌──────────────────────────────────────────┐
│                          [IconButton ⚙]   │
│   ⌒ arch frame ⌒                          │
│  [CharacterAvatar daniel/a lg · idle]     │
│  heH1  דניאל                              │  ← שם מקומי (`user_prefs.displayName`; ברירת מחדל: "לומד/ת")
│  heSmall  לומד/ת ערבית מ-אוקטובר 2026      │
│  [ Chip: בלשון זכר ]                      │
├──────────────────────────────────────────┤
│ Card raised: סטטיסטיקות (2×2 Stat)        │
│  [🔥 StreakFlame md  12 ימים ברצף]        │
│  [XPBadge  1,240 XP]  [❄ הקפאות 1/2]      │
│  [מילים שנלמדו 183]   [שיעורים 42]        │
├──────────────────────────────────────────┤
│ Card: יעד שבועי — 7 נקודות יום (●●●○○○○)  │
│       GoalRing יומי                       │
├──────────────────────────────────────────┤
│ heH3 הישגים  [Badge ×4 מוצגים, "הכל"]│
├──────────────────────────────────────────┤
│ heH3 הגדרות מהירות                         │
│  ⚬ מגדר פנייה ................ [זכר ▾]   │
│  ⚬ תעתיק עברי ................. [אוטומטי ▾]│
│  ⚬ שמע ומיקרופון ................ [›]      │
│  ⚬ התראות ...................... [›]       │
│  ⚬ מצב כהה ...................  [Switch]   │
│  ⚬ כל ההגדרות ................  [›]        │
└──────────────────────────────────────────┘
 TabBar
```
### 3.1 מסך הגדרות (`/settings`) — [01 §10]
קבוצות `Card` עם שורות `SettingRow` (גובה 56dp, אייקון, תווית `heBody`, ערך `textSecondary`, chevron מהופך):
1. **לימוד:** מגדר פנייה (זכר/נקבה — Sheet בחירה); **מדרגת תעתיק** (אוטומטי / נעול T3 / T2 / T1 / T0 — Sheet עם תצוגה מקדימה חיה של `ArabicText` "كيفك؟" בכל מדרגה); גודל גופן ערבי (סליידר 4 צעדים ×0.9/1.0/1.15/1.3 + תצוגה מקדימה); יעד יומי (5/10/15/20).
2. **שמע ומיקרופון:** קול מועדף (גבר/אישה — `AudioButton` לדוגמה); מהירות שמע (רגיל/איטי כברירת מחדל); מיקרופון on/off (כבוי = no-mic קבוע); שמע on/off (כבוי = no-audio קבוע); אפקטים קוליים; הפטיקה.
3. **תצוגה:** מצב כהה (אוטומטי/בהיר/כהה); הפחתת אנימציות (מערכת/כבוי/דלוק).
4. **התראות:** תזכורת יומית on/off + שעה; "הרצף בסכנה" on/off.
5. **פרופיל:** שם (נשמר במכשיר בלבד); **P2:** גיבוי — ייצוא/ייבוא קובץ מקומי (ביוזמת המשתמש). אין התחברות, חשבון או מחיקת חשבון; הקלטות קול אינן נשמרות.
6. **אודות:** גרסה, הצהרת נגישות, תנאים ופרטיות, יצירת קשר, משוב.
כל שינוי נכנס לתוקף מיידית (ללא "שמירה"), עם Toast קצר רק לשינויים עם השפעה לא-ברורה (מגדר: "נעדכן את הפנייה בערבית").

## 4. States
| מצב | תוכן |
|---|---|
| **טעינה** | `Skeleton`: אווטאר+שורות Stat (< 300ms). |
| **משתמש חדש (0 XP)** | Stats מציגים 0; רצף "0 — התחילו היום"; Card אפור "השיעור הראשון מחכה" + כפתור "ללמידה". הישגים: `EmptyState` קטן "הישגים יופיעו בהמשך". |
| **שגיאה** | כשל בקריאת נתונים: `ErrorState` + "נסו שוב"; הגדרות מקומיות תמיד זמינות. |
| **אופליין** | הכול זמין (הכול מקומי). |
| **רצף בסכנה** | `StreakFlame at-risk` + שורת "למדו היום כדי לשמור על הרצף" (ללא אשמה). |
| **הישגים (P1)** | לא מוצגים ב-P0 (אין שורה ריקה). |

## 5. Interactions & motion
- `StreakFlame md` לחיצה → Sheet רצף: לוח חודש (ימים צבועים `xp`, מוקפאים `primary`-בהיר), שיא (`longest`), "הקפאות: n/2". הקפאת רצף נצברת אוטומטית (1 לכל 7 ימי רצף, עד 2) ומשמשת אוטומטית ביום שהוחמץ — ללא רכישה וללא מטבע.
- שורות הגדרה: לחיצה → Sheet בחירה (`sheet` 320ms) עם `haptic.selection` בכל שינוי; Switch: `haptic.light`, מעבר 150ms.
- שינוי מדרגת תעתיק/גודל גופן: התצוגה המקדימה מתעדכנת בחיות (crossfade 150ms).
- מצב כהה: מעבר צבעים crossfade 240ms (סטטי ב-reduce-motion).
- Pull-to-refresh: חישוב מחדש של הסטטיסטיקה המקומית.
- Avatar: `idle` Rive בלבד; מחייך (`happy`) בכניסה כשיש שיא חדש.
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
| `profile.achievements.title` | הישגים |
| `profile.achievements.empty` | הישגים יופיעו בהמשך |
| `profile.achievements.all` | הכול |
| `profile.freezes` | הקפאות רצף: {n} מתוך 2 |
| `profile.quick.title` | הגדרות מהירות |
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
| `settings.translit.auto` | אוטומטי (יורד בהדרגה) |
| `settings.translit.lock` | נעול על {tier} |
| `settings.translit.t3` / `.t2` / `.t1` / `.t0` | תמיד / בלחיצה / לפריט חדש / ללא |
| `settings.arabicFont.title` | גודל הגופן הערבי |
| `settings.dailyGoal.title` | יעד יומי |
| `settings.section.audio` | שמע ומיקרופון |
| `settings.voice.title` | קול מועדף |
| `settings.voice.male` / `.female` | גבר / אישה |
| `settings.audioSpeed.title` | מהירות שמע |
| `settings.mic.title` | מיקרופון ודיבור |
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
| `settings.notif.streak` | הרצף בסכנה |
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
| `streak.sheet.freezes` | הקפאות רצף: {n} מתוך 2 |
| `streak.sheet.freezes.note` | מרוויחים הקפאה אחת על כל 7 ימים ברצף. |

## 7. Accessibility
- סדר פוקוס: הגדרות (⚙) → Avatar/שם → Stats → יעד שבועי → הישגים → הגדרות מהירות → TabBar. כותרות אזור `header`.
- Stat: תווית מאוחדת "12 ימים ברצף". נקודות השבוע: "השבוע: למדתם 3 ימים מתוך 7" (ולא 7 אלמנטים נפרדים), כל נקודה מסומנת גם בצורה (מלא/ריק) — לא רק צבע.
- `SettingRow` `accessibilityRole="button"` (או `switch` עם `accessibilityState.checked`); תווית "מדרגת תעתיק, אוטומטי".
- בחירת תעתיק: תצוגה מקדימה `accessibilityLanguage="ar"` על הערבית; כל אפשרות `radio`.
- 48dp: שורות 56dp; Switch hit 48dp. 200%: Stats בעמודה, שורות מתרחבות (`minHeight`), ערכים עוברים לשורה משנית.
- ניגודיות: `streakText` על `surface` 4.99; Chip מגדר `onPrimarySoft`/`primarySoft` 6.81.
- פרטיות: הכול מקומי; טקסט ברור בעברית ללא "dark patterns".

## 8. Data
- **קורא:** `user_prefs` (כולל `displayName`, `genderForAddress`), `streaks` (current, longest, last_day, freezes), סכום `xp_log`, ספירת `item_state` (ללא "culture"), ספירת `lesson_progress` מושלמים, `xp` יומי, `achievements` (P1).
- **כותב:** `user_prefs` (כל שינוי הגדרה ושם — SQLite מקומי בלבד).
- **אירועים:** `profile_viewed`, `streak_sheet_opened`, `setting_changed {key, from, to}`, `translit_tier_locked {tier}`, `gender_changed {to}`, `font_scale_changed`, `name_changed`, `mic_disabled_in_settings`.
- **Zustand:** `prefsStore` (מקור אמת לתצוגה; כותב ל-SQLite), `profileStore {stats}`.

## 9. Acceptance tests (Maestro)
1. טאב "פרופיל" → רואה שם, "ימים ברצף", "XP", "מילים שנלמדו".
2. `tapOn: ⚙` → `/settings`; שינוי "מגדר פנייה" ל"בלשון נקבה" → Toast "נעדכן את הפנייה בערבית"; חזרה, ה-Chip מציג "בלשון נקבה".
3. "תעתיק עברי" → בחירת "ללא" → התצוגה המקדימה "كيفك؟" ללא תעתיק; פתיחת שיעור → intro_card חדש עדיין מציג תעתיק (פריט חדש) אך tile_build ללא תעתיק.
4. הפעלת מצב כהה → צבעי `bg` משתנים ל-`#14110E` (screenshot); הפעלת Reduce Motion → אין אנימציית מעבר.
5. כיבוי "מיקרופון ודיבור" → שיעור `speak` מוחלף ב-`tile_build`.
6. שינוי השם ב-`/settings/name` → הכותרת בפרופיל מתעדכנת; נשמר אחרי הפעלה מחדש של האפליקציה; אין שום פריט "חשבון"/"התחברות" בפרופיל או בהגדרות.
7. מצב טיסה → כל המסך והגדרות פועלים (הכול מקומי).
