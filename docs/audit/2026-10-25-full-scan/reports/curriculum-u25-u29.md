# Curriculum audit: u25–u29 (Section 4: courtesy, hosting, holidays, opinions, requests)

Read-only audit, 2026-10-24. Every file in scope was read: `content/units/u25-*` … `u29-*` (unit.yaml + l1–l6), `content/lexicon/items.u25.yaml` … `items.u29.yaml`, `content/characters.yaml`, `tools/tts-eleven/voices.json`, and `docs/curriculum/u25.md` (in full) plus the section outlines, item tables and open questions of u26–u29.md. Cross-checked against CLAUDE.md hard rules, docs/04 §2–§5/§7, docs/05 §3, ADRs 0014/0015/0019/0020/0021, `docs/open-items.md` (local and origin/main), `docs/plans/2026-10-audit.md` (nothing about u25+; it predates Section 4) and `docs/curriculum/audit/native-teacher-2026-10-23.md`.

**Which "main".** The local checkout `main` is c78e4bbb (1.9.66) and is **67 commits behind `origin/main`** (095d2684, 1.9.80). In scope, origin/main changes only hints and a few `say` lines (ADR 0021 / I31: u25.l3, u26.l3, u26.l5, u27.l5, u28.l5, u29.l3, u29.l5 converted, "(מדברים עם גבר/אישה)" dropped where a name is given, `speaker:` added to three story/lesson question audios, `alsoAccept` بلا/بدون سكّر in u26). Findings below were re-checked against origin/main; findings fixed there are left out. Line numbers are from local main; where a line only exists on origin/main this is said.

**Validator.** `node tools/validate-content/index.mjs content --json`: 0 errors. In scope on local main: 7 ADR 0021 coverage warnings (all fixed on origin/main), 1 "no listening exercise" (u28.l2, still on origin/main), 65 heTranslit-mismatch warnings. The mismatches are all expected tool misses (نعيما/شكرا/طبعا read with tanween -an, إن شاء الله written as one word, بأهله read -o, construct سلطة→سلطت, بعتذر/إذا with z as chosen, لو سمحتِ -ti, بالآخر with long ā); none is a real transliteration error.

**Overall.** The Arabic is consistently Palestinian; I found no MSA outside `msaContrast`, no Egyptian/Gulf forms (one spelling doubt, اتجوّز), and the dialect choices (ق = א, ث = t, ذ = d, ج = ž) are applied everywhere. ة endings follow the teacher's rule throughout. Lesson structure holds: ≤ 7 new items, 14–16 exercises (real_life 11–15), stories match ADR 0014 (12 lines, 4 checks, two speakers, ≤ 2 narrator lines), `say_he_to_ar` coverage per ADR 0019 (l2 ≥ 1, l3–l5 2–3 each, about a third recall earlier units), every lesson has `titleHe`, no « ». The real problems are in how gendered lexicon items behave for a **female learner** in generated reviews, a few gender errors in explanations, missing `alsoAccept` on recall lines, and items that are introduced but never practised.

Severity counts: **critical 0 · high 2 · medium 9 · low 18 · nit 4** (33 findings).

---

## Findings

### CD-01 · `الله يرحمو / الله يرحمها` uses byGender for the dead person's gender, so female learners are taught "الله يرحمها" for "זיכרונו לברכה"
- **Severity:** high · **Confidence:** high · **NEW**
- **Location:** `content/lexicon/items.u27.yaml:525-541` (`c.allah_yir7amo`)
- **Evidence:** `byGender: { m: الله يرحمو, f: الله يرحمها }`, `he: [זיכרונו לברכה, זיכרונה לברכה]`. docs/05 §2 line 43: byGender = "addressee-gender forms", resolved by the learner's gender. `practice/generate.ts` `askedForm`: a byGender item is asked as "its text and `he[0]`".
- **Why it matters:** For every female learner, a generated review (listen_select / translate_select / say_he_to_ar once stable) pairs **"זיכרונו לברכה" with الله يرحمها** (and plays that clip): she is taught to say "may God have mercy on her" about a man. Her intro card shows the feminine form first as well. In a condolence this is a real social error, the opposite of the unit's goal.
- **Best fix:** Drop `byGender`; write it as an "A / B" item the N5 convention already handles: `ar: الله يرحمو / الله يرحمها`, `heTranslit: אַלְלַה יִרְחַמוֹ / אַלְלַה יִרְחַמְהַא`, `he: ["זיכרונו לברכה / זיכרונה לברכה"]` (askedForm then asks the first form with "זיכרונו לברכה", and the second form keeps its own Hebrew). Or split it into two items. The lesson texts that use it (u27.l5) are explicit sentences and need no change. Then sweep the course for other byGender items whose m/f is a third person (see CD-06).

