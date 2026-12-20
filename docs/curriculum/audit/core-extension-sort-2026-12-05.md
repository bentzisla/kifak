# Core words and extension words: the sort (2026-12-05)

[ADR 0035](../../adr/0035-speaking-path-and-extension-words.md) §2 asks for every row of
`content/reference/level-vocab.yaml`, and the 682 rows of the Oxford 3000 check
([A1–A2](oxford-3000-a1-a2-2026-12-03.md), [B1](oxford-3000-b1-2026-12-04.md)), to be sorted row by row into core words
and extension words (`extra: true`). This file is the record: the rule as it was applied, the counts, what the path and
the proven level gain, the calls that could go either way, and the released lessons that teach mostly extension words.

Ben, 2026-12-05: "אני רוצה שבאופן כללי המסלול עצמו ימשוך לכיוון של דיבור כמה שיותר מהר, וששיעורים "אקסטרה" שמלמדים
מילים לא קריטיות יהיו בצד ולא יסיטו את תשומת ליבו של הלומד מלהתקדם".

The sort is a model's judgment (ADR 0033: Fable 5.2 at maximum effort). No native speaker and no frequency list of
spoken Levantine Arabic stands behind it, so §6 lists the close calls for Ben to overrule. Moving a row is one edit:
add or remove `extra: true`.

## 1. The rule

ADR 0035 §2: a core word is one "a conversation at that level meets in many situations (function words, common verbs
and adjectives, time, people, places of daily life), or one without which a speaking task of the level cannot be done";
an extension word is "a word of one field that a speaker can do without or talk around". Applied the same way to the
three lists:

1. **Always core:** function words, discourse markers, courtesy formulas and their answers, numbers, time words, and the
   forms of a core verb.
2. **A general word** (a verb, an adjective, an adverb or an abstract noun that belongs to no one field) is core when
   the idea comes up in everyday talk whatever the topic, and the row's form is the ordinary spoken way to say it. It is
   an extension word when it is formal or rare in speech, or when a taught or core word already says it: a near-synonym
   (فتّش على beside دوّر على), a form whose meaning follows from a core word (تصليح from صلّح, مطلّق from طلّق), or a plain
   composition of taught words (لغة الأم). That a word can be talked around does not by itself make a general word an
   extension word. An idiomatic composition that works as a conversation tool is core (دبّر حاله, عمل حالو).
3. **A field word** is an extension word: foods, tableware, clothes, colours past white, black, red, green and blue,
   animals, the smaller parts of the body, objects of the house past the basic set, professions, school subjects, the
   arts and the media, sports, the kitchen, weather and nature, documents and offices, wedding customs, in-laws, places
   and practices of religion, medicine, and the nouns of the news (crime, politics, the economy). Core in each field:
   its general word (أكل, أواعي, لون, شغل, الطقس) and the few words its speaking task is built on (the café set قهوة,
   شاي, سكّر, حليب and عصير; لحمة, جاج and سمك; the parts of the body a complaint names). The second tier of character
   adjectives (brave, generous, polite, selfish, frank) is extension as a set.
4. **A verb of the body's movement** is core only where everyday talk has a script for it (fall, hit, push, touch,
   press, burn, hide, raise). Jump, kick, bite, blow, hang, fold and bend are extension words.
5. **A plural** is core only when its singular is core and the plural is frequent.

A row says why in a comment only where this rule does not: 16 rows of the level list and 5 Oxford rows.

## 2. The result

| List | Rows | Core | Extension |
|---|---|---|---|
| The level list on `main` | 1,064 | 787 (74%) | 277 (26%) |
| The Oxford 3000 check | 682 | 104 (15%) | 578 (85%) |
| Both: the file now | 1,746 | 891 | 855 |
| The teacher's third pass (PR #357, not in the file yet; §7) | 108 | 40 | 68 |

The file now, by level:

| Level | Core | taught | waiting for a catch-up lesson | planned | Extension | taught | `catchUp` | planned |
|---|---|---|---|---|---|---|---|---|
| A1 | 184 | 184 | 0 | 0 | 94 | 0 | 94 | 0 |
| A2 | 414 | 268 | 146 | 0 | 339 | 59 | 280 | 0 |
| B1 | 267 | 73 | 38 | 156 | 350 | 32 | 179 | 139 |
| B1+ | 26 | 0 | 0 | 26 | 54 | 0 | 0 | 54 |
| B2 | 0 | 0 | 0 | 0 | 18 | 0 | 0 | 18 |

