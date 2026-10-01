# Screen Spec · Learn (מפת המסלול)

**Tier:** T2 · **מקורות:** [01-product-spec §1,§4](../01-product-spec.md), [04-curriculum §1,§5](../04-curriculum.md), [03-design-system §11](../03-design-system.md)

## 1. Purpose
להראות לאן המשתמש הגיע ולהכניס אותו לשיעור הבא בלחיצה אחת, על מסלול מתפתל ומעורר ("עוד שיעור אחד").

## 2. Entry / Exit
- **כניסה:** טאב ראשון (`/(tabs)/learn`), נחיתה ראשית אחרי Onboarding/פתיחת אפליקציה.
- **יציאה:**
  - LessonNode `current`/`available`/`completed` → `/lesson/[lessonId]` (מודאלי מסך-מלא, `presentation: 'fullScreenModal'`, אנימציית עלייה `sheet`).
  - צומת `checkpoint` → `/lesson/[unitId].checkpoint`.
  - לחיצה על `UnitHeader` → `/unit/[unitId]` (Sheet: מטרה "אחרי היחידה תוכל/י…", Grammar tip, כרטיסי תרבות) — P0 רק Sheet קריאה.
  - אייקוני עליון: רצף → Sheet רצף (`/streak`), לבבות (P1) → Sheet לבבות, XP/GoalRing → Profile.
- **Deep link:** `yalla://learn`, `yalla://learn?unit=u03`.

## 3. Layout
מסך RTL; עמודת מסלול גוללת אנכית (FlashList, `inverted=false`, גובה לפי יחידות); `UnitHeader` נדבק למעלה (`sticky`).
```
┌──────────────────────────────────────────┐
│ [StreakFlame sm 12]  [GoalRing]  [Heart 5]│  ← TopBar 56dp (hearts רק P1)
├──────────────────────────────────────────┤
│ UnitHeader sticky  ▸ סקשן 1 · יחידה 1     │
│  שלום! מה נשמע?        [ספר/טיפ 📖]       │  ← צבע רקע לפי סקשן
├──────────────────────────────────────────┤
│               ★ LessonNode (current)      │
│          ‹ SpeechBubble "התחל!" ›          │
│                                           │
│     (LessonNode)   ← כל צומת מוזז אופקית  │
│ ⌇ תפר רץ מחבר     ⌇                        │
│               (LessonNode)                │
│        (LessonNode)                       │
│                (LessonNode)               │
│        [★ checkpoint 92dp]                │
│                                           │
│  [CharacterAvatar sm  — אבו סמיר, יושב]   │  ← "דמות תקועה" כל ~5 צמתים (אופציונלי)
├──────────────────────────────────────────┤
│ UnitHeader (יחידה 2 · "אני ...")  נעול     │
│  ...                                      │
└──────────────────────────────────────────┘
 TabBar (למידה · תרגול · פרופיל)
```
### 3.1 גיאומטריית המסלול (מדויק)
- **ציר מרכזי** = מרכז המסך. רוחב מסלול פעיל = `screenWidth − 2×gutter`. היסט צומת i (בdp, חיובי = לכיוון `start` = ימין ב-RTL):
  `offsetPattern = [0, 56, 84, 56, 0, −56, −84, −56]` (סינוס מדוגם, מחזור 8 צמתים), `offset = pattern[i mod 8]`, מוגבל ל-`±(screenWidth/2 − 56)`.
- מרווח אנכי בין צמתים: **104dp** (צומת 76 + עומק 6 + 22). בין יחידה ליחידה: `UnitHeader` 96dp + 24dp.
- **חיבורים:** קו תפר-רץ (`dash 4/4`, 2dp, `border`) עקום (Bézier רבועי) בין מרכזי צמתים, מצויר ב-Skia Canvas אחד מאחורי הצמתים. קטע שהושלם = `xp` 40%; קטע עתידי = `border`.
- **רקע:** `bg`; לכל סקשן "טון" עדין (`primarySoft` 30% בסקשן 1, זית-בהיר בסקשן 2…) כרצועה בין `UnitHeader`ים. אין רקמה מאחורי הצמתים.
- צומת `checkpoint` (כוכב-שמונה) בסוף יחידה (או כל הסקשן) על הציר המרכזי.
- בחירת שורת-דמות: כל ~5 צמתים בצד הנגדי להיסט, `CharacterAvatar sm` סטטי (PNG) — דקורטיבי, `idle` Rive רק לדמות הצמודה ל-current (אחד בלבד, S2).