### CD-02 · `توفّى / توفّت` has the same defect: female learners get "توفّت" for "הוא נפטר"
- **Severity:** high · **Confidence:** high · **NEW**
- **Location:** `content/lexicon/items.u27.yaml:461-477` (`c.itwaffa`)
- **Evidence:** `byGender: { m: توفّى, f: توفّت }`, `he: [הוא נפטר, היא נפטרה]`.
- **Why it matters:** For a female learner, a generated review asks "הוא נפטר" and expects/plays توفّت ("she died"). This teaches the wrong verb agreement in a sensitive context.
- **Best fix:** `ar: توفّى / توفّت`, `heTranslit: תְוַפַּא / תְוַפַּת`, no byGender, `he: ["הוא נפטר / היא נפטרה"]`. (The spoken form اتوفّى is still the open u27 TODO 12; needs native check.)

### CD-03 · u26.l4 tip card: the female guest addresses the male host in the feminine
- **Severity:** medium · **Confidence:** high · **NEW**
- **Location:** `content/units/u26-hosting-visits/l4.yaml:256-263`
- **Evidence:** "האורחת מסרבת קודם בנימוס: {ar:لا تغلّبي حالِك}. **המארח** מתעקש: {ar:ما بصير! والله لازم تشربي}."
- **Why it matters:** This is the tip that teaches that the ending follows the *addressee* (the next exercise, the what_would_you_say, tests exactly that). The guest says تغلّبي to a man, so the tip models the very agreement error the lesson drills against.
- **Best fix:** Make the host female: "**המארחת מתעקשת**: {ar:ما بصير! والله لازم تشربي}" (guest f → host f: لا تغلّبي حالِك ✓; host f → guest f: تشربي ✓). Or keep a male host and write "האורחת מסרבת: {ar:لا تغلّب حالك}".

### CD-04 · Dialogue `say` recall lines (ADR 0021) reject the obvious Arabic for their Hebrew hint
- **Severity:** medium · **Confidence:** high (that it is rejected); medium on each alternative's naturalness · **NEW** (I31 covers coverage, not answer lists)
- **Location / evidence (hint → only accepted answer):**
  - u25.l3 last learner line (origin/main; local l3.yaml:172-177): 'תודה, כרים!' → يسلمو يا كريم!. **شكرا يا كريم!** is the first thing a learner says for "תודה" and is rejected (شكرا is not an `acceptedVariant` of `c.yislamo`).
  - u25.l5:101-102: 'אהלן, אבו סמיר! טוב שחזרת בשלום!' → أهلين يا أبو سمير! …. "אהלן" reads as **أهلا**, which is rejected.
  - u29.l5 (origin/main, local l5.yaml:132-137): 'אתה יכול לדבר עם המנהל, בבקשה? זה דחוף!' → ممكن تحكي مع المدير، لو سمحت؟ ضروري!. u29.l4's grammar tip teaches **بتقدر تحكي** for exactly "אתה יכול…"; it is rejected, as is the لو سمحت-first order.
  - u28.l5 (origin/main, local l5.yaml:131-136): 'רעיון טוב! אבל שמעתי שזה יקר מאוד.' → فكرة حلوة! بس سمعت إنّو غالي كتير. "فكرة منيحة" and "كتير غالي" (word order the course accepts elsewhere, u28.l1/l2 alsoAccept) are rejected.
  - u27.l5 (origin/main, local l5.yaml:369-374): 'אתה צריך משהו?' → بدّك إشي؟; بدّك شي؟ (شي is taught, `w.shi`) is rejected.
  - u29.l5 (origin/main): 'בוקר אור. חם מאוד כאן! …' → … شوب كتير هون!; حرّ كتير (the hear-also of `w.shob`) is rejected.
- **Why it matters:** `say` lines grade like `say_he_to_ar` (`sayLineExercise` → `sayHeToArAsTypeAr`): only `text` + `alsoAccept` + lexicon `acceptedVariants`. A correct recall marked wrong re-queues the whole dialogue (ADR 0021 §3) and erodes trust, the class of report already seen in u22/u25.
- **Best fix:** add `alsoAccept` per line, e.g. u25.l3: `شكرا يا كريم!` (שֻכְּרַן יַא כַּרִים!), `يسلمو!`; u25.l5: `أهلا يا أبو سمير! الحمد لله على السلامة!` (אַהְלַן יַא אַבּוּ סַמִיר! …); u29.l5: `بتقدر تحكي مع المدير، لو سمحت؟ ضروري!` (בְּתִאְדַר תִחְכִּי …), `لو سمحت، ممكن تحكي مع المدير؟ ضروري!`; u28.l5: `فكرة منيحة! بس سمعت إنّو غالي كتير.`, `… كتير غالي.`; u27.l5: `بدّك شي؟` (בִּדַּכּ שִי?); u29.l5: `… حرّ كتير هون! …`.

