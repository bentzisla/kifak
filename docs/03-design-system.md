# 03 · מערכת עיצוב — "שמש וחוט" (Shams & Khayt)

> מקור הטוקנים בקוד: `apps/mobile/src/ui/tokens.ts` (קובץ אחד; הרכיבים הפרימיטיביים ב-`apps/mobile/src/ui/`, `useTheme()` ב-`theme.tsx`). אין חבילות `packages/ui` או `packages/speech`; כל אזכור שלהן בהמשך המסמך קורא "`apps/mobile/src/ui`" (ראו [02-architecture.md §2](02-architecture.md)). צלילי ה-sfx של §8, ה-`AudioPool`, ה-Storybook ומודול `bidi` של §9.2 הם מפרט שטרם מומש: בקוד ערבית משובצת בטקסט עברי נכתבת `{ar:…}` ומוצגת ב-`AppText`, וטקסט LTR (דוא"ל, כינוי) נעטף ב-`ltr()` של `apps/mobile/src/features/account/format.ts`. המסמך הזה הוא המפרט; הקוד חייב לשקף אותו 1:1 (שמות טוקנים באנגלית, camelCase).
> מסכים שמשתמשים במערכת: [screens/](screens/). תוכן ותעתיק: [04-curriculum.md §4](04-curriculum.md). סוגי תרגיל: [05-content-schema.md §2](05-content-schema.md).
> **היקף v1:** המסמך כפוף ל-[ADR 0002](adr/0002-v1-reliability-first.md) כפי שתוקן ב-[ADR 0003](adr/0003-typing-speech-guided-path.md) (הקלדה בערבית/תעתיק, בדיקת דיבור אופציונלית, מסלול מודרך). רכיבים/מצבים שנגרעו מסומנים "מחוץ להיקף v1 (ADR 0002)" או הוסרו.
> **כל ערך כאן סופי.** שינוי ערך = שינוי ב-`tokens` + עדכון המסמך באותו PR.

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

---

## 2. צבע

### 2.1 פלטה גולמית (primitives — לא להשתמש ישירות בקומפוננטות)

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
| `outline` | `#968469` | **קצה** רכיב אינטראקטיבי / קצה-עומק של Tile (3.46:1 על `bg`, 4.0:1 על `surface`) |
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
| `focusRing` | `#0B7A8A` | טבעת פוקוס 3dp, offset 2dp |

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
| dark: `textInverse` על `primary` | 8.1 | 4.5 | ✓ |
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
בדיקה: כל מסך משוב חייב לעבור סימולציית Deuteranopia/Protanopia/Tritanopia (Xcode Accessibility Inspector / Android Studio) — במשוב נשארים ✓/≈/✕ ברורים.

---

## 3. טיפוגרפיה

### 3.1 משפחות גופן (פסקה אחת = החלטה)
| תפקיד | גופן | משקלים | הערה |
|---|---|---|---|
| **UI עברי** `fontUi` | **Rubik** (Google Fonts, OFL) | 400, 500, 700, 800 | פינות מעוגלות = התאמה לשפת הלחצנים; כולל ניקוד עברי תקין (לתעתיק) |
| **ערבית לימודית** `fontAr` | **Noto Naskh Arabic** | 500 (גוף), 700 (הדגשה) | ברירת-מחדל. עיצוב ניקוד/שדה הטוב ביותר, צורות אותיות ברורות לקורא מתחיל |
| **ערבית תצוגתית** `fontArDisplay` | **Readex Pro** (ערבית) | 600 | רק לכותרות-גיבור וברכות גדולות (≥ 40dp) בלי ניקוד מלא; **אסור** בתרגילים |
| **Fallback ערבית** | IBM Plex Sans Arabic | 500 | אם Spike S4 ([02 §9](02-architecture.md)) פוסל את Noto Naskh במכשירים מסוימים |
| **מספרים** `fontNum` | Rubik (tabular-nums: `fontVariant: ['tabular-nums']`) | 700/800 | XP, טיימר, מונים |

> **Spike S4 מכריע בין Noto Naskh ל-IBM Plex Sans Arabic.** עד אז Noto Naskh Arabic הוא החלטת ברירת המחדל ו-`ArabicText` מקבל את הגופן דרך טוקן `fontAr` (החלפה בשורה אחת). אסור לקשיח שם גופן בקומפוננטה.
גופנים נטענים עם `expo-font` (מצורפים בבינארי — לא CDN) לפני splash-hide. Rubik: תת-קבוצה (hebrew+latin). Noto Naskh: תת-קבוצה (arabic + tashkeel + latin-digits).

### 3.2 סולם טיפוגרפי
כל הערכים בdp, `lineHeight` מוחלט. טקסט עברי נמדד עם `allowFontScaling`; ראו §14 לתקרת 200%.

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
| `arHero` | 56 | 96 | 1.7 | `fontArDisplay`, ברכת פתיחה בלבד |

כללי ערבית:
1. **line-height מינימלי 1.8× בטקסט מנוקד** (T3). בטקסט ללא ניקוד (T0) מותר 1.6× — אבל ברירת המחדל במערכת היא 1.8 כדי למנוע קפיצת פריסה כשהתעתיק/הניקוד נדלקים או נכבים בהגדרות.
2. `includeFontPadding: false` (Android) ו-`paddingTop`/`paddingBottom` מפורש = `(lineHeight - size) / 2` לחיתוך נקי של ניקוד. **אסור `overflow: hidden`** על מיכל עם טקסט ערבי.
3. אסור letterSpacing ≠ 0 על ערבית (שובר חיבור אותיות). אסור `textTransform`.
4. אסור לחתוך (`numberOfLines`) טקסט ערבי לימודי. עוטפים בשורות; Tile לא נחתך אלא גדל.
5. `textAlign: 'center'` ב-Tile; בכל שאר המקומות `start` (= ימין ב-RTL).
6. משקל 500 ברירת מחדל; 700 להדגשת מילה חדשה (ורק היא).
7. הגדרת משתמש "גודל גופן ערבי": 4 צעדים — `×0.9`, `×1.0` (ברירת מחדל), `×1.15`, `×1.3` — מחולף מעל סולם ה-dynamic type (§14).

**תעתיק עברי (מוערם מתחת לערבית):**
| טוקן | size | lineHeight | משקל | צבע |
|---|---|---|---|---|
| `trS` | 13 | 22 | 500 | `textTertiary` |
| `trM` | 15 | 24 | 500 | `textSecondary` |
| `trL` | 18 | 28 | 500 | `textSecondary` |
- התעתיק מנוקד חלקית (ניקוד עברי) ⇒ line-height ≥ 1.6×, ללא `overflow: hidden`.
- זוגות גודל (ערבית→תעתיק): `arS→trS`, `arM→trM`, `arL→trL`, `arXL→trL`.
- ריווח אנכי בין שורת הערבית לתעתיק: **2dp** (הערבית כבר נושאת ריווח דרך ה-lineHeight שלה); התעתיק נשאר ב-**אותו כיוון (RTL) ומיושר לאותו קצה** כמו הערבית.
- מבנה "ערימה" (`ArabicText` stacked): `[ערבית / תעתיק עברי]`. בתוך משפט שלם: התעתיק מוצג כשורה אחת מתחת למשפט, **לא** מילה-מתחת-למילה — חוץ מ-intro_card בלבד שם מותר ערימה פר-מילה (מצב `wordAligned`).
- תרגום עברי (פירוש) מתחת לתעתיק: `heSmall`, `textSecondary`, 6dp מרווח, **רק** במצבי intro_card והסבר.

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
- שוליים אופקיים של מסך (`gutter`): **20dp** (24dp ב-tablet). 
- מרווח אנכי בין בלוקים: `s7` (24); בתוך Card: `s5` (16).
- ריווח בין Tiles: **8dp** אופקי / **10dp** אנכי (שורות Tile), כדי שהעומק 3dp לא ייגע בשורה הבאה.

### 4.2 `radius`
`xs=8 · sm=12 · md=16 · lg=20 · xl=28 · pill=999 · arch=top-full` (קשת: `borderTopStartRadius/EndRadius = width/2`)
- Button: `md` (16; גבוה ≥ 56 → 18). Tile: `sm` (12). Card: `lg` (20). Sheet: `xl` למעלה בלבד. Modal: `xl`. ProgressBar: `pill`.

### 4.3 `elevation` — שתי שפות
1. **עומק 3D** (לכל דבר שנלחץ): `depth` = `face` + קצה מוצק, ללא צל. `depth.button=4`, `depth.tile=3`, `depth.card=2`.
2. **צל רך** (לדברים צפים): 
| טוקן | iOS shadow | Android elevation | שימוש |
|---|---|---|---|
| `shadowSm` | `0 1 3 rgba(43,33,24,.10)` | 2 | Toast |
| `shadowMd` | `0 4 12 rgba(43,33,24,.14)` | 6 | Card צף, מקלדת-סרגל |
| `shadowLg` | `0 -6 24 rgba(43,33,24,.18)` (למעלה) | 12 | FeedbackSheet, Modal |
בכהה: צללים כבויים (opacity 0) ובמקומם `border` + `surfaceRaised`.

### 4.4 גדלי יעד (touch)
`hit.min = 48` (חובה לכל נקודת-לחיצה; אם הוויזואל קטן — `hitSlop` משלים). `Button.height = 56` (large), 48 (small). Tile `minHeight=56`, `minWidth=56`. AudioButton `64` (גדול) / `48` (קטן).

---

## 5. הסגנון החתום: "3D Pressable"

כל רכיב לחיץ מורכב משתי שכבות: **קצה (depth)** קבוע מתחת ו**פנים (face)** שנעים כלפי מטה בלחיצה — כאילו כפתור פלסטיק על שולחן.

```
 ┌──────────────┐  ← face   (radius md, צבע פנים, 1dp highlight עליון rgba(255,255,255,.35) בבהיר)
 └──────────────┘
 ▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔  ← depth  (אותו radius, צבע *Depth, גבוה = depth.* dp)
```
**מימוש:** `Pressable` > `View(container height = faceHeight + depth)` > `Animated.View(depth, absolute bottom 0)` + `Animated.View(face, translateY)`.
**התנהגות לחיצה (Reanimated, UI thread):**
| שלב | face.translateY | depth נראה | משך/קפיצה | הפטיקה |
|---|---|---|---|---|
| rest | 0 | `depth.*` | — | — |
| pressIn | `depth.*` (מלא) | 0 | `withTiming 80ms` easing `standard` | `light` (אם כפתור ראשי) |
| release | 0 | `depth.*` | `withSpring` preset `press` | — |
| disabled | `depth.*` קבוע (שטוח), ללא אנימציה | 0 | — | — |
`onPress` נורה ב-**release** (לא pressIn) כדי לאפשר ביטול גלישה. לחיצה מהירה כפולה: debounce 250ms.

**גרסאות צבע (face / depth):**
| וריאנט | face | depth | טקסט |
|---|---|---|---|
| `primary` | `primary` | `primaryDepth` | `textInverse` |
| `secondary` | `surface` + border 2dp `border` | `outline`? **לא** — `border` ב-2dp + depth `outline`(קווית) | `primary` |
| `success` | `success` | `successDepth` | `textInverse` |
| `danger` | `error` | `errorDepth` | `textInverse` |
| `ember` (חגיגה) | `secondary` | `secondaryDepth` | `textInverse` |
| `ghost` | שקוף | — | `primary` (ללא 3D; מצב פוקוס = טבעת) |
| `disabled` | `disabledFace` | — | `disabledText` |

**Tile (WordTile)**: face `surface`, border 2dp `border`, depth 3dp `outline`. בחירה: face `primarySoft`, border 2dp `primary`, depth `primary`. נכון: `successSoft`/`success`. שגוי: `errorSoft`/`error`. (+ אייקון כמצוין ב-§2.5)

**הצל על הרצפה:** מתחת לכל קבוצת Tiles אין צל. העומק הוא הצל.

---

## 6. תנועה (Motion)

### 6.1 עקרונות
1. **פיזיקלי ולא דקורטיבי** — כל תנועה מסבירה סיבה (נלחץ, נבחר, הצליח).
2. **מהיר בפעולה, איטי בחגיגה** — פעולת משתמש ≤ 150ms; חגיגה 600–1200ms.
3. **תמיד על UI thread** (Reanimated worklets בלבד). אסור `Animated` של RN ליבה ואסור `setState` בלולאת אנימציה ([02 §6](02-architecture.md): 60fps).
4. **תנועה אחת בכל רגע** במוקד; שאר המסך שקט. 
5. **אין אנימציה שחוסמת קלט** ארוכה מ-400ms, חוץ מ-Lesson Complete.
6. כיוון תנועה מכבד RTL: כניסת מסך מימין לשמאל (push = slide מימין), "הבא" נכנס מימין.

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
| שם | damping | stiffness | mass | שימוש |
|---|---|---|---|---|
| `press` | 18 | 420 | 1 | שחרור כפתור/Tile |
| `pop` | 11 | 260 | 1 | הופעת Tile/תג/XP (overshoot קל) |
| `sheet` | 22 | 190 | 1 | FeedbackSheet, Modal |
| `settle` | 16 | 140 | 1.1 | Tile שעף לשורת התשובה |

### 6.5 מפת אנימציות מרכזית
| אירוע | אנימציה | משך |
|---|---|---|
| Tile נבחר מה-bank | עף לשורת התשובה (`settle`), החור ב-bank נשאר "ריק מנוקד" | ~320 |
| Tile מוסר מהתשובה | חוזר ל-bank | 200 (`standard`) |
| נכון | FeedbackSheet עולה (`sheet`), `CharacterAvatar` → `happy`, XP "+1" צף למעלה | 320 |
| שגוי | Sheet עולה, **shake** של פס התשובה: ±6dp × 3 מחזורים, 240ms; Avatar → `sad` (אמפתי) | 320 + 240 |
| כמעט | Sheet עולה, אין shake, Tile שגוי מסומן ב"תפר רץ" | 320 |
| מעבר תרגיל | הנוכחי יוצא שמאלה (−24dp, fade 0), הבא נכנס מימין (+24dp → 0) | 240 |
| מילוי ProgressBar | `withTiming` ל-ratio החדש, `base` + "ניצנוץ" חולף (shimmer 600ms) | 240 |
| Lesson Complete | רצף מ-§ lesson-complete.md: איור הדמות (`celebrate`, `pop`), XP מונה | ≤ 900 |
| StreakFlame עולה | להבה scale 0.6→1.15→1 `pop` | 600 |
| Toast | נכנס מלמעלה −16dp + fade, נשאר 3000ms, יוצא `exit` 150 | |

### 6.6 Reduce Motion (`AccessibilityInfo.isReduceMotionEnabled` + הגדרה פנימית)
כשמופעל — **מחליפים תנועה בשינוי מצב מיידי או crossfade 150ms:**
| רגיל | Reduce Motion |
|---|---|
| translate/slide בין תרגילים | crossfade 150ms |
| spring/overshoot | `withTiming` 150ms `standard` ללא overshoot |
| shake | הבהוב מסגרת `error` פעמיים (2 × 120ms), ללא תזוזה |
| `pop`/scale בחגיגת סיום | איור סטטי + `scale` 0.95→1 ב-150ms |
| מעברי איור דמות (fade/slide/scale) | החלפה מיידית או crossfade 150ms |
| shimmer ProgressBar | מבוטל |
| 3D press | נשמר (משוב תפקודי, 80ms) |
העדפת מערכת מנצחת; ההגדרה "הפחת אנימציות" באפליקציה = OR לוגי עם המערכת.

---

## 7. הפטיקה (`expo-haptics`)

| טוקן | מימוש | מתי |
|---|---|---|
| `haptic.light` | `impactAsync(Light)` | לחיצת כפתור ראשי, בחירת Tile/אפשרות, החלפת טאב |
| `haptic.medium` | `impactAsync(Medium)` | הנחת Tile בשורת התשובה, התחלת הקלטה, לחיצה ארוכה פתוחה |
| `haptic.success` | `notificationAsync(Success)` | תשובה נכונה, שיעור הושלם, התאמת זוג נכונה |
| `haptic.warning` | `notificationAsync(Warning)` | "כמעט!" |
| `haptic.error` | `notificationAsync(Error)` | תשובה שגויה, כשל בהקלטה |
| `haptic.selection` | `selectionAsync()` | גלילת בורר (יעד יומי), תנועת Tile ברשימה |
כללים: פטיקה **לא** על כל לחיצה בשאר המסכים; כבוי כשהגדרת "אפקטים והפטיקה" כבויה; באנדרואיד ללא תמיכה — no-op; אסור יותר מפטיקה אחת ל-100ms.

---

## 8. מפת צליל (Sound design)

קבצים: `apps/mobile/assets/sfx/*.m4a` (תיקייה שטרם נוצרה) (AAC, mono, 44.1kHz, ≤ 60KB, טעינה מראש ע"י `expo-audio` ב-`AudioPool` של 6 ערוצים). הקול הכללי: **עוד (oud) מנוקד, מרימבה רכה ופעמוני זכוכית** — מוזיקלי במפתח אחד (Re מז'ור-פנטטוני) כדי שכל הצלילים יישמעו הרמוניים. **לא** צלילי דואולינגו.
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
1. `I18nManager.forceRTL(true)` + `allowRTL(true)` פעם אחת בהפעלה ראשונה (דורש reload). כל סגנון בטוקנים **לוגיים בלבד**: `marginStart/End`, `paddingStart/End`, `start/end`, `borderStartWidth`. **אסור** `left/right/marginLeft/marginRight` בקוד UI. אין כלל ESLint שאוכף זאת (אין ESLint בפרויקט ו-CI לא בודק): סגנונות לוגיים (`start`/`end`) הם הקונבנציה, וסגנון פיזי הוא שגיאה בסקירת קוד.
2. **אייקונים:** מתהפכים — חצי חזרה/הבא, chevron, "יציאה". **לא** מתהפכים — play ▶ (שמע נתפס כציר זמן אוניברסלי), מיקרופון, ✓/✕, שעון, רמקול, גלי-קול, אייקון נעילה, להבה.
3. **ProgressBar** ממלא מימין לשמאל (start → end). קרוסלות/pager: הדף הראשון מימין.
4. **מספרים:** ספרות מערביות `0–9` בכל מקום (גם בתוכן ערבי — כך נהוג בערבית הדבורה בישראל). ספרות מזרחיות (`٠١٢`) רק בפריטי "מספרים" כפריט לימודי נפרד ב-U06 ומסומנות במפורש. מספרים רב-ספרתיים וסכומים נשארים LTR פנימית ("12:30", "₪45") ומעוטפים ב-`LRI…PDI` (⁦ ⁩) כדי שלא יתהפכו: `bidi.ltr(str)`.
5. **פיסוק סוגר** (. ? ! , :) בסוף משפט ערבי: שייך לריצת הערבית (`؟` ערבית, `،` ערבית) — תמיד מוצג ב-`ArabicText` ולא מושאר "לצד" הטקסט העברי. בטקסט עברי — פיסוק עברי רגיל.

### 9.2 בידוד Bidi (מפרט; לא מומש כמודול, ראו ההערה בראש המסמך)
כשערבית משובצת בתוך משפט עברי ("הביטוי **كيفك** פירושו…") — עוטפים את הריצה הערבית ב-**FSI (U+2068) … PDI (U+2069)**:
```ts
bidi.isolate(ar)   // `⁨${ar}⁩`
bidi.ltr(txt)      // `⁦${txt}⁩`  — מספרים, אנגלית, שמות לטיניים
```
- בתוך `<Text>` עברי: `{bidi.isolate(item.ar)}` כ-`<ArabicText inline>` (Text מקונן עם `fontAr`, `lineHeight` נפרד).
- **בתוך TTS/screen reader:** עטיפת FSI/PDI נחתכת מהתווית (`accessibilityLabel` נבנה בלי תווי בקרה).
- שילוב של שלוש כתיבות באותה שורה (ערבית + תעתיק עברי + מספר) **אסור**: כל אחת בשורה/רכיב משלה.

### 9.3 סדר Tile ו-TileBank
- שורת התשובה (`AnswerRow`) נבנית **מימין לשמאל**: ה-Tile הראשון = הימני ביותר. זהו סדר הקריאה הערבי ולכן גם סדר ה-`answer[]` בנתונים. אותו כלל ב-`tile_build_he`.
- TileBank (המאגר): מסודר **מימין לשמאל**, גלישה לשורה הבאה מתחת, יישור `start` (ימין). **סדר ה-Tiles במאגר ערבוב קבוע** (seed = exerciseId) — לא משתנה בעת rerender.
- Tile שנכנס לתשובה משאיר "חריץ" מנוקד באותו גודל במאגר (כדי שהפריסה לא תקפוץ); בחזרה — חוזר לחריץ.
- מקשים מופיעים באותו סדר הלוגי; כיוון הגרירה (drag) — אופקי, אינו מהופך.
- בתרגילי התאמה (`match_pairs`): עמודה ימנית = ערבית, עמודה שמאלית = עברית (כך הערבית ב-"start"). 

### 9.4 הקלדה (ערבית ותעתיק)
- שדות הקלדה (`type_translit`, `type_ar`, `listen_type`): RTL, `textAlign: 'right'`, `writingDirection: 'rtl'`, `autoCorrect=false`, `autoCapitalize=none`, `spellCheck=false`.
- **מקלדת:** תמיד של המערכת, לפי שיטת הקלט — `ערבית` ← מקלדת ערבית, `תעתיק` ← מקלדת עברית. אין מקלדת מותאמת בתוך האפליקציה ([ADR 0003](adr/0003-typing-speech-guided-path.md)).
- **גופן:** במצב ערבית `fontAr` בגודל `arM` (ניקוד לא נדרש מהמשתמש); במצב תעתיק `heBody`.
- בשני המצבים סוגרי פיסוק ורווחים נורמלים לפני ההשוואה; פיסוק בסוף משפט לא נספר כטעות.

### 9.5 בדיקת RTL ל-Acceptance (נבדק ע"י Spike S3)
מסך ייחשב תקין רק אם: אין טקסט שחוצה/דבוק; הניקוד לא נחתך; מספרים לא הפוכים; החצים מהופכים; ה-FeedbackSheet מיושר ימינה; צילום מסך ב-RTL ו-"Pseudo-Locale" ב-CI.

---

## 10. מבנה `ArabicText` ותעתיק

הרכיב היחיד שמציג ערבית. הוא — ורק הוא — מחליט על ניקוד ותעתיק, לפי [04-curriculum.md §4](04-curriculum.md).

### 10.1 תעתיק: הגדרה גלובלית אחת
ב-v1 יש **מתג אחד גלובלי: תעתיק עברי מופעל/כבוי** (`user_prefs.translit`: `true` / `false` / `null`). אין התאמה אוטומטית פר-פריט (דעיכה לפי stability) ואין "מדרגות" בהתנהגות הממשק ([ADR 0002](adr/0002-v1-reliability-first.md)).
- `null` (המשתמש לא בחר) = ברירת המחדל של **הסקשן הנוכחי**: מופעל בסקשנים 0–2, כבוי מ-3 ואילך. ברגע שהמשתמש בוחר ב-Settings — הערך חל על כל המסלול.
- הטקסט לא משתנה מעצמו: אותו פריט נראה אותו דבר בכל פעם עד שהמשתמש משנה את המתג.
- ה-shell (נגן השיעור, מסכי הסיום) מחשב `translit` ומעביר ל-`ArabicText`; הרכיב לא מחליט לבד.

| מתג | וריאנט תצוגה | ערבית | ניקוד | תעתיק עברי |
|---|---|---|---|---|
| **מופעל** | `T3` | `arVocalized` מלא | מלא | **תמיד מתחת** (`trL/trM/trS`) |
| **כבוי** | `T0` | `ar` נקי | ללא | ללא (זמין בלחיצה ארוכה על מילה) |

הרכיב עשוי לתמוך בוריאנטים נוספים (`T1`, `T2`) כ-display variants בלבד; ב-v1 אף מסך לא משתמש בהם.

### 10.2 API (props)
```ts
<ArabicText
  text={ArText}                 // ar, arVocalized, heTranslit, byGender
  size="S|M|L|XL|Hero"          // ברירת מחדל M
  tier="T0|T3"                  // וריאנט תצוגה; נגזר מהמתג הגלובלי (מופעל=T3, כבוי=T0)
  gender="m"|"f"                // בוחר byGender אם קיים
  layout="stacked" | "inline" | "wordAligned"
  playable                      // לחיצה = שמע (AudioButton מובנה, ראה §11)
  wordTap="translate"           // לחיצה ארוכה: popover תרגום+תעתיק+AudioButton
  color="text|onPrimary|…"
/>
```
**לחיצה ארוכה על מילה** (≥ 350ms): popover `Card` 12dp מעל המילה: תרגום (`heBodyStrong`) + תעתיק + AudioButton; הפטיקה `medium`.
**כשהנתונים חסרים:** אם `heTranslit` חסר כשהתעתיק מופעל — הרכיב זורק שגיאת dev ומציג בפרודקשן ערבית בלבד (הוולידטור אמור למנוע).

---

## 11. מלאי רכיבים (Component Inventory)

הרכיבים שמומשו נמצאים ב-`apps/mobile/src/ui/` (קובץ לכל רכיב: `AppText`, `ArabicText`, `Button`, `Card`, `Icon`, `ProgressBar`, `Screen`, …) ורכיבי מסך ב-`apps/mobile/src/features/*/components`; המפרט הבא מתאר גם רכיבים שטרם נבנו. כל רכיב מיועד להיות עם Storybook (או Expo "gallery" מסך) וכל המצבים. סימון: **P0** = MVP.

### 11.1 פרימיטיבים

| רכיב | מטרה | וריאנטים | מצבים |
|---|---|---|---|
| **Button** P0 | פעולה (3D Pressable §5) | `primary` `secondary` `success` `danger` `ember` `ghost`; גודל `lg` (56) `sm` (48); `fullWidth`; `leadingIcon`/`trailingIcon`; `loading` (3 נקודות, שומר רוחב) | rest, pressed, focused (טבעת 3dp), disabled, loading |
| **IconButton** P0 | אייקון בודד | `plain` `soft` (עיגול `primarySoft`); 48×48 מינימום | rest, pressed, disabled, focused |
| **Card** P0 | מיכל תוכן | `flat` (border 2dp), `raised` (depth.card 2dp), `soft` (`bgSunken`), `tip` (גרדיאנט `primarySoft` + StitchBorder עליון), `pressable` (3D) | rest, pressed, selected |
| **Toast** P0 | הודעה קצרה (≤ 2 שורות) | `info` `success` `warning` `error` (כל אחד: אייקון+צבע); מופיע מלמעלה תחת safe-area | enter, visible 3s, exit, swipe-dismiss |
| **Modal** P0 | אישור/דיאלוג | `confirm` (שני כפתורים), `info`, `bottomSheet`; scrim; focus-trap; סגירה: כפתור/לחיצה על scrim (למעט `confirm` הרסני) | opening, open, closing |
| **ProgressBar** P0 | התקדמות בשיעור/יעד | `lesson` (גובה 16dp, `pill`, מילוי `success`+מרקם תפר-צלב 12%, מבריק חולף), `thin` (6dp), `goal` (`xp`) ; ratio 0–1 | idle, animating, complete (הבזק זהב 300ms) |
| **Skeleton** P0 | טעינה | בלוק/שורה/עיגול; shimmer 1200ms (סטטי ב-reduce-motion) | — |
| **Chip** P0 | תגית/בחירה | `choice` (בחירה בודדת ב-Onboarding), `filter`, `info` | rest, selected, disabled |
| **Divider/StitchBorder** P0 | מפריד / פס תפר-צלב 8dp | `plain`, `stitch`, `olive` | — |

### 11.2 לימוד ותרגיל

| רכיב | מטרה | וריאנטים | מצבים |
|---|---|---|---|
| **ArabicText** P0 | הצגת ערבית + ניקוד + תעתיק (§10) | `size` S–Hero, `layout` stacked/inline/wordAligned, `tier` T0/T3 (§10) | default, playing (השמעה: רקע `primarySoft` + קו תחתון 2dp על כל הטקסט, ללא הדגשה פר-מילה) |
| **AudioButton** P0 | השמעת קול ילידי | `normal` (🔊, `primary` עגול 64dp), `slow` (🐢, `secondary`-soft, 48dp), `inline` (24dp ליד טקסט, hit 48), `recording` (ניגון ההקלטה העצמית של המשתמש; עגול `primarySoft` 64dp, תווית "ההקלטה שלי") | idle, loading (spinner 400ms+ אחרי 300ms בלי buffer), playing (3 גלי-קול מונפשים, 600ms loop), error ("אין שמע" + toast), disabled (מצב ללא-שמע) |
| **MicButton** P0 | הקלטה לבדיקת דיבור (STT) או ל"הקלט והשווה" (§11.2.1) | `lg` 80dp (ברירת מחדל בתרגיל), `md` 56dp | `idle`, `recording`, `processing`, `result` (`matched` / `missed`), `denied`, `disabled` |
| **SpeechResult** P0 | תוצאת בדיקת דיבור: מילות המשפט מסומנות זוהו/הוחמצו (§11.2.1) | — | matched, missed (✓/✕ + קו תחתון, לא צבע בלבד) |
| **InputModeToggle** P0 | מתג שיטת קלט בתרגילי הקלדה: "ערבית / תעתיק" (Segmented, 2 חלקים, 48dp, חלק נבחר `primarySoft` + border `primary` + ✓ קטן) | — | rest, pressed, selected, disabled (נעול אחרי "בדיקה") |
| **AnswerDiff** P0 | הקלט של המשתמש והתשובה הנכונה בשתי שורות, עם הפרש מודגש (אותיות שונות ב-`warning` + קו תחתון 2dp) | `ar` (`arM`, RTL), `translit` (`heBody`, RTL) | default |
| **WordTile** P0 | אריח מילה (3D) | `ar` (ערבית, `arM`), `he` (עברית, `heBody`), `ghost` (חריץ ריק מנוקד), `distractor` (זהה חזותית — אסור להבדיל!) | rest, pressed, selected/placed, correct, wrong, almost, disabled, dragging (scale 1.06 + `shadowMd`) |
| **TileBank** P0 | מאגר Tiles + `AnswerRow` | `build_ar`, `build_he` | empty-answer (קווי שורה רקועים 2dp `border`), partial, full, locked (אחרי בדיקה), shake |
| **OptionCard** P0 | אפשרות בחירה (listen_select/translate_select/what_would_you_say) | `text-he`, `text-ar` (ערבית+תעתיק לפי מתג התעתיק), `image` (P1); אות-מקש משמאל לא קיימת — מספר 1–4 לנגישות hardware-keyboard | rest, pressed, selected, correct, wrong, disabled |
| **FeedbackSheet** P0 | משוב תחתון (§11.2.2) | `correct`, `almost`, `wrong` | entering, open, leaving |
| **StreakFlame** P0 | רצף ימים | `sm` (24), `md` (40), `lg` (96 בחגיגה) ; יום-מספר; | active-today, at-risk (להבה "מהבהבת" אפורה-כתומה, אייקון ⚠ קטן), lost (אפורה), extending (אנימציה) |
| **XPBadge** P0 | XP שהורווח | `chip` (עיגול `xp`, "+10"), `counter` (מונה גדל), `big` | static, counting (tabular), pop |
| **LessonRow** P0 | שורת שיעור במסלול Learn (§11.2.3) | `lesson`, `checkpoint` (אתגר דיבור) | `locked`, `current`, `completed` |
| **UnitHeader** P0 | כותרת יחידה במסלול Learn (לא נדבקת) | — | default |
| **CharacterAvatar** P0 | איור דמות סטטי (§11.2.4) | 6 דמויות × states | idle, happy, sad, talking, celebrate |
| **SpeechBubble** P0 | בועת דיאלוג | `char` (בועת דמות, זנב start), `user` (זנב end) | idle, playing (הבועה כולה `primarySoft`), user-turn-pending (מקווקו) |
| **GoalRing** P0 | יעד יומי | `ring` 72dp / `bar` | idle, filling, complete |
| **TabBar** P0 | ניווט תחתי | 3 טאבים (למידה, תרגול, פרופיל) | selected (אייקון מלא + כתם `primarySoft` + תווית), badge-dot |
| **Stat** P0 | מספר+תווית (פרופיל) | `icon-left` | |
| **EmptyState** P0 | ריק | `illustration` (ברוש/דמות), כותרת, CTA | |
| **ErrorState** P0 | שגיאה/offline | `offline`, `generic` | |

#### 11.2.1 MicButton ותזרים בדיקת הדיבור
המשתמש מקליט את עצמו; כשבדיקת הדיבור האוטומטית פעילה (`user_prefs.speechCheck`, ברירת מחדל: פעיל) ההקלטה נבדקת ב-`stt-proxy` ומוצגות מילים שזוהו/הוחמצו ([ADR 0003](adr/0003-typing-speech-guided-path.md)). **הבדיקה לא חוסמת לעולם:** תמיד אפשר להשמיע את ההקלטה ולהכריז "אמרתי נכון", ובאופליין/שגיאה/timeout (3s) התזרים נופל בשקט ל"הקלט והשווה". ההקלטה נשמרת רק בזיכרון/קובץ זמני ונמחקת ביציאה מהתרגיל; האודיו ב-STT נשלח לתמלול בלבד ונמחק.
| מצב | ויזואל | הפטיקה/צליל | a11y |
|---|---|---|---|
| `idle` | עיגול `primary` 80dp, מיקרופון לבן, depth 4 | — | "לחצו כדי להקליט. אמרו: …" |
| `recording` | pulsing 3 טבעות `primary` 30% אופק (scale 1→1.5, 900ms loop), גל-קול חי בגובה לפי RMS; ספירה לאחור עדינה 8s בטבעת | `medium` + `sfx.micOn` (ובסיום `sfx.micOff`) | live region "מקליט"; לחיצה שנייה = עצור |
| `processing` | עיגול `primarySoft`, Spinner `primary` במרכז, תווית "בודקים…" מתחת; לא ניתן ללחיצה; **≤ 3s**, אחר כך נפילה ל"הקלט והשווה" | — | `busy`, הכרזה "בודקים" |
| `result` | המיקרופון חוזר ל-`idle` (קטן, `md`) מתחת ל-`SpeechResult`; מילים: `matched` — ✓ `success` על `successSoft`; `missed` — ✕ `error` + קו תחתון על `errorSoft` | `light` בהופעה (ללא `sfx.wrong`) | כל מילה מוקראת עם מצבה |
| `denied` | אפור + אייקון מיקרופון חצוי; לחיצה → Modal הרשאות | — | "אין הרשאת מיקרופון" |
| `disabled` | מצב "לא יכול לדבר עכשיו" | — | |
**תזרים (שלבי תרגיל `speak`/`speak_respond`):** (1) השמעת הדובר הילידי (`AudioButton normal`/`slow`) → (2) הקלטה (`MicButton` `idle` → `recording`) → (3) STT פעיל: `processing` (≤ 3s) ← `result` (`SpeechResult`); STT כבוי / נכשל / timeout: ישר לשלב 4 → (4) תמיד: `AudioButton recording` "השמע הקלטה שלי" לצד "דובר ילידי", `Button success` "אמרתי נכון" (מקבל את התשובה כנכונה → `FeedbackSheet correct`) ו-`Button secondary` "לנסות שוב" (חוזר ל-`idle`). אחרי 2 כשלונות STT ברצף מוצעת מעבר לבדיקה עצמית (מכבה את המתג ב-Settings).
ההקלטה נעצרת אוטומטית אחרי 8s. אין "החזק כדי לדבר" (נגישות מוטורית): לחיצה = התחל, לחיצה = סיים.

#### 11.2.2 FeedbackSheet — מבנה
תחתון, מעל `bg`, radius עליון `xl`, צל `shadowLg`, גובה הכי קטן 148dp (+ safe-area). נשאר עד "המשך".
```
┌───────────────────────────────────────────┐
│ (●✓)  נכון!  / מצוין! / בול!              │  ← heH2 + אייקון 32
│  ← תשובה נכונה (רק שגוי/כמעט): ArabicText  │
│  ← "למה?" הסבר קצר (אם קיים), heSmall      │
│  [ ▶ שמע ]   (תמיד לתשובה הנכונה)          │
│  [          המשך          ]  Button lg    │
└───────────────────────────────────────────┘
```
| וריאנט | רקע | אייקון | כפתור | טקסטים (דוגמאות; מערך סיבובי) |
|---|---|---|---|---|
| `correct` | `successSoft` | ✓ `success` | `success` "המשך" | "נכון!", "בול!", "מצוין!", "יפה מאוד!" |
| `almost` (תרגילי הקלדה: `type_translit`, `type_ar`, `listen_type`) | `warningSoft` + תפר-רץ בקצה העליון | ≈ `warning` | face `warning`, depth `#B97F00` (בכהה `#B8923A`), טקסט `onWarning` | "כמעט!", "קרוב מאוד" + diff (`AnswerDiff`): "שימו לב לכתיב:" |
| `wrong` | `errorSoft` | ✕ `error` | `danger` "הבנתי" | "לא בדיוק", "כמעט שם", "עוד נתקן את זה" (ללא אשמה; **אסור** "טעות!" כותרת) |
הצגת תשובה נכונה: `ArabicText` `arM` לפי מתג התעתיק הנוכחי + שורת תרגום. ב-`almost`: `AnswerDiff` מציג "מה שכתבתם" ו"הנכון" זה מעל זה, והפרש מודגש (אותיות שונות ב-`warning` עם קו תחתון — **ולא** רק צבע); זהה בשיטת קלט ערבית ובשיטת תעתיק.
קלט מקלדת/קורא-מסך: הפוקוס נכנס ל-Sheet בכותרת; כפתור "המשך" = default action.

#### 11.2.3 LessonRow — מצבים
שורה במסלול Learn (ראו [learn-path.md](screens/learn-path.md)): `Card` גובה ≥ 64dp, אייקון סטטוס 40dp בקצה `start`, כותרת שיעור `heBodyStrong`, משנה `heSmall` (כ-{m} דק' · {xp} XP). המסלול ליניארי: **רק השיעור הבא זמין**, השאר נעולים, והושלמו ניתנים לתרגול חוזר. כל השורה לחיצה (hit ≥ 48dp), גם הנעולה (לחיצה עליה מציגה Toast עדין).
| מצב | face / מסגרת | אייקון | עוד |
|---|---|---|---|
| `locked` | `disabledFace` / border 2dp `border` (טקסט `disabledText` + אייקון מנעול) | מנעול (לא מתהפך, §9.1) | לחיצה → Toast "השלם/י קודם את השיעור הנוכחי"; haptic `light` |
| `current` | `primarySoft` / border 2dp `primary` | כוכב-שמונה מלא `primary` | בדיוק אחד במסלול: השיעור הבא; לחיצה = פתיחה; auto-scroll אליו בפתיחה |
| `completed` | `surface` / border `success` | ✓ `success` | לחיצה = תרגול חוזר |
| `checkpoint` (וריאנט) | כמו `locked`/`current`/`completed` | אייקון מיקרופון | אתגר דיבור בסוף יחידה; נפתח רק אחרי שיעורי היחידה |
הסטטוס מועבר גם בטקסט (תווית נגישות), לא בצבע בלבד.

#### 11.2.4 CharacterAvatar — איורים סטטיים
ב-v1 הדמויות הן **איורים סטטיים** (WebP/PNG 2x–3x, שקוף) ללא Rive ([ADR 0002](adr/0002-v1-reliability-first.md)). קובץ לכל דמות ולכל state: `<name>_<state>.png` — דמויות: `samira`, `abu_samir`, `um_samir`, `karim`, `judy`, `daniel`/`daniela`; states: `idle`, `happy`, `sad`, `talking`, `celebrate`.
- **מעברים (אופציונלי):** החלפת state = crossfade 150ms; כניסה = `pop` (scale 0.9→1) או fade/slide קצר — Reanimated בלבד, לא חובה ולא חוסם. אין לולאות, מצמוץ או לפ-סינק.
- **`sad` = אמפתי:** גבות מורמות, ראש נוטה; **אסור** דמעות/כעס/אכזבה.
- **`talking`:** איור עם פה פתוח; מוצג בזמן ניגון שמע של הדמות.
- **תקציב:** ≤ 60KB לתמונה; הכול מצורף בבינארי.
- **גדלים:** `xs 48`, `sm 72`, `md 120`, `lg 200`, `hero 280`.
- **a11y:** `accessibilityRole="image"`, תווית "סמירה, מחייכת"; דקורטיבי בתרגיל → `accessibilityElementsHidden`.
- **תנועה מופחתת:** ללא מעברים — החלפה מיידית.

### 11.3 מסכי-על (Layout)
- **`ScreenContainer`:** safe-area, `bg`, gutter 20.
- **`LessonChrome`:** שורת עליונה 56dp (כפתור יציאה ו-ProgressBar בלבד), אזור תוכן גולל, כותרת תחתון קבוע (כפתור בדיקה) על `bg` + safe-bottom.

---

## 12. איור ודמויות (Illustration & Character Style Guide)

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
סט **Phosphor (משקל Bold)** כבסיס, 24dp, קצוות מעוגלים; מצב נבחר = Fill. אייקוני מותג מיוחדים (להבה, כוכב-שמונה, יהלום, לב, XP-כוכב) מצוירים ידנית 4 גדלים.

---

## 13. אייקון אפליקציה וצילומי חנות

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
3. **פוקוס:** כל רכיב לחיץ נגיש לקורא-מסך ולמקלדת חומרה; טבעת פוקוס 3dp `focusRing`, offset 2dp; סדר פוקוס = סדר ויזואלי (RTL: ימין→שמאל, מעלה→מטה).
4. **קורא-מסך (VoiceOver/TalkBack):**
   - כל רכיב אינטראקטיבי: `accessibilityRole`, `accessibilityLabel` עברי, `accessibilityHint` כשצריך, `accessibilityState` (`selected`, `disabled`, `busy`).
   - **טקסט ערבי:** `accessibilityLanguage="ar"` על ה-Text (iOS; ב-Android `accessibilityLabel` עם `<span lang>` אינו נתמך → משתמשים ב-`android:contentDescription` + TTS ערבית דרך `expo-speech` רק כשהמשתמש מפעיל "הקרא בערבית"; ברירת המחדל: השמע הילידי). תווית Tile ערבי: "ערבית: {transliteration-he}, {תרגום}" כדי שקורא עברי יבין גם בלי מנוע ערבית.
   - אין תווית שמורכבת מתווי בקרה bidi (נחתכים).
   - `FeedbackSheet`: `accessibilityLiveRegion="assertive"` + `AccessibilityInfo.announceForAccessibility("נכון")`.
   - `ProgressBar`: `accessibilityRole="progressbar"`, `accessibilityValue={{min:0,max:100,now}}`.
   - `LessonRow`: תווית "שיעור 3, השיעור הבא" / "שיעור 3, נעול. השלימו קודם את השיעור הנוכחי" / "שיעור 3, הושלם".
   - `InputModeToggle`: `tablist`/`tab` עם `selected`; `AnswerDiff`: תווית "מה שכתבתם … הנכון …" והדגשה גם בקו תחתון.
   - AudioButton שמיעה: מקדים הכרזה "מנגן" ולא מפעיל אוטומטית מעל קורא-מסך פעיל.
5. **Dynamic Type עד 200%:** `allowFontScaling` + `maxFontSizeMultiplier=2.0` לעברית; **תקרת 1.6** על ערבית לימודית ו-Tile (כדי שמשפט יישאר בשורה הגיונית, ובצמוד — Tile גדל, שורות חדשות). פריסות: כפתור `minHeight` (לא `height`), טקסט עוטף; ב-≥ 150% שורת העליונה של LessonChrome מתפצלת (progress מעל, כפתור יציאה מתחת). **כל מסך נבדק ב-200%** ללא אובדן תוכן.
6. **צבע לא לבדו:** §2.5. סימון נכון/שגוי = אייקון + טקסט + מסגרת.
7. **תנועה:** §6.6; אין הבהוב > 3 פעמים/שניה.
8. **זמן:** אין טיימר שמכריח בשום תרגיל.
9. **מצב "ללא מיקרופון / ללא שמע"** (חזון §4): הופך את התרגיל, לא חוסם ([lesson-player.md](screens/lesson-player.md) §4).
10. **חלופות לגרירה:** Tile — לחיצה מציבה (גרירה היא אופציה, [2.5.7 Dragging Movements]). match_pairs — בחירת שני אריחים.
11. **שגיאות:** הודעה מתארת מה קרה ומה לעשות; כל שדה עם תווית גלויה.
12. **Haptics ושמע** כבויים בלחיצה לא משנים את התוכן (אין מידע בהם בלבד).

### רשימת בדיקה לכל PR רכיב
`[ ]` ניגודיות light+dark `[ ]` 200% `[ ]` VoiceOver+TalkBack סדר ותוויות `[ ]` Reduce-motion `[ ]` RTL (pseudo-locale) `[ ]` Color-blind sim `[ ]` hit ≥ 48.

---

## 15. טוקנים — מבנה קובץ (מפרט; בפועל קובץ אחד: `apps/mobile/src/ui/tokens.ts`)

```
tokens/
  color.ts        // light, dark: Record<SemanticColor, string>  (§2)
  typography.ts   // he*, ar*, tr* (§3), fontFamily map
  space.ts        // space, hit, gutter
  radius.ts
  elevation.ts    // depth, shadow
  motion.ts       // duration, easing, spring (§6)
  haptics.ts      // map (§7)
  sound.ts        // sfx ids → asset (§8)
  zIndex.ts       // base 0, sticky 10, sheet 100, modal 200, toast 300
  index.ts        // useTheme(): { colors, mode } ; useReducedMotion()
```
בדיקות חובה (Vitest; טרם נכתבו, אין בדיקת ניגודיות אוטומטית בקוד): כל זוג טקסט/רקע ב-§2.4 מחושב בקוד ונכשל מתחת ליעד (חוסם שינוי צבע שוחק ניגודיות).