- **The Oxford rows are 15% core, not the "quarter to a third" ADR 0035 expected.** A list of written English at A1–B1
  is mostly the nouns of fields (the house, school subjects, animals, the kitchen, the news), and most of its general
  words were taught already.
- **A1 is as it was:** none of its 184 rows is an extension word, all are taught, and no Oxford row enters it (§3).
- **B1+ and B2** hold only what ADR 0034 moved there (errands, trips, the kitchen), which is why most of their rows are
  extension words. Their own lists are still to write.

## 3. The level of an Oxford row

An extension row keeps Oxford's level. It is not counted; the level only says with which level's extension words it
is offered. A core row's level decides when a level can be proven, so it follows ADR 0022: a core word's unit does not
come after its level's last unit.

- **Up to u24 the row is A2:** Oxford's A2, or Oxford's A1 raised to A2 (26 rows). None of these words is needed by
  A1's tasks (the market, the café, the way, introductions), and an untaught A1 core row would take A1 from every
  learner who has proven it.
- **From u25 the row is B1**, whatever Oxford says (23 rows): Section 3 completes no level, so a word taught there is
  known by B1's last unit, not by A2's.

Ben confirmed on 2026-12-05 that the Oxford core rows count in their level from now on, before their lessons are
written (he was asked about the 56 of A2, §5).

The 49 rows whose level changed say "Oxford A1" or "Oxford A2" in their comment, so the rule can be undone by hand:

- **A1 → A2 (26):** منطقة (area), صرف (spend), الثنين (both), حسّن (improve), خلال (during), عتمة (the dark), مرّات كتير
  (often), هواية (hobby), دورة (course), شمال (north), لحق (follow), بنى (build), صحّي (healthy), متحمّس (excited), وقع
  (fall), عمرك (ever), مستقبل (future), غالبا (probably), تخيّل (imagine), سمين (fat), عالي (high, loud), بيضحّك (funny),
  مميّز (special), مملّ (boring), خاصّ (own, private), شخصي (personal).
- **A2 → B1 (16):** تصرّف (behave), فايدة (benefit), أثّر (affect), اعتبر (consider), ضدّ (against), منطقي (makes sense),
  معيّن (specific), عدل (fair), اشتكى (complain), قبل (accept), خدمة (service), نكتة (joke), دفش (push), لمس (touch), آمن
  (safe), رفع (raise).
- **A1 → B1 (7):** مناسبة (event), فضّل (prefer), قارن (compare), حقيقة (fact), رئيسي (main), نصيحة (advice), مفيد
  (useful).

The level list on `main` has 21 A2 core rows whose catch-up unit comes after u24 (إذا and غيّر in u29, ضيف in u26,
مزبوط in u28, the greetings of u25). The sort did not move them. By the same rule they are B1 rows, or they belong in a
unit up to u24: open item D25.

## 4. What the path gains

Rows that wait for a catch-up lesson (ADR 0023), at six words a lesson:

| | Rows | Lessons |
|---|---|---|
| Before the sort: every `catchUp` row (132 of the level list, 605 Oxford rows) | 737 | about 120, all on the path |
| Core rows: catch-up lessons on the path | 184 | about 31 |
| Extension rows: extension lessons off the path, written later | 553 | about 92 |