### CD-05 · "ممكن الحساب، الله يخلّيك؟" accepts only one word order, although the course itself teaches the other
- **Severity:** medium · **Confidence:** high · **KNOWN** (report "u25.l5 tile_build #5 (×2)", marked fixed in 1.9.66 by rewording the prompt; the order problem remains)
- **Location:** `u25-greetings-courtesy/l5.yaml:57-64` (tile_build), `u29-requests-complaints/l1.yaml:136-140` (say_he_to_ar)
- **Evidence:** no `alsoAccept`. `matchTiles` compares the normalized whole string (only the بس reordering is built in). u29.l1's own tip teaches "הכי חם: {ar:الله يخلّيك، ممكن تساعدني؟}", with الله يخلّيك first.
- **Why it matters:** A learner who follows u29's model (or natural speech) and builds or says الله يخلّيك، ممكن الحساب؟ is marked wrong. That is a plausible cause of the two unexplained reports, which a prompt rewording does not fix.
- **Best fix:** add `alsoAccept: [{ar: "الله يخلّيك، ممكن الحساب؟", heTranslit: "אַלְלַה יְח'ַלִּיכּ, מֻמְכִּן אִלְחִסַאב?"}]` to both exercises.

### CD-06 · Referent-gendered words use byGender, so generated reviews pair a masculine Hebrew prompt with a feminine Arabic answer for female learners
- **Severity:** medium · **Confidence:** high (mechanism); the pattern also exists before u25 (e.g. `w.kbeer` he[0] "גדול") · **NEW**
- **Location:** `items.u29.yaml` `w.jaar` (72-90, he[0] "שכן"), `w.mista3jil` (94-112, "ממהר"), `w.3atlaan` (175-192, "מקולקל (לא עובד)"), `w.kharbaan` (217-235, "שבור"), `w.shaghghaal` (196-213), `w.maqtoo3` (520-537); `items.u27.yaml` `w.saayem` ("צם / צמה" is fine); `items.u25.yaml` `w.zameel` and `w.mudeer` are fine (one "A / B" Hebrew string).
- **Evidence:** byGender is resolved by learner gender; askedForm uses `he[0]`. A female learner is asked "שכן" and shown/played جارة, "מקולקל" → عطلانة.
- **Why it matters:** For things (an air conditioner, a phone) the gender belongs to the noun, not the learner; for people it belongs to the referent. The reveal and clip contradict the prompt. Grading accepts both forms, so this is a teaching error, not a scoring error.
- **Best fix:** Use gendered Hebrew markup that resolves the same way, `he: ["{שכן|שכנה}"]`, `"{ממהר|ממהרת}"`, `"{מקולקל|מקולקלת} (לא עובד)"`, `"{שבור|שבורה}"`, or write the Hebrew as one "A / B" string as `w.zameel` does. Better for objects: drop byGender (`عطلان / عطلانة` as "A / B" with "מקולקל / מקולקלת"). Worth a course-wide sweep with a cheap agent (memory: "fix all occurrences").

### CD-07 · `أنا معك / أنا معكِ` (and `البقيّة بحياتك`) mix two gender axes: the Hebrew marks the speaker, the Arabic the addressee
- **Severity:** medium · **Confidence:** high · **NEW**
- **Location:** `items.u28.yaml:165-182` (`c.ana_ma3ak`: he "אני {מסכים|מסכימה} איתך"); `items.u27.yaml:483-500` (`c.elbaqiyye_b7ayatak`: he "משתתף בצערך / משתתפת בצערך")
- **Why it matters:** Both are resolved by the learner's gender, so a female learner is drilled "אני מסכימה איתך" → **أنا معكِ** (with you, feminine) whatever the addressee, and she sees "משתתפת" next to بحياتِك as if the Arabic -ik were *her* gender. u28.l2's what_would_you_say teaches correctly that معكِ depends on the addressee; the generated reviews then teach the opposite.
- **Best fix:** `c.ana_ma3ak`: he "אני איתך (=מסכים/ה), לגבר / לאישה" with the Arabic as "A / B" (no byGender), or keep byGender and make the Hebrew addressee-gendered and speaker-neutral: "{אני איתך (לגבר)|אני איתך (לאישה)}". `c.elbaqiyye_b7ayatak`: he "משתתפים בצערך (לגבר) / בצערך (לאישה)", or "{משתתף|משתתפת} בצערך" marked as the learner's own gender, with the Arabic form chosen by addressee in exercises.

