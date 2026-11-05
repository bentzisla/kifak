# 03 · מערכת עיצוב — "שמש וחוט" (Shams & Khayt)

> **עדכון 2026-10-19 (1.9.25, חבילה R1 של [תוכנית העיצוב החדש](plans/2026-10-ui-redesign.md)):** טוקני הצבע, הטיפוגרפיה, הרדיוס והצל הוחלפו לכיוון "דף שקט, חוט בהיר": משפחת גופן עברית אחת (Rubik 400/500/600/700, בלי 800), ערבית גדולה בצעד אחד, זוגות `*Fill`/`on*Fill` למילויים גדולים (בכהה: גוון עמוק עם טקסט בהיר), "חימר" לשגוי ו"ענבר" אחיד ל"כמעט", כרטיסים בלי מסגרת (צל רך בבהיר, קו שיער בכהה, אין צללים בכהה), עומק 3dp לכפתורים, פרימיטיבים חדשים (`ArchFrame`, `ListRow`, `SectionHeader`, `SegmentedControl`, `StatRow`) ובדיקת ניגודיות אוטומטית. השוואת גופן ערבי זמנית (Noto Naskh / Scheherazade New) בהגדרות, שהוסרה ב-1.9.34: Noto Naskh נשאר. המסכים עצמם מעוצבים מחדש בחבילות הבאות (R2–R11); עד אז תיאורי "בפועל" במסכים עשויים להזכיר ערכים ישנים.
> **סטטוס (נבדק מול הקוד ב-2026-10-15):** ערכי הטוקנים ב-§2–§4 (צבע, טיפוגרפיה, ריווח, רדיוס, צל) וב-§6.2–6.4 (תנועה) תואמים את `apps/mobile/src/ui/tokens.ts`, וכפתור ה-"3D" של §5 תואם את `Button` (סטיות של רכיבים מסומנות "בפועל"); §6.5–§11 מתארים בנפרד "במימוש" ו"מפרט שלא מומש" (מסומן במפורש); §12–§13 (איור, אייקון, צילומי חנות) הם כיוון אמנותי שטרם מומש. השם **يلّا · יאללה** הוא שם עבודה (ראו [00-vision.md](00-vision.md)); ב-`app.json` שם האפליקציה כיום "ערבית מדוברת".
> מקור הטוקנים בקוד: `apps/mobile/src/ui/tokens.ts` (קובץ אחד; הרכיבים הפרימיטיביים ב-`apps/mobile/src/ui/`: `AppText`, `ArabicText`, `ArchFrame`, `Button`, `Card`, `Icon`, `ListRow`, `ProgressBar`, `Screen`, `SectionHeader`, `SegmentedControl`, `StatRow`, `Star8`; `useTheme()` ב-`theme.tsx`, `useReduceMotion()`). אין חבילות נפרדות ל-UI או ל-speech; כל אזכור שלהן בהמשך המסמך קורא "`apps/mobile/src/ui`" (ראו [02-architecture.md §2](02-architecture.md)). מפרט שטרם מומש: צלילי ה-sfx של §8 (ו-`AudioPool`), מודול `bidi` של §9.2, Storybook. בקוד ערבית משובצת בטקסט עברי נכתבת `{ar:…}` ומוצגת ב-`AppText`, וטקסט LTR (דוא"ל, כינוי) נעטף ב-`ltr()` של `apps/mobile/src/features/account/format.ts`. שמות הטוקנים באנגלית, camelCase.
> מסכים שמשתמשים במערכת: [screens/](screens/). תוכן ותעתיק: [04-curriculum.md §4](04-curriculum.md). סוגי תרגיל: [05-content-schema.md §2](05-content-schema.md).
> **היקף v1:** המסמך כפוף ל-[ADR 0002](adr/0002-v1-reliability-first.md) כפי שתוקן ב-[ADR 0003](adr/0003-typing-speech-guided-path.md) (הקלדה בערבית/תעתיק, בדיקת דיבור אופציונלית, מסלול מודרך). רכיבים/מצבים שנגרעו מסומנים "מחוץ להיקף v1 (ADR 0002)" או הוסרו.
> **ערכי הטוקנים סופיים.** שינוי ערך = שינוי ב-`tokens` + עדכון המסמך באותו PR. מה שהקוד עושה אחרת מהמפרט בפרקים 5–14 מסומן "בפועל:" והקוד גובר.

---

## 1. אישיות המותג

שם: **يلّا · יאללה**. שפה עיצובית: **"שמש וחוט"** — החום של שוק בעכו בשעת שקיעה, והדיוק של רקמת תטריז (tatreez) ספורה-חוט-חוט.

| ציר | אנחנו | לא אנחנו |
|---|---|---|
| טון | חם, מזמין, שובב, "דודה שמכניסה אותך למטבח" | מתנשא, אקדמי, קיטש "מזרחי", תיירותי |
| אנרגיה | קצבית ומהירה — "עוד שיעור אחד" | רועשת, בלבנית, פלורסנט |
| משחקיות | תגמול על למידה, חגיגה גדולה בהצלחה, **נחמה** בטעות | אשמה, בושה, "הינשוף עצוב" (אסור: [01 §4](01-product-spec.md)) |
| תרבות | הסביבה האנושית של הגליל והערים המעורבות: ים, זית, זעתר, כורכר, שקיעה | סמלים פוליטיים/דתיים, קפייה/חומוס-כקריקטורה, "אוריינטליזם" |
| זהות מול אפליקציות מתחרות | חומרים חמים (קרם, אומבר, טורקיז-ים), 3D בלחצנים מעוגלים ורקמה גאומטרית, דמויות אנושיות (לא ינשוף) | ירוק-פלורסנט, ינשוף, טיפוגרפיה דומה, אותו פס-התקדמות |

**שלוש מילים:** *Warm · Crisp · Cheeky.*

### 1.1 מוטיבים לבנטיניים (בטוב טעם)
כלל-על: **מוטיב הוא תבלין, לא ארוחה.** מותר רק במקומות הרשומים; אף פעם לא מאחורי טקסט לימודי.

| מוטיב | מקור | איפה מופיע | איפה אסור |
|---|---|---|---|
| **כוכב שמונה-קודקודים** (נג'מה, "عين الطير" — עין הציפור) | תטריז | אייקון אפליקציה, אייקון "הושלם" ב-LessonRow, מסך פתיחה | רקע תרגילים |
| **תבנית תפר-צלב** — רשת של תאי 4dp, צורות "x" | תטריז | `StitchBorder` (פס דק בראש UnitHeader, 8dp גובה), מילוי פס-ההתקדמות (מרקם, 12% אלפא) | תוך Card לימודי |
| **תפר רץ** (running stitch) — קו מקווקו 4dp/4dp, עובי 2dp | רקמה | מסגרת פנימית של FeedbackSheet "כמעט!" | כפתורים רגילים |
| **ברוש / עלה זית** | תטריז/נוף | ריק-מצב (empty state), מפריד סקשנים | — |
| **קשת אבן** (קשת "עכו") כצורת חלון | אדריכלות | מסגרת תמונת דמות ב-Onboarding ו-Profile (radius עליון מלא) | כפתורים |

מרקמים: רק וקטור (SVG), אין תמונות-רסטר לרקעים. כל תבנית נבנית מתא-בסיס 4dp כדי להישאר חדה בכל צפיפות.

**בפועל:** מכל המוטיבים מומש רק הכוכב-שמונה, כרכיב `Star8` (שני ריבועים, אחד מסובב ב-45°, בטוקני צבע בלבד, בלי תמונות): במסך הפתיחה (Onboarding), במסך סיום שיעור, במצבי ריק/שגיאה של חברים ובקונפטי של חגיגה. אין `StitchBorder`, תפר רץ, ברוש/זית או מסגרת קשת; הם נשארים כיוון עיצובי עתידי.

---

## 2. צבע

### 2.1 פלטה גולמית (primitives — לא להשתמש ישירות בקומפוננטות)
כיוון עיצובי בלבד: בקוד אין פלטה גולמית; `tokens.ts` מכיל רק את הטוקנים הסמנטיים של §2.2–2.3 (וה-hex שלהם).

| שם | משפחה | הקשר |
|---|---|---|
| `sea` (ים) | טורקיז-עמוק | קו חוף עכו, צבע ראשי |
| `zaatar` (זעתר) | ירוק-עשבי עמוק | הצלחה |
| `olive` (זית) | ירוק-אפרפר | משני/ניטרלי חם (דקורציה בלבד) |
| `sun` (שמש) | זהב | XP, כוכבים |
| `ember` (גחלת) | כתום-שקיעה | רצף (streak), CTA משני |
| `pomegranate` (רימון) | אדום-ורדרד | שגיאה |
| `lapis` | כחול כהה | צבע סקשן, קישורים |
| `limestone` (כורכר) | קרם חם | רקעים ניטרליים |
| `umber` (אומבר) | חום כהה | טקסט |

### 2.2 טוקנים סמנטיים — מצב בהיר (`light`)

| טוקן | Hex | שימוש |
|---|---|---|
| `bg` | `#FAF5EC` | רקע מסך (כורכר חם, לא לבן) |
| `bgSunken` | `#F2EADC` | אזורים "שקועים": מסילת ProgressBar ו-SegmentedControl, TileBank, שדה הקלדה |
| `surface` | `#FFFFFF` | Card, Tile, Modal |
| `surfaceRaised` | `#FFFFFF` | Sheet/גיבור (בבהיר מובחן ע"י צל; בכהה ע"י גוון) |
| `border` | `#E8DDCA` | קווי שיער 1dp בלבד (מפרידים, `outlined`), לא מסגרת סביב כל כרטיס |
| `outline` | `#93826D` | **קצה** רכיב אינטראקטיבי / קצה-עומק של Tile (3.42:1 על `bg`, 3.71:1 על `surface`) |
| `text` | `#221A13` | טקסט ראשי (15.8:1) |
| `textSecondary` | `#64554A` | תוויות, תרגום משני (6.58:1) |
| `textTertiary` | `#7A6A5A` | תעתיק משני, placeholders (4.79:1 על `bg`; לא על `bgSunken`) |
| `textInverse` | `#FFFFFF` | טקסט על `secondary`/`success`/`error` כשהם מילוי קטן (עיגול אייקון) |
| `primary` | `#0D6E7A` | קישורים, טקסט ואייקון בצבע הדגש, מצב נבחר (5.48:1 על `bg`) |
| `primaryFill` / `onPrimaryFill` | `#0D6E7A` / `#FFFFFF` | **מילוי גדול**: כפתור ראשי, כרטיס גיבור, הצומת הנוכחי (5.95:1) |
| `primaryDepth` | `#08505A` | קצה 3D של המילוי הראשי |
| `primarySoft` | `#DCEEEE` | רקע נבחר, תג |
| `onPrimarySoft` | `#0A5560` | טקסט על `primarySoft` (7.06:1) |
| `secondary` | `#B8460F` | גחלת: רצף והדגשה חמה בלבד (לא CTA) |
| `secondaryDepth` | `#8A330A` | קצה 3D |
| `success` / `successFill` / `onSuccessFill` | `#3B7525` / `#3B7525` / `#FFFFFF` | נכון, הושלם (5.59:1) |
| `successDepth` | `#2A561A` | קצה 3D |
| `successSoft` / `onSuccessSoft` | `#E5EFD9` / `#2C5A1B` | גיליון "נכון" (6.84:1) |
| `error` / `errorFill` / `onErrorFill` | `#A9473F` / `#A9473F` / `#FFFFFF` | **"חימר"**: שגוי, "עוד לא" — אדום רגוע (5.74:1) |
| `errorDepth` | `#7F332D` | קצה 3D |
| `errorSoft` / `onErrorSoft` | `#F6E4DF` / `#7E2F29` | גיליון "שגוי" (7.34:1) |
| `warning` / `onWarning` | `#8A5A08` / `#FFFFFF` | **"ענבר"**: "כמעט!" — אותו גוון לגיליון, לאייקון ולכפתור `amber` (5.92:1); גם צבע טקסט על `surface` |
| `warningDepth` | `#664206` | קצה 3D של כפתור `amber` |
| `warningSoft` / `onWarningSoft` | `#F8ECD2` / `#6A4708` | גיליון "כמעט" (7.12:1) |
| `xp` / `onXp` | `#E5B53E` / `#221A13` | "שמש": מילוי בלבד (טבעת יעד, פס XP; 8.99:1) |
| `xpText` | `#7A5A0E` | מספרי XP כטקסט |
| `newWord` | `#2F52C4` | מילה חדשה בשיעור שמלמד אותה (לזורד, הכחול של אריחי העיר העתיקה; מ-1.9.41, במקום הזהב שהתבלבל עם XP ועם "כמעט"), ערבית 700; נבדק על `bg`/`surface`/`surfaceRaised`/`bgSunken` |
| `streak` | `#E26A2C` | להבה (אייקון בלבד; לבן עליו 3.3:1 — לא לטקסט) |
| `streakText` | `#B8460F` | מספר הרצף כטקסט (4.93:1) |
| `lapis` | `#2F52C4` | צבע דובר בסיפורים |
| `disabledFace` | `#EDE3D2` | פני כפתור disabled |
| `disabledText` | `#8F7F6C` | טקסט disabled (פטור מ-AA; מלווה תמיד בתווית/אייקון) |
| `scrim` | `rgba(34,26,19,0.55)` | רקע Modal |
| `focusRing` | `#0D6E7A` | טבעת פוקוס 3dp, offset 2dp: מסגרת הדובר הפעיל בדיאלוג, ו-`Button` בפוקוס מקלדת (web, מקלדת חומרה) |

`lapis` משמש רק צבע דובר בסיפורים (`story`); `outline` — קצה-עומק של כפתור `secondary` ושל Tile.

### 2.3 טוקנים סמנטיים — מצב כהה (`dark`)
כהה הוא **חום-לילה חם**, לא שחור-כחול. גובה מוצג בגוון (`surface` ← `surfaceRaised`) ובקו שיער, לא בצל. **אין מילויים גדולים בצבעים הבהירים:** כפתורים, גיבור וצומת נוכחי משתמשים ב-`*Fill` העמוק עם `on*Fill` בהיר.

| טוקן | Hex |
|---|---|
| `bg` | `#15110D` |
| `bgSunken` | `#110E0B` |
| `surface` | `#1F1A15` |
| `surfaceRaised` | `#29221C` |
| `border` | `#352D25` |
| `outline` | `#7D6F60` (3.55:1 על `surface`) |
| `text` | `#F2E9DA` (15.6:1) |
| `textSecondary` | `#BBAD9B` |
| `textTertiary` | `#9D8F7E` |
| `textInverse` | `#15110D` (טקסט על מילוי בהיר קטן: עיגול אייקון, `secondary`) |
| `primary` | `#6EC1C8` (טקסט, אייקון, קו; 9.06:1 על `bg`) |
| `primaryFill` / `onPrimaryFill` | `#1E6C74` / `#F2E9DA` (5.05:1) |
| `primaryDepth` | `#124A50` |
| `primarySoft` / `onPrimarySoft` | `#173B3E` / `#A8DDE1` |
| `secondary` / `secondaryDepth` | `#F08A4B` / `#B05A24` |
| `success` (טקסט) | `#93C276` |
| `successFill` / `onSuccessFill` | `#3D6B2A` / `#F2E9DA` (5.23:1) |
| `successDepth` | `#2A4A1D` |
| `successSoft` / `onSuccessSoft` | `#1E2D18` / `#C3E0AE` |
| `error` (טקסט) | `#E79A90` |
| `errorFill` / `onErrorFill` | `#8E3D36` / `#F2E9DA` (6.08:1) |
| `errorDepth` | `#642A25` |
| `errorSoft` / `onErrorSoft` | `#35201C` / `#F3C4BD` |
| `warning` / `onWarning` | `#E7B964` / `#15110D` |
| `warningDepth` | `#A8823C` |
| `warningSoft` / `onWarningSoft` | `#33280F` / `#F0D79F` |
| `xp` / `xpText` / `onXp` | `#E5B53E` / `#E5B53E` / `#15110D` |
| `newWord` | `#8FA8FF` |
| `streak` / `streakText` | `#F08A4B` / `#F08A4B` |
| `lapis` | `#8FA8FF` |
| `disabledFace` / `disabledText` | `#29221C` / `#8C7D6C` |
| `scrim` | `rgba(0,0,0,0.65)` |
| `focusRing` | `#6EC1C8` |

### 2.4 הערות ניגודיות (WCAG 2.2 AA) — מדוד, לא משוער
**נאכף בבדיקה:** `apps/mobile/src/ui/tokens.contrast.test.ts` (Vitest, חלק מ-`pnpm test`) מחשב את כל זוגות הצבע שהאפליקציה מציירת, בבהיר ובכהה, ונכשל מתחת ל-4.5 (טקסט) או 3 (רכיבי UI: `outline`, `focusRing`, `primaryFill` על `bg`). זוג חדש שנכנס לשימוש נוסף לרשימה שם. יחסים לדוגמה (בהיר / כהה): `text`/`bg` 15.8 / 15.6; `onPrimaryFill`/`primaryFill` 5.95 / 5.05; `onErrorFill`/`errorFill` 5.74 / 6.08; `onWarning`/`warning` 5.92 / 9+; `outline`/`bg` 3.42.

**אסור:** `xp` ו-`streak` כטקסט — הם צבעי **מילוי** בלבד; מספרים לידם משתמשים ב-`xpText`/`streakText`/`text`. `textTertiary` לא על `bgSunken` (4.35); שם `textSecondary`.
הערך `disabled*` פטור לפי WCAG 1.4.3, אך כל disabled מקבל גם אייקון/תווית ("נעול") — לא מסתמכים על צבע.

### 2.5 צבעי משוב — צבע + אייקון + תווית (color-blind safe)
אף מצב לא מועבר בצבע בלבד. כל משוב = **צבע + אייקון + טקסט + (בתרגילי בחירה) קו מתאר/מרקם**.

| מצב | צבע | אייקון (בתוך עיגול 32dp) | מרקם/מסגרת | כותרת |
|---|---|---|---|---|
| נכון | `success` | ✓ check (עבה 3dp) | מסגרת ישרה | "נכון!" וריאציות |
| כמעט | `warning` | ≈ (שני קווים גליים) | מסגרת **תפר רץ** | "כמעט!" |
| שגוי | `error` | ✕ (עבה 3dp) | מסגרת **כפולה** (2dp + 2dp רווח) | "לא בדיוק" |
| נבחר (לא נבדק) | `primary` | נקודה/סימון ◉ | מסגרת עבה 2dp + רקע `primarySoft` | — |
בדיקה: כל מסך משוב חייב לעבור סימולציית Deuteranopia/Protanopia/Tritanopia (Xcode Accessibility Inspector / Android Studio) — במשוב נשארים ✓/✕ ברורים.

**בפועל (`FeedbackSheet`, `ChoiceList`, `MatchPairs`, מאז 1.9.29):** נכון = ✓ (`check`) ב-`success`; שגוי = ✕ (`close`) ב-`error`; כמעט = ≈ (`almost`, Lucide `EqualApproximately`) ב-`warning` — ללא מסגרת תפר-רץ ובלי מסגרת כפולה לשגוי. ל-Sheet אין פס צבעוני: המצב נישא ברקע הרך, בעיגול האייקון ובכותרת. בבחירה (`ChoiceList`) נבחר = מסגרת `primary` + רקע `primarySoft`; אחרי בדיקה נכון = `success`/`successSoft` עם ✓, שגוי = `error`/`errorSoft` עם ✕ — על הכרטיס עצמו, בקצה השמאלי. ב-`MatchPairs` לכל כרטיס סימון אייקון (✓/מטרה/✕).

---

## 3. טיפוגרפיה

### 3.1 משפחות גופן (פסקה אחת = החלטה)
| תפקיד | גופן | משקלים | הערה |
|---|---|---|---|
| **UI עברי** `fontUi` | **Rubik** (Google Fonts, OFL; חבילת `@expo-google-fonts/rubik`) | 400, 500, 600, 700 (בלי 800 מאז 1.9.25) | **משפחה עברית אחת בלבד** (החלטת בן, 2026-10-18): היררכיה מגודל ומשקל, לא מגופן תצוגה נוסף |
| **ערבית לימודית** `fontAr` | **Noto Naskh Arabic** (`@expo-google-fonts/noto-naskh-arabic`), הגופן הערבי היחיד | 500 (כל סולם `ar*`), 700 (מילה חדשה) | בן בחר בו ב-2026-10-20 אחרי השוואה עם Scheherazade New על הטלפון ("הגופן הערבי החדש עושה בעיות, עדיף את הישן"); ההשוואה הוסרה ב-1.9.34 |
| **מספרים** | Rubik עם `fontVariant: ['tabular-nums']` | `heNumber` (600) לספרות סטטיסטיקה | מונים מוסיפים `tabular-nums` |

> אסור לקשיח שם גופן בקומפוננטה: הגופן מגיע דרך `type.*` ב-`tokens.ts`.
`useAppFonts()` (`ui/fonts.ts`) טוען את הגופנים עם `expo-font` (`useFonts`; קבצי TTF מלאים של חבילות `@expo-google-fonts`, מצורפים בבינארי — לא CDN; אין תת-קבוצות). ה-splash נשאר עד שהגופנים נטענו (או נכשלו) והאפליקציה מוכנה (`app/_layout.tsx`).

### 3.2 סולם טיפוגרפי
כל הערכים בdp, `lineHeight` מוחלט (הסולם ב-`tokens.ts` תואם את הטבלאות כאן). טקסט עברי וערבי מוצג עם `allowFontScaling` (ברירת המחדל של RN, בלי `maxFontSizeMultiplier`; ראו §14 סעיף 5).

**עברית (UI, Rubik):**
| טוקן | size | lineHeight | משקל | שימוש |
|---|---|---|---|---|
| `heDisplay` | 34 | 42 | 700 | כותרת מסך חגיגה/Onboarding |
| `heH1` | 26 | 32 | 700 | כותרת מסך, שם השיעור בכרטיס הגיבור |
| `heH2` | 20 | 26 | 600 | כותרת אזור, כותרת Sheet |
| `heH3` | 17 | 24 | 600 | כותרת כרטיס, הנחיית תרגיל |
| `heBody` | 16 | 26 | 400 | גוף (26 משאיר מקום לערבית משובצת `{ar:…}`) |
| `heBodyStrong` | 16 | 26 | 600 | |
| `heButton` | 18 | 22 | 700 | Button (ללא letterSpacing; עברית) |
| `heSmall` | 14 | 22 | 500 | משני |
| `heCaption` | 12 | 16 | 500 | תוויות מזעריות (≥ 12dp בלבד) |
| `heNumber` | 32 | 38 | 600 | ספרות סטטיסטיקה (`StatRow`) |
| `hePrompt` | 21 | 30 | 600 | ההנחיה העברית של תרגיל (בשימוש מחבילת R2) |

הנחיית תרגיל ("תרגמו לערבית", "מה שמעתם?") = `hePrompt` (21/30, 600; דרך `Prompt`). אין טקסט עברי מתחת ל-12dp. הדגשה `{b:…}` ב-`AppText` = Rubik 700 (משפחה אמיתית, לא `fontWeight` סינתטי).

**ערבית (תוכן לימודי)** — צעד אחד גדול יותר מ-1.9.24; line-height גבוה כדי להכיל ניקוד (פתחה מעל, כסרה מתחת, שדה+תנועה):
| טוקן | size | lineHeight | יחס | שימוש |
|---|---|---|---|---|
| `arS` | 22 | 40 | 1.82 | תוויות בתוך Tile קטן, אפשרויות ברשימה, `{ar:…}` |
| `arM` | 27 | 50 | 1.85 | **ברירת מחדל**: משפט בהנחיית תרגיל, Tile |
| `arL` | 36 | 66 | 1.83 | מילה ב-intro_card, כותרת מילה |
| `arXL` | 48 | 88 | 1.83 | גיבור: מילה/ביטוי מרכזי ב-intro_card, speak target |
| `arHero` | 68 | 120 | 1.76 | ברכת פתיחה וכרטיס מילה חדשה (`size="Hero"` ב-`ArabicText`) |

כללי ערבית:
1. **line-height מינימלי 1.8× בטקסט מנוקד** (T3). בטקסט ללא ניקוד (T0) מותר 1.6× — אבל ברירת המחדל במערכת היא 1.8 כדי למנוע קפיצת פריסה כשהתעתיק/הניקוד נדלקים או נכבים בהגדרות.
2. `includeFontPadding: false` (Android) ו-`paddingTop`/`paddingBottom` מפורש = `(lineHeight - size) / 2` לחיתוך נקי של ניקוד (כך ב-`ArabicText`; טקסט ערבי שנבנה ישירות, למשל ב-Tile, אינו משתמש בריפוד הזה). **אסור `overflow: hidden`** על מיכל עם טקסט ערבי.
3. אסור letterSpacing ≠ 0 על ערבית (שובר חיבור אותיות). אסור `textTransform`.
4. אסור לחתוך (`numberOfLines`) טקסט ערבי לימודי. עוטפים בשורות; Tile לא נחתך אלא גדל.
5. `textAlign: 'center'` ב-Tile; בכל שאר המקומות `start` (= ימין ב-RTL). בפועל: `writingDirection: 'rtl'` מוגדר בכל טקסט ערבי ועברי, ויישור הטקסט נקבע במקום (`'auto'` / `'right'` / `'center'`), לא דרך `start`.
6. משקל 500 ברירת מחדל; 700 להדגשת מילה חדשה (ורק היא). **מילה חדשה** (מאז 1.9.32, בקשת בן): בשיעור שמלמד אותה, כל מילה ערבית שהיא אחת מצורות ה-`newItems` של השיעור (כתיב רגיל ומנוקד, שתי צורות המגדר; השוואה אחרי `normalizeArabic`, מילה-מילה כמו פירושי המילים) מצוירת בצבע `newWord` ובמשקל 700, דרך `GlossWord` (`isNew` ב-`GlossApi`, `features/lesson/newWords.ts`). **לא** בתוך אפשרות תשובה (`GlossOnLongPress`: ChoiceList) ולא ב-Tile — שם הצבע היה מסגיר את התשובה, כי המסיחים הם בדרך כלל מילים ישנות; לא בחזרה ולא בתרגיל חימום משיעורים קודמים. קורא-מסך שומע "מילה חדשה" בתווית המילה. מילה פתוחה (והביטוי שלה) מסומנת בצבע `primary` וקו תחתון מלא, ורמז בצבע `warning`, **בלי רקע** (מ-1.9.41): באנדרואיד רקע של Text מקונן ממלא את כל גובה השורה, ובערבית זה בלוק גבוה; אנדרואיד גם מתעלם מצבע וסגנון הקו, ולכן הקו בצבע הטקסט. תג "חדש!" בכרטיס ההיכרות בתוך הזרימה (לא absolute), כדי שלא יעלה על השורה הערבית.
7. הגדרת משתמש "גודל טקסט בערבית" (`prefs.arabicScale`, מסך ההגדרות): 3 צעדים — `×1.0` "רגיל" (ברירת מחדל), `×1.15` "גדול", `×1.3` "גדול מאוד" — מוכפלים בגודל ובגובה השורה של סולם `ar*`, בנוסף ל-dynamic type של המערכת (§14). אין צעד `×0.9`.

**תעתיק עברי (מוערם מתחת לערבית):**
| טוקן | size | lineHeight | משקל | צבע |
|---|---|---|---|---|
| `trS` | 13 | 22 | 500 | `textTertiary` (בפועל `ArabicText` צובע את כל התעתיק ב-`textSecondary`) |
| `trM` | 15 | 24 | 500 | `textSecondary` |
| `trL` | 18 | 28 | 500 | `textSecondary` |
- התעתיק מנוקד חלקית (ניקוד עברי) ⇒ line-height ≥ 1.6×, ללא `overflow: hidden`.
- זוגות גודל (ערבית→תעתיק): `arS→trS`, `arM→trM`, `arL→trL`, `arXL→trL`.
- ריווח אנכי בין שורת הערבית לתעתיק: **2dp** (הערבית כבר נושאת ריווח דרך ה-lineHeight שלה); התעתיק נשאר ב-**אותו כיוון (RTL) ומיושר לאותו קצה** כמו הערבית.
- מבנה "ערימה" (`ArabicText`): `[ערבית / תעתיק עברי]`. בתוך משפט שלם: התעתיק מוצג כשורה אחת מתחת למשפט, **לא** מילה-מתחת-למילה. מצב `wordAligned` (ערימה פר-מילה ב-intro_card) לא מומש; ל-`ArabicText` אין prop `layout`.
- תרגום עברי (פירוש) מתחת לתעתיק: **רק** במצבי intro_card והסבר. בפועל ב-`IntroCard` הפירוש הוא `heBodyStrong` ממורכז (לא `heSmall`) בלי מרווח 6dp מפורש.

### 3.3 שילוב גדלים (דוגמת T3 ב-intro_card)
```
          كيفك؟            ← arXL / 48·88 / fontAr 500 / text
        כִּיפַכּ؟            ← trL / 18·28 / textSecondary   (gap 2)
        מה שלומך?          ← heSmall / 14·22 / textSecondary  (gap 6)
```

---

## 4. ריווח, רדיוס, גובה

### 4.1 `space` (בסיס 4dp)
`s0=0 · s1=2 · s2=4 · s3=8 · s4=12 · s5=16 · s6=20 · s7=24 · s8=32 · s9=40 · s10=48 · s11=64`
- שוליים אופקיים של מסך (`space.gutter`): **20dp** (קבוע; `Screen` לא מתאים אותו ל-tablet). 
- מרווח אנכי בין בלוקים: `s7` (24); בתוך Card: `s5` (16).
- ריווח בין Tiles: **8dp** אופקי / **10dp** אנכי (`space.tileGapH` / `space.tileGapV`; שורות Tile), כדי שהעומק לא ייגע בשורה הבאה.

### 4.2 `radius`
`xs=8 · sm=12 · md=16 · lg=22 · xl=28 · tile=14 · pill=999 · arch=top-full` (קשת: `borderTopStartRadius/EndRadius = width/2`, ב-`ArchFrame`)
- Button: `md` (16). Card: `lg` (22). `FeedbackSheet`: 28 (`xl`) למעלה בלבד. ProgressBar: `pill`. Tile: `tile` (14). בפועל: `ChoiceList`/Choice 16/20. מ-1.9.47 כל הגיליונות והדיאלוגים ב-`xl` (28): גיליון תחתון למעלה בלבד עם ידית (`SheetGrabber`), דיאלוג במרכז בכל הפינות, ושניהם על `surfaceRaised` (בכהה גוון מורם מעל הרקע הכהה של המסך).

### 4.3 `elevation` — שתי שפות, לכל אחת תפקיד אחד
1. **עומק 3D** (כפתור ראשי ו-Tile בלבד): `depth` = `face` + קצה מוצק, ללא צל. `depth.button=3`, `depth.tile=3` (בפועל ה-Tile עדיין `borderBottomWidth: 4` בצבע `outline` עד חבילה R2).
2. **צל רך** (משטחים): **בבהיר בלבד** (`surfaceShadow(token, scheme)` ב-`tokens.ts` מחזיר `{}` בכהה). בכהה משטח מובחן בגוון (`surface` על `bg`, `surfaceRaised` לגיליון/גיבור) ובקו שיער 1dp `border`.
| טוקן | iOS shadow | Android elevation | שימוש |
|---|---|---|---|
| `shadowSm` | `0 1 3 rgba(34,26,19,.08)` | 1 | האפשרות הנבחרת ב-`SegmentedControl` |
| `shadowMd` | `0 4 14 rgba(34,26,19,.08)` | 2 | `Card` (`flat`/`raised`/`tip`) |
| `shadowLg` | `0 -8 28 rgba(34,26,19,.14)` (למעלה) | 12 | `FeedbackSheet`, `ExplanationSheet` (בפועל עדיין גם בכהה, עד חבילה R3) |

### 4.4 גדלי יעד (touch)
`touch.minHit = 48` (חובה לכל נקודת-לחיצה; אם הוויזואל קטן — `hitSlop` משלים; הטוקן נקרא `touch`, לא `hit`). `touch.buttonLg = 56` / `buttonSm = 48`. Tile `touch.tileMin = 56` (גובה ורוחב מינימליים). `AudioButton`: `xl` 96 · `lg` 64 · `md` 48 · `sm` 40 (ל-`sm` מתווסף `hitSlop` 8, כלומר 56 לחיצה).

---

## 5. הסגנון החתום: "3D Pressable"

כל רכיב לחיץ מורכב משתי שכבות: **קצה (depth)** קבוע מתחת ו**פנים (face)** שנעים כלפי מטה בלחיצה — כאילו כפתור פלסטיק על שולחן.

```
 ┌──────────────┐  ← face   (radius md, צבע פנים; הפס העליון rgba(255,255,255,.35) לא מומש)
 └──────────────┘
 ▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔  ← depth  (אותו radius, צבע *Depth, גבוה = depth.* dp)
```
**מימוש:** `Pressable` > `View(container height = faceHeight + depth)` > `Animated.View(depth, absolute bottom 0)` + `Animated.View(face, translateY)`.
**התנהגות לחיצה (Reanimated, UI thread):**
| שלב | face.translateY | depth נראה | משך/קפיצה | הפטיקה |
|---|---|---|---|---|
| rest | 0 | `depth.*` | — | — |
| pressIn | `depth.*` (מלא) | 0 | `withTiming 80ms` (`motion.duration.instant`) עם `Easing.out(Easing.cubic)` (לא עקומת `standard` של §6.3) | `light` (`impactAsync(Light)`; רק וריאנט `primary` שאינו `loading`) |
| release | 0 | `depth.*` | `withSpring` preset `press` | — |
| disabled | `depth.*` קבוע (שטוח), ללא אנימציה | 0 | — | — |
`onPress` נורה ב-**release** (לא pressIn) כדי לאפשר ביטול גלישה. לחיצה מהירה כפולה: debounce 250ms. מימוש: `apps/mobile/src/ui/Button.tsx`; ה-`Button` לא מקבל reduce-motion (האנימציה נשמרת, כמו בשורה "3D press" ב-§6.6). אין ל-`Button` `leadingIcon`/`trailingIcon`; יש `title`, `variant`, `size` (`lg` 56 / `sm` 48), `fullWidth`, `loading` (שלוש נקודות), `disabled`. **טבעת פוקוס:** בפוקוס מקלדת (web, מקלדת חומרה) מצוירת מסגרת 3dp `focusRing` במרחק 2dp מהפנים; לחיצה מעלימה אותה (ב-web לחיצה גם ממקדת).

**גרסאות צבע (face / depth):**
| וריאנט | face | depth | טקסט |
|---|---|---|---|
| `primary` | `primaryFill` | `primaryDepth` | `onPrimaryFill` |
| `secondary` | `surface` | `outline` (בפועל בלי מסגרת 2dp נוספת) | `primary` |
| `success` | `successFill` | `successDepth` | `onSuccessFill` |
| `danger` | `errorFill` | `errorDepth` | `onErrorFill` |
| `ember` (חגיגה) | `secondary` | `secondaryDepth` | `textInverse` |
| `amber` ("כמעט") | `warning` | `warningDepth` | `onWarning` |
| `ghost` | שקוף | — | `primary` (ללא 3D) |
| `disabled` | `disabledFace` | — | `disabledText` |

**Tile (WordTile)**: face `surface`, border 2dp `border`, depth 3dp `outline`. בחירה: face `primarySoft`, border 2dp `primary`, depth `primary`. נכון: `successSoft`/`success`. שגוי: `errorSoft`/`error`. (+ אייקון כמצוין ב-§2.5)
**בפועל** (`features/lesson/components/TileBuilder.tsx`): ה-Tile הוא `Pressable` מקומי ולא רכיב 3D מונפש: face `surface`, קו שיער 1dp `border`, קצה תחתון 3dp בצבע `outline`, רדיוס `tile` (14), `minHeight`/`minWidth` 56, ערבית 26/44; אין מצבי נבחר/נכון/שגוי לכל Tile (Tile נבחר עובר לשורת התשובה ומשאיר חריץ מקווקו ב-bank). שורת התשובה היא **שורת מחברת**: קו תחתון 2dp (`outline`) וקו שני חלש מתחתיו; אחרי בדיקה הקו בצבע המצב והשורה ברקע הרך שלו (`successSoft`/`warningSoft`/`errorSoft`).

**הצל על הרצפה:** מתחת לכל קבוצת Tiles אין צל. העומק הוא הצל.

---

## 6. תנועה (Motion)

### 6.1 עקרונות
1. **פיזיקלי ולא דקורטיבי** — כל תנועה מסבירה סיבה (נלחץ, נבחר, הצליח).
2. **מהיר בפעולה, איטי בחגיגה** — פעולת משתמש ≤ 150ms; חגיגה 600–1200ms.
3. **תמיד על UI thread** (Reanimated worklets בלבד). אסור `Animated` של RN ליבה ואסור `setState` בלולאת אנימציה ([02 §6](02-architecture.md): 60fps). בפועל כמעט כל האנימציות ב-Reanimated; היוצא מן הכלל היחיד הוא fade של 250ms ב-`LessonCompleteScreen` ב-`Animated` של RN (עם `useNativeDriver`).
4. **תנועה אחת בכל רגע** במוקד; שאר המסך שקט. 
5. **אין אנימציה שחוסמת קלט** ארוכה מ-400ms, חוץ מ-Lesson Complete.
6. כיוון תנועה מכבד RTL: כניסת מסך מימין לשמאל (push = slide מימין), "הבא" נכנס מימין. בפועל מעברי מסכים הם ברירת המחדל של expo-router, ובין תרגילים אין מעבר מונפש (ה-`ExerciseView` מוחלף לפי `key`).

### 6.2 טוקני משך (`motion.duration`)
`instant=80 · fast=150 · base=240 · slow=400 · sheet=320 · celebrate=900`
### 6.3 טוקני easing (`motion.easing`)
| שם | ערך | שימוש |
|---|---|---|
| `standard` | `cubic-bezier(0.2, 0, 0, 1)` | רוב המעברים |
| `enter` | `cubic-bezier(0, 0, 0, 1)` | כניסה (decelerate) |
| `exit` | `cubic-bezier(0.3, 0, 1, 1)` | יציאה (accelerate) |
| `linear` | linear | פס התקדמות מילוי-רציף, shimmer |
### 6.4 קפיצות (`motion.spring`, Reanimated `withSpring`)
כל הטוקנים של §6.2–6.4 מוגדרים ב-`tokens.ts` כפי שכאן. בשימוש בקומפוננטות רק `motion.spring.press` (`Button`) ו-`motion.duration.instant` (`Button`) / `base` (`ProgressBar`); שאר הטוקנים (`spring.pop`/`sheet`/`settle`, `duration.fast`/`slow`/`sheet`/`celebrate`, ועקומות `standard`/`enter`/`exit`/`linear`) מוגדרים ועדיין לא נצרכים — אנימציות אחרות משתמשות בערכים מקומיים.
| שם | damping | stiffness | mass | שימוש |
|---|---|---|---|---|
| `press` | 18 | 420 | 1 | שחרור כפתור/Tile |
| `pop` | 11 | 260 | 1 | הופעת Tile/תג/XP (overshoot קל) |
| `sheet` | 22 | 190 | 1 | FeedbackSheet, Modal |
| `settle` | 16 | 140 | 1.1 | Tile שעף לשורת התשובה |

### 6.5 מפת אנימציות מרכזית
**במימוש:**
| אירוע | אנימציה בפועל | משך |
|---|---|---|
| לחיצה על `Button` | face יורד ל-`depth.button` ועולה ב-`withSpring(press)` (§5) | 80 + קפיצה |
| FeedbackSheet (כל שלושת המצבים) | `Animated.timing` של React Native: שקיפות 0→1 והחלקה 24→0dp (לא `entering` של Reanimated על תצוגה עם כפתורים: באנדרואיד יעד המגע נתקע), בלי קפיצת `sheet` ובלי אווטאר/"+1 XP" | 240 |
| מילוי ProgressBar | `withTiming` ל-ratio החדש (`motion.duration.base`), בלי shimmer ובלי הבזק זהב בהשלמה | 240 |
| טבעת יעד יומי (`GoalRing`, 56dp) | קשת `xp` מתמלאת מהערך הקודם (`withTiming`); סטטית ב-reduce-motion | 400 |
| רצף תשובות נכונות (milestone) | `StreakBurst`: תג "🔥 N" קופץ מ-0.6 ל-1 (`withSpring`) + 6 כוכבי `Star8` מתפזרים ונמוגים; בנוסף `streakHaptic` | 600 |
| סיום שיעור | `Celebration`: 12 כוכבי `Star8` יוצאים ממונה ה-XP; מונה XP סופר מ-0 (`useCountUp`); אזור הכפתורים התחתון מתבהר (0.4→1) ב-250ms, שנייה אחרי הכניסה (RN `Animated`) | 700 |
| `LevelCard`, כרטיס הפתגם במסך ההגדרות (`ProverbCard`) | `FadeIn` / ניצוץ (scale 0.3→1 + opacity) | 200 / 600 |
| מעבר לתרגיל הבא (מ-1.9.49) | `ExerciseEnter`: `Animated.timing` של React Native על ה-native driver, שקיפות 0→1 והחלקה 8→0dp מהקצה הימני (תחילת השורה), `easing` יציאה; ב-reduce-motion שקיפות בלבד; התרגיל הראשון מופיע בלי תנועה כל עוד העדפת המערכת לא ידועה | 150 |
| לחיצה על Tile (מ-1.9.49) | התכווצות ל-0.96 בזמן הלחיצה (בבנק ובשורת התשובה), בלי אנימציה נוספת | — |

**מפרט שלא מומש** (אין קוד; open-items I29): Tile שעף לשורת התשובה ובחזרה (`settle`; בפועל קפיצה מיידית, עם התכווצות בלחיצה), shake של שורת התשובה בשגוי, החלפת `CharacterAvatar`, מעבר תרגיל בהחלקה, shimmer ב-ProgressBar, `StreakFlame` מונפש (להבה ב-`Icon` סטטי), Toast נכנס מלמעלה (בפועל `ToastHost` של החברים מופיע ונעלם אחרי 4000ms בלי אנימציה, ולא 3000ms).

### 6.6 Reduce Motion (`AccessibilityInfo.isReduceMotionEnabled`)
ה-hook `useReduceMotion()` (`ui/useReduceMotion.ts`) מחזיר `null` עד שהערך ידוע, אחר כך `true`/`false` (כשל = `false`), כדי שתנועה דקורטיבית לא תתחיל ותיעצר. **אין הגדרה פנימית "הפחת אנימציות"**: רק העדפת המערכת. בפועל: `GoalRing` (ללא אנימציה), `useCountUp` (המספר הסופי מיד), `Celebration` (לא מצייר), `LevelCard` (בלי `FadeIn`) ו-`StreakBurst` (תג סטטי; בודק את `AccessibilityInfo` בעצמו) מכבדים אותה. ה-`Button` אינו משתנה (3D press נשמר במפורש); ה-`FeedbackSheet` מופיע במקומו בלי תנועה.
המפרט המלא להלן הוא כיוון לעתיד — כשמופעל, **מחליפים תנועה בשינוי מצב מיידי או crossfade 150ms:**
| רגיל | Reduce Motion |
|---|---|
| translate/slide בין תרגילים | crossfade 150ms |
| spring/overshoot | `withTiming` 150ms `standard` ללא overshoot |
| shake | הבהוב מסגרת `error` פעמיים (2 × 120ms), ללא תזוזה |
| `pop`/scale בחגיגת סיום | איור סטטי + `scale` 0.95→1 ב-150ms |
| מעברי איור דמות (fade/slide/scale) | החלפה מיידית או crossfade 150ms |
| shimmer ProgressBar | מבוטל |
| 3D press | נשמר (משוב תפקודי, 80ms) |
אם תתווסף הגדרה פנימית, היא תהיה OR לוגי עם העדפת המערכת.

---

## 7. הפטיקה (`expo-haptics`)

אין מודול/טוקני `haptic.*`. במימוש הפטיקה קיימת בשתי נקודות: `apps/mobile/src/features/lesson/haptics.ts` (עטיפות best-effort שבולעות כשל — רשת/דפדפן/חומרה חסרה לא שוברים שיעור) וקריאת `impactAsync` ב-`Button`.
| פונקציה / מקום | מימוש בפועל | מתי |
|---|---|---|
| `Button` (וריאנט `primary` בלבד) | `impactAsync(Light)` | לחיצת כפתור ראשי (ב-pressIn) |
| `lightHaptic` | `selectionAsync()` (לא `impactAsync(Light)` כבמפרט) | פתיחת פירוש מילה, מתג שיטת הקלדה, בחירה בגיליון עידוד, רמז בשורת הגרסה (הגדרות) |
| `correctHaptic` | `notificationAsync(Success)` | תשובה נכונה, התאמת זוג נכונה, סיום שיעור (חגיגה), גיליון הפתגם, שמירת הגדרות חברים |
| `almostHaptic` | `notificationAsync(Warning)` | "כמעט!" |
| `wrongHaptic` | `notificationAsync(Error)` | תשובה שגויה, זוג שגוי |
| `streakHaptic` | `notificationAsync(Success)` ואחריו `impactAsync(Medium)` אחרי 120ms | רצף תשובות נכונות (milestone) |
| דיווח (`ReportHost`), חברים (`feedback.ts`) | `impactAsync(Light)` / `notificationAsync(Success)` | פתיחת גיליון דיווח בצביטה; הצלחת פעולה |
| `cueListening` / `cueListenEnd` (`features/audio/listenCues.ts`) | `impactAsync(Light)` / `impactAsync(Light)` | המיקרופון נפתח / נסגר (זיהוי דיבור והקלט והשווה, 2026-10-24) |
**מפרט שלא מומש:** `haptic.medium` להנחת Tile; הגדרה "אפקטים והפטיקה" (אין מתג כזה ב-`prefs`; השתקת השמע `audioOn` אינה משפיעה על הפטיקה); הגבלה של פטיקה אחת ל-100ms (בחירת Tile אינה מפעילה פטיקה). בקצה: במכשיר/דפדפן ללא תמיכה הקריאה נכשלת בשקט (no-op).

---

## 8. מפת צליל (Sound design)

> **מומשו רק `sfx.micOn` ו-`sfx.micOff`** (2026-10-24, דיווח של Ben: הצפצוף של המערכת נעלם): `apps/mobile/assets/sfx/mic-on.wav` / `mic-off.wav` ("בליפ" רך ומעוגל אחד רך ומוכר: סינוס נקי בלי הרמוניות, גלישה La4→Re5 בפתיחה ו-Re5→La4 בסגירה, התקפה איטית של 15ms ודעיכה חלקה, 110ms, בעוצמה נמוכה; הגרסה הראשונה, שני פעמונים עד La5, הייתה "לא נעימה" לפי Ben, 2026-10-24; WAV שנוצר ב-`tools/sfx/earcons.mjs`), מנוגנים בנגן המשותף (`playEarcon` ב-`features/audio`) ומושתקים עם `audioOn`. צליל הפתיחה מתנגן **עד סופו לפני** שהמיקרופון נפתח, וצליל הסגירה אחרי שנסגר, כך שאף אחד מהם לא נכנס להקלטה. שאר הצלילים לא מומשו: אין `AudioPool` ואין שאר מזהי `sfx.*` בקוד. שמע האפליקציה הוא רק קול לימודי (קליפים מוקלטים/מסונתזים שבחבילה או שהורדו בחבילות תוכן; קליפ חסר נשאר שקט — אין גיבוי ב-TTS של המכשיר, כי הוא קורא ערבית כ-MSA) דרך נגן `expo-audio` משותף אחד (`features/audio`), והקלטת המשתמש לבדיקת דיבור. המתג `audioOn` בהגדרות משתיק את הקול הלימודי. הטבלה להלן היא מפרט לעתיד שמסכים אחרים ([lesson-complete.md](screens/lesson-complete.md)) עדיין מפנים אליו.

קבצים (מתוכנן): תיקיית `sfx` תחת `apps/mobile/assets/`, קובצי m4a (AAC, mono, 44.1kHz, ≤ 60KB, טעינה מראש ע"י `expo-audio` ב-`AudioPool` של 6 ערוצים). הקול הכללי: **עוד (oud) מנוקד, מרימבה רכה ופעמוני זכוכית** — מוזיקלי במפתח אחד (Re מז'ור-פנטטוני) כדי שכל הצלילים יישמעו הרמוניים. **לא** צלילים שמזכירים אפליקציות אחרות.
| מזהה | מתי | תיאור | אורך |
|---|---|---|---|
| `sfx.tap` | לחיצת כפתור/בחירת Tile | "טוק" יבש של עץ | 60ms |
| `sfx.tilePlace` | Tile נוחת בשורה | "קליק" רך + נימת מרימבה | 90ms |
| `sfx.correct` | נכון | קשת עולה של 3 תווים (Re–Fa#–La) בעוד (oud) | 450ms |
| `sfx.almost` | כמעט | שני תווים, השני נשאר באוויר (Re–Mi) | 400ms |
| `sfx.wrong` | שגוי | תו נמוך רך היורד חצי טון (לא באזר) | 350ms |
| `sfx.micOn` | תחילת הקלטה | "פינג" עולה קצר | 150ms |
| `sfx.micOff` | סוף הקלטה | "פינג" יורד | 150ms |
| `sfx.matchPair` | זוג נכון | זכוכית כפולה | 250ms |
| `sfx.lessonComplete` | סוף שיעור | פנפרה של 5 תווים + תופי דרבוקה קלים | 1800ms |
| `sfx.streak` | רצף עולה | להבה "פוף" + ציפצוף | 900ms |
| `sfx.tick` | מונה XP במסך הסיום | טיק-טק עדין | 50ms |
כללים: עוצמת SFX = 70% מקול הקלטות השמע הלימודי; הקלטת שמע לימודי (דובר ילידי) **תמיד** מנצחת ומשתיקה SFX (duck 100%) בזמן הפעלה; כיבוד מתג השתקה פיזי באייפון (`playsInSilentModeIOS: false` ל-SFX, `true` לשמע לימודי רק אחרי לחיצה מפורשת); מצב "ללא שמע" משתיק גם SFX.

---

## 9. RTL ותוכן מעורב (עברית UI + ערבית + תעתיק)

הממשק RTL; הערבית RTL; התעתיק העברי RTL. הסכנה: **מספרים, פיסוק, סימנים לטיניים וכיווניות "ניטרלית"**.

### 9.1 כללי יסוד
1. `I18nManager.allowRTL(true)` + `forceRTL(true)` בכל הפעלה בנייטיב (`app/_layout.tsx`; נכנס לתוקף רק אחרי הפעלה מחדש, כלומר ההפעלה הראשונה אחרי התקנה עשויה עדיין להיות LTR); `app.json` מגדיר `supportsRTL`/`forcesRTL`; ב-web `dir="rtl"` על `<html>`. לכן שורות שחייבות להתחיל בקצה הימני מוגדרות במפורש (`rowFromRight`/`alignStart` ב-`features/lesson/components/layout.ts`) ולא נשענות על `row`. כל סגנון בטוקנים **לוגיים בלבד**: `marginStart/End`, `paddingStart/End`, `start/end`, `borderStartWidth`. **אסור** `left/right/marginLeft/marginRight` בקוד UI (היוצאים מן הכלל בפועל: `borderTopLeftRadius`/`borderTopRightRadius` סימטריים ב-Sheets, ו-`left` של חלקיקי `Celebration` שמחושב מקואורדינטות נמדדות). אין כלל ESLint שאוכף זאת (אין ESLint בפרויקט ו-CI לא בודק): סגנונות לוגיים (`start`/`end`) הם הקונבנציה, וסגנון פיזי הוא שגיאה בסקירת קוד.
2. **אייקונים** (Lucide, ראו §12.4; RN לא הופך אייקונים לבד, ולכן האייקון הנבחר הוא זה שמצביע נכון ב-RTL, למשל `chevron` = `ChevronLeft`): מתהפכים — חצי חזרה/הבא, chevron, "יציאה". **לא** מתהפכים — play ▶ (שמע נתפס כציר זמן אוניברסלי), מיקרופון, ✓/✕, שעון, רמקול, גלי-קול, אייקון נעילה, להבה.
3. **ProgressBar** ממלא מימין לשמאל (start → end). קרוסלות/pager: הדף הראשון מימין.
4. **מספרים:** ספרות מערביות `0–9` בכל מקום (גם בתוכן ערבי — כך נהוג בערבית הדבורה בישראל). ספרות מזרחיות (`٠١٢`) רק בפריטי "מספרים" כפריט לימודי נפרד ב-U06 ומסומנות במפורש. מספרים רב-ספרתיים וסכומים נשארים LTR פנימית ("12:30", "₪45", "3/14") ומעוטפים כדי שלא יתהפכו: `ltr(str)` (LRI U+2066 … PDI U+2069) מ-`features/account/format.ts`, או LRM (U+200E) משני הצדדים כמו במונה השיעור (`LessonHeader`) ובטבעת היעד היומי (`GoalRing`).
5. **פיסוק סוגר** (. ? ! , :) בסוף משפט ערבי: שייך לריצת הערבית (`؟` ערבית, `،` ערבית) — תמיד מוצג ב-`ArabicText` ולא מושאר "לצד" הטקסט העברי. בטקסט עברי — פיסוק עברי רגיל.

### 9.2 בידוד Bidi
**בפועל:** אין מודול `bidi` ואין עטיפת FSI/PDI לערבית. כשערבית משובצת בתוך משפט עברי ("הביטוי **كيفك** פירושו…") כותבים בטקסט `{ar:كيفك}`; `AppText` מפרק את המחרוזת (`splitRich` מ-`@app/core`) ומרנדר את הריצה הערבית כ-`<Text>` מקונן בגופן `arS` (ריצת bidi נפרדת, כך שהאותיות לא מתהפכות). **כלל אחד לכל ערבית משובצת** (`ui/inlineArabic.ts`, גם בשורות הטיפ של `TipBody`): גודל הערבית = גודל העברית + 2, ושורה שמכילה ריצה ערבית מקבלת גובה שורה של לפחות 1.8 × גודל הערבית — אחרת הערבית נחתכת באנדרואיד (דיווח 1.9.27). טקסט עברי שמצטט ערבית (פירוש, אפשרות בחירה) הוא תמיד `AppText` ולעולם לא רכיב ערבי: `isArabicAnswer` (`features/lesson/arabicAnswer.ts`) מחליט, וטקסט עם אות עברית או סימון `{…}` אינו "תשובה ערבית", ו-`{b:…}` כמודגש (800). מספרים/טקסט LTR נעטפים ב-`ltr()` או ב-LRM (§9.1 סעיף 4). `accessibilityLabel` בנויים מטקסט נקי (אין תוויות עם תווי בקרה, ראו §14).
כללים שנשארים בתוקף:
- שילוב של שלוש כתיבות באותה שורה (ערבית + תעתיק עברי + מספר) **אסור**: כל אחת בשורה/רכיב משלה.
- **מפרט שלא מומש** (אם יתגלו שגיאות bidi שה-nested `Text` לא פותר): `bidi.isolate(ar)` שעוטף ב-FSI (U+2068) … PDI (U+2069), ו-`<ArabicText inline>`.

### 9.3 סדר Tile ו-TileBank
- שורת התשובה (`AnswerRow`) נבנית **מימין לשמאל**: ה-Tile הראשון = הימני ביותר. זהו סדר הקריאה הערבי ולכן גם סדר ה-`answer[]` בנתונים. אותו כלל ב-`tile_build_he`.
- TileBank (המאגר): מסודר **מימין לשמאל**, גלישה לשורה הבאה מתחת, יישור `start` (ימין). **סדר ה-Tiles במאגר ערבוב קבוע** (`seededShuffle`; ה-seed הוא טקסט המטרה — `target.ar` או `answerHe` — ולא מזהה התרגיל) — לא משתנה בעת rerender.
- Tile שנכנס לתשובה משאיר "חריץ" מנוקד באותו גודל במאגר (כדי שהפריסה לא תקפוץ); בחזרה — חוזר לחריץ.
- הבנייה היא בהקשה בלבד (הקשה על Tile במאגר מציבה אותו, הקשה על Tile בשורת התשובה מחזירה). גרירה לא מומשה (המפרט: אם תתווסף — אופקית ולא מהופכת).
- בתרגילי התאמה (`match_pairs`): עמודה ימנית = ערבית, עמודה שמאלית = עברית (כך הערבית ב-"start"). 

### 9.4 הקלדה (ערבית ותעתיק)
- שדות הקלדה (`type_translit`, `type_ar`, `listen_type`): RTL, `textAlign: 'auto'`, `writingDirection: 'rtl'`, `autoCorrect=false`, `autoCapitalize=none`, `spellCheck=false`.
- **מקלדת:** תמיד של המערכת, לפי שיטת הקלט — `ערבית` ← מקלדת ערבית, `תעתיק` ← מקלדת עברית. אין מקלדת מותאמת בתוך האפליקציה ([ADR 0003](adr/0003-typing-speech-guided-path.md)).
- **גופן:** במצב ערבית `fontAr` בגודל `arM` (ניקוד לא נדרש מהמשתמש); במצב תעתיק `heBody`. שדה: `minHeight` 56, רדיוס 16, רקע `bgSunken`, מסגרת 2dp (`primary` בפוקוס, אחרת `border`). מתג המצב (`mode-toggle`, בתרגילים שאפשר לבדוק בתעתיק) נזכר ב-`prefs.typingInputMode` (ר' §11.2, `InputModeToggle`).
- בשני המצבים סוגרי פיסוק ורווחים נורמלים לפני ההשוואה; פיסוק בסוף משפט לא נספר כטעות.

### 9.5 בדיקת RTL ל-Acceptance (נבדק ע"י Spike S3)
מסך ייחשב תקין רק אם: אין טקסט שחוצה/דבוק; הניקוד לא נחתך; מספרים לא הפוכים; החצים מהופכים; ה-FeedbackSheet מיושר ימינה. בפועל הבדיקה היא ידנית על המכשיר ו-e2e של Playwright מעל ייצוא ה-web (RTL דרך `dir="rtl"`, ראו [02 §8](02-architecture.md)); צילומי מסך RTL ו-"Pseudo-Locale" ב-CI **לא קיימים**.

---

## 10. מבנה `ArabicText` ותעתיק

הרכיב היחיד שמציג ערבית. הוא — ורק הוא — מחליט על ניקוד ותעתיק, לפי [04-curriculum.md §4](04-curriculum.md).

### 10.1 תעתיק: הגדרה גלובלית אחת
יש **מתג אחד גלובלי: תעתיק עברי** (`prefs.translit`: `true` "מופעל" / `false` "כבוי" / `null` "לפי השלב"; פרופיל → ⚙ הגדרות). ADR 0002 גרע את הדעיכה הפר-פריט, אך [ADR 0008 §4](adr/0008-retention-and-challenge.md) החזיר אותה **רק במצב `null`** (ראו להלן). אין "מדרגות" נוספות בהתנהגות הממשק.
- `null` (המשתמש לא בחר, "לפי השלב") = דעיכה לפי פריט **בכל הסקשנים** (בדיקה מקיפה 2026-10-25, PED-03, החלטה D1; עד 1.9.90 התעתיק כבה לגמרי מסקשן 3, גם למילים חדשות). ברגע שהמשתמש בוחר ב-Settings, הערך חל על כל המסלול והטקסט לא משתנה מעצמו.
- במצב `null`, בטקסט שמוצג דרך `ArabicBlock` (הנחיה, כרטיס היכרות, שורת דיאלוג, שורת סיפור, תשובות): טקסט שהוא בדיוק פריט לקסיקון אחד מציג תעתיק כל עוד הפריט חדש או חלש, ומסתיר אותו כשה-stability של הכרטיס ב-FSRS ≥ 21 ימים (`TRANSLIT_FADE_STABILITY_DAYS`; פריט בלי כרטיס לא דועך). כל טקסט אחר (משפט) מציג תעתיק בסקשנים 0–2 ומסתיר אותו מסקשן 3 (`TRANSLIT_SENTENCE_FADE_SECTION`). תעתיק מוסתר מוחלף בקישור "הצגת התעתיק" (`heCaption`, `primary`) שמציג אותו לטקסט הזה בלבד עד שהתרגיל נסגר (`translitStartsHidden` ב-core, `useTranslitFade`, `ArabicBlock`).
- טקסט שמצויר מחוץ ל-`ArabicBlock` ואין לו קישור הצגה (אריחים, מילת החסר, התשובה בגיליון המשוב, דוגמאות מחוברות בכרטיס היכרות) שומר במצב `null` על ברירת המחדל של הסקשן: מופעל ב-0–2, כבוי מ-3 (`useSectionTranslit`).
- ה-shell (נגן השיעור, מסכי הסיום) מחשב `translit` ומעביר ל-`ArabicText`; הרכיב לא מחליט לבד.

| מתג | וריאנט תצוגה | ערבית | ניקוד | תעתיק עברי |
|---|---|---|---|---|
| **מופעל** | `T3` | `arVocalized` מלא | מלא | **תמיד מתחת** (`trL/trM/trS`) |
| **כבוי** | `T0` | `ar` נקי | ללא | ללא (פירוש מילה זמין בהקשה, ראו §10.2) |

הרכיב עשוי לתמוך בוריאנטים נוספים (`T1`, `T2`) כ-display variants בלבד; ב-v1 אף מסך לא משתמש בהם.

### 10.2 API (props)
`ArabicText` (`ui/ArabicText.tsx`) מקבל:
```ts
<ArabicText
  text={ArTextLike}             // ar, arVocalized?, heTranslit, byGender?
  size="S|M|L|XL|Hero"          // ברירת מחדל M
  tier="T0|T3"                  // ברירת מחדל T3; ה-shell מעביר T3 כשהתעתיק מופעל, T0 כשכבוי
  gender="m"|"f"                // בוחר byGender אם קיים
  color="text|…"                // שם טוקן צבע (ברירת מחדל text)
  style / ...TextProps
/>
```
הרכיב מציג ערבית (ב-T3 `arVocalized` אם קיים) ומתחתיה תעתיק (`trS/trM/trL` לפי §3.2, `textSecondary`, מרווח 2dp), מכפיל גודל וגובה שורה ב-`prefs.arabicScale`, ומגדיר `accessibilityLanguage="ar"`. **אין** props `layout`, `playable`, `wordTap`: ההשמעה היא `AudioButton` נפרד, ופירוש מילה הוא שכבה נפרדת של נגן השיעור.
**בנגן השיעור** משתמשים ב-`ArabicBlock` (`features/lesson/components`), עטיפה של `ArabicText` שמוסיפה: פתרון מגדר, דעיכת התעתיק (§10.1) ופירוש מילים (`glossable`, `asPhrase`).
**פירוש מילה:** הקשה על מילה ידועה (קו תחתון מקווקו) פותחת פס "פירוש" תחתון (`WordGlossHint`: ערבית, תרגום `heBodyStrong`, תעתיק; סגירה בהקשה נוספת או ב-✕) והפטיקה `lightHaptic`. בכרטיסי בחירה (`ChoiceList`) ההקשה שייכת לכרטיס, ולכן הפירוש נפתח בלחיצה ארוכה (`onLongPress`; ב-web קליק ימני). המפרט המקורי של popover בלחיצה ארוכה ≥ 350ms מעל המילה לא מומש.
**כשהנתונים חסרים:** אם `heTranslit` חסר כשהתעתיק מופעל — `console.warn` והרכיב מציג ערבית בלבד (הוולידטור אמור למנוע).

---

## 11. מלאי רכיבים (Component Inventory)

הפרימיטיבים המשותפים נמצאים ב-`apps/mobile/src/ui/` (קובץ לכל רכיב: `AppText`, `ArabicText`, `Button`, `Card`, `Icon`, `ProgressBar`, `Screen`, `Star8`). שאר הרכיבים הם רכיבי-מסך מקומיים ב-`apps/mobile/src/features/*` (חלקם מוגדרים בתוך קובץ המסך). אין Storybook ואין מסך "gallery"; הוויזואל נבדק ב-e2e של Playwright ובמכשיר. הטבלאות מציגות את המצב בפועל; §11.2.1–11.2.3 מתארים את הזרימות כפי שהן בקוד, ו-§11.2.4 הוא מפרט שלא מומש.

### 11.1 פרימיטיבים

| רכיב | מימוש | בפועל (הבדלים מהמפרט המקורי) |
|---|---|---|
| **Button** | `ui/Button.tsx` | כל 6 הווריאנטים, גדלים `lg` 56 / `sm` 48, `fullWidth`, `loading` (3 נקודות), `disabled` שטוח; ללא `leadingIcon`/`trailingIcon`, ללא טבעת פוקוס (§5) |
| **IconButton** | `features/friends/parts.tsx` | עיגול 48dp עם `accessibilityLabel` בלבד; אין וריאנטים `plain`/`soft`. בנגן השיעור לחצני אייקון הם `Pressable` 48×48 מקומיים (`LessonHeader`) |
| **Card** | `ui/Card.tsx` | `flat`/`raised`/`tip`: משטח בלי מסגרת — `shadowMd` בבהיר, קו שיער 1dp `border` בכהה; `outlined`: קו שיער 1dp בלי צל (רשימות לחיצות); `soft` (`bgSunken`); `pressable` (קו שיער, ועם `selected` → `primarySoft` + מסגרת 2dp `primary`). ב-`onPress` עטוף ב-`Pressable`. רדיוס `lg`, ריפוד `s5` |
| **ArchFrame** | `ui/ArchFrame.tsx` | חלון קשת אבן (גובה 1.2 × רוחב, ראש חצי-עיגול) על `primarySoft`: לדיוקן דמות, או לאות ראשונה (`initial`) עד שיאושרו איורים |
| **ListRow** | `ui/ListRow.tsx` | שורת רשימה מקובצת (אייקון, כותרת, תת-כותרת, ערך או chevron, `divider`), גובה ≥ 56; בתוך `Card` בלי ריפוד במקום קופסה לכל פריט |
| **SectionHeader** | `ui/SectionHeader.tsx` | כותרת אזור בטיפוגרפיה (eyebrow, `heH2`, ערך בקצה) במקום קופסה צבועה |
| **SegmentedControl** | `ui/SegmentedControl.tsx` | מסילה אחת (`bgSunken` + קו שיער) שהאפשרות הנבחרת בה מורמת על `surface` (בכהה `primaryFill`); `radiogroup`/`radio` עם `aria-checked` לנבחרת (ה-e2e בודק אותו, לא צבע), ≥ 44dp. `SegmentedRow` בהגדרות משתמש בו |
| **Tag / PillButton** | `ui/Tag.tsx`, `ui/PillButton.tsx` | (מ-1.9.53, דיווח של בן) **תווית** (`Tag`: "חזרה קצרה", "חוזרים על הסבר", "חדש!"): מילוי רך, אייקון, בלי מסגרת ובלי חץ ובלי מצב לחיצה. **כפתור קטן** (`PillButton`: "ההסבר הקודם" / "הכרטיס הקודם"): מסגרת ים 1.5dp על `surface`, אייקון בתחילתו (`back`, חץ ימינה), מתמלא ב-`primarySoft` בלחיצה. הכלל לכל האפליקציה: מסגרת רק לכפתורים; תוויות (הרצף במסך הלמידה, שבבי "האתגר עלה") בלי מסגרת. `FilterChip` הוסר: מסנני מסך המילים חזרו לבוררים עם כותרת |
| **SheetGrabber** | `ui/SheetGrabber.tsx` | (מ-1.9.47) ידית 36×4 בראש גיליון תחתון (`outline` בשקיפות 50%), דקורטיבית: גיליון ההסבר, גיליון הדיווח וגיליונות החברים (`Overlay` תחתון) |
| **StatRow** | `ui/StatRow.tsx` | 2–4 מספרים בעמודות שוות עם קווי שיער, `heNumber` + תווית `heSmall`, צבע ואייקון לכל מספר |
| **Toast** | `features/friends/toast.tsx` | `info`/`success`/`error` (אין `warning`), רקע `*Soft`, אייקון + טקסט `heBodyStrong`, בתחתית המסך (`ToastHost`, `bottom` 16), 4000ms, בלי אנימציה ובלי swipe; קיים רק במסכי החברים; live region `polite` + `announceForAccessibility` |
| **Modal** | `features/friends/parts.tsx` (`Overlay`), `ExitDialog`, `SignOutModal`, `WhatsNew`, `ExplanationSheet`, `ReportSheet` | `Modal` של RN עם `scrim`; `Overlay` תומך `bottom`/`center`, כפתור Back וסגירה בלחיצה על ה-scrim (אלא אם `dismissable=false`); אין focus-trap מפורש. דיאלוג היציאה אינו נסגר בלחיצה על scrim |
| **ProgressBar** | `ui/ProgressBar.tsx` | `lesson` (12dp) ו-`thin` (6dp), `pill`, מילוי **`primary`** על מסילת `bgSunken` עם קו שיער `border`, `withTiming` 240ms; ללא מרקם תפר-צלב, shimmer והבזק בהשלמה. אין variant `goal` — יעד יומי הוא `GoalRing` נפרד. `accessibilityRole="progressbar"` מוגדר ב-`LessonHeader` |
| **Skeleton** | `features/friends/parts.tsx` (`SkeletonBlock`, `FriendsSkeleton`) | בלוקים סטטיים בצבע `border`, ללא shimmer |
| **Chip** | `features/friends/parts.tsx` (`Chip`, מידעי: `primarySoft`, `pill`); `WarmupChip` ב-`LessonPlayer` | אין וריאנטים `choice`/`filter`; הבחירה ב-Onboarding היא `Choice` (כרטיס רדיו 64dp, `radius.lg`) |
| **Divider / StitchBorder** | `Divider` מקומי בכמה מסכים (חשבון, חברים); `StitchBorder` לא קיים | פס תפר-צלב לא מומש |
| **Screen** (במפרט `ScreenContainer`) | `ui/Screen.tsx` | `SafeAreaView` ברקע `bg`, `gutter` 20 (אופציונלי), גלילה אופציונלית |
| **Icon** | `ui/Icon.tsx` | סט Lucide אחד (§12.4), `strokeWidth` 2.25 כברירת מחדל, צבע לפי טוקן |
| **Star8** | `ui/Star8.tsx` | הכוכב הדקורטיבי (§1.1), בטוקני צבע |

### 11.2 לימוד ותרגיל

| רכיב | מימוש | בפועל (הבדלים מהמפרט המקורי) |
|---|---|---|
| **ArabicText** | `ui/ArabicText.tsx`, עטיפה `ArabicBlock` | ראו §10. אין מצב `playing` על הטקסט (ההשמעה מסומנת רק בכפתור) |
| **AudioButton** | `features/lesson/components/AudioButton.tsx` | עיגול בגדלים `xl` 96 / `lg` 64 / `md` 48 / `sm` 40; פנים `primarySoft` בלי מסגרת, אייקון `primary` (`primaryFill` + `onPrimaryFill` בזמן השמעה), הקטנה ל-0.95 בלחיצה; אייקונים Lucide — רמקול, חילזון להשמעה איטית (`slow`), רמקול מושתק (`muted`, אטימות 0.45 ובלי פעולה). אין מצבי `loading`/`error`, גלי-קול מונפשים או וריאנט `recording` (ההקלטה העצמית מנוגנת בכפתור `Button` "השמע הקלטה שלי"); `strong` (מ-1.9.43): השמע הראשי בקצב רגיל של כרטיס (היכרות, האזנה, דיבור) כעיגול `primaryFill` מלא עם `onPrimaryFill`, ליד האיטי הרך |
| **BarSlot / BarHost** | `features/lesson/components/BottomBar.tsx` | (מ-1.9.43) הפס התחתון של השיעור כחריץ: תרגיל מצייר את הפעולות שלו בתוך `<BarSlot>` והנגן מציג אותן בפס הקבוע, אף פעם לא באמצע המסך. `order` 0 = הפעולות הראשיות (מעל כפתור הנגן), 1 = הקישורים השקטים ("לא יכול/ה לדבר/להקשיב עכשיו", מתחתיו). מאגר קטן משלו, כך שרק `BarHost` מתרנדר כשהחריץ משתנה |
| **MicButton** | `Pressable` בתוך `SpeakFlow` | ראו §11.2.1; לא רכיב נפרד |
| **SpeechResult** | בתוך `SttPanel` (`SpeakFlow`) | "שמענו:" + התמלול + רשימת מילות המשפט, כל אחת עם ✓ (`success`) או ✕ (`error`, קו תחתון). לא `successSoft`/`errorSoft` |
| **InputModeToggle** | בתוך `TypingField` (`TypeAnswer.tsx`) | לחצן יחיד בגובה 48dp בשני חצאים "ערבית / תעתיק"; החצי הנבחר ברקע `primary` + טקסט `textInverse` (לא `primarySoft` + ✓). `accessibilityRole="button"` (לא `tablist`/`tab`). נזכר ב-`prefs.typingInputMode`; מופיע רק כשאפשר לבדוק גם בתעתיק (`translitAnswerable`) |
| **AnswerDiff** | `AlmostDiff` בתוך `FeedbackSheet` | שני כרטיסים מתויגים ("מה שכתבת" / "התשובה הנכונה"), האותיות השונות במשקל 800, בצבע `onErrorSoft`/`onSuccessSoft` על רקע `errorSoft`/`successSoft` עם קו תחתון מקווקו, ושורת רמז "החסר: … · המיותר: …". לא `warning` |
| **WordTile / TileBank / AnswerRow** | `TileBuilder.tsx` | ראו §5 ("בפועל") ו-§9.3. שורת תשובה כשורת מחברת (`minHeight` 80, קו תחתון 2dp), bank על `bgSunken`; Tile מכיל תעתיק קטן (12dp) מתחת לערבית כשהתעתיק מופעל; הצבה והסרה בהקשה, ללא אנימציה וללא גרירה |
| **OptionCard** | `ChoiceList.tsx` (`radiogroup`) | כרטיס `minHeight` 54, מסגרת 2dp (`border` כשאינו נבחר), רדיוס `md`, הקטנה ל-0.98 בלחיצה, ✓/✕ על הכרטיס אחרי בדיקה; כפתור שמע `md` לצד האפשרות כשיש; `accessibilityRole="radio"`. אין מקשי 1–4 ואין וריאנט `image` |
| **FeedbackSheet** | `FeedbackSheet.tsx` | §11.2.2 |
| **StreakFlame** | לא קיים | להבה = אייקון Lucide `flame` (מסך הסיום, כרטיס הפרופיל) ו-`StreakBurst` (תג "🔥 N" עם כוכבים, §6.5) על רצף תשובות נכונות; אין רכיב מצבים `active-today`/`at-risk`/`lost` |
| **XPBadge** | לא קיים | XP מוצג כטקסט (`StatRow` במסך הסיום ובפרופיל) ו-chip "חדש!" בצבע `xp` ב-`IntroCard`; אין `chip`/`counter`/`big` |
| **LessonRow** | `PathRow` ב-`LearnScreen.tsx` | §11.2.3 |
| **UnitHeader** | כרטיס יחידה ב-`LearnScreen.tsx` | כרטיס יחידה עם שורות "מה תדעו" (`canDoHe`, עד 3) והערות תרבות מתקפלות; אין StitchBorder |
| **CharacterAvatar** | `features/characters/CharacterArt.tsx`; `Avatar` ב-`dialogue/parts.tsx` | מ-1.9.51 (R9): איורי הדמויות שבן אישר (Gemini, נחתכים מהרקע ב-`tools/char-art`) בתוך קשת האבן: `CharacterArt` מציג את חצי הגוף (`crop="full"`: פתיחה, סיום שיעור) או חיתוך ראש (`crop="head"`), ו-`Avatar` בדיאלוג ובסיפור מציג את חיתוך הראש, במצב `talking` כשהדמות מדברת (אם יש לה כזה). state חסר נופל ל-`idle`; דמות בלי איור (והלומד תמיד) נשארת עם האות הראשונה בצבע הדובר |
| **SpeechBubble** | בועה בתוך `Dialogue.tsx` / `story/StoryParts.tsx` | מ-1.9.43: `radius.md` עם פינה תחתונה חדה (`radius.sm/2`) בצד הדיוקן כ"זנב" (`bottomCorner` ב-`components/layout.ts`: באנדרואיד RTL מפתח לוגי, ברשת פיזי); קו שיער `border`, וצבע (1.5dp) רק למצב: `success`/`error` אחרי תשובה, `outline` מקווקו לתור של הלומד, `primary` לשורה שמתנגנת; רקע `surface`, לבועת הלומד `primarySoft`. בלי פס צבע בצד. **בסיפור מ-1.9.54:** צ'אט (E2): הדמות הראשונה בכרטיס `surface` עם צל רך (בכהה קו שיער), השנייה בבועת `primaryFill` עם טקסט `onPrimaryFill`; רדיוס 20 עם פינה חדה ליד הדיוקן; שם ודיוקן רק בתחילת רצף; בלי דהייה. **בדיאלוג מ-1.9.56:** אותו צ'אט; הלומד ("אתה") בבועת `primaryFill` בצד השני בלי פרצוף, וטקסט ערבי ותעתיק בהירים (`ArabicBlock color/translitColor`) |
| **GoalRing** | `features/learn/GoalRing.tsx` | טבעת 56dp (עובי 6) עם קשת `xp` על `bgSunken`; בפנים "done/goal" או ✓; `onFill` (בכרטיס "המשך" על `primaryFill`): מסילה שקופה למחצה ותווית/✓ `onPrimaryFill`; בלי וריאנט `bar` |
| **TabBar** | `app/(tabs)/_layout.tsx` (expo-router `Tabs`) | **ארבעה** טאבים: למידה, תרגול, חברים (רק כשחשבונות זמינים בבנייה), פרופיל; אייקוני Lucide (פעיל = קו עבה 2.75, לא מלא), צבע פעיל `primary`, לא-פעיל `textTertiary`, גובה 64 + safe-area, מסגרת עליונה 2dp; אין כתם `primarySoft` ו-badge-dot |
| **Stat** | `StatRow` (`ui/StatRow.tsx`) | מספרים בעמודות עם קווי שיער: מסך הסיום וכרטיס הסטטיסטיקות בפרופיל (שתי שורות, מ-1.9.39) |
| **EmptyState / ErrorState** | `StatePanel` + `RetryButton` ב-`features/friends/parts.tsx` | `Star8` עם אייקון, כותרת `heH2`, גוף, פעולות; משותף לריק ולשגיאה/offline של החברים |

#### 11.2.1 תזרים בדיקת הדיבור (`SpeakFlow`)
המשתמש מקליט את עצמו; כשבדיקת הדיבור האוטומטית פעילה (`prefs.speechCheck`, ברירת מחדל: פעיל, והמכשיר מספק זיהוי דיבור) משמש **זיהוי הדיבור של המכשיר** (`features/speech`, [ADR 0004](adr/0004-on-device-speech-recognition.md); אין `stt-proxy` ואין שרת) ומוצגות מילים שזוהו/הוחמצו. **הבדיקה לא חוסמת לעולם:** תמיד אפשר "אמרתי נכון", ובכל שגיאה או timeout (3s להגעת תוצאה) התזרים נופל בשקט, לשארית התרגיל, ל"הקלט והשווה". ההקלטה (`expo-audio`) זמנית, לא נשמרת ולא נשלחת.
`MicButton` אינו רכיב נפרד אלא `Pressable` עגול 80dp (מסגרת 3dp) שמוגדר פעמיים (ב-`SttPanel` וב-`Recorder`):
| מצב | ויזואל בפועל | a11y |
|---|---|---|
| idle | עיגול `primary` (מסגרת `primaryDepth`), אייקון מיקרופון לבן 32dp; תווית "לחצו, אמרו, לחצו שוב" | "לחצו כדי לדבר" / "לחצו כדי להקליט" |
| listening / recording | העיגול הופך ל-`error` (מסגרת `errorDepth`) עם ריבוע עצירה לבן; תווית "מקשיבים" / "מקליט"; לחיצה שנייה עוצרת; עצירה אוטומטית אחרי 8s (`MAX_LISTEN_MS`, `MAX_RECORDING_MS`) | `busy`, "מקשיב, לחצו לעצירה" |
| processing | העיגול ב-60% אטימות עם "..." ותווית "בודקים…"; לא ניתן ללחיצה; עד 3s | `busy`, "בודקים" |
| result | "שמענו:" + התמלול + המילים של המשפט עם ✓ `success` / ✕ `error` + קו תחתון על מילה שהוחמצה; עבר → נשלח אוטומטית אחרי 600ms; הוחמץ → "לא בדיוק, נסו שוב" וכפתורי `אמרתי נכון` / `לנסות שוב` | כל סימון הוא אייקון + טקסט |
| אין הרשאה / web / `micOn` כבוי | רק כפתור `אמרתי נכון` (בלי מיקרופון) | — |
אין בפועל: טבעות פועמות, גל-קול חי, ספירה לאחור בטבעת, מצב `denied` ייעודי (חצוי), פטיקה או צלילי `sfx.micOn/micOff`.
**תזרים:** (1) `AudioButton` `lg` + `md` (איטי) לדובר הילידי → (2) הקלטה/זיהוי כמטבלה → (3) במצב זיהוי: תוצאה שעברה נשלחת מעצמה, ותוצאה שהוחמצה מציגה `אמרתי נכון` (`Button success`, מקבל את התשובה כנכונה) ו`לנסות שוב` (`Button secondary`, חוזר ל-idle); במצב "הקלט והשווה": אחרי ההקלטה `Button secondary` "השמע הקלטה שלי" יחד עם שני הכפתורים; בלי מיקרופון: `אמרתי נכון` בלבד. אחרי 2 כשלונות זיהוי ברצף באותה הפעלת אפליקציה מוצע (פעם אחת) לעבור לבדיקה עצמית (מכבה את `speechCheck`). קישור "לא יכול/ה לדבר עכשיו" (גוף נקבה/זכר לפי `heG`) מוריד את שאר תרגילי הדיבור בלי קנס XP.
אין "החזק כדי לדבר" (נגישות מוטורית): לחיצה = התחל, לחיצה = סיים.

#### 11.2.2 FeedbackSheet — מבנה
תחתון, מעל תוכן התרגיל, רדיוס עליון 28 (`xl`), בלי פס צבעוני; בבהיר צל `shadowLg` כלפי מעלה, בכהה בלי צל ועם קו שיער 1dp `border` למעלה; ריפוד `gutter` 20 בצדדים ו-16 מלמעלה/למטה; אין גובה מינימלי של 148dp. נכנס בעלייה ודהייה של 240ms (`Animated` של React Native — לא Reanimated, ראו התקלה של גיליון שנתקע באנדרואיד) ונשאר עד "המשך". גוף התוכן גולל כשהמסך נמוך (`feedbackBodyMaxHeight`). כרטיסי "התשובה הנכונה" / "מה שכתבת" ו"למה?" הם כרטיסים לבנים (`surface`, רדיוס 18) בלי מסגרת; התווית של כרטיס תשובה מלווה ב-✓ או ✕ קטן.
```
┌───────────────────────────────────────────┐
│ (●✓)  נכון!  / מצוין! / בול!       [דיווח]│  ← heH2 + עיגול 32dp (+StreakBurst במילסטון; אייקון דיווח למחובר)
│  ← "מה שכתבת"/"התשובה הנכונה" (שגוי/כמעט) │
│  ← "למה?" הסבר קצר (אם יש explainHe)       │
│  [ ▶ שמע ] + ArabicBlock arM + תעתיק       │
│  [          המשך          ]  Button lg    │
└───────────────────────────────────────────┘
```
| וריאנט | רקע | אייקון | כפתור | כותרת |
|---|---|---|---|---|
| `correct` | `successSoft` | ✓ בעיגול `success` | `success` "המשך" | מסתובבת: "נכון!", "בול!", "מצוין!", "יפה מאוד!"; במילסטון רצף — `correctRunTitle(n)` + `StreakBurst` |
| `almost` (תרגילי הקלדה) | `warningSoft` | ≈ (`almost`) בעיגול `warning` (אייקון `onWarning`) | **`amber`** (פני `warning`) "המשך" — אותו גוון כמו הגיליון | "כמעט! שימו לב לכתיב" (קבוע) + `AlmostDiff` (§11.2) |
| `wrong` | `errorSoft` ("חימר") | ✕ בעיגול `error` | `danger` (`errorFill`) "המשך" | מסתובבת: "לא בדיוק", "עוד לא", "עוד נתקן את זה" (ללא אשמה; **אסור** "טעות!", ואין "כמעט…" — שמור ל-`almost`) + כרטיס "התשובה הנכונה" |
וריאנטים של סוגי תרגיל: `match_pairs` — "כל הזוגות נכונים!" / "סיימנו!" (בלי תשובה נכונה; אחרי טעויות נצבע כ-`almost`); `dialogue` — "N מתוך M שורות נכונות" ולכל שורה שגויה כרטיס "שורה i, התשובה הנכונה". כשהתרגיל נכנס לתור חוזר מתווספת שורה "עוד ננסה את זה שוב בהמשך".
הצגת תשובה נכונה: `ArabicBlock` `arM` לפי מתג התעתיק + כפתור שמע `sm`; מחרוזת ערבית בלבד מוצגת ב-`arM`+6. ב-`almost`: "מה שכתבת" ו"התשובה הנכונה" זה מעל זה, הפרש מודגש (משקל 800, צבע ורקע רך וקו תחתון מקווקו — **ולא** רק צבע), זהה בשיטת קלט ערבית ובשיטת תעתיק.
נגישות: `accessibilityLiveRegion="assertive"` ו-`announceForAccessibility(title)`. הפוקוס לא מועבר לכותרת, וכפתור "המשך" אינו מסומן כ-default action למקלדת חומרה (המפרט המקורי; לא מומש).

#### 11.2.3 שורות המסלול (Learn) — מצבים
המסלול ליניארי: **רק הצעד הבא פתוח**, השאר נעולים, והושלמו ניתנים לתרגול חוזר. כל צעד (שיעור או נקודת ביקורת) הוא `PathRow` ב-`LearnScreen.tsx` ולא `Card` בגובה 64:
| מצב | מראה | אייקון | התנהגות |
|---|---|---|---|
| `locked` | שורה שקופה, כותרת `textSecondary`, משנה "נעול" (בלי שקיפות, מאז 1.9.30) | מנעול `textTertiary` בעיגול 32dp שקוע (`bgSunken` + קו שיער) | **לא לחיץ** (`disabled`) — אין Toast ואין פטיקה |
| `current` | שורה רכה `primarySoft` (גובה ≥ 64, `radius.lg`), טקסט `text`, משנה "השיעור הבא" / "אתגר דיבור" / "קודם רענון סוף הסקשן", ו-pill עם מסגרת `primary` "התחילו" / "לרענון" | `play` `primary` בעיגול `surface` עם טבעת 2dp `primary` | בדיוק אחד במסלול; auto-scroll אליו |
| `done` | שורה שקופה, משנה "הושלם · דיוק N%" | ✓ `onSuccessFill` בעיגול מלא `successFill` | לחיצה = תרגול חוזר |
| נקודת ביקורת | כמו לעיל | `flag` בעיגול של המצב | אתגר דיבור בסוף יחידה; נפתחת אחרי שיעורי היחידה |
הסטטוס מועבר גם בטקסט (המשנה), לא בצבע בלבד; `accessibilityState={{ disabled }}`. (בנוסף יש `SectionRefreshRow` לרענון סוף סקשן, [ADR 0009](adr/0009-refresh-unseen-items.md); שיעור `story` נקרא לפי סוגו ולא לפי מספר, [ADR 0013](adr/0013-story-lessons.md).) המפרט המקורי (כרטיס עם אייקון 40dp, כוכב-שמונה בשורה הנוכחית, Toast "השלם/י קודם…" לשורה נעולה) לא מומש.

#### 11.2.4 CharacterAvatar — איורים סטטיים
> **מומש ב-1.9.51 (R9):** תשע דמויות במצב `idle` (סמירה, אבו סמיר, אם סמיר, כרים, ג'ודי, הנהג, ד"ר נאדיה, שיר, גלעד), ולאבו סמיר ולד"ר נאדיה גם ארבעת המצבים האחרים. הקבצים `apps/mobile/assets/characters/<id>_<state>.webp` (עד 60KB) ו-`<id>_<state>_head.webp`, הרשימה `features/characters/art.generated.ts` (נוצרת). ה-state `sad` נקרא `empathetic`. מה שמתחת הוא המפרט המקורי; מעברים בין מצבים עדיין לא מומשו.
הדמויות (`content/characters.yaml`: `samira`, `abu_samir` ועוד) קיימות כנתונים בלבד; **אין להן איורים באפליקציה**. בדיאלוג ובסיפור הן מוצגות כעיגול צבעוני עם האות הראשונה של השם (`Avatar`, §11.2). ב-v1 מתוכננים איורים סטטיים (WebP/PNG 2x–3x, שקוף) ללא Rive ([ADR 0002](adr/0002-v1-reliability-first.md)); זה המפרט למימוש עתידי:
- קובץ לכל דמות ולכל state: `<name>_<state>.png`; states: `idle`, `happy`, `sad`, `talking`, `celebrate`.
- **מעברים (אופציונלי):** החלפת state = crossfade 150ms; כניסה = `pop` (scale 0.9→1) או fade/slide קצר — Reanimated בלבד, לא חובה ולא חוסם. אין לולאות, מצמוץ או לפ-סינק.
- **`sad` = אמפתי:** גבות מורמות, ראש נוטה; **אסור** דמעות/כעס/אכזבה. **`talking`:** איור עם פה פתוח, בזמן ניגון שמע של הדמות.
- **תקציב:** ≤ 60KB לתמונה; הכול מצורף בבינארי. **גדלים:** `xs 48`, `sm 72`, `md 120`, `lg 200`, `hero 280`.
- **a11y:** `accessibilityRole="image"`, תווית "סמירה, מחייכת"; דקורטיבי בתרגיל → `accessibilityElementsHidden`. **תנועה מופחתת:** ללא מעברים — החלפה מיידית.

### 11.3 מסכי-על (Layout)
- **`Screen`** (`ui/Screen.tsx`; במפרט `ScreenContainer`): safe-area, רקע `bg`, `gutter` 20.
- **נגן השיעור** (`LessonPlayer.tsx`, `LessonHeader.tsx`; במפרט `LessonChrome`): שורה עליונה 56dp — כפתור יציאה (48dp) בקצה הימני, נורת "ההסבר האחרון" כשיש, `ProgressBar` ובקצה השמאלי מונה "3/14" (`heCaption`, `tabular-nums`); אזור תוכן גולל; פס תחתון קבוע (`styles.bar`) עם `Button` "בדיקה" (ו"לא יודע/ת" כ-`ghost` בתרגילים שמאפשרים), או "המשך", או כפתור שהתרגיל מספק; במשוב הוא מוחלף ב-`FeedbackSheet`. אין פיצול של השורה העליונה ב-≥ 150% (§14).

---

## 12. איור ודמויות (Illustration & Character Style Guide)

> **לא מומש.** באפליקציה אין איורי דמויות ואין איורי תמונות-לימוד; הפרק הוא כיוון אמנותי למימוש עתידי (ראו §11.2.4). מה שקיים: `Star8` הגאומטרי ועיגולי האווטאר עם אות בדיאלוג/סיפור.

### 12.1 שפה חזותית: "Paper-cut Geometric Warm"
- צורות גאומטריות מעוגלות, **בלי קווי מתאר**; עומק ע"י **שני גוונים** (בסיס + צל) ופס אור אחד.
- פינות מעוגלות בעקביות, ללא חדות — תואם `radius`.
- פלטה מוגבלת: 5 גווני עור, `sea`, `zaatar`, `ember`, `sun`, `limestone`, `umber`; **מקסימום 6 צבעים בציור**.
- פרטי רקמה (פס תפר-צלב על שרוול/צווארון/סינר) כחתימה על כל דמות — **פס אחד, לא יותר**.
- פנים: עיניים-נקודה ענקיות + גבות אקספרסיביות (הן נושאות את הרגש), פה גמיש. פרופורציה: ראש ≈ 40% מגובה הגוף.
- רקעים: צורות שטוחות של נוף (קשת אבן, עצי זית, גג כורכר, ים), תמיד **מטושטשות-בצבע** (פחות ניגודיות מהדמות), אף פעם לא מאחורי תוכן לימודי.
- מותר להוסיף "מרקם נייר" (grain 4% אלפא) על איורים גדולים בלבד.

### 12.2 הקאסט (מ-[01 §7](01-product-spec.md))
| דמות | עיצוב | פלטה | מאפיין חתום | קול-תנועה |
|---|---|---|---|---|
| **סמירה** סטודנטית לסיעוד, 23, נצרת | קוקו גבוה, עגילי חישוק קטנים, קרדיגן טורקיז `sea` על חולצה קרם, תג-שם | טורקיז+קרם+דובדבן | חיוך רחב, קפיצות בלב (יד על ירך), חותמת תפר-צלב בקרדיגן | אנרגטית — תנועות מהירות |
| **אבו סמיר** 60, עכו | שפם אפור מלא, כרס חמה, סינר זית עם פס רקמה, כוס קפה/דלה בידו | זית+חום+אפור | גבה אחת נוטה כשצוחק; ידיים רחבות | איטי, מבוטח, "פיצוץ" צחוק |
| **אם סמיר** | שיער אפור-חום אסוף, צעיף-צוואר קל עם גבול תטריז, מצקת ביד | אדמה+קרם+ורוד-רימון | חיבוק, מקרבת צלחת | חמה — ידיים מציעות |
| **כרים** 30, חיפה | משקפיים עגולות, קפוצ'ון אפור, אוזניות סביב הצוואר, מדבקת-כוכב על לפטופ | אפור+כחול+כתום-נקודה | נד-ראש עם אוזניות, מבט-טלפון | קליל, דיגיטלי |
| **ג'ודי** 9 | צמות קצרות, מעיל צהוב, פער בשיניים, כדור בידיים | `sun`+כחול+אדום | קפיצה, "שואלת למה" (שיפוע ראש) | קפיצית |
| **דניאל/ה** (המשתמש) | ניטרלי-מגדרית כברירת מחדל, חולצה כחולה-ים; התאמה אישית: 6 תסרוקות, 5 גווני עור, אביזרים (מחוץ להיקף v1) | `sea`+חום | סגנון זהה לשאר; זהה בשיעור בעת מסך "אני" | |
החלטה: הדמויות מופיעות **ללא סמלים דתיים/פוליטיים בולטים כברירת מחדל**; כיסוי ראש לאם סמיר — **נשאר לאישור T1/ביקורת ילידית** (ראו הערות לארכיטקט).

### 12.3 כללי שימוש
1. סמירה מלווה (מופיעה ב-80% מהמצבים הרגשיים); שאר הדמויות בהקשר שלהן.
2. **רגש בטעות = נחמה**: `sad` של דמות = "אמפתי" (נטיית ראש, חיוך מעודד אחרי 400ms). ללא טקסט האשמה.
3. איור מלא-מסך רק במצבים: Onboarding, Lesson Complete, ריק/שגיאה.
4. תמונות הלימוד (P1, פריטי אוצר מילים): איור גאומטרי באותו סגנון, רקע שקוף, 1:1.
5. צילום מסך/איור לא כולל טקסט עברי או ערבי "אפוי" (טקסט נשאר חי).

### 12.4 שפת אייקונים
**בפועל:** סט **Lucide** (`lucide-react-native`, קווי), דרך הרכיב `Icon` (`ui/Icon.tsx`): 24dp כברירת מחדל, `strokeWidth` 2.25, קצוות מעוגלים; האייקונים הנדרשים נרשמים ב-`ICONS` לפי שם. מצב נבחר/פעיל = קו עבה יותר (2.75 בטאבים), לא Fill. בלי אמוג'י לעיצוב (למעט "🔥 N" ב-`StreakBurst`). אייקוני המותג שנבנו ידנית: `Star8` בלבד; להבה, יהלום, לב ו-XP-כוכב לא קיימים כאייקונים מותאמים (להבה וכוכב = Lucide `flame`/`star`).
**מפרט מקורי (לא מומש):** סט Phosphor Bold עם Fill לנבחר ואייקוני מותג מצוירים ב-4 גדלים.

---

## 13. אייקון אפליקציה וצילומי חנות

> **מומש ב-1.9.48 (חבילה R11 של [תוכנית העיצוב](plans/2026-10-ui-redesign.md)):** האייקון, שכבות האייקון המסתגל באנדרואיד, סימן ה-splash וה-favicon נוצרים מקוד ב-`apps/mobile/scripts/make-icon.mjs` (SVG → PNG עם `sharp`): גרדיאנט ים `#0B7A8A`→`#075866`, כוכב שמונה קרם (שני ריבועים מעוגלים) עם קו תפר-רץ בצבע הים, ובמרכז בועת דיבור `#E8590C` עם שלוש נקודות קרם וזנב בפינה התחתונה הימנית. הכוכב בנוי משני ריבועים ולא מתאי תפר-צלב (בגדלים קטנים התאים נבלעים). רקע ה-splash ורקע האייקון המסתגל `#0B7A8A`; iOS משתמש ב-`icon.png` (תבנית Icon Composer של Expo, `assets/expo.icon`, הוסרה). גרסאות iOS 18 `dark`/`tinted` עדיין לא נוצרו; `monochrome` באנדרואיד הוא סילואט הכוכב.

### 13.1 אייקון
- **רקע:** גרדיאנט אנכי `#0B7A8A` → `#075866` (ים לעמק).
- **סמל:** **כוכב שמונה-קודקודים** בנוי מתאי תפר-צלב (רשת 9×9, תא = 1/9 מהרוחב), צבע קרם `#FFF9F0`; במרכזו בועת דיבור מעוגלת בצבע `#E8590C` (ember) עם חיתוך של האות **ي** (לבן).
- ללא טקסט. קצוות עגולים-ברוכים (safe zone 66%, ללא אלמנט מחוץ לעיגול 72%).
- **iOS 18:** `light` (ברירת מחדל), `dark` (רקע `#14110E`, כוכב `#4FC3D1`, בועה `#FF8A3D`), `tinted` (מונוכרום: כוכב בלבד).
- **Android adaptive:** foreground = כוכב+בועה (שקוף), background = גרדיאנט, `monochrome` = סילואט כוכב (Material You).
- סימון איקון התראות: כוכב שמונה לבן חד-צבע 24dp.
- אסור: לוגו מילולי בעברית/ערבית בתוך האייקון, ינשוף/ציפור.

### 13.2 צילומי חנות (6, RTL, Hebrew captions; 1290×2796 iOS 6.9", 1080×1920 Android)
רקע שכבת `bg`-גרדיאנט חם + StitchBorder עליון; מכשיר ממסגר 85% רוחב; כיתוב `heDisplay` 800 בחלק העליון (עד 5 מילים); כל המסכים **בתוכן אמיתי** (לא Lorem), במצב בהיר.
| # | כיתוב | מסך |
|---|---|---|
| 1 | "דברו ערבית מהשיעור הראשון" | Lesson player — speak (הקלט והשווה: שני כפתורי שמע) + סמירה |
| 2 | "ערבית אמיתית, כמו שמדברים" | intro_card T3 "كيفك؟" + תעתיק |
| 3 | "בנו משפטים. בלי לשנן." | tile_build באמצע בנייה |
| 4 | "מסלול שמוביל לשיחה" | רשימת Learn עם LessonRows |
| 5 | "הרצף שלכם, ההתקדמות שלכם" | lesson complete + רצף |
| 6 | "הכירו את סמירה, אבו סמיר וכל השכונה" | קולאז' הדמויות בקשת אבן |
תווית "בלי פרסומות" ו-"מיקרופון אופציונלי" בצילום 6 כשורת סמלים.

---

## 14. נגישות (WCAG 2.2 AA)

1. **גודל מגע:** ≥ 48×48dp לכל פקד ([2.5.8 Target Size]); מרווח ≥ 8dp בין פקדים סמוכים. Tile ≥ 56dp גובה.
2. **ניגודיות:** לפי §2.4; טקסט גדול (≥ 24dp/18.66 bold) ≥ 3:1; פקדים ≥ 3:1.
3. **פוקוס:** כל רכיב לחיץ נגיש לקורא-מסך ולמקלדת חומרה; סדר פוקוס = סדר ויזואלי (RTL: ימין→שמאל, מעלה→מטה). טבעת פוקוס 3dp `focusRing` עם offset 2dp **לא מומשה** (§2.2).
4. **קורא-מסך (VoiceOver/TalkBack):**
   - כל רכיב אינטראקטיבי: `accessibilityRole`, `accessibilityLabel` עברי, `accessibilityHint` כשצריך, `accessibilityState` (`selected`, `disabled`, `busy`).
   - **טקסט ערבי:** `accessibilityLanguage="ar"` על ה-Text הערבי (`ArabicText`, `GlossableArabic`, טקסט הסיפור) ו-`"he"` על עברית שניתנת לפירוש ועל שדה ההקלדה לפי המצב. הערבית נשמעת בקורא-מסך רק אם יש בו מנוע ערבית; **לא מומשה** הקראת ערבית דרך TTS של המכשיר (גם לא כ-"הקרא בערבית"); השמע הילידי מושמע בלחיצה על `AudioButton`. תוויות כפתורי המשחק מתחילות בתעתיק העברי כדי שקורא עברי יבין גם בלי מנוע ערבית (למשל כרטיסי `match_pairs`: "{תעתיק}, ערבית"); ל-Tile ב-`TileBuilder` אין תווית מעבר לטקסט עצמו.
   - אין תווית שמורכבת מתווי בקרה bidi (נחתכים).
   - `FeedbackSheet`: `accessibilityLiveRegion="assertive"` + `AccessibilityInfo.announceForAccessibility("נכון")`.
   - `ProgressBar`: `accessibilityRole="progressbar"`, `accessibilityValue={{min:0,max:100,now}}`.
   - שורות המסלול: אין `accessibilityLabel` מותאם; הקורא מקריא את הכותרת והמשנה כטקסט ("שיעור 3" + "השיעור הבא" / "נעול" / "הושלם · דיוק N%") עם `accessibilityState.disabled` לנעולה.
   - מתג שיטת ההקלדה: `Pressable` עם `accessibilityRole="button"` ותווית "שיטת הקלדה: ערבית. לחצו להחלפה" (לא `tablist`/`tab`); ב-`AlmostDiff` ההפרש מודגש גם בקו תחתון (בלי תווית נגישות מיוחדת).
   - `AudioButton`: `accessibilityRole="button"` ותווית "השמעה"/"השמעה איטית". ההשמעה האוטומטית פעם אחת בכניסה לתרגיל (`useAutoPlayOnce`) **מדולגת כשקורא-מסך פעיל** (כנדרש); הכרזת "מנגן" לא מומשה.
5. **Dynamic Type:** כל טקסט עברי וערבי מוגדר `allowFontScaling` (ברירת המחדל של RN) **בלי** `maxFontSizeMultiplier` — אין תקרה (לא 200% לעברית ולא 1.6 לערבית/Tile) וה-`Button` הוא בגובה קבוע (56/48, לא `minHeight`); בנוסף יש הגדרת "גודל טקסט בערבית" פנימית (§3.2 סעיף 7). פיצול השורה העליונה של נגן השיעור ב-≥ 150% לא מומש. היעד המקורי (עד 200% לעברית, תקרת 1.6 לערבית/Tile, `minHeight` לכפתורים, בדיקת כל מסך ב-200%) נשאר מפרט פתוח.
6. **צבע לא לבדו:** §2.5. סימון נכון/שגוי = אייקון + טקסט + מסגרת.
7. **תנועה:** §6.6; אין הבהוב > 3 פעמים/שניה.
8. **זמן:** אין טיימר שמכריח בשום תרגיל.
9. **מצב "ללא מיקרופון / ללא שמע"** (חזון §4): הופך את התרגיל, לא חוסם ([lesson-player.md](screens/lesson-player.md) §4).
10. **חלופות לגרירה:** Tile — לחיצה מציבה (גרירה היא אופציה, [2.5.7 Dragging Movements]). match_pairs — בחירת שני אריחים.
11. **שגיאות:** הודעה מתארת מה קרה ומה לעשות; כל שדה עם תווית גלויה.
12. **Haptics ושמע** כבויים בלחיצה לא משנים את התוכן (אין מידע בהם בלבד).

### רשימת בדיקה לכל PR רכיב
`[ ]` ניגודיות light+dark `[ ]` 200% `[ ]` VoiceOver+TalkBack סדר ותוויות `[ ]` Reduce-motion `[ ]` RTL (pseudo-locale) `[ ]` Color-blind sim `[ ]` hit ≥ 48.
(רשימה לבדיקה ידנית; אף אחד מהסעיפים אינו נאכף אוטומטית ב-CI, ראו [02 §8](02-architecture.md).)

---

## 15. טוקנים — מבנה קובץ

בפועל קובץ אחד, `apps/mobile/src/ui/tokens.ts`, שמייצא: `light`, `dark` (צבעים סמנטיים, §2), `space` (כולל `gutter`, `tileGapH`, `tileGapV`), `radius`, `elevation` (`depth` ו-`shadowSm/Md/Lg`), `type` (סולם he*/ar*/tr*, §3.2), `fonts` (מפות `fontUi`/`fontAr` לפי משקל), `motion` (`duration`, `easing`, `spring`, §6) ו-`touch` (§4.4). `ThemeProvider` / `useTheme()` ב-`ui/theme.tsx` מחזירים `{ theme: { colors, space, radius, elevation, type, fonts, motion, touch }, colorScheme }`; הבחירה לפי `prefs.theme` ("לפי המכשיר"/בהיר/כהה) דרך `ThemeProvider scheme`. `useReduceMotion()` ב-`ui/useReduceMotion.ts`.
**אין** (ומפרט עתידי רק אם יידרש): קבצי `color.ts`/`typography.ts`/... נפרדים, `haptics.ts` (§7), `sound.ts` (§8) ו-`zIndex.ts` (שכבות נקבעות לפי סדר הרינדור ו-`Modal` של RN).
בדיקת ניגודיות (Vitest): `apps/mobile/src/ui/tokens.contrast.test.ts` (ראו §2.4). `tokens.ts` גם מוודא בזמן קומפילציה ששתי הסכמות מגדירות את אותם טוקנים.
