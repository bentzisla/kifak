# Transliteration warnings audit (2026-10-05)

After WP F-12 taught `tools/translit` article assimilation and the spoken forms the content uses consistently, `pnpm validate-content` went from 784 warnings to 162. Of these, 50 are token-composition warnings (unchanged) and 112 are heTranslit mismatches. The mismatches group into these content issues for a T2 content pass and native review. **No Arabic is changed by a model without native review** (CLAUDE.md).

| # | Issue | Count | Where (relative to `content/`) | Proposed action |
|---|---|---|---|---|
| 1 | **Arabic shadda `ّ` (U+0651) or kasra `ِ` typed inside Hebrew `heTranslit`**, e.g. `גַ'איֶّה`, `הִיֶّה`, `אִרِّיַאצַ'ה`, `כַּלֵّמְנִי`, `סִנّ`, `תֻמّ`. Normalization splits the word, so answer matching suffers too. | 23 | `lexicon/items.u12.yaml:414`, `items.u13.yaml:169,176,193,200,269`, `items.u15.yaml:347`, `items.u16.yaml:65,511`; `units/u12-what-do-you-do/l5.yaml:82,87`; `u13-transport/{l2.yaml:95,102; l4.yaml:103; l5.yaml:145,149,157,261; unit.yaml:87}`; `u15-phone/l3.yaml:83`; `u16-health/{l1.yaml:94; l5.yaml:41}` | **WP F-15 (T3):** replace with Hebrew dagesh `ּ` / hiriq `ִ`; validator error "no Arabic-script characters in heTranslit" |
| 2 | Feminine `-ki/-ti` sometimes ends in yod (`סמחתי`, `פיכי`, `אכוכי`), against about 130 forms without it (`אִנְתִ`, `בחכיכ`) | 37 | `lexicon/items.u03.yaml`, `units/u09-food-drink/l5.yaml`, `u10-market/l1.yaml`, `u07-family/l5.yaml` | T1 decides one convention (docs/04 §4), then a T3 pass |
| 3 | Gender doubles or Hebrew glosses inside `heTranslit` (`כיפכ כיפכ`, `כיפכ לגבר`) | 13 | `lexicon/items.yaml`, `items.frames.yaml`, `units/u01-greetings/*`, `u02-introductions/unit.yaml`, `u03-i-want/unit.yaml` | Use `byGender`, or `translitOverride: true` where the double is intended |
| 4 | Construct-state ة written ת in some places and ה in others (`ע׳רפת אנומ`, `סאעת`) | 14 | `lexicon/items.u14.yaml`, `units/u14-home-work/*`, `u07-family/unit.yaml`, `u16-health/l5.yaml` | Native decision per phrase; make consistent |
| 5 | Name `دانيال(ا)` written `דניאל(ה)` and `דאניאל(א)` | 9 | `units/u02-introductions/{unit,l5}.yaml` | Pick one |
| 6 | `اللحم` → `אללחמ` against `الليل` → `אליל` | 4 | `units/u09-food-drink/{l4,l5}.yaml` | Make consistent |
| 7 | Singles: `أذن` → `אד׳נ` (ذ should be ד); `إذنك` → `אזנכ`; `احدعش` → `חדעש`; `ثمانية` → `תמאנה`; `دولاب` → `דלאב`; `عال…` → `על…`; loanwords `تواليت` / `أوتوبيس` / `سرفيس` / `واتس اب` | ~12 | `lexicon/items.u03/u04/u06/u13/u14/u15/u16.yaml` | Native review |
| 8 | **Probable Arabic typo `منحكى`** (should be `منحكي`) | 1 | `units/u12-what-do-you-do/l5.yaml:159` | Native confirms, then fix |