### CD-08 · "תודה על הארוחה" vs "תודה על האוכל": the recall prompt does not separate سفرة دايمة from يسلمو إيديك
- **Severity:** medium · **Confidence:** medium · **NEW**
- **Location:** `u25-greetings-courtesy/l2.yaml:242-246` (say_he_to_ar "תודה על הארוחה (אחרי שאכלת אצל מישהו)" → سفرة دايمة! only); also the u25.l5 `say` line 'לא, תודה. תודה על הארוחה!' (l5.yaml:169-174)
- **Evidence:** `c.tislam_iidak` he[0] "תודה על האוכל (למי שבישל)". Both thank the host after eating.
- **Why it matters:** يسلمو إيديك is a correct answer to "thanks for the meal" at someone's home, and it is rejected; the difference is one Hebrew word.
- **Best fix:** Make the prompt point at the formula: "תודה על הארוחה (הברכה 'שהשולחן תמיד יהיה ערוך')", or add `alsoAccept` يسلمو إيديك! / يسلمو إيديكِ! (and لأ، شكرا. يسلمو إيديك! on the say line).

### CD-09 · u27.l3 birthday speak_respond rejects the birthday wish the unit teaches
- **Severity:** medium · **Confidence:** high · **NEW**
- **Location:** `u27-holidays-events/l3.yaml:395-406`
- **Evidence:** expected: عيد ميلاد سعيد!, عيد ميلاد سعيد يا جودي!, كلّ عام وإنتِ بخير!. The u27.l1 tip says كلّ عام وإنتو بخير is "for every holiday … יום הולדת", and the l3 tip says "ביום הולדת מאחלים عيد ميلاد سعيد או **كلّ عام وإنتو بخير**". Only an untaught variant, وإنتِ, is accepted.
- **Why it matters:** The taught formula is marked wrong in a speaking task.
- **Best fix:** add expected `كلّ عام وإنتو بخير!` (כֻּלּ עַאם וּאִנְתוּ בִּח'ֵיר!) and `كلّ عام وإنتو بخير يا جودي!`.

### CD-10 · Two new items are introduced and never practised in any graded exercise
- **Severity:** medium · **Confidence:** high (script over every non-intro exercise of u25–u29) · **NEW** (for saafart the spec says "bank only", a deliberate choice)
- **Location:** `c.balash_t3azzib_halak` (u26.l4, intro only; the unit grammarTip mentions it), `c.saafart` (u25.l3, intro only)
- **Why it matters:** An item counts toward the ≤ 7 load and enters the SRS with no in-unit retrieval; its first test is a context-free generated review. Several more items get a single graded use (w.jaame3, c.nseet, c.t7ammamt, c.hada_ra2yi, w.taslee7, w.maqtoo3, c.allah_yishfeek, c.3eed_eladha, c.3eed_elfis7). That is acceptable but thin.
- **Best fix:** u26.l4: put بلاش تعذّبي حالِك as a correct option or an `alsoAccept` in the what_would_you_say / tile (to Umm Samir), or a listen_select. u25.l3: a listen_select "سافرت مع عيلتي أسبوع." (from spec C7). Or drop both from `newItems` and leave them as hear-also.

### CD-11 · u26–u29's ~80 open native questions are not indexed in open-items
- **Severity:** medium (process) · **Confidence:** high · **NEW**
- **Location:** `content/units/u26-hosting-visits/unit.yaml:1-20` (20 TODOs), `u27…/unit.yaml:1-17` (17), `u28…/unit.yaml:1-23` (23), `u29…/unit.yaml:1-23` (23); `docs/open-items.md` has K35 for u25 only (local and origin/main).
- **Why it matters:** The open-items rule ("add a row when you leave something open") is the only index the native-review sessions use. Units already released (1.9.61–1.9.64) carry undecided Arabic: بعتذر z/d, إذا iza/ida, اتجوّز, توفّى/اتوفّى, عرس ʕurs/ʕirs, the u26 coffee/sugar terms, and so on.
- **Best fix:** add K36–K39 (one row per unit, pointing at the unit.yaml TODO block and spec §11), as K35 does for u25.

### CD-12 · The 3rd-person suffix -o is spelled two ways, even in the same expression
- **Severity:** low · **Confidence:** high · **KNOWN** (u25 TODO 10 / K35 q10 and u26 TODO 6 ask each spelling separately; the cross-unit conflict is not stated)
- **Location:** `items.u26.yaml:216-221` منوّر بأهله vs `items.u25.yaml:487-498` وإنتَ من أهلو; `u29…/l6.yaml:237` وعنده next to معو (u29.l5:140), شكلو, رأيو, إلو (u28).
- **Why it matters:** The same word, أهل + -o, has two spellings a unit apart; reading practice is inconsistent and ElevenLabs needs a respelling for one of them.
- **Best fix:** One decision for the course (§3.3 "WhatsApp of an educated speaker"): either ـو everywhere in this suffix (منوّر بأهلو, وعندو) or ـه everywhere. The heTranslit (אַהְלוֹ, עִנְדוֹ) is already the same either way. Needs native check of the preferred spelling.

### CD-13 · صحّتين is written without its shadda in u25–u27
- **Severity:** low · **Confidence:** high · **NEW**
- **Location:** 14 lines: u25 l2 (×6), l5, l6 (×3), unit.yaml; u26 l5 (×3); u27 l2. Lexicon `c.sahhteen` = صحّتين (items.u09.yaml:318), and u29.l6 also writes صحّتين.
- **Why it matters:** docs/04 §3.3: "שדה (ّ) תמיד". The unit spells a recycled item differently from the lexicon and from u09/u29.
- **Best fix:** صحتين → صحّتين. Check whether the ElevenLabs clip keys change with the shadda (if the key is text-based, re-apply the existing takes under the new key; no new audio should be needed).

### CD-14 · u29.l6 glosses صحّتين over coffee as "לבריאות", which contradicts u25's taught split
- **Severity:** low · **Confidence:** medium · **NEW** · needs native check
- **Location:** `u29-requests-complaints/l6.yaml:357-365`
- **Evidence:** phrase "صحّتين!" → "לבריאות! (על הקפה)". The u25.l2 tip: "למי שאוכל אומרים صحتين … למי ששתה … صحّة: לבריאות".
- **Why it matters:** It contradicts what the learner was taught four units earlier. In real speech صحّتين over a drink is common, so the problem is the gloss, not the Arabic.
- **Best fix:** gloss "בתיאבון! (גם על שתייה)", or have Abu Samir say صحّة! (needs native check which is more natural over coffee).

### CD-15 · The feminine-addressee kasra is placed in two different places
- **Severity:** low · **Confidence:** high · **KNOWN** in part (K35 q1 asks ـكِ vs ـكي; the placement inconsistency is NEW)
- **Location:** kasra on ك: يعطيكِ، يعافيكِ، قلبكِ، إيديكِ (u25), فيكِ (u27), معكِ، رأيكِ (u28). Kasra on the consonant before ك: بيتِك، حالِك، يهمِّك (u26/u28/u29), عندِك (u27), يسلمِك (u25, the same unit as قلبكِ).
- **Why it matters:** -ik (kasra before ك) is the spoken form; kasra on ك reads as -ki (MSA, or the Galilee -ki). Readers get mixed signals, and `tools/tts-eleven` needed a special "-ik rule" to cope.
- **Best fix:** Standardize on the spoken placement (قلبِك، يعطيكِ stays as is only if the vowel really is -ki after ī). Decide with the native reviewer together with K35 q1.

### CD-16 · Select exercises whose right and wrong options differ only by one kasra
- **Severity:** low · **Confidence:** high · **NEW** (I12 is a related recognition class)
- **Location:** `u28-opinions/l1.yaml:101-111` (صح، معكِ حق. vs صح، معك حق.), `l2.yaml:215-227` (أنا معك… vs أنا معكِ…), `l3.yaml:139-152` dialogue select (ولا يهمِّك vs ولا يهمّك).
- **Why it matters:** At T0 (transliteration hidden) the choice turns on spotting one small diacritic; the exercise tests eyesight, not knowledge of addressee agreement. u26.l4 does it well (تغلّبي vs تغلّب differ by a letter).
- **Best fix:** Make the gender visible in more than the diacritic: add the vocative (معك حق يا كريم vs معكِ حق يا سميرة as wrong for the situation), or use audio options, or the -ki/-ik decision of CD-15.

### CD-17 · u25.l6 story gloss "וגם אני חזרתי היום" implies Samira also came back
- **Severity:** low · **Confidence:** high · **NEW**
- **Location:** `u25-greetings-courtesy/l6.yaml:271-279`
- **Evidence:** "وأنا رجعت اليوم" → "וגם אני חזרתי היום". It is Samira's first day; nobody else returned.
- **Best fix:** "ואני חזרתי היום".

### CD-18 · u25.l5: an order in Abu Samir's café ends with the home-host formula سفرة دايمة
- **Severity:** low · **Confidence:** medium · **KNOWN** in part (K35 q15 asks about من عيوني in his restaurant) · needs native check
- **Location:** `u25-greetings-courtesy/l5.yaml:91-174`; characters.yaml: Abu Samir owns a grocery and café.
- **Why it matters:** The learner orders hummus ("الله يخلّيك"), the tile asks for "الحساب", and then thanks with سفرة دايمة, which is said to a host at home. The scene mixes customer and guest.
- **Best fix:** Set the dialogue explicitly at Abu Samir's home ("ארוחת צהריים בבית של אבו סמיר"; Umm Samir's salad fits), or replace سفرة دايمة with يسلمو إيديك / الله يخلّيك if it stays a café.

