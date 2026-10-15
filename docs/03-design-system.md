# 03 · מערכת עיצוב — "שמש וחוט" (Shams & Khayt)

> **סטטוס (נבדק מול הקוד ב-2026-10-15):** ערכי הטוקנים ב-§2–§4 (צבע, טיפוגרפיה, ריווח, רדיוס, צל) וב-§6.2–6.4 (תנועה) תואמים את `apps/mobile/src/ui/tokens.ts`, וכפתור ה-"3D" של §5 תואם את `Button` (סטיות של רכיבים מסומנות "בפועל"); §6.5–§11 מתארים בנפרד "במימוש" ו"מפרט שלא מומש" (מסומן במפורש); §12–§13 (איור, אייקון, צילומי חנות) הם כיוון אמנותי שטרם מומש. השם **يلّا · יאללה** הוא שם עבודה (ראו [00-vision.md](00-vision.md)); ב-`app.json` שם האפליקציה כיום "ערבית מדוברת".
> מקור הטוקנים בקוד: `apps/mobile/src/ui/tokens.ts` (קובץ אחד; הרכיבים הפרימיטיביים ב-`apps/mobile/src/ui/`: `AppText`, `ArabicText`, `Button`, `Card`, `Icon`, `ProgressBar`, `Screen`, `Star8`; `useTheme()` ב-`theme.tsx`, `useReduceMotion()`). אין חבילות נפרדות ל-UI או ל-speech; כל אזכור שלהן בהמשך המסמך קורא "`apps/mobile/src/ui`" (ראו [02-architecture.md §2](02-architecture.md)). מפרט שטרם מומש: צלילי ה-sfx של §8 (ו-`AudioPool`), מודול `bidi` של §9.2, Storybook, בדיקות ניגודיות אוטומטיות. בקוד ערבית משובצת בטקסט עברי נכתבת `{ar:…}` ומוצגת ב-`AppText`, וטקסט LTR (דוא"ל, כינוי) נעטף ב-`ltr()` של `apps/mobile/src/features/account/format.ts`. שמות הטוקנים באנגלית, camelCase.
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
| זהות מול דואולינגו | חומרים חמים (קרם, אומבר, טורקיז-ים), 3D בלחצנים מעוגלים ורקמה גאומטרית, דמויות אנושיות (לא ינשוף) | ירוק-פלורסנט, ינשוף, טיפוגרפיה דומה, אותו פס-התקדמות |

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
| `bg` | `#FFF9F0` | רקע מסך (כורכר חם, לא לבן) |
| `bgSunken` | `#F6EEDF` | אזורי "שקועים": תחתית TileBank, שדה הקלדה |
| `surface` | `#FFFFFF` | Card, Tile, Modal |
| `surfaceRaised` | `#FFFFFF` | Sheet (מובחן ע"י צל, לא צבע) |
| `border` | `#E6DAC5` | קווי הפרדה דקורטיביים (לא נושאי-מידע) |
| `outline` | `#968469` | **קצה** רכיב אינטראקטיבי / קצה-עומק של Tile (3.46:1 על `bg`, 3.62:1 על `surface`) |
| `text` | `#2B2118` | טקסט ראשי |
| `textSecondary` | `#6B5B4B` | תוויות, תרגום משני |
| `textTertiary` | `#7D6B59` | תעתיק משני, placeholders (4.87:1) |
| `textInverse` | `#FFFFFF` | טקסט על `primary`/`success`/`error`/`ember` |
| `primary` | `#0B7A8A` | CTA ראשי, קישורים, מצב נבחר |
| `primaryDepth` | `#075866` | קצה 3D של `primary` |
| `primarySoft` | `#D9F0F2` | רקע נבחר/hover, תג |
| `onPrimarySoft` | `#075866` | טקסט על `primarySoft` |
| `secondary` | `#C2410C` | CTA משני חם ("ember-terracotta"), הדגשות |
| `secondaryDepth` | `#8F2E07` | קצה 3D |
| `success` | `#4E7F1A` | נכון, הושלם |
| `successDepth` | `#3A6212` | קצה 3D |
| `successSoft` | `#E4F2D0` | רקע FeedbackSheet נכון |
| `onSuccessSoft` | `#2F5A0E` | טקסט/אייקון על `successSoft` |
| `error` | `#C62F3B` | שגוי |
| `errorDepth` | `#9B2230` | קצה 3D |
| `errorSoft` | `#FCE0E2` | רקע FeedbackSheet שגוי |
| `onErrorSoft` | `#8E1A25` | טקסט/אייקון על `errorSoft` |
| `warning` | `#F2A900` | "כמעט!", אזהרות (תמיד עם טקסט `onWarning`) |
| `warningSoft` | `#FFF0C7` | רקע FeedbackSheet "כמעט" |
| `onWarningSoft` | `#6B4000` | טקסט על `warningSoft` |
| `onWarning` | `#2B2118` | טקסט על `warning` (7.84:1) |
| `xp` | `#FFC21A` | XPBadge, כוכב (טקסט עליו: `onXp`) |
| `onXp` | `#2B2118` | 9.74:1 |
| `streak` | `#E8590C` | להבה (אייקון גדול בלבד) |
| `streakText` | `#B84A00` | מספר הרצף כטקסט על `bg` (4.99:1) |
| `lapis` | `#2F52C4` | צבע סקשן, קישורים (6.72:1 עם לבן) |
| `disabledFace` | `#EDE3D2` | פני כפתור disabled |
| `disabledText` | `#9A8A76` | טקסט disabled (פטור מ-AA, אך ≥ 3:1 על `disabledFace` נשמר ע"י אייקון-מנעול) |
| `scrim` | `rgba(33,24,16,0.55)` | רקע Modal |
| `focusRing` | `#0B7A8A` | טבעת פוקוס 3dp, offset 2dp (הטוקן קיים; בפועל משמש רק מסגרת הדובר הפעיל באווטאר הדיאלוג. אין טבעת פוקוס לרכיבים לחיצים) |

`surfaceRaised` מוגדר אך אינו בשימוש בקוד. `lapis` משמש רק צבע דובר בסיפורים (`story`); `outline` — קצה-עומק של כפתור `secondary` ושל Tile.

### 2.3 טוקנים סמנטיים — מצב כהה (`dark`)
כהה הוא **חום-לילה חם**, לא שחור-כחול. שולי עומק (`*Depth`) כהים יותר בכ-35% מהפנים.

| טוקן | Hex |
|---|---|
| `bg` | `#14110E` |
| `bgSunken` | `#0E0C0A` |
| `surface` | `#211C17` |
| `surfaceRaised` | `#2B251F` |
| `border` | `#3A322A` |
| `outline` | `#7F7060` (3.53:1 על `surface`, 3.93:1 על `bg`) |
| `text` | `#F6EEDF` |
| `textSecondary` | `#BDAE9B` |
| `textTertiary` | `#9C8D7A` |
| `textInverse` | `#14110E` (טקסט על פני כפתור בהיר) |
| `primary` | `#4FC3D1` |
| `primaryDepth` | `#2D8996` |
| `primarySoft` | `#0E3A40` |
| `onPrimarySoft` | `#BFEFF5` |
| `secondary` | `#FF8A3D` |
| `secondaryDepth` | `#C25A14` |
| `success` | `#8CC63F` |
| `successDepth` | `#5E8F22` |
| `successSoft` | `#24361A` |
| `onSuccessSoft` | `#CDEBA3` |
| `error` | `#FF7A85` |
| `errorDepth` | `#C24A55` |
| `errorSoft` | `#411A1F` |
| `onErrorSoft` | `#FFC2C7` |
| `warning` | `#FFC94D` |
| `warningSoft` | `#3D2E0A` |
| `onWarningSoft` | `#FFE3A0` |
| `onWarning` | `#14110E` |
| `xp` | `#FFD54A` |
| `onXp` | `#14110E` |
| `streak` | `#FF8A3D` |
| `streakText` | `#FF8A3D` |
| `lapis` | `#8FA8FF` |
| `disabledFace` | `#2B251F` |
| `disabledText` | `#7F7060` |
| `scrim` | `rgba(0,0,0,0.65)` |
| `focusRing` | `#4FC3D1` |

**בכהה:** טקסט על פני `primary`/`success`/`error`/`secondary` הוא `textInverse` (כהה), לא לבן.

### 2.4 הערות ניגודיות (WCAG 2.2 AA) — מדוד, לא משוער
(היחסים חושבו מחדש מערכי `tokens.ts` ב-2026-10-15; אין בדיקה אוטומטית בקוד, ראו §15.)
| זוג | יחס | דרישה | עובר |
|---|---|---|---|
| `text` / `bg` (light) | 15.04 | 4.5 | ✓ |
| `textSecondary` / `bg` | 6.22 | 4.5 | ✓ |
| `textTertiary` / `bg` | 4.87 | 4.5 | ✓ |
| `textInverse` על `primary` | 5.04 | 4.5 | ✓ |
| `textInverse` על `success` | 4.59–4.8 | 4.5 | ✓ (גבולי: אסור להבהיר את `success`) |
| `textInverse` על `error` | 5.43 | 4.5 | ✓ |
| `textInverse` על `secondary` | 5.18 | 4.5 | ✓ |
| `onXp` על `xp` | 9.74 | 4.5 | ✓ |
| `onSuccessSoft` / `successSoft` | 6.92 | 4.5 | ✓ |
| `onErrorSoft` / `errorSoft` | 7.27 | 4.5 | ✓ |
| `onWarningSoft` / `warningSoft` | 7.86 | 4.5 | ✓ |
| `onPrimarySoft` / `primarySoft` | 6.81 | 4.5 | ✓ |
| `outline` / `bg` (UI component, 1.4.11) | 3.46 | 3.0 | ✓ |
| dark: `text` / `bg` | 16.32 | 4.5 | ✓ |
| dark: `textSecondary` / `surface` | 7.8 | 4.5 | ✓ |
| dark: `primary` / `bg` | 9.01 | 4.5 | ✓ |
| dark: `textInverse` על `primary` | 9.01 | 4.5 | ✓ |
| dark: `error` / `bg` | 7.5 | 4.5 | ✓ |

**אסור:** `xp`, `warning`, `streak` (בהיר) כטקסט על `bg` — ניגודיות 1.5–3.4. הם צבעי **מילוי** בלבד; מספרים לידם משתמשים ב-`text`/`streakText`.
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

**בפועל (`FeedbackSheet`, `ChoiceList`, `MatchPairs`):** נכון = ✓ (`check`) ב-`success`; שגוי = ✕ (`close`) ב-`error`; כמעט = אייקון `info` (לא ≈) ב-`warning` — ללא מסגרת תפר-רץ ובלי מסגרת כפולה לשגוי. ל-Sheet פס עליון 3dp בצבע המצב וכותרת טקסט בכל מצב. בבחירה (`ChoiceList`) נבחר = מסגרת `primary` + רקע `primarySoft`; אחרי בדיקה נכון = `success`/`successSoft`, שגוי = `error`/`errorSoft` (בלי אייקון על הכרטיס עצמו; האייקון והטקסט ב-Sheet). ב-`MatchPairs` לכל כרטיס סימון אייקון (✓/מטרה/✕).

---

## 3. טיפוגרפיה

### 3.1 משפחות גופן (פסקה אחת = החלטה)
| תפקיד | גופן | משקלים | הערה |
|---|---|---|---|
| **UI עברי** `fontUi` | **Rubik** (Google Fonts, OFL; חבילת `@expo-google-fonts/rubik`) | 400, 500, 700, 800 (נטענים ובשימוש) | פינות מעוגלות = התאמה לשפת הלחצנים; כולל ניקוד עברי תקין (לתעתיק) |
| **ערבית לימודית** `fontAr` | **Noto Naskh Arabic** (`@expo-google-fonts/noto-naskh-arabic`) | 500 (גוף; כל סולם `ar*`), 700 (נטען אך לא בשימוש כיום) | עיצוב ניקוד/שדה הטוב ביותר, צורות אותיות ברורות לקורא מתחיל |
| **ערבית תצוגתית** `fontArDisplay` | Readex Pro | 600 | **לא מומש**: `arHero` משתמש ב-Noto Naskh 500 כמו שאר הסולם. אם יוחלט על גופן תצוגה: רק כותרות-גיבור (≥ 40dp), **אסור** בתרגילים |
| **Fallback ערבית** | IBM Plex Sans Arabic | 500 | **לא נטען**; נשאר אפשרות אם Spike S4 ([02 §9](02-architecture.md)) יפסול את Noto Naskh במכשירים מסוימים |
| **מספרים** `fontNum` | Rubik עם `fontVariant: ['tabular-nums']` | כמו הטקסט שסביבו | אין טוקן `fontNum`; מונים (מונה שיעור, יעד יומי, XP, תג רמה) מוסיפים `tabular-nums` בסגנון מקומי |

> Noto Naskh Arabic הוא גופן הערבית היחיד בפועל; הגופן מגיע ל-`ArabicText`/`AppText` דרך `fontFamily` של טוקני `type.ar*` ב-`tokens.ts` (החלפה במקום אחד). אסור לקשיח שם גופן בקומפוננטה.
`useAppFonts()` (`ui/fonts.ts`) טוען את הגופנים עם `expo-font` (קבצי TTF מלאים של חבילות `@expo-google-fonts`, מצורפים בבינארי — לא CDN; אין תת-קבוצות). ה-splash נשאר עד שהגופנים נטענו (או נכשלו) והאפליקציה מוכנה (`app/_layout.tsx`).

### 3.2 סולם טיפוגרפי
כל הערכים בdp, `lineHeight` מוחלט (הסולם ב-`tokens.ts` תואם את הטבלאות כאן, כולל משקלי Rubik: 800/800/700/700/400/700/800/500/500). טקסט עברי וערבי מוצג עם `allowFontScaling` (ברירת המחדל של RN, בלי `maxFontSizeMultiplier`; ראו §14 סעיף 5).

**עברית (UI):**
| טוקן | size | lineHeight | משקל | שימוש |
|---|---|---|---|---|
| `heDisplay` | 32 | 40 | 800 | כותרת מסך חגיגה/Onboarding |
| `heH1` | 26 | 34 | 800 | כותרת מסך |
| `heH2` | 21 | 28 | 700 | כותרת אזור, כותרת Sheet |
| `heH3` | 18 | 26 | 700 | כותרת כרטיס, הנחיית תרגיל |
| `heBody` | 16 | 26 | 400 | גוף |
| `heBodyStrong` | 16 | 26 | 700 | |
| `heButton` | 17 | 22 | 800 | Button (ללא letterSpacing; עברית) |
| `heSmall` | 14 | 22 | 500 | משני |
| `heCaption` | 12 | 18 | 500 | תוויות מזעריות (≥ 12dp בלבד) |

הנחיית תרגיל ("תרגמו את המשפט") = `heH3`. אין טקסט עברי מתחת ל-12dp.

**ערבית (תוכן לימודי)** — כל הגדלים ×1.25 מהמקבילה העברית ומעוגלים; line-height גבוה כדי להכיל ניקוד (פתחה מעל, כסרה מתחת, שדה+תנועה):
| טוקן | size | lineHeight | יחס | שימוש |
|---|---|---|---|---|
| `arS` | 20 | 38 | 1.9 | תוויות בתוך Tile קטן, אפשרויות ברשימה |
| `arM` | 25 | 48 | 1.92 | **ברירת מחדל**: משפט בהנחיית תרגיל, Tile |
| `arL` | 32 | 60 | 1.88 | מילה ב-intro_card, כותרת מילה |
| `arXL` | 44 | 80 | 1.82 | גיבור: מילה/ביטוי מרכזי ב-intro_card, speak target |
| `arHero` | 56 | 96 | 1.7 | ברכת פתיחה בלבד (בפועל Noto Naskh 500, ראו §3.1; הגודל מוגדר בטוקן ומשמש כ-`size="Hero"` ב-`ArabicText`) |

כללי ערבית:
1. **line-height מינימלי 1.8× בטקסט מנוקד** (T3). בטקסט ללא ניקוד (T0) מותר 1.6× — אבל ברירת המחדל במערכת היא 1.8 כדי למנוע קפיצת פריסה כשהתעתיק/הניקוד נדלקים או נכבים בהגדרות.
2. `includeFontPadding: false` (Android) ו-`paddingTop`/`paddingBottom` מפורש = `(lineHeight - size) / 2` לחיתוך נקי של ניקוד (כך ב-`ArabicText`; טקסט ערבי שנבנה ישירות, למשל ב-Tile, אינו משתמש בריפוד הזה). **אסור `overflow: hidden`** על מיכל עם טקסט ערבי.
3. אסור letterSpacing ≠ 0 על ערבית (שובר חיבור אותיות). אסור `textTransform`.
4. אסור לחתוך (`numberOfLines`) טקסט ערבי לימודי. עוטפים בשורות; Tile לא נחתך אלא גדל.
5. `textAlign: 'center'` ב-Tile; בכל שאר המקומות `start` (= ימין ב-RTL). בפועל: `writingDirection: 'rtl'` מוגדר בכל טקסט ערבי ועברי, ויישור הטקסט נקבע במקום (`'auto'` / `'right'` / `'center'`), לא דרך `start`.
6. משקל 500 ברירת מחדל; 700 להדגשת מילה חדשה (ורק היא).
7. הגדרת משתמש "גודל טקסט בערבית" (`prefs.arabicScale`, פרופיל): 3 צעדים — `×1.0` "רגיל" (ברירת מחדל), `×1.15` "גדול", `×1.3` "גדול מאוד" — מוכפלים בגודל ובגובה השורה של סולם `ar*`, בנוסף ל-dynamic type של המערכת (§14). אין צעד `×0.9`.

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
          كيفك؟            ← arXL / 44·80 / fontAr 500 / text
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
`xs=8 · sm=12 · md=16 · lg=20 · xl=28 · pill=999 · arch=top-full` (קשת: `borderTopStartRadius/EndRadius = width/2`)
- Button: `md` (16, בשני הגדלים; בקוד אין חריג 18). Card: `lg` (20). `FeedbackSheet`: 28 (`xl`) למעלה בלבד. ProgressBar: `pill`. בפועל: Tile ב-`TileBuilder` 14 (לא `sm`=12) ו-`ChoiceList`/Choice 16/20; דיאלוג היציאה 24 ושכבת Modal בחברים 20 (במקום `xl`). ערכי הרדיוס של `arch` לא בשימוש.

### 4.3 `elevation` — שתי שפות
1. **עומק 3D** (לכל דבר שנלחץ): `depth` = `face` + קצה מוצק, ללא צל. `depth.button=4`, `depth.tile=3`, `depth.card=2` (מוגדרים בטוקנים; בפועל רק `depth.button` בשימוש, ב-`Button`; ה-Tile משתמש ב-`borderBottomWidth: 4` בצבע `outline`, וה-Card אינו משתמש ב-`depth.card`).
2. **צל רך** (לדברים צפים): 
| טוקן | iOS shadow | Android elevation | שימוש |
|---|---|---|---|
| `shadowSm` | `0 1 3 rgba(43,33,24,.10)` | 2 | (מוגדר; אינו בשימוש — ה-Toast בלי צל) |
| `shadowMd` | `0 4 12 rgba(43,33,24,.14)` | 6 | `Card` מסוג `raised` |
| `shadowLg` | `0 -6 24 rgba(43,33,24,.18)` (למעלה) | 12 | `FeedbackSheet`, `ExplanationSheet` |
המפרט אמר שבכהה הצללים כבויים ובמקומם `border` + `surfaceRaised`; **בפועל** הצללים אינם תלויי-מצב (אותו צל בבהיר ובכהה) ו-`surfaceRaised` אינו בשימוש.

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
`onPress` נורה ב-**release** (לא pressIn) כדי לאפשר ביטול גלישה. לחיצה מהירה כפולה: debounce 250ms. מימוש: `apps/mobile/src/ui/Button.tsx`; ה-`Button` לא מקבל reduce-motion (האנימציה נשמרת, כמו בשורה "3D press" ב-§6.6). אין ל-`Button` `leadingIcon`/`trailingIcon` ואין טבעת פוקוס; יש `title`, `variant`, `size` (`lg` 56 / `sm` 48), `fullWidth`, `loading` (שלוש נקודות), `disabled`.

**גרסאות צבע (face / depth):**
| וריאנט | face | depth | טקסט |
|---|---|---|---|
| `primary` | `primary` | `primaryDepth` | `textInverse` |
| `secondary` | `surface` | `outline` (בפועל בלי מסגרת 2dp נוספת) | `primary` |
| `success` | `success` | `successDepth` | `textInverse` |
| `danger` | `error` | `errorDepth` | `textInverse` |
| `ember` (חגיגה) | `secondary` | `secondaryDepth` | `textInverse` |
| `ghost` | שקוף | — | `primary` (ללא 3D) |
| `disabled` | `disabledFace` | — | `disabledText` |

**Tile (WordTile)**: face `surface`, border 2dp `border`, depth 3dp `outline`. בחירה: face `primarySoft`, border 2dp `primary`, depth `primary`. נכון: `successSoft`/`success`. שגוי: `errorSoft`/`error`. (+ אייקון כמצוין ב-§2.5)
**בפועל** (`features/lesson/components/TileBuilder.tsx`): ה-Tile הוא `Pressable` מקומי ולא רכיב 3D מונפש: face `surface`, border 2dp `border`, קצה תחתון 4dp בצבע `outline` (במקום depth 3dp), רדיוס 14, `minHeight`/`minWidth` 56; אין מצבי נבחר/נכון/שגוי לכל Tile (Tile נבחר עובר לשורת התשובה ומשאיר חריץ מקווקו ב-bank); אחרי בדיקה רק צבע שורת התשובה משתנה (`successSoft`/`warningSoft`/`errorSoft`).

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
| FeedbackSheet (כל שלושת המצבים) | `SlideInDown.duration(240)` (Reanimated layout animation), בלי קפיצת `sheet` ובלי אווטאר/"+1 XP" | 240 |
| מילוי ProgressBar | `withTiming` ל-ratio החדש (`motion.duration.base`), בלי shimmer ובלי הבזק זהב בהשלמה | 240 |
| טבעת יעד יומי (`GoalRing`, 56dp) | קשת `xp` מתמלאת מהערך הקודם (`withTiming`); סטטית ב-reduce-motion | 400 |
| רצף תשובות נכונות (milestone) | `StreakBurst`: תג "🔥 N" קופץ מ-0.6 ל-1 (`withSpring`) + 6 כוכבי `Star8` מתפזרים ונמוגים; בנוסף `streakHaptic` | 600 |
| סיום שיעור | `Celebration`: 12 כוכבי `Star8` יוצאים ממונה ה-XP; מונה XP סופר מ-0 (`useCountUp`); אזור הכפתורים התחתון מתבהר (0.4→1) ב-250ms, שנייה אחרי הכניסה (RN `Animated`) | 700 |
| `LevelCard`, כרטיס הפתגם בפרופיל (`ProverbCard`) | `FadeIn` / ניצוץ (scale 0.3→1 + opacity) | 200 / 600 |

**מפרט שלא מומש** (אין קוד): Tile שעף לשורת התשובה ובחזרה (`settle`; בפועל קפיצה מיידית), shake של שורת התשובה בשגוי, החלפת `CharacterAvatar`, מעבר תרגיל בהחלקה, shimmer ב-ProgressBar, `StreakFlame` מונפש (להבה ב-`Icon` סטטי), Toast נכנס מלמעלה (בפועל `ToastHost` של החברים מופיע ונעלם אחרי 4000ms בלי אנימציה, ולא 3000ms).

### 6.6 Reduce Motion (`AccessibilityInfo.isReduceMotionEnabled`)
ה-hook `useReduceMotion()` (`ui/useReduceMotion.ts`) מחזיר `null` עד שהערך ידוע, אחר כך `true`/`false` (כשל = `false`), כדי שתנועה דקורטיבית לא תתחיל ותיעצר. **אין הגדרה פנימית "הפחת אנימציות"**: רק העדפת המערכת. בפועל: `GoalRing` (ללא אנימציה), `useCountUp` (המספר הסופי מיד), `Celebration` (לא מצייר), `LevelCard` (בלי `FadeIn`) ו-`StreakBurst` (תג סטטי; בודק את `AccessibilityInfo` בעצמו) מכבדים אותה. ה-`Button` וה-`FeedbackSheet` אינם משתנים (3D press נשמר במפורש; `SlideInDown` של ה-Sheet נשאר).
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
| `lightHaptic` | `selectionAsync()` (לא `impactAsync(Light)` כבמפרט) | פתיחת פירוש מילה, מתג שיטת הקלדה, בחירה בגיליון עידוד, רמז בפרופיל |
| `correctHaptic` | `notificationAsync(Success)` | תשובה נכונה, התאמת זוג נכונה, סיום שיעור (חגיגה), גיליון הפתגם, שמירת הגדרות חברים |
| `almostHaptic` | `notificationAsync(Warning)` | "כמעט!" |
| `wrongHaptic` | `notificationAsync(Error)` | תשובה שגויה, זוג שגוי |
| `streakHaptic` | `notificationAsync(Success)` ואחריו `impactAsync(Medium)` אחרי 120ms | רצף תשובות נכונות (milestone) |
| דיווח (`ReportHost`), חברים (`feedback.ts`) | `impactAsync(Light)` / `notificationAsync(Success)` | פתיחת גיליון דיווח בצביטה; הצלחת פעולה |
**מפרט שלא מומש:** `haptic.medium` להנחת Tile ולתחילת הקלטה; הגדרה "אפקטים והפטיקה" (אין מתג כזה ב-`prefs`; השתקת השמע `audioOn` אינה משפיעה על הפטיקה); הגבלה של פטיקה אחת ל-100ms (בחירת Tile אינה מפעילה פטיקה). בקצה: במכשיר/דפדפן ללא תמיכה הקריאה נכשלת בשקט (no-op).

---

## 8. מפת צליל (Sound design)

> **לא מומש.** אין צלילי אפקט באפליקציה: אין תיקיית `assets/sfx`, אין `AudioPool` ואין מזהי `sfx.*` בקוד. שמע האפליקציה הוא רק קול לימודי (קליפים מוקלטים/מסונתזים שבחבילה או שהורדו בחבילות תוכן; קליפ חסר נשאר שקט — אין גיבוי ב-TTS של המכשיר, כי הוא קורא ערבית כ-MSA) דרך נגן `expo-audio` משותף אחד (`features/audio`), והקלטת המשתמש לבדיקת דיבור. המתג `audioOn` בפרופיל משתיק את הקול הלימודי. הטבלה להלן היא מפרט לעתיד שמסכים אחרים ([lesson-complete.md](screens/lesson-complete.md)) עדיין מפנים אליו.

קבצים (מתוכנן): תיקיית `sfx` תחת `apps/mobile/assets/`, קובצי m4a (AAC, mono, 44.1kHz, ≤ 60KB, טעינה מראש ע"י `expo-audio` ב-`AudioPool` של 6 ערוצים). הקול הכללי: **עוד (oud) מנוקד, מרימבה רכה ופעמוני זכוכית** — מוזיקלי במפתח אחד (Re מז'ור-פנטטוני) כדי שכל הצלילים יישמעו הרמוניים. **לא** צלילי דואולינגו.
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
**בפועל:** אין מודול `bidi` ואין עטיפת FSI/PDI לערבית. כשערבית משובצת בתוך משפט עברי ("הביטוי **كيفك** פירושו…") כותבים בטקסט `{ar:كيفك}`; `AppText` מפרק את המחרוזת (`splitRich` מ-`@app/core`) ומרנדר את הריצה הערבית כ-`<Text>` מקונן בגופן `arS` בגודל הטקסט + 3dp (ריצת bidi נפרדת, כך שהאותיות לא מתהפכות), ו-`{b:…}` כמודגש (800). מספרים/טקסט LTR נעטפים ב-`ltr()` או ב-LRM (§9.1 סעיף 4). `accessibilityLabel` בנויים מטקסט נקי (אין תוויות עם תווי בקרה, ראו §14).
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
יש **מתג אחד גלובלי: תעתיק עברי** (`prefs.translit`: `true` "מופעל" / `false` "כבוי" / `null` "לפי השלב"; פרופיל → הגדרות). ADR 0002 גרע את הדעיכה הפר-פריט, אך [ADR 0008 §4](adr/0008-retention-and-challenge.md) החזיר אותה **רק במצב `null`** (ראו להלן). אין "מדרגות" נוספות בהתנהגות הממשק.
- `null` (המשתמש לא בחר) = ברירת המחדל של **הסקשן הנוכחי**: מופעל בסקשנים 0–2, כבוי מ-3 ואילך. ברגע שהמשתמש בוחר ב-Settings — הערך חל על כל המסלול.
- במצב מופעל/כבוי מפורש הטקסט לא משתנה מעצמו. במצב `null` ("לפי השלב") התעתיק של טקסט שהוא בדיוק פריט לקסיקון אחד מוסתר כשה-stability של הכרטיס ב-FSRS ≥ 21 ימים (`TRANSLIT_FADE_STABILITY_DAYS`; פריט בלי כרטיס לא דועך), ומוחלף בקישור "הצג תעתיק" (`heCaption`, `primary`) שמציג אותו לטקסט הזה בלבד עד שהתרגיל נסגר (`useTranslitFade`, `ArabicBlock`).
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
| **Card** | `ui/Card.tsx` | `flat` (מסגרת 2dp `border`), `raised` (`shadowMd`, לא `depth.card`), `soft` (`bgSunken`), `pressable` (עם `selected` → `primarySoft` + מסגרת `primary`; ב-`onPress` עטוף ב-`Pressable`); `tip` מתקבל אך ללא סגנון ייחודי (אין גרדיאנט ו-StitchBorder). רדיוס `lg`, ריפוד `s5` |
| **Toast** | `features/friends/toast.tsx` | `info`/`success`/`error` (אין `warning`), רקע `*Soft`, אייקון + טקסט `heBodyStrong`, בתחתית המסך (`ToastHost`, `bottom` 16), 4000ms, בלי אנימציה ובלי swipe; קיים רק במסכי החברים; live region `polite` + `announceForAccessibility` |
| **Modal** | `features/friends/parts.tsx` (`Overlay`), `ExitDialog`, `SignOutModal`, `WhatsNew`, `ExplanationSheet`, `ReportSheet` | `Modal` של RN עם `scrim`; `Overlay` תומך `bottom`/`center`, כפתור Back וסגירה בלחיצה על ה-scrim (אלא אם `dismissable=false`); אין focus-trap מפורש. דיאלוג היציאה אינו נסגר בלחיצה על scrim |
| **ProgressBar** | `ui/ProgressBar.tsx` | `lesson` (16dp) ו-`thin` (6dp), `pill`, מילוי **`primary`** (לא `success`) על track `border`, `withTiming` 240ms; ללא מרקם תפר-צלב, shimmer והבזק בהשלמה. אין variant `goal` — יעד יומי הוא `GoalRing` נפרד. `accessibilityRole="progressbar"` מוגדר ב-`LessonHeader` |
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
| **AudioButton** | `features/lesson/components/AudioButton.tsx` | עיגול בגדלים `xl` 96 / `lg` 64 / `md` 48 / `sm` 40; פנים `primarySoft` + מסגרת 2dp `primary` (`primary` מלא בזמן השמעה); אייקונים Lucide — רמקול, חילזון להשמעה איטית (`slow`), רמקול מושתק (`muted`, אטימות 0.45 ובלי פעולה). אין מצבי `loading`/`error`, גלי-קול מונפשים או וריאנט `recording` (ההקלטה העצמית מנוגנת בכפתור `Button` "השמע הקלטה שלי") |
| **MicButton** | `Pressable` בתוך `SpeakFlow` | ראו §11.2.1; לא רכיב נפרד |
| **SpeechResult** | בתוך `SttPanel` (`SpeakFlow`) | "שמענו:" + התמלול + רשימת מילות המשפט, כל אחת עם ✓ (`success`) או ✕ (`error`, קו תחתון). לא `successSoft`/`errorSoft` |
| **InputModeToggle** | בתוך `TypingField` (`TypeAnswer.tsx`) | לחצן יחיד בגובה 48dp בשני חצאים "ערבית / תעתיק"; החצי הנבחר ברקע `primary` + טקסט `textInverse` (לא `primarySoft` + ✓). `accessibilityRole="button"` (לא `tablist`/`tab`). נזכר ב-`prefs.typingInputMode`; מופיע רק כשאפשר לבדוק גם בתעתיק (`translitAnswerable`) |
| **AnswerDiff** | `AlmostDiff` בתוך `FeedbackSheet` | שני כרטיסים מתויגים ("מה שכתבת" / "התשובה הנכונה"), האותיות השונות במשקל 800, בצבע `onErrorSoft`/`onSuccessSoft` על רקע `errorSoft`/`successSoft` עם קו תחתון מקווקו, ושורת רמז "החסר: … · המיותר: …". לא `warning` |
| **WordTile / TileBank / AnswerRow** | `TileBuilder.tsx` | ראו §5 ("בפועל") ו-§9.3. שורת תשובה במסגרת מקווקמת 2dp (`minHeight` 76), bank על `bgSunken`; Tile מכיל תעתיק קטן (12dp) מתחת לערבית כשהתעתיק מופעל; הצבה והסרה בהקשה, ללא אנימציה וללא גרירה |
| **OptionCard** | `ChoiceList.tsx` (`radiogroup`) | כרטיס `minHeight` 52, מסגרת 2dp, רדיוס 16; כפתור שמע `md` לצד האפשרות כשיש; `accessibilityRole="radio"`. אין מקשי 1–4 ואין וריאנט `image` |
| **FeedbackSheet** | `FeedbackSheet.tsx` | §11.2.2 |
| **StreakFlame** | לא קיים | להבה = אייקון Lucide `flame` (מסך הסיום, כרטיס הפרופיל) ו-`StreakBurst` (תג "🔥 N" עם כוכבים, §6.5) על רצף תשובות נכונות; אין רכיב מצבים `active-today`/`at-risk`/`lost` |
| **XPBadge** | לא קיים | XP מוצג כטקסט (`stat` במסך הסיום, `Stat` בפרופיל) ו-chip "חדש!" בצבע `xp` ב-`IntroCard`; אין `chip`/`counter`/`big` |
| **LessonRow** | `PathRow` ב-`LearnScreen.tsx` | §11.2.3 |
| **UnitHeader** | כרטיס יחידה ב-`LearnScreen.tsx` | כרטיס יחידה עם שורות "מה תדעו" (`canDoHe`, עד 3) והערות תרבות מתקפלות; אין StitchBorder |
| **CharacterAvatar** | לא קיים; `Avatar` ב-`dialogue/parts.tsx` | עיגול צבעוני עם אות ראשונה של שם הדמות (צבע דובר מ-`speakerTint`; `talking` = מסגרת `focusRing`). אין איורים (§11.2.4) |
| **SpeechBubble** | בועה בתוך `Dialogue.tsx` / `story/StoryParts.tsx` | `Card`-דמוי עם `radius.md`, מסגרת 2dp (פס עבה 4dp בצד הדובר בצבע הדובר), רקע `primarySoft` לבועת הלומד ולדובר הפעיל, מסגרת מקווקמת לתור שממתין ללומד; אין זנב |
| **GoalRing** | `features/learn/GoalRing.tsx` | טבעת 56dp (עובי 6) עם קשת `xp` על `bgSunken`; בפנים "done/goal" או ✓; בלי וריאנט `bar` |
| **TabBar** | `app/(tabs)/_layout.tsx` (expo-router `Tabs`) | **ארבעה** טאבים: למידה, תרגול, חברים (רק כשחשבונות זמינים בבנייה), פרופיל; אייקוני Lucide (פעיל = קו עבה 2.75, לא מלא), צבע פעיל `primary`, לא-פעיל `textTertiary`, גובה 64 + safe-area, מסגרת עליונה 2dp; אין כתם `primarySoft` ו-badge-dot |
| **Stat** | `Stat` ב-`ProfileScreen.tsx` | מספר + תווית + אייקון (מקומי לפרופיל) |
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
תחתון, מעל תוכן התרגיל, רדיוס עליון 28 (`xl`), פס עליון 3dp בצבע המצב, צל `shadowLg`, ריפוד `gutter` 20 בצדדים ו-16 מלמעלה/למטה (`shadowLg` מוגדר גם בכהה); אין גובה מינימלי של 148dp. נכנס ב-`SlideInDown.duration(240)` ונשאר עד "המשך". גוף התוכן גולל כשהמסך נמוך (`feedbackBodyMaxHeight`).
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
| `almost` (תרגילי הקלדה) | `warningSoft` | `info` בעיגול `warning` (טקסט/אייקון `onWarning`) | **`ember`** (פני `secondary`) "המשך"; לא פני `warning` | "כמעט! שימו לב לכתיב" (קבוע) + `AlmostDiff` (§11.2) |
| `wrong` | `errorSoft` | ✕ בעיגול `error` | `danger` "המשך" | מסתובבת: "לא בדיוק", "כמעט שם", "עוד נתקן את זה" (ללא אשמה; **אסור** "טעות!") + כרטיס "התשובה הנכונה" |
וריאנטים של סוגי תרגיל: `match_pairs` — "כל הזוגות נכונים!" / "סיימנו!" (בלי תשובה נכונה; אחרי טעויות נצבע כ-`almost`); `dialogue` — "N מתוך M שורות נכונות" ולכל שורה שגויה כרטיס "שורה i, התשובה הנכונה". כשהתרגיל נכנס לתור חוזר מתווספת שורה "עוד ננסה את זה שוב בהמשך".
הצגת תשובה נכונה: `ArabicBlock` `arM` לפי מתג התעתיק + כפתור שמע `sm`; מחרוזת ערבית בלבד מוצגת ב-`arM`+6. ב-`almost`: "מה שכתבת" ו"התשובה הנכונה" זה מעל זה, הפרש מודגש (משקל 800, צבע ורקע רך וקו תחתון מקווקו — **ולא** רק צבע), זהה בשיטת קלט ערבית ובשיטת תעתיק.
נגישות: `accessibilityLiveRegion="assertive"` ו-`announceForAccessibility(title)`. הפוקוס לא מועבר לכותרת, וכפתור "המשך" אינו מסומן כ-default action למקלדת חומרה (המפרט המקורי; לא מומש).

#### 11.2.3 שורות המסלול (Learn) — מצבים
המסלול ליניארי: **רק הצעד הבא פתוח**, השאר נעולים, והושלמו ניתנים לתרגול חוזר. כל צעד (שיעור או נקודת ביקורת) הוא `PathRow` ב-`LearnScreen.tsx` ולא `Card` בגובה 64:
| מצב | מראה | אייקון | התנהגות |
|---|---|---|---|
| `locked` | שורה שקופה ב-60% אטימות, כותרת `text`, משנה "נעול" | מנעול (`textTertiary`) | **לא לחיץ** (`disabled`) — אין Toast ואין פטיקה |
| `current` | גוף מלא ב-`primary` (גובה 76, `radius.lg`), טקסט `textInverse`, משנה "השיעור הבא" / "אתגר דיבור" / "קודם רענון סוף הסקשן", ו-pill לבן "התחילו" / "לרענון" | `play` | בדיוק אחד במסלול; auto-scroll אליו |
| `done` | שורה שקופה, משנה "הושלם · דיוק N%" | `checkCircle` בצבע `success` | לחיצה = תרגול חוזר |
| נקודת ביקורת | כמו לעיל | `flag` | אתגר דיבור בסוף יחידה; נפתחת אחרי שיעורי היחידה |
הסטטוס מועבר גם בטקסט (המשנה), לא בצבע בלבד; `accessibilityState={{ disabled }}`. (בנוסף יש `SectionRefreshRow` לרענון סוף סקשן, [ADR 0009](adr/0009-refresh-unseen-items.md); שיעור `story` נקרא לפי סוגו ולא לפי מספר, [ADR 0013](adr/0013-story-lessons.md).) המפרט המקורי (כרטיס עם אייקון 40dp, כוכב-שמונה בשורה הנוכחית, Toast "השלם/י קודם…" לשורה נעולה) לא מומש.

#### 11.2.4 CharacterAvatar — איורים סטטיים (לא מומש)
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

> **לא מומש.** האייקון הנוכחי (`assets/images/icon.png`) הוא סמל תבנית Expo (כחול); צבע ה-splash (`#208AEF`) ורקע האייקון המסתגל באנדרואיד (`#E6F4FE`) הם ברירות המחדל של התבנית, ו-`ios.icon` מצביע על `assets/expo.icon`. אין צילומי חנות. הפרק הוא המפרט לאייקון ולצילומים שייעשו לפני שחרור לחנויות.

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
בדיקות ניגודיות (Vitest) **לא נכתבו**: אין בדיקה אוטומטית שמחשבת את זוגות §2.4 ונכשלת מתחת ליעד. היחסים בטבלה אומתו ב-2026-10-15 בחישוב חד-פעמי מערכי `tokens.ts` (נמצאו שתי סטיות — `outline`/`surface` בבהיר ו-`textInverse`/`primary` בכהה — ותוקנו). בדיקה כזו ב-`apps/mobile` (או בחבילה משותפת) היא הצעה פתוחה, לא החלטה.