### 3.2 מצבי LessonNode (ראו [03 §11.2.3])
`locked`, `available`, `current` (בדיוק אחד בכל המסלול: השיעור הלא-מושלם הראשון), `completed` (1–5 כתרים), `legendary` (P1), `checkpoint`.

### 3.3 TopBar
`StreakFlame sm` + מספר (`streakText`), `GoalRing` (יעד יומי 36dp), `HeartCounter compact` (P1). לחיצה על כל אחד פותחת Sheet מתאים. מסך ה-P0 מציג רק רצף+יעד.

### 3.4 UnitHeader
כרטיס 96dp רוחב מלא, radius 0 למעלה/`lg` למטה, צבע רקע לפי סקשן (`primary`/`secondary`/`success`/`gem` — `textInverse`), StitchBorder 8dp בקצה התחתון, כותרת `heH2` ("יחידה 1 · שלום! מה נשמע?"), שורת משנה "סקשן 1 · השיחה הראשונה" `heSmall`, כפתור `IconButton soft` "ספר" (Sheet יחידה). `sticky`: כשיחידה הבאה מגיעה — מוחלפת ב-`pop` 240ms.

## 4. States
| מצב | התנהגות |
|---|---|
| **טעינה** | `Skeleton`: UnitHeader + 6 צמתים אפורים (דפוס הסינוס) עד 600ms; אם הנתונים כבר ב-SQLite — אין skeleton. |
| **ריק (משתמש חדש, אפס התקדמות)** | צומת 1 `current` + בועה "התחל!" + `CharacterAvatar` סמירה `talking` ליד; בראש "היום הראשון שלך" `Card tip`. |
| **שגיאה** | כשל קריאת חבילה: `ErrorState generic` "משהו השתבש בטעינת המסלול" + "נסו שוב"; לא חוסם שיעורים שהורדו. |
| **אופליין** | שורת Banner דקה (32dp, `warningSoft`) "אין חיבור — השיעורים שהורדו זמינים"; צמתי יחידה שלא הורדה: אייקון ענן-חצוי + לחיצה → Toast "היחידה לא הורדה. התחברו כדי להוריד"; דיבור מוחלף ב-no-mic אוטומטית. |
| **הצלחה/התקדמות** | חזרה מ-Lesson Complete: אנימציית "הצומת הושלם" ופתיחת הצומת הבא (§5). |
| **נעילה** | יחידה ≥ 2 נעולה עד סיום הקודמת, או "דילוג" ע"י Section Test (P1). נעילה = אייקון מנעול + תווית, לא רק אפור. |
| **סיום קורס (P0)** | אחרי יחידה אחרונה זמינה: `Card` "יחידות נוספות בדרך" + `Avatar happy`. |

## 5. Interactions & motion
- **גלילה:** `FlashList` + `getItemType`; scroll-to-current בפתיחה (`animated:false`) אם הוא מחוץ למסך; כפתור צף "↓ המשך כאן" (`Chip`, מופיע כש-current מחוץ למסך > 1 מסך, `pop`).
- **לחיצה על צומת:** `available`/`completed`: haptic `light` → מופיע Popover (Card 3D, 220×~140) מעל הצומת: שם שיעור (`heH3`), "שיעור 2 מתוך 5 · כ-4 דק'", `Button primary` "התחל" (+XP "10 XP"); לחיצה ב-`current` מדלגת על Popover ופותחת ישר (שיעור הבא). לחיצה מחוץ → סגירה (`fast`).
- `locked`: haptic `warning`, צומת shake ±4dp ×2 (180ms), Toast "השלימו את השיעור הקודם".
- **צומת current:** נשימה (scale 1→1.06, 1800ms, `bounce`), טבעת התקדמות `xp` סביב (6dp) = אחוז התקדמות בשיעור אם נקטע באמצע.
- **אחרי שיעור שהושלם:** (1) הצומת הופך ל-`completed` (face → `xp` ב-`pop`, כתר נוסף נכנס ב-`bounce`), (2) קו החיבור נצבע `xp` ב-400ms, (3) הצומת הבא "מתעורר" (מנעול נופל, `primary` מילוי, `sfx.tilePlace`), (4) הגלילה נעה אליו 400ms. סה"כ ≤ 1.2s. אם נפתחה יחידה חדשה: `UnitHeader` חדש "נכנס" + קונפטי מינימלי (כוכב-שמונה פעם אחת).
- **StreakFlame:** בעלייה — `extending` (600ms).
- **Pull-to-refresh:** מסנכרן (`sync`) — spinner קטן; haptic `light` בהפעלה.
- **Reduce motion:** אין נשימה, אין shake (הבהוב מסגרת), אין גלילה מונפשת (קפיצה), קונפטי מוסר, "ממלאים" ב-crossfade 150ms.
- ביצועים: צמתים נבנים פעם; Skia path מחושב פעם לפי `unitIndex`; אין Rive אלא אחד.