### CD-19 · u25.l6 makes Samira a working nurse; characters.yaml says nursing student
- **Severity:** low · **Confidence:** high · **KNOWN (K34)**, which lists u16/l5 and u23/l6 only
- **Location:** `u25-greetings-courtesy/l6.yaml:231-241` ("سميرة ممرّضة جديدة في المستشفى. اليوم أوّل يوم شغل.")
- **Best fix:** Add u25.l6 to K34. Either update `characters.yaml` (graduated / works as a nurse from Section 4) or frame the story as her first day of hospital *training* (أوّل يوم تدريب, needs a new item, so updating the character is simpler).

### CD-20 · u27.l2 has the learner offer coffee to a fasting colleague, which the unit's culture card advises against
- **Severity:** low · **Confidence:** high · **NEW**
- **Location:** `u27-holidays-events/l2.yaml:178-190`; unit.yaml:88-93 ("מנומס לא להציע להם קפה").
- **Best fix:** "{שכחת|שכחת} שעכשיו רמדאן, ו{הצעת|הצעת} קפה לעמית…", so the exercise models the slip and its repair.

### CD-21 · u27.l4 listen_select: trivial right after the tile, with an instruction inside an option
- **Severity:** low · **Confidence:** high · **NEW**
- **Location:** `u27-holidays-events/l4.yaml:96-105`
- **Evidence:** It plays the sentence just built in the tile_build before it; the distractors are the next three say_he_to_ar prompts, one of them "בקרוב אצלך! (מדברים עם אישה)".
- **Best fix:** Move it before the tile, and use near-miss distractors: "אחי התחתן, ולא הייתה מסיבה.", "אחי יתחתן, ותהיה מסיבה גדולה.", "אחותי התחתנה, והייתה מסיבה קטנה."