The core rows by unit (the level list's rows, then the Oxford rows). Fourteen units have one to three; a lesson of two
words is a short lesson, so these may share a lesson with a neighbouring unit's words or wait for more.

| Unit | Core rows | From the level list | From the Oxford check |
|---|---|---|---|
| u02 | 1 | | أجنبي |
| u05 | 4 | | بكلّ مكان, ولا مكان, بشي مكان, منطقة |
| u06 | 3 | | صفر, وفّر, صرف |
| u07 | 1 | | الثنين |
| u08 | 3 | | لمين, مستوى, حسّن |
| u10 | 1 | | بيستاهل |
| u11 | 3 | | خلال, آخر فترة, عتمة |
| u12 | 4 | | مرّات كتير, هواية, دورة, تجربة |
| u13 | 3 | | شمال, لحق, مواصلات |
| u14 | 2 | | بنى, أجار |
| u15 | 2 | | سجّل, كبس |
| u16 | 3 | | صحّي, متحمّس, ركّز |
| u17 | 7 | | وقع, ضرب, حرق, سرق, اختفى, عمرك, قتل |
| u18 | 1 | ترك | |
| u19 | 6 | أبداً, ما حدا, كلّ إشي, تذكّر, خسارة | ولا ... ولا |
| u20 | 15 | أوّل مبارح, الشتا, فندق, الطقس, شتا, شمس, الشهر الجاي, السنة الجاية, علطول, شتّى, قرّر, برّا البلاد | مستقبل, غالبا, تخيّل |
| u21 | 34 | حوالين, أكتر, أقلّ, نفس, شبّ, بشع, سريع, بطيء, مختلف, قوي, غني, لبس, اختار, فرجى, انتقل, عمارة, خفيف, تقيل, مريح, غريب, مليان, واطي, شخص, أشخاص | سمين, عالي, بيضحّك, غبي, مميّز, مملّ, إنسان, ظبط, أسوأ, طول |
| u22 | 8 | لحالي, كلّهم, بعض, ختيار, عادةً, عاش, انولد, مدّة | |
| u23 | 11 | سهل, صعب, مهمّ, جرّب, محتاج, مفروض, استعمل | إذن, دبّر حاله, أكّد, مناسب |
| u24 | 19 | بدال, لو, حتّى, تاني, تالت, العالم, بلّش, بلد, مشان, لهيك, كمّل, إحكيلي عن حالك, حاول | خاصّ, شخصي, شخصيّة, هدف, وأنا, حرب |
| u25 | 12 | برافو, مرحبتين, نهارك سعيد, متأسف, ما صار إشي, منحكي, منلتقي, بتعمل معروف, أغلبك, نشكر الله | تصرّف, احترم |
| u26 | 3 | ضيف, ضلّ, عزم | |
| u27 | 5 | احتفل | مناسبة, جوّ, دين, متديّن |
| u28 | 17 | مزبوط, صدّق, مثلاً, على فكرة, بالزبط | فضّل, قارن, حقيقة, فايدة, أثّر, اعتبر, ضدّ, منطقي, معيّن, رئيسي, عدل, معقّد |
| u29 | 8 | إذا, غيّر, مش مهمّ | اشتكى, قبل, خدمة, نصيحة, مفيد |
| u30 | 1 | | نكتة |
| u33 | 1 | | عمل حالو |
| u34 | 6 | | دفش, لمس, آمن, رفع, حذّر, غصب |

Twelve more Oxford core rows are planned for PR #330's units: إلّا إذا in u36; لخبط, محرج, شجّع, طنّش and تعامل مع in
u38; اعترف, يا ترى, هرب and سياسة in u41; أساسي and يا دوب in u42.

## 5. The proven level

`readLevelVocab` (`tools/build-packs/src/build.ts`) leaves the extension rows out of the bundle, so
`packages/core/src/progress/proven.ts` counts core words only (ADR 0035 §4) with no change of its own. The ceiling is
the furthest toward the level a learner can show today: taught words over all words, over the 90% that proves a level.

| Level | Before: rows, taught, ceiling | The level list sorted | With the Oxford core rows |
|---|---|---|---|
| A1 | 184, 184, 100% | 184, 184, 100% | 184, 184, 100% |
| A2 | 448, 327, 81% | 358, 268, 83% | 414, 268, 72% |
| B1 | 334, 105, 35% | 219, 73, 37% | 267, 73, 30% |

- **A2 could not be proven before and cannot be yet.** 146 of its core words wait for a catch-up lesson and 41 may
  stay untaught, so the lessons must teach at least 105 of them, about 18 lessons: 98 of the 146 are in u17–u24, 27 in
  u02–u16 and 21 after u24 (§3). Until then the 56 Oxford core rows lower A2's ceiling from 83% to 72%: a learner who
  has proven every taught A2 word shows 72% of the way, where the old list showed 81%. Ben chose this on 2026-12-05
  over keeping the 56 rows out of the file until their lessons are written (358 rows, 55 of the 90 waiting words to
  teach, about 10 lessons, a ceiling of 83%): the list says everything A2 needs, as B1's planned words already count
  against B1 (ADR 0027).
- **B1** waits for u35–u42, as before.

## 6. The close calls

Extension words that are close to core, and core words that are close to extension. Each list is for Ben to overrule.

**The level list, extension but close**

- Time and numbers: الربيع, الخريف (spring, autumn; الصيف and الشتا are core); رابع to عاشر (fourth to tenth; first to
  third are core).
- The foods the lessons of u09–u10 use most: رز, بيض, جبنة, ملح, بندورة, خيار (rice, eggs, cheese, salt, tomato,
  cucumber); كبّاية, صحن (glass, plate).
- Things and places: قلم (pen), كندرة, قميص (shoes, shirt), أصفر (yellow), جامع, كنيسة (mosque, church), جبل
  (mountain), هوا (wind, air), كيس (bag), علبة (box), نار (fire).
- The body: تمّ, دان, سنّ (mouth, ear, tooth).
- Leisure: سبح, غنّى (swim, sing), كورة (ball, football), اتمرّن (work out).
- People: حفيد (grandchild), متقاعد (retired), شريك (partner), عريس, عروس (groom, bride), حما, حماة (father-in-law,
  mother-in-law), مطلّق, أرمل (divorced, widowed).
- Verbs: صلّى (pray), داق (taste), ناول (hand over), وصف (describe), ربّى (raise a child), ولدت (gave birth), قدّم
  (submit), جدّد (renew).
- Feelings and work: شعور, مشاعر (feeling, feelings), همّ (worry), نفسيّة (mood), مقابلة (interview), تدريب (training),
  موافقة (approval).
- Nature and trips: شجرة, وردة, سما, قمر (tree, flower, sky, moon), فصل (season), سايح (tourist), حدود (border).

**The level list, core but close**

حليب (milk: with سكّر in the café set; u03 teaches it and nine other lessons review it), سوّاق (driver), the five
colours, وجّ and شعر (face, hair), صايم (fasting), عنيد (stubborn), غيران (jealous), فخور (proud), متوتّر (tense), مفاجأة
(surprise), سرّ (secret), خبّى (hide), استلف and ديّن (borrow, lend), أعزب (single), طلّق (divorce).

**The Oxford rows, extension but close**

- Places and things: زاوية (corner), اتّجاه (direction), درج (stairs), متر (metre), فراطة (coins, change), قنّينة
  (bottle), قايمة (list), مكنة (machine), جهاز (device), زبالة (garbage).
- Adjectives: حقيقي (real), مفضّل (favourite), محظوظ (lucky), مخيف (scary), ضيّق (narrow), غامق (dark, of a colour), طازة
  (fresh), حارّ (spicy), محكي (spoken), تقليدي (traditional), مؤدّب (polite), كريم (generous).
- Verbs: رفض (refuse), اقترح (suggest), أقنع (convince), استوعب (grasp), شكّ (doubt), دعم (support), حوّل (refer,
  transfer), انضمّ (join), نطّ (jump), نرفز (annoy), خوّف (frighten), تحسّن (get better; حسّن is core).
- Nouns: نجاح (success), واجب (duty), اختيار (choice), ردّة فعل (reaction), نقاش (discussion), مرض (illness), جندي
  (soldier), شعب (a people), اقتصاد (economy).
- Function words: يا ... يا (either ... or; ولّا says it), قليل لمّا (rarely), ما عندي مانع (I don't mind).

**The Oxford rows, core but close**

أجنبي (foreign), دورة (course), تجربة (experience), متحمّس (excited), سرق (steal), قتل (kill), حرب (war), مميّز (special),
خاصّ (own, private), شخصيّة (personality), قارن (compare), مفيد (useful), نكتة (joke), عمل حالو (pretend), آمن (safe),
رفع (raise), حذّر (warn), محرج (embarrassing), طنّش (ignore), تعامل مع (treat), هرب (escape), أساسي (basic), يا دوب
(hardly).

## 7. The teacher's third pass (PR #357)

PR #357 adds 108 rows from the teacher's notebook. They are not in this branch, so they are not marked; this is the
sort's call for each, to apply when that PR and this one meet (a row without `extra` counts as core).

**Core (40):** أهل, درس, نوع, أنواع, باقي, ما عدا, أغنية, قطع, حابب, ذكي, مشهور, قدرت, صار لازم, ثاني يوم, الأخير, فـ, جيش,
نهارك أسعد, وإيديك, ريحة, يهودي, مشوّق, نصح, بشكل عام, أغلب, طريقة, نادى على, ببيّن, عايش, مجموعة, مجتمع, دروس, مواضيع,
كلمات, أسئلة, امتحانات, إشيا, أعياد, نتايج, من وأنا.

**Extension (68):** تعارف, ترجمة, تحلاية, بسطة, مشتريات, شو اليوم, وجه الصبح, على بين, شو بتعمل بحياتك, إيطالي, علم الحاسوب,
روحة, رجعة, كيلومتر, دار, أثاث, مرتّب, حيوان أليف, سلّم, بستان, فضّى, ركبة, كفّ إجر, بالمرّة, رايق, كالعادة, زيّ ما لازم, بداية,
سنة جديدة مباركة, كنيس, ليلة العيد, رمز, رموز, عروض, هدوء, مركز الثقافة, رواق, غفر, ممتع, زواج, دهب, بدا, أساس, جمع, جمّع,
جمل (sentences), أجوبة, تمارين, لوح, مدرسة ابتدائيّة, مدرسة إعداديّة, مدرسة ثانويّة, شركا, جمل (camel), ظلّ, مغارة, وزن,
دهنيّات, نسبة, ضعف, تدريبات, دكتور عام, استشار, أوجاع, رئيس الحكومة, مصدر, سلسلة, صنوبر.

Close among the extension words: شو اليوم and شو بتعمل بحياتك (compositions of taught words), على بين (meanwhile),
بالمرّة (at all), كالعادة (as usual), زيّ ما لازم (properly), بداية (beginning), ممتع (enjoyable), زواج (marriage; عرس is
core), بدا (began; بلّش is core), أساس (basis; أساسي is core), جمع (collect), ظلّ (shade), دار (house; بيت is core).
Close among the core words: جيش (army), يهودي (Jewish), مشهور (famous), ريحة (smell), مجتمع (society), نتايج (results).

## 8. The released lessons

**Catch-up lessons that teach mostly extension words** (ADR 0035 §3 moves such a lesson from `lessons` to `extras`
once no path lesson depends on it):

| Lesson | Extension words | Core words it also teaches | Its words in other lessons |
|---|---|---|---|
| u09.l7 "על השולחן" | 5 of 6: صحن, كبّاية, معلقة, شوكة, سكّينة | حامي (an A1 row and an A2 row) | صحن in u34.l3; حامي in u09.l10 and u34.l6 |
| u12.l8 "מקצועות במשפחה" | 4 of 6: محامي, شرطي, طبّاخ, بيّاع | كلّ (an A1 row), موظّف | بيّاع in u33.l6; كلّ in u12.l9 |
| u16.l10 "הגוף, נזלת ושיעול" | 5 of 7: مناخير, إصبع, رشح, قحّة, إسعاف | وجّ, جسم | قحّة in u32.l2 and u32.l5 |

None of the three can move as it is. Each also teaches core words, and its lesson is the only one that introduces
them; two are A1 rows (حامي, كلّ), so moving the lesson would leave A1 with a core word the path does not teach. The
move needs content work first: a path lesson that introduces the core words (the extension lesson then reviews them),
and the three later lessons that review صحن, بيّاع and قحّة no longer testing them.

**Exactly half, so they stay:** u09.l10 "מרק, דבש ויין" (شوربة, عسل, نبيذ; core بارد, وجبة, أكلة) and u16.l11 "מרגיש
ומתאמן" (بتمرّن; core حاسس حالي).

**Lessons the units were written with** (ADR 0035 §3 does not move them; for information): u34.l4 "מקלובה של אום סמיר"
(six of six new words; u34.l6, l7 and l13 review them), u32.l5 "אנטיביוטיקה וזריקה" (three of five), and u09.l4 "מה
אוהבים לאכול", a grammar lesson whose four example nouns (ملح, زيت, بصل, ثوم) are extension words.

**Lessons not merged yet:** the catch-up lessons of PR #358 (the teacher's words) and of the branch
`claude/catchup-u13-u29` were written before the sort. A lesson there whose words are mostly extension words belongs
under `extras`.

**Units not released yet.** The level list plans mostly extension words for four of the units PR #330 has written:

| Unit | Planned rows | Core | Extension |
|---|---|---|---|
| u39 עבודה ופרנסה | 37 | 12 | 25 |
| u40 משפחה מורחבת ומעגל החיים | 39 | 10 | 29 |
| u50 סידורים ובירוקרטיה | 40 | 15 | 25 |
| u51 טיולים ומזג אוויר | 40 | 11 | 29 |

The other planned units are mostly core: u35 24 of 29, u36 27 of 29, u37 23 of 24, u38 27 of 39, u41 14 of 14, u42 7 of
7. By ADR 0035 §1 the path through the four teaches their conversation tools and core words, and most of their
vocabulary lessons are extension lessons. The unit templates (`delegation/unit-pack/FORMAT.md`,
`delegation/templates/unit-spec.md`) still tell a unit to teach every word planned for it.

**What the path's test rule checks** (ADR 0035 §3, a validator rule still to write). The ADR first said that a path
lesson never tests an extension item unless the same lesson introduces it. Of the 90 lexicon items that only extension
rows name, 37 are reviewed by a released lesson other than the one that introduces them: 86 uses in 44 lessons (رز in
nine lessons, بندورة in seven, تقرير in six, جبنة in five). A rule on "an item of an `extra: true` row" would fail all
44. These words are introduced on the path and their lessons stay there, so a learner on the path has met them. The
rule that protects the learner is narrower, and §3 states it since its amendment of 2026-12-05, made on this count: a
path lesson does not test an item that only extension lessons introduce.

**Update, 2026-12-16.** A fourth catch-up lesson of mostly extension words reached the path after the sort: u20.l9
"עונות וחופשה" (4 of 5: ربيع, خريف, جبل, ثلج; core فندق), written on 2026-11-29 and released on 2026-12-13 (1.10.94).
The table above counted a word's uses by item id only. Counted by the Arabic of the exercises, and with the units
written and not released yet (PR #330), more depends on the four:

| Lesson | Path lessons that use its extension words |
|---|---|
| u09.l7 | u10.l7 (a dialogue with all five), u21.l5, u34.l3; u44.l1 and u44.l8 (صحن, ten exercises and tip cards) |
| u12.l8 | the stories u13.l6, u14.l6 and u33.l6; u45.l2 and u45.l8 (طبّاخ) |
| u16.l10 | u32.l2 and u32.l5 (قحّة) |
| u20.l9 | u20.l10 (جبل); 13 of the 15 path lessons of u51 (جبل, ثلج, ربيع, خريف) |

A trial move of u09.l7 and u20.l9 to `extras` fails the validator in u21.l5, u44.l8 and u51.l1 to l4. So the four
stay on the path, and so do the four lessons the units were written with (u09.l4, u32.l5, u34.l4, u35.l8).
`content/reference/path-extension-lessons.yaml` lists the eight with what keeps each one, and the validator now
rejects any other lesson of the path that teaches mostly extension words (docs/05 §3). Five lessons on branches meet
that rule when they reach main: u21.l7, u24.l7, u27.l7 and u27.l8 (`claude/catchup-u13-u29`) and u40.l5 (PR #330).

## 9. What is left

- Ben's word on the close calls (§6), and on the 21 A2 core rows of the level list that wait in units after u24 (§3).
  Decided: the Oxford core rows count in their level now (Ben, 2026-12-05; §5).
- PR #357's rows get their marks (§7) when it meets this branch. PR #330 turns `plan` rows of u35–u51 into `items`
  rows: the `extra: true` marks stay on them, and an Oxford extension row planned for one of its units becomes a
  `catchUp` row there.
- The path's catch-up lessons for the 184 core rows (§4). A2's come first: at least 105 of its 146 waiting words,
  about 18 lessons, before A2 can be proven (§5).
- The three lessons of §8 and the content work each needs before it moves.
- `tools/importance` still reads every row with `items`, so an extension word keeps the tier of its level.
- The unit templates, and what PR #330 does with u39, u40, u50 and u51 (§8).
- The rest of open item D25: `extras` in the unit schema and the bundle, the validator rule of §8, the extension area,
  the speaking tasks and the level map.