## 6. Copy (i18n)
| key | טקסט |
|---|---|
| `learn.topbar.streak.a11y` | רצף של {n} ימים |
| `learn.unit.title` | יחידה {n} · {title} |
| `learn.unit.section` | סקשן {n} · {name} |
| `learn.unit.guide` | מדריך היחידה |
| `learn.node.start` | התחל |
| `learn.node.startBubble` | התחל! |
| `learn.node.meta` | שיעור {i} מתוך {n} · כ-{m} דק' |
| `learn.node.xp` | {xp} XP |
| `learn.node.locked` | השלימו את השיעור הקודם |
| `learn.node.practice` | תרגול חוזר |
| `learn.node.checkpoint` | אתגר דיבור |
| `learn.jumpToCurrent` | המשך כאן |
| `learn.empty.title` | היום הראשון שלך |
| `learn.empty.body` | שיעור אחד קצר ותדברו ערבית. |
| `learn.offline.banner` | אין חיבור. השיעורים שהורדו זמינים. |
| `learn.unit.notDownloaded` | היחידה לא הורדה. התחברו כדי להוריד. |
| `learn.error.title` | משהו השתבש בטעינת המסלול |
| `learn.error.retry` | נסו שוב |
| `learn.end.title` | יחידות נוספות בדרך |
| `learn.dailyGoal.a11y` | יעד יומי: {done} מתוך {goal} XP |

## 7. Accessibility
- סדר פוקוס: TopBar (רצף → יעד → לבבות) → UnitHeader → צמתים **בסדר ההתקדמות** (מהראשון לאחרון, לא לפי מיקום ויזואלי) → TabBar. `accessibilityRole="button"`.
- תוויות צומת: "שיעור 3 מתוך 5, יחידה שלום מה נשמע, זמין, 10 XP" / "…נעול, השלימו את השיעור הקודם" / "…הושלם, 3 כתרים" / "…נוכחי".
- כותרות יחידה = `accessibilityRole="header"`.
- אל קורא-מסך: אין "נשימה" ואין Popover נחוץ — לחיצה כפולה על `current` פותחת ישר; Popover מוכרז כ-dialog.
- 48dp: צומת 76dp (hit 96dp). ניגודיות UnitHeader: `textInverse` על צבעי סקשן ≥ 4.5 (בדוק ב-§2.4; צבע `gem` 6.72, `secondary` 5.18, `success` 4.59, `primary` 5.04).
- 200%: כותרות UnitHeader מתרחבות (minHeight), TopBar נשברת לשתי שורות ב-≥ 150%.
- התפר-הרץ הוא דקורטיבי (`importantForAccessibility="no"`).

## 8. Data
- **קורא:** `content_pack` (unit/lesson מטא), `lesson_progress(lessonId, crowns, bestAccuracy, completedAt)`, `streaks` (מקומי), `user_prefs.dailyGoalMin`, XP היומי מ-`event_queue`/`xp_events`.
- **כותב:** אין (קריאה בלבד); פותח lesson session.
- **אירועים:** `learn_viewed`, `lesson_node_tapped {lessonId, state}`, `lesson_started {lessonId, source:'path'}`, `locked_node_tapped`, `unit_guide_opened`, `jump_to_current_tapped`, `pull_to_refresh`.
- **Zustand:** `pathStore {scrollOffset, popoverNodeId}` (UI בלבד).

## 9. Acceptance tests (Maestro)
1. משתמש חדש: `assertVisible: "התחל!"` מעל צומת 1; `tapOn` צומת → נפתח נגן שיעור.
2. השלמת שיעור 1 → חזרה ל-Learn; צומת 1 `completed` (כתר 1), צומת 2 `current`, וקו מחבר צבוע.
3. `tapOn` צומת נעול → Toast "השלימו את השיעור הקודם"; לא נפתח שיעור.
4. גלילה למטה עד שהצומת הנוכחי מחוץ למסך → מופיע "המשך כאן"; לחיצה → נגלל חזרה.
5. מצב טיסה עם יחידה שלא הורדה → Banner אופליין; צומת בה → Toast "היחידה לא הורדה…".
6. `tapOn` UnitHeader → Sheet עם "אחרי היחידה תוכל/י…".
7. הפעלת Reduce Motion → אין נשימה של current (בדיקת screenshot יציבה פעמיים).
8. Dynamic Type 200% → TopBar בשתי שורות, שום טקסט לא נחתך.