### CD-22 · listen_type answers lack the common chat spellings
- **Severity:** low · **Confidence:** medium (whether the normalizer joins عن جد → عنجد was not verified) · **NEW**
- **Location:** `u28/l3.yaml:184-189` (عن جدّ؟ … → also عنجد), `u26/l3.yaml:204-207` (ع الريحة → also عالريحة, على الريحة), `u29/l3.yaml:186-189` (معلش → also معليش), `u26/l5.yaml:209-212` (منشوفكم → also بنشوفكم, the item's hear-also).
- **Best fix:** add them to `answers` (or teach the normalizer that ع ال = عال = على ال).

### CD-23 · u28.l2 has no listening exercise
- **Severity:** low · **Confidence:** high · **NEW** (validator warning, still on origin/main, not in open-items)
- **Location:** `u28-opinions/l2.yaml`
- **Best fix:** Convert the second tile or add a listen_select of "صح، بس المطعم غالي كتير." with the options "נכון, אבל המסעדה יקרה מאוד / להפך, המסעדה זולה / אתה צודק במאה אחוז / בכנות, האוכל לא טוב".

### CD-24 · Dialogue tiles with a movable time word have no `alsoAccept`
- **Severity:** low · **Confidence:** high · **NEW**
- **Location:** `u27/l5.yaml:331-339` (رح أجي على العزا بكرا. ← بكرا رح أجي على العزا. is natural); `u28/l5.yaml:77-85` (يلّا، اتّفقنا! بكرا الساعة وحدة. ← …الساعة وحدة بكرا.).
- **Best fix:** add the reordered sentence as `alsoAccept` (other tiles in these units already do this).

### CD-25 · The new u29.l3 `say` line gives no cue that the target is feminine
- **Severity:** low · **Confidence:** medium · **NEW** (origin/main only)
- **Location:** origin/main `u29-requests-complaints/l3.yaml` (local 149-154): hint 'תודה רבה! לילה טוב.' → شكرا كتير! تصبحي على خير.
- **Why it matters:** With speaking off, a learner who types تصبح على خير is marked wrong, and the hint gives no gender (the old hint had "(מדברים עם אישה)"). The dialogue speaker is the only cue.
- **Best fix:** put the addressee back in a parenthetical: hint 'תודה רבה! לילה טוב (לסמירה).'.

### CD-26 · Plural hosts are answered in the singular
- **Severity:** low · **Confidence:** medium · **NEW**
- **Location:** `u26/l5.yaml:188-208` (promptHe "המארחים אומרים לך תודה שבאת"; expected الله يخلّيك / يخلّيكِ only)
- **Best fix:** add `الله يخلّيكم.` (אַלְלַה יְח'ַלִּיכֻּם) and `الله يخلّيكم. منشوفكم!`; or make the prompt singular ("אם סמיר אומרת לך…").

### CD-27 · اتجوّز: the spelling and pronunciation look Egyptian
- **Severity:** low · **Confidence:** medium · **KNOWN** (u27 TODO 8; not indexed, see CD-11) · needs native check
- **Location:** `items.u27.yaml:414-424` (`c.itjawwaz`, אִתְג'ַוַּז), used in u27.l4 and u28.l4.
- **Why it matters:** The common Palestinian spelling is تجوّز (tjawwaz, תְג'ַוַּז); the prothetic it- is typical of Cairene اتجوّز. Course rule 1 bans Egyptian forms. The prothetic vowel does occur in Levantine speech too, hence "needs native check".
- **Best fix:** If the native confirms: `تجوّز`, heTranslit `תְג'ַוַּז`, with اتجوّز as hear-also; ElevenLabs retakes for the changed lines.

### CD-28 · Spec drift in docs/curriculum
- **Severity:** low · **Confidence:** high · **NEW**
- **Location:** `docs/curriculum/u25.md` §3/§7/§10 still show אִנְתַ (changed to אִנְתֶה in 1.9.60) and the old يسلمو إيديك hear-also row; `docs/curriculum/u26.md:30-66` lists `c.allah_ykhalleek` as a u26 new item ("32") though u25.l5 introduces it (items.u26 has 31).
- **Best fix:** Refresh the u25 tables after the teacher changes, and drop `c.allah_ykhalleek` from u26 §3 (count 31).

### CD-29 · u25.l1 tip: wrong literal meaning, and a Hebrew agreement slip
- **Severity:** low · **Confidence:** medium · **NEW**
- **Location:** `u25-greetings-courtesy/l1.yaml:26-33`
- **Evidence:** "(מילולית: 'שאלוהים ייתן לך כוח')": العافية is health / well-being, not strength. Also '"תודה" במקום הזה נשמעת מוזר'.
- **Best fix:** "(מילולית: 'שייתן לך בריאות')", '"תודה" במקום הזה נשמעת מוזרה' (or 'נשמע מוזר').

### CD-30 · Hebrew typos and agreement (nit)
- **Severity:** nit · **Confidence:** high · **NEW**
- **Location / fix:** `u28-opinions/unit.yaml:89` "וויכוח נגמר" → "ויכוח נגמר" (or "והוויכוח נגמר"); `u25…/l5.yaml:43-44` "{ar:الله يخلّيك} היא 'בבקשה' חמה … אומרים **אותו**" → "אותה" (or "הוא … אותו").

### CD-31 · Instruction voice mixes plural imperatives and gendered singular (nit)
- **Severity:** nit · **Confidence:** high · **NEW**
- **Location:** e.g. `u29/l4.yaml:351` "{הסכם|הסכימי} איתו, **ובקשו** ממנו"; `u29/l5.yaml:199` "{ספר|ספרי} לו … **ובקשו**"; u26–u29 hints and speak prompts are mostly "אמרו / ענו / הודו", while u25 uses "{אמור|אמרי}".
- **Best fix:** One style per sentence at least; ideally {m|f} singular throughout (the learner is one person).

### CD-32 · قال with qamats (nit)
- **Severity:** nit · **KNOWN (K30)**
- **Location:** `u28-opinions/unit.yaml:80`, `items.u28.yaml:337` (g.innu), `u28/l4.yaml` (8 lines), `u28/l5.yaml:144`, `u29/l6.yaml:395`: אָאל. It follows `c.aal` (items.u18.yaml:407), so fixing K30 at the source fixes these.

### CD-33 · An unvocalized answersTranslit (nit)
- **Severity:** nit · **NEW**
- **Location:** `u29/l5.yaml:93-94` "אלמי מאטועה מן אצובח". Every other answersTranslit in scope is vocalized; matching strips niqqud, so it is harmless.
- **Best fix:** "אִלְמַיּ מַאְטוּעַה מִן אִצֻּבְּח".

---

## Not findings (checked and fine)
- Dialect: ق=א throughout (אַלְבַּכּ, בִּתַּוְפִיא, מַאְטוּע, מַעְאוּל, אַדֵּיש), ث=t (תַאנְיֶה), ج=ג' everywhere. No MSA outside `msaContrast`; the MSA contrasts chosen (حظّ سعيد، ليلة سعيدة، ما رأيك، أعتقد أنّ، ربّما، لم أكن أعرف، على أيّ حال، اجلس، عزاء) are apt.
- Formulas and their replies are correct and natural: يعطيك العافية→الله يعافيك, صحّة/صحّتين→على قلبك, نعيما→الله ينعم عليك, الحمد لله على السلامة→الله يسلمك, تصبح على خير→وإنتَ من أهلو (تلاقي الخير hear-also), نوّرت→منوّر بأهله, شرّفتنا→الله يخلّيك/الشرف إلنا, رمضان كريم→الله أكرم, مبروك→الله يبارك فيك, عقبال عندك→إن شاء الله, البقيّة بحياتك→حياتك الباقية, plus توطّي الصوت, صارلي ساعة بستنّى, عن جدّ, مية بالمية, ع الريحة / سادة / وسط, لسّا بكّير.
- Culture: the finjan false friend, the refusal-and-insistence etiquette, bringing a gift, the ʕaza (three days, bitter coffee), Ramadan iftar called فطور, العيد الكبير for Adha (Muslims) and Easter (Christians), فصح = Pesach, and saying كلّ عام وإنتو بخير to Jewish colleagues before Rosh Hashana are all accurate and well judged.
- Characters: genders and verb forms agree everywhere (Dr. Nadia ↔ Samira all-feminine; Umm Samir ↔ Abu Samir in u28.l6; Karim to Umm Samir uses تغلّبي). characterVoices from u27 match voices.json (Judy on an adult voice and one female narrator are Ben's decisions).
- Ages and roles: Judy (9) asking what to say on holidays, Samira's brother marrying, Samir's wedding (u28.l6) are consistent with characters.yaml. Open T1 points (Umm Samir's village, Samira as the learner's neighbour, Karim working in Abu Samir's café) are recorded TODOs.

## Branches (read-only)
- **`section4`** exists (local and origin): 59 commits beyond origin/main. It holds **u30 (expressions and slang), u31 (mixed workplace), u32 (clinics and hospitals)**: 21 YAML files, `docs/curriculum/u30-u32.md`, a `course.yaml` hook, the TTS manifest. The u27–u29 ElevenLabs work and lesson titles have already been merged to main. Per A4 the three units wait for Ben's listening (`tts-samples/section4/u30…u32-mark.html`); the gate test blocks any unit with an unapplied clip. Not reviewed here.
- **`claude/catchup-lessons`** exists: 28 commits beyond origin/main (u12 catch-up audio complete, merged with 1.9.80). Pending content: catch-up `l7` lessons for u13–u24 and **u26 (w.dayf, c.3azamt, c.dall), u28, u29 (w.iza, c.biddi_aghayyir, c.mish_muhimm, c.mish_mushkle)**, with lexicon additions (ADR 0023 / I35). They ship unit by unit after Ben approves the audio. Not reviewed here. Note for that work: u29 already teaches إذا inside `c.iza_biddak` (translit אִזַא); the new `w.iza` must use the same reading.

## Improvement ideas
1. **Validator rule:** warn when a byGender item's two forms differ in something other than an addressee suffix or ending (يرحمو/يرحمها, توفّى/توفّت), or when `he[0]` is gendered Hebrew without `{m|f}` markup while `text.byGender` exists (CD-01, 02, 06, 07). Then a cheap-agent sweep of u01–u29 for the same class.
2. **Validator rule:** warn when a new item has no graded (non-intro) use in its unit (CD-10).
3. **Validator rule:** warn when a select exercise's correct option and a distractor normalize to the same string once diacritics are stripped (CD-16).
4. **alsoAccept helper for recall:** when a target contains a lexicon item that has a learned synonym with the same Hebrew (شكرا/يسلمو, أهلا/أهلين, ممكن/بتقدر, شي/إشي), propose that synonym as `alsoAccept` for authored `say_he_to_ar` and `say` lines, as generated reviews already do (`alsoAccepted` in generate.ts) (CD-04, 08).
5. **Order-free polite tags:** let `matchTiles` and typed matching treat a leading or trailing politeness tag (الله يخلّيك، لو سمحت، يا + name) as movable, the way بس reordering is built in (CD-05, 24).
6. **One spelling decision sheet** for the native session: -o suffix ـو/ـه, -ik kasra placement, صحّتين shadda, اتجوّز/تجوّز, إذا iza/ida. Close all five at once and run one ElevenLabs respell pass (CD-12, 13, 15, 27).
7. **Pedagogy:** u25–u29 lean heavily on select-type recognition in l1. A short "situation → choose the formula, then say the reply" chain (two linked exercises) would rehearse the greeting→reply pairs as pairs, which is the core skill of u25–u27.
