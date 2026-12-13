# Ben's Arabic teacher: the lesson of 2026-12-02, third pass (2026-12-02)

Source: her lesson notebook, the Google Doc Ben shared again on 2026-12-02 ("עדכון עם עוד מילים ומשפטים"). Read whole
(10 tabs, the last one empty). The update adds her lesson of 2026-12-02 to the tab "Words from the lesson": 25 words and
2 sentences, mostly on fitness and diet. This pass matches the notebook the way [the notebook match of
2026-11-28](native-teacher-notebook-2026-11-28.md) did (§1 there), against `main` (369717d1) and against the two open
branches that add Arabic: PR #330 (u35–u51, `claude/project-thread-gci6zl` at 2e91c7fc) and the catch-up lessons
(`claude/catchup-u13-u29` at 1a091e79). The notebook is not copied into the repository (it holds Ben's own sentences).

Ben's answer the same day decides where her words go: "כל מילה שתיכנס במקומה הנכון בקורס. אינני מבין איך יש שם כל כך
הרבה מילים שהאפליקציה לא תכננה בכלל ללמד?" Every word of the notebook that no unit teaches now has a place, in the unit
whose topic it belongs to, written units included (§5), and every later pass does the same in its own PR (ADR 0030 §5,
amended).

## 1. Method

- Every lexicon item that is not `native_approved` (words and chunks; frames and grammar items left out) was compared
  with every line of the notebook, with the vowel marks removed and the hamza spellings of alif merged, as a whole word
  or phrase, also behind ال and the one-letter prefixes.
- Each match was read against her line by the rule of the earlier passes: an item is marked only when the notebook
  gives the form **with its meaning** (a gloss, a table row, or a sentence she translated), every form of an "A / B"
  item is there, and the meaning is the item's meaning (ADR 0030 §1). A form a model derives from one of her rules
  does not count (ADR 0030 §4).
- The mark covers the Arabic form and its meaning only, not the transliteration, the clip or the sentences.
- Then every line of the notebook (about 370 entries, the older tabs included) was sorted by hand: taught on `main` or
  a branch; another form of a taught word (§4); a word no unit teaches (§5, a row in the level list); or no row, with
  the reason (§6).

## 2. What her notes support

### Marked on `main` (4 items)

With the 176 of the earlier passes, the course has 180 native-approved items. Listed in
[native-approved.md](../native-approved.md).

| Item | First taught | Taught form | Her note |
|---|---|---|---|
| `w.taree2` | u13.l8 | طريق | 2026-12-02: طَريق "a physical road", beside طَريقة "a way (method)" |
| `w.jism` | u16.l10 | جسم | 2026-12-02: جِسِم "body" |
| `c.ba3d_bukra` | u20.l4 | بعد بكرا | "Time and weekdays": מחרתיים, بَعِد بُكرا. The pass of 2026-11-28 did not record it |
| `w.lamma` | u24.l3 | لمّا | 2026-12-02: لَمّا "when". On 2026-11-28 it was only in an untranslated sentence (لَمّا كان عُمري 12) |

### On branches not merged yet (43 items)

These items exist only on a branch, so this PR cannot mark them. The PR that brings each branch to `main` marks them
(`reviewStatus: native_approved`, `reviewedBy: teacher-galilee`, a row in native-approved.md): open item I58.

The catch-up lessons, `claude/catchup-u13-u29` (30):

| Item | First taught | Form | Her note (tab) |
|---|---|---|---|
| `c.kull_ishi` | u19.l7 | كلّ إشي | "How are you and getting to know someone": كُلشي: كُل + إشي, "everything" |
| `c.arrart` | u20.l10 | قرّرت | "Words from the lesson", 2026-12-02 |
| `c.awwal_mbareh` | u20.l10 | أوّل مبارح | "Time and weekdays" |
| `w.taaiyye` | u21.l7 | طاقية | "The definite article" |
| `w.aqall` | u21.l9 | أقلّ | "Question words" |
| `w.ashkhaas` | u21.l12 | أشخاص | "Words from the lesson", 2026-11-02 |
| `w.shakhs` | u21.l12 | شخص | "Words from the lesson", 2026-11-02 |
| `w.waati` | u21.l12 | واطي / واطية | "Words from the lesson": واطي, and واطيِة in her translated sentence of 2026-12-02 |
| `w.sa3b` | u23.l7 | صعب | "Words from the lesson" |
| `w.sahl` | u23.l7 | سهل | "Words from the lesson" (classroom table: هوَيِّن / سَهِل) |
| `w.taalet` | u24.l7 | ثالث | "Sounds" |
| `c.haawalt` | u24.l10 | حاولت | "Time and weekdays", a translated homework sentence |
| `c.marhabtein` | u25.l7 | مرحبتين | "Greetings and courtesy" |
| `c.mnihki` | u25.l7 | منحكي | "Greetings and courtesy" |
| `c.mniltqi` | u25.l7 | منلتقي | "Greetings and courtesy" |
| `c.naharak_sa3eed` | u25.l7 | نهارك سعيد / نهارِك سعيد | "Greetings and courtesy" |
| `c.ma_saar_ishi` | u25.l8 | ما صار إشي | "Greetings and courtesy" |
| `c.nushkur_allah` | u25.l8 | نشكر الله | "How are you and getting to know someone" |
| `w.mit2asef` | u25.l8 | متأسف / متأسفة | "Greetings and courtesy" (مِتْأسِّف\ة) |
| `c.3eed_il3arsh` | u27.l7 | عيد العرش | "Holidays" |
| `c.raas_issane` | u27.l7 | راس السنة | "Holidays" |
| `c.yom_ilghufraan` | u27.l7 | يوم الغفران | "Holidays" |
| `w.m3aayade` | u27.l7 | معايدة | "Holidays" |
| `c.ihtafalna` | u27.l8 | احتفلنا | "Time and weekdays", a translated homework sentence |
| `c.salla` | u27.l8 | صلّى | "Holidays" |
| `w.salaa` | u27.l8 | صلاة | "Holidays" |
| `w.mazboot` | u28.l7 | مزبوط | "Words from the lesson" (classroom table) |
| `c.bizzabt` | u28.l8 | بالزبط | "Words from the lesson" (classroom table) |
| `w.raa2e3` | u28.l8 | رائع / رائعة | "Words from the lesson" (classroom table) |
| `w.iza` | u29.l7 | إذا | "Sounds" |

PR #330, `claude/project-thread-gci6zl` (13):

| Item | First taught | Form | Her note (tab) |
|---|---|---|---|
| `w.natiije` | u36.l9 | نتيجة | "Words from the lesson", 2026-12-02 (نَتيجِة - نَتايِج) |
| `c.bdawwer_3ala_shughol` | u39.l1 | بدوّر على شغل | "How are you and getting to know someone" |
| `w.sneen` | u42.l2 | سنين | "Time and weekdays" |
| `c.ta3allamt` | u43.l1 | تعلّمت | "Time and weekdays" (يوم الأثنين تعلّمت عربي, translated) |
| `c.rattabt` | u43.l3 | رتّبت | "Time and weekdays", a translated homework sentence |
| `c.shu_ya3ni_hal_kilme` | u45.l5 | شو يعني هاي الكلمة؟ | "Words from the lesson" (classroom table) |
| `c.bilzabt` | u46.l2 | بالزبط | "Words from the lesson" (classroom table) |
| `c.3ala_fikra` | u46.l3 | على فكرة | "Words from the lesson" (classroom table) |
| `w.a2all` | u47.l4 | أقلّ | "Question words" |
| `w.tullaab` | u49.l2 | طلّاب | "Pronouns" (a translated sentence) |
| `w.ayyaam` | u49.l5 | أيّام | "Time and weekdays" |
| `w.kart` | u50.l2 | كرت | "Question words" |
| `w.hdood` | u51.l10 | حدود | "Question words" |

`c.3ala_fikra` is on both branches under the same id, and so is `w.mazboot` (on PR #330 it is مزبوط / مزبوطة, not
marked); `c.bizzabt` and `c.bilzabt`, `w.aqall` and `w.a2all` are one word under two ids. When both branches are on
`main`, each is one item, marked.

### Looked at and not marked

| Item | Why not |
|---|---|
| `c.hutt` (حطّ / حطّي), `c.jarrib` (PR #330) | Her حَطّ "put" and جَرّب "tried" are the past; the items are the imperative. |
| `f.zayy_X` | A frame. |
| `c.ballasht`, `c.bta3mal_ma3roof`, `c.ihkeeli_3an_haalak` (catch-up), `c.ihkeeli_3an_halak` and `c.bshoofak` (PR #330), `w.mazboot` on PR #330 (مزبوط / مزبوطة) | She writes one form of two (حالَك with a note that ـِك is the feminine ending is still one form). |
| `c.kammil`, `c.kammalt` | Her كَمِّل is an exercise heading ("complete the sentences") and منكمّل "we continue". |
| `w.law`, `w.taani`, `c.bakoon`, `c.ihkeeli`, `c.keef_eljaw`, `w.kutub`, `w.sabab`, `w.leile`, `w.naashef`, `w.shams` | Only inside another phrase (لو سمحت, ثاني يوم, سلسلة كتب, لنفس السبب, ليلة العيد, نبيذ ناشف), in an untranslated sentence, or as an example with no gloss. |
| `w.3ard`, `w.asli` (PR #330) | Another meaning: her عَرض is "a show" (PR #330's is "an offer"), her أصلي is "my origin" (PR #330's is "original"). |

## 3. The lesson of 2026-12-02 against the course

| Her line | The course |
|---|---|
| كَمان "more" | `w.kaman` (u02), approved in the first pass |
| كَالعادِة "as usual" | New: catch-up lesson of u22 (habits in the past, beside بالعادة) |
| حاوَل\جَرّب "tried" | حاولت is `c.haawalt` (catch-up, §2); `c.jarrib` is the imperative |
| لَمّا "when" | `w.lamma` (u24): marked |
| حَطّ "put" | `c.hutt` (u14) is the imperative: not marked |
| شورَبَة "soup" | `w.shorba` (u09), approved |
| تَدريبات "workouts" | New: U52 |
| ضُعُف "weakness" | New: U52 |
| قرّرت "I decided" | `c.arrart` (catch-up, §2) |
| عادَةً "usually" | `w.bil3aade` بالعادة (catch-up, u22.l7), عادة accepted and hear-also (§4) |
| بَبَيِّن "I look (tired, ill)" | New: u38 (feelings, PR #330) |
| صار لازِم "it is time to" | New: catch-up lesson of u23 (צריך, יכול, מותר) |
| وَزِن "weight" | New: U52 |
| دُهنِيّات "fats" | New: U52 |
| طَريق "a road" | `w.taree2` (u13): marked |
| طَريقة "a way, a method" | New: catch-up lesson of u34 (instructions: the way to do something) |
| جيش "army" | New: catch-up lesson of u24 (a short story about myself) |
| مِن وأنا "since I was…" | New: U57 (memories) |
| نَتيجِة - نَتايِج "result, results" | نتيجة is `w.natiije` (PR #330, §2); the plural نتايج: U52 |
| جِسِم "body" | `w.jism` (u16): marked |
| زَي\مِثِل "like" | `f.zayy_X` (u21, a frame); her مثل is the course's متل (`w.mitl`, PR #330, u46.l2) in another spelling (§4) |
| باقي "the rest" | New: catch-up lesson of u10 (the market: the rest, the change) |
| زَي مَلازِم "as it should be" | New, as زيّ ما لازم: catch-up lesson of u23 |
| مْرَتَّب "tidy" | New: catch-up lesson of u14 (home) |
| بِدايِة "beginning" | New: catch-up lesson of u24 |

Her two sentences are about her training plan:

- قرّرت إنُه لازم أركُض مرتين بالأسبوع 6 كيلومتر لَحَد مَتِخلص ال "دييتا" "I decided I have to run 6 km twice a week
  until the diet is over": إنُه is the course's إنّو, أركض a form of `c.barkod` (u12), لحد ما is `c.la7add_ma` (PR #330,
  u37), تخلص "it ends" the verb of `w.khalas` خلص (u10), كيلومتر a new word for the catch-up lesson of u13 (distances).
  "Diet" is T8.
- بدي نسبِة دُهنِيّات واطيِة "I want a low fat percentage": نسبة and دهنيّات are U52 words, واطية is `w.waati`.

## 4. Where her forms differ

Numbered after T1–T7 of the notebook match. Nothing taught was replaced (ADR 0024; a taught form changes only with a
second source, [sources.md](../sources.md)).

### Questions and proposals

| Id | Her notebook | The course | Proposal |
|---|---|---|---|
| T8 | "Diet" left in Hebrew, in quotes: ال "دييتا" (2026-12-02) | No word for "diet" | Native question (backlog N14). U52 talks about weight and training without the word until she answers |
| T9 | ما قدِريت "I couldn't" (2026-11-11) | بقدر / ما بقدر (u23); no past yet | Native question (N14): is قدريت general, or the Galilee's beside ما قدرت? The catch-up lesson of u23 that teaches قدرت accepts both |
| T10 | مَلان "full" (2026-11-02) | مليان / مليانة (`w.malyaan`, catch-up u21.l12) | Accept ملان in answers and add it as hear-also; مليان stays taught |
| T11 | السّنِة الجاي "next year" (no ـة on الجاي) | السنة الجاية (`c.issane_eljaye`, catch-up u20.l11) | Accept and add as hear-also |
| T12 | بَريّة البلاد "abroad" | برّا البلاد (`c.barra_lblaad`, catch-up u20.l11 and PR #330 u36.l4; the catch-up item asks in a `TODO(native)` whether it is the everyday phrase) | Accept and add as hear-also. Neither branch is on `main`, so a branch may teach her form instead, which would make the item native-approved |
| T13 | صَديقة "a friend (f)", صديقنا, انا وزوجي in her sentences | صاحب / صاحبة and جوز are taught; صديق, صديقة and زوج are their `msaContrast` ("written") | Native question (N14): does she say صديق and زوجي in everyday speech, or write them in class? The contrasts stay until she answers |
| — | عادَةً "usually" | بالعادة taught, عادة accepted and hear-also (catch-up u22.l7; its `TODO(native)` asks whether both are common) | Half an answer: she says عادةً. No change |
| — | مِثِل "like", ظَهِر "back", زَي مَلازِم, بعد الضهر, غَذا, and the classical spellings هذا, كثير, صغير, ذهب | متل (u46), ضهر (u16), زيّ ما لازم, بعد الظهر (u11), غدا (u09), and هاد, كتير, زغير, دهب | Spelling only. Answer matching already takes ث for ت, ذ for د and ظ for ض |
| — | سِنِة, السّنِة "year" | `w.sana` is סִנֶה since 1.9.59 (her سِنِة) | The catch-up lines of u20.l11 and u27.l7 (السنة الجاية, راس السنة) write אִסַּנֶה, and PR #330's u39.l10 and u40.l10 write סַנֶה. A change of `heTranslit` changes the clip key, so it is the branches' call |

### Her other forms, now accepted and shown

On `main`, in this PR: each form is an accepted answer (`acceptedVariants`) and is shown as heard also (`hearAlso`, no
clip), except where the row says otherwise. The taught form stays.

| Her form | The course's item | |
|---|---|---|
| كيف إنت؟ "how are you", to a man and a woman alike | `c.keefak` كيفَك / كيفِك (u01) | |
| فِش مُشكِلِة "there's no problem" | `c.mish_mushkile` مش مشكلة (u30) | |
| يسَلّم إيديك / إيديكِ | `c.tislam_iidak` يسلمو إيديك (u25) | |
| دير بالك عحالك "take care" | `c.deer_baalak` دير بالك (u34) | hear-also only (a longer phrase) |
| أدّي (قَدّي) "how much" (what is not counted) | `w.addesh` قدّيش (u06) | hear-also only (a short form) |
| عَشِنُّه (عشان + إنُّه) "because" | `c.laannu` لأنّو (u08) | hear-also only, as عشان إنّو |
| حَدّ "next to" (also "border") | `w.jamb` جنب (u13) | |
| البَرّاد "the fridge" | `w.tallaaje` ثلّاجة (u14) | |
| النور "the light" (her article tab) | `w.daw` ضو (u14) | |
| مَصارش إشي "nothing happened" | ما صار إشي (`c.ma_saar_ishi`, catch-up u25.l8) | Answer matching now takes ما shortened to م before any word, in Arabic and in transliteration (مصارش, as it took مبحكيش and مكنش; `answer-match/dialect-variants.ts`, docs/05 "Spoken variants"). Second pass G4 accepted the ش negation everywhere |

On the branches (their threads add them; open item I58):

| Her form | Item | Branch |
|---|---|---|
| مَلان (T10) | `w.malyaan` مليان | catch-up |
| السّنِة الجاي (T11) | `c.issane_eljaye` السنة الجاية | catch-up |
| بَريّة البلاد (T12) | `c.barra_lblaad` برّا البلاد | both |
| هوَيِّن "easy" | `w.sahl` سهل, whose hear-also has هيّن | catch-up |
| الشّاب "the young man" | `w.shabb` شبّ | both (the same id) |
| غيمة "a cloud" | `w.gheem` (catch-up), `w.ghaym` (PR #330) غيم: one word under two ids | both |
| صحاب "friends" (بحكي مع صحاب) | `w.ashaab` أصحاب | PR #330 |
| قَطَع\قَلَط "crossed" | قطع is a new row (§5); قلط goes with it as hear-also | the catch-up lesson of u13 |

## 5. Where every new word goes

108 words get a row in `content/reference/level-vocab.yaml`, in the unit whose topic they belong to. The level is the
word's difficulty, not its unit's. The lesson that teaches a word sets its spelling and transliteration (her forms
first, ADR 0030), and teaches a plural with its singular.

- A unit already released: a **catch-up lesson** teaches it (`catchUp`, ADR 0023: a new lesson, never a change to the
  lessons learners have done).
- A unit of u35–u51, which PR #330 writes: that branch teaches it, or moves the row on purpose, before it merges
  (`plan`; on `main` the validator lets the row wait, and on the branch it fails until the word is taught).
- A unit not written yet: it waits there (`plan`), and docs/07 §5 lists it.

The rows are 17 words of her lesson of 2026-12-02 (§3, the two sentences included), the 16 of her lessons of 2026-11-11
and 2026-11-25 that the [notebook match](native-teacher-notebook-2026-11-28.md) left waiting (§4 there), وجه الصبح and
على بين, which Ben decided on 2026-11-03 to teach (second pass G10), and 73 from her older tabs and lessons.

### Catch-up lessons in released units (66)

| Unit | Words |
|---|---|
| u02 נעים להכיר | تعارف (B1) |
| u07 המשפחה | أهل "parents, family" (A1) |
| u08 שאלות של כל יום (learning Arabic) | درس "a lesson" (A2), ترجمة (B1) |
| u09 אוכל ושתייה | تحلاية "dessert" (B1; she writes تِحلاي) |
| u10 במכולת ובשוק | نوع (A2), أنواع, بسطة "a stall", مشتريات "shopping", باقي "the rest" (B1) |
| u11 זמן וימים | شو اليوم؟ (A2), وجه الصبح, على بين, ما عدا "except" (B1) |
| u12 מה עושים בחיים? | شو بتعمل بحياتك؟ (A2), أغنية, the singular of the taught أغاني (A2; she writes الغُنّاي, N14), إيطالي, علم الحاسوب "computer science" (B1) |
| u13 תחבורה וכיוונים | روحة, رجعة "the way there, the way back", قطع "crossed", كيلومتر (B1) |
| u14 בבית ובעבודה | دار "a home, a flat", أثاث, مرتّب, حيوان أليف (B1), سلّم "a ladder", بستان (B2) |
| u15 בטלפון ובוואטסאפ | فضّى "freed (time)" (B1; second pass G8 بفضّي) |
| u16 בריאות והרגשות | ركبة, كفّ إجر (B1) |
| u19 שלילה בכל הזמנים | بالمرّة "(not) at all" (B1) |
| u20 מה תעשה מחר? | حابب "would like to" (B1) |
| u21 לתאר אנשים ומקומות | ذكي (A2), مشهور, رايق (B1) |
| u22 הייתי / היה לי | كالعادة (B1) |
| u23 צריך, יכול, מותר | قدرت "I could" (A2; T9), صار لازم, زيّ ما لازم (B1) |
| u24 סיפור קצר על עצמי | ثاني يوم "the next day" (A2), بداية, الأخير, فـ "so", جيش (B1) |
| u25 ברכות ונימוסים | نهارك أسعد (the reply to نهارك سعيد), وإيديك (the reply to يسلمو إيديك) (A2) |
| u26 אירוח וביקורים | ريحة "a smell" (B1) |
| u27 חגים ואירועים | سنة جديدة مباركة, كنيس, يهودي (A2), ليلة العيد, رمز / رموز, عروض "shows", هدوء, مركز الثقافة (B1), رواق "calm", غفر "forgave (God)" (B2) |
| u28 הבעת דעה | مشوّق, ممتع (her words for "interesting", with حلو), نصح "recommended", بشكل عام, أغلب "most" (B1) |
| u34 הוראות ואיסורים | طريقة "a way, a method", نادى على "called (someone)" (B1) |

Who writes them: the catch-up thread (`claude/catchup-u13-u29`) has the 46 in u13–u28; the 20 in u02, u07–u12 and u34
have no thread yet.

### Units PR #330 writes (28)

| Unit | Words |
|---|---|
| u38 רגשות ויחסים | ببيّن "I look (tired, ill)" (B1) |
| u40 משפחה מורחבת ומעגל החיים | زواج, دهب "gold" (B1) |
| u42 כמה זמן? התחיל, המשיך, הפסיק | بدا "began" (her منبدا, بديت), عايش "living", أساس "the basis" (B1) |
| u45 לנחש מילים מהשורש | the root ج.م.ع: مجموعة, جمع "gathered" (B1+), جمّع "amassed", مجتمع "society" (B2) |
| u49 רבים שבורים | دروس, مواضيع, جمل "sentences", كلمات, أسئلة, أجوبة, تمارين, امتحانات, إشيا, أعياد, شركا "flatmates, partners", لوح "a board", and the three schools: مدرسة ابتدائيّة, إعداديّة, ثانويّة (B1+) |
| u51 טיולים ומזג אוויר | جمل "a camel", ظلّ "shade", مغارة "a cave" (B1+) |

PR #330 already teaches عزف (`c.ba3zif`, u42.l5), one of the rows below that wait for a catch-up lesson: the row
becomes `items: [c.ba3zif]` there.

### Units not written yet (14)

| Unit | Words |
|---|---|
| U52 בריאות מתקדם, with the new sub-topic "כושר, משקל ותזונה" (docs/07 §5) | وزن, دهنيّات, نسبة, ضعف, تدريبات, نتايج, دكتور عام, استشار, أوجاع (B1+) |
| U57 זיכרונות | من وأنا "since I was" (B2) |
| U60 מדיה, כדורגל וסדרות, with the sub-topic news (docs/07 §5) | رئيس الحكومة, مصدر "a source (of news)", سلسلة "a series (of books), a chain" (B2) |
| U61 תהליכים, מתכונים ומטבח | صنوبر "pine nuts" (B2) |

### Rows that already waited

Eleven B1 rows from her notes of October and November wait for catch-up lessons that no branch has written: عرض "a
show", فرقة موسيقيّة, مباشر, طلب السماح (u27), خلفيّة, جودة (u28), حلقة, عزف (u12), جزيرة (u13), مدّة (u22), أغلبك (u25).
Nine of them are in the catch-up thread's units; حلقة and عزف are in u12.

### What it does to the levels

A level is proven when 90% of its words are proven (`packages/core/src/progress/proven.ts`), so a word that no lesson
teaches yet counts against it.

- A1 (185 words) has one waiting word, أهل: 167 proven words still prove A1.
- B1 (399 words once PR #330 is on `main`) would have 59 words waiting for catch-up lessons (48 new, 11 older) and can
  miss 39: no learner proves B1 until at least 20 of them are taught. 43 of the 59 are in the catch-up thread's units.
- A2 already waits on the catch-up branch (121 words); this pass adds 13, which that branch does not cover.
- B2 has four waiting words (سلّم, بستان, رواق, غفر) of 29; it is ten units away.

## 6. Words that get no row

| Kind | Her words | Why |
|---|---|---|
| Names | بِن, هرتسليا, بيت شيمش, يافا and نُطُق (series), الرّوابي, فرج سليمان, دولينجو, ميكروسوفت, الجامعة المفتوحة | Names of people, places, shows and companies |
| Headings and grammar terms | ضَمائِر, التّعريف, أدَوات الأستِفهام, قراءة, كَمِّل الجُمَل | The titles of her tabs and exercises |
| Forms the course accepts by rule | راح (future), ما بَحكيش, مَكَنش, بِشتِغلوش, فِش, مَصارش, هَداك / الماضي, كيف حالك, جُمعة "week" | Second pass G3–G6 and §4 above |
| Forms of taught words | مِنكَمِّل, مِنبدا, مِنترجِم, كيف بِقولو, بتِعرف, مشيت, لبسنا, حضّرنا, حضرت, سافروا, ما شفته, بتحبّيها, فهمتهن, إلتَقى مع, أضَلّ, توكُل, تِخلص, عيلتا, أبوك, and the possessives of her pronoun tab | A person, tense or ending of a word the course teaches |
| Phrases of taught words | طالب مدرسة, أي لُغَة بتِحكي؟, كيف بتفكّر…؟, ممكن تِرجعي على…؟, لحدّ وينتا, لنفس السبب, عشانه, وإنت كمان, مش حاسس منيح, بحب أعزف, لعند (PR #330, u40) | Every word is taught (or, for عزف, has a row) |
| Sound plurals of taught words | حلقات, مسلسلات | Taught with the singular |
| The written form beside the spoken one | نِهايِة الأسبوع (she marks it "literary"; the course teaches آخر الأسبوع), هَل (she writes that it is dropped where it can be, as the course does), حاسوب "a computer" (`w.kompyuter` contrast; علم الحاسوب has a row) | The course teaches the spoken form |
| "Diet" | ال "دييتا" | No Arabic word in her notes (T8) |

## 7. Limits

- One speaker, one region (ADR 0030 §3).
- A course word she writes in another spelling is found only when the difference is a vowel mark or a hamza; the
  differences of §4 were found by hand.
- The branches were matched as they stood on 2026-12-02 (the commits above). An item they add later is matched by
  the next pass.
- The rows of §5 are placeholders until a lesson teaches the word: their Arabic is her spelling or the course's usual
  one, and the level is a model's estimate, like the rest of the list (ADR 0022).
