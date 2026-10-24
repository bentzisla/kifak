# Curriculum audit: the course as a whole and the lexicon registry (2026-10-24)

Read-only audit. Scope: the whole course (u01–u29), the lexicon registry, scope & sequence against docs/04 §5 and docs/07, frequency coverage, spiral/recall, Hebrew bridge, characters, course statistics. Line-by-line lesson review was left to the per-unit agents.

**Repo state (important).** The local checkout (`main` c78e4bbb, 1.9.66) is **67 commits behind `origin/main`** (1.9.80). `origin/main` adds ADR 0022 (level vocabulary standard, `content/reference/level-vocab.yaml`, 548 A1–A2 words), ADR 0023 (catch-up lessons) and catch-up lessons for u01–u12 (118 new lexicon items, 21 new lessons). I analysed **both**: `generated/content/course.json` (local main) and `origin/main:content` (taken with `git archive` into the scratchpad and loaded straight from YAML). Numbers are from origin/main unless marked "main". NEW/KNOWN tags use origin/main's `docs/open-items.md`, `docs/plans/2026-10-audit.md` and `docs/curriculum/audit/`.

Scripts and raw outputs: `C:\Users\bentz\AppData\Local\Temp\claude\C--dev-ArabicLearning\0c62f7e7-f082-48e3-afd1-52a2e948b8b7\scratchpad\cur-global\` (`usage.mjs`, `stats.mjs`, `verbs.mjs`, `lvmap.mjs`, `dups.mjs`, `bridge.mjs`, `reviewshare.mjs`, `untested.mjs`; outputs `*.txt`, `*-origin.txt`).

Text matching in the scripts normalises Arabic the way core does (marks stripped, alef folded, ة→ه) and allows the prefixes و/ال/ب/ل. So homographs (أكل food / he ate) and clitic forms (سنّي) can cause a few false hits or misses. Every claim below that rests on one item was checked with grep.

## Severity summary

| Severity | Count | IDs |
|---|---|---|
| critical | 0 | |
| high | 3 | CX-01, CX-02, CX-03 |
| medium | 7 | CX-04, CX-05, CX-06, CX-07, CX-08, CX-09, CX-10 |
| low | 7 | CX-11, CX-12, CX-13, CX-14, CX-15, CX-16, CX-17 |
| nit | 2 | CX-18, CX-19 |

---

## Findings

### CX-01 · Importance tiers are inverted across the course: core words sit in tier 5, Section 4 niche words in tier 1–2
- **Severity:** high · **Confidence:** high · **NEW** (related: audit T7 "`--write` overwrites hand-curated tiers", open item I25 "tier 2 below its target")
- **Location:** `content/lexicon/items.*.yaml` `importance`; `tools/importance/src/score.ts`
- **Evidence:** `tools/importance` ranks items by **their own reuse inside the course**: distinct lessons + 2×distinct units + kind bonus. Real-world frequency plays no part. So an item gets a high tier only if later units happened to reuse it, and units that came later had no chance to. The u25–u29 tiers were clearly set another way (hand or unit agent). Mean importance per unit: u21 **4.30** (76% tier ≥4), u23–u24 3.6 (≥52% tier ≥4), u28 **1.97** (81% tier ≤2), u29 **1.68** (97% tier ≤2). Examples:
  - Tier 5 ("rare"): إمّي mother (but أبوي 3), بنت, عيلة, خلص (but يلّا 1), أسبوع, سنة, ناس, ثاني, باب, شبّاك, مطبخ, إيد, عين, لون, all the colours, قصّة, شاطر, ملح.
  - Tier 1–2 in u29: مكيّف 2, فنّي 2, تصليح 2, شوب 2, عطلان 2, خربان 2, مش معقول 1. Grammar items are tier 4–5 except `g.innu` 1 and `g.mumkin_verb` 1.
  - Inside one set: الأحد 2 / الثلاثا 5 / الأربعا 4; خمسة 1 / اتنين 4 / أربعة 4 / تمانية 4.
- **Why it matters:** ADR 0008 §2 makes `importance` the weight for review scheduling, retention targets, warm-up picking and extra practice. So review time now goes to "air conditioner" and "technician" ahead of "mother", "people", "year", "week" and "enough". That works against the vision's principle 3 (frequency first), and it fits I25's finding that tier 2 stays below its target.
- **Best fix:** Re-tier the whole lexicon by **real-world spoken frequency × usefulness**, not by usage in the course:
  1. Seed tiers 1–2 from `level-vocab.yaml` (A1 → 1–2, A2 → 2–3) plus an expert top-300 list of spoken Levantine.
  2. Use course reuse only as a tie-breaker.
  3. Grammar items get one fixed rule.
  4. Make `tools/importance` keep hand tiers (T7) and add a validator warning when a level-vocab A1 word's item is tier ≥4.
  
  Effort M. A native check of the tier-1 list (ADR 0008 already asks for one).

### CX-02 · The present tense (b-imperfect) of the most frequent verbs is never seen: no بعمل, بشوف, بقول, بفهم, باكل, بشرب, بنام, بقعد, no 3rd-person بيروح / بيعمل / بيشوف
- **Severity:** high · **Confidence:** high (grep-verified on origin/main: 0 occurrences of بفهم, بعمل, بشوف in any lesson) · **NEW**
- **Location:** u12 (present tense, docs/04 §5 "full conjugation"), u13, u19; `level-vocab.yaml` verb rows
- **Evidence (`verbs.mjs`, origin/main):** which forms appear for 28 top verbs:

| verb | past 1sg | present 1sg | present 2sg | present 3sg |
|---|---|---|---|---|
| عمل | ✓ | — | ✓ (شو بتعمل) | — |
| شاف | ✓ | — | — | — |
| قال | ✓ | — | — | — |
| فهم | ✓ (ما فهمت) | — (no ما بفهم) | — | — |
| أكل | ✓ | — | — | — |
| شرب | ✓ | — | ✓ | — |
| نام | ✓ | — | — | — |
| إجا | ✓ | — (باجي) | — | u28 only |
| أخد | — | ✓ (u10 catch-up) | — | — |
| جاب, حطّ, خلّى, ضلّ, عطى, دفع, قعد | — | — | — | — |

  The present system is practised with about 8 verbs only (اشتغل, حكى, عرف, حبّ, لعب, طبخ, سبح, سمع, درس). Of these, اشتغل alone has present 1/2/3. The `level-vocab.yaml` verb rows are met by **any** form: `فهم` → `c.ma_fhimt` (past only), `شاف` → `c.shoof` (imperative), `قعد` → `c.uq3od` (imperative), `نام` → `c.nimt` (past). So the standard cannot see this gap.
- **Why it matters:** "I don't understand" (ما بفهم), "what do you do / I do", "I see", "he goes / comes / says" are among the most frequent sentences in everyday speech. After 29 units a learner cannot make the habitual present of the core verbs even though u12 "teaches the system". This goes against the vision's day-3 / week-2 targets and docs/07 §1 rule 3 (the "five helpers" plus verbs).
- **Best fix:**
  1. Add a **verb-form coverage table** to `level-vocab.yaml`: for each A1 verb, the forms required by the end of A1 (present 1sg/2sg/3sg, past 1sg/3sg, subjunctive after بدّي, imperative). Make it a validator warning when a required form appears in no exercise.
  2. Write a catch-up lesson for u12 (or u13) with the present of عمل, شاف, قال, فهم, أكل, شرب, نام, إجا (باجي / بيجي), ending in a dialogue. Recycle بيروح / بيعمل in u13–u24 reviews and stories.
  
  Arabic for the lesson, needs native check: ما بفهم، بشوفك بكرا، شو بتعمل؟ بعمل…، بياكل، بنام بكّير، باجي بكرا. Effort M (2 lessons plus audio).

### CX-03 · Spiral recycling collapses after Section 1, and the catch-up words never reappear after their own lesson
- **Severity:** high · **Confidence:** high (method: item text or id in any later unit's exercises) · **NEW**
- **Location:** whole course; ADR 0023 catch-up lessons (origin/main u01–u12)
- **Evidence:** share of non-grammar items that reappear in authored content in a later unit:

| Section | items | appear in ≥1 later unit | appear in ≥3 later units | mean later units |
|---|---|---|---|---|
| S1 (main) | 185 | 80% | 55% | 5.3 |
| S1 (origin) | 237 | 68% | 46% | 4.5 |
| S2 (origin) | 312 | 51% | 23% | 1.8 |
| S3 | 239 | **48%** | 17% | 1.15 |

  This is not a lack of room: S2 items have 13–20 later units available.
  - Never seen after their own unit (sample): ولد, بنت, اسمو, هناك, شارع, فلوس, the teens, عطشان, بيض, تفاح, نص كيلو, بكفّي, قدّام, اطلع, انزل, وقّف هون, مين معي؟, صورة, نمرة, every body part, زعلان, خايف, عم.
  - 138 items (main) or 228 (origin) occur only in their intro lesson.
  - Every catch-up item on origin/main is in that set: هدول, هداك, شهر, دقيقة, دايما, صاحبي, زلمة, جوزي, مرتي, ألف, جامعة, حدا, كلمة, سؤال, ساكن, مدينة. They appear only in their catch-up lesson and in no later unit, because u13–u29 were written before them. ADR 0023 §4 says later lessons "may" use them, and nothing makes them do so.
- **Why it matters:** docs/04 §1 ("every structure comes back 3 times"), docs/07 §3 (spiral table) and vision principle 6. FSRS reviews and warm-ups do bring items back, but only as isolated item drills. Meeting a word again in a new dialogue or story is what moves it into speaking. A catch-up word met once in a catch-up lesson, then only as flashcards, is the weakest possible acquisition path.
- **Best fix:**
  1. Add a **recycling pass**: for each unit from u13 on, rewrite 2–4 existing sentences per lesson (dialogue lines, tile_build, say_he_to_ar recall targets) to reuse earlier-unit items that have no later use, catch-up words first. Content edits change no schema.
  2. Add a validator **warning**: "item X (tier ≤3) has not appeared in any of the N units after its intro" (N=4), with a course-wide count in the summary.
  3. Use the ADR 0019 one-third recall quota in `say_he_to_ar` to aim at items with zero later use.
  
  Effort L (spread across the unit lanes); the warning is S.

### CX-04 · `level-vocab.yaml` marks words as taught that the mapped item does not teach (different word or different sense)
- **Severity:** medium · **Confidence:** high · **NEW** (related to K36 "list waits for teacher"; K13 for في)
- **Location:** `origin/main:content/reference/level-vocab.yaml`
- **Evidence (`lvmap.mjs`):**
  - **Wrong sense:**
    - `طيّب = בסדר (OK)` → `w.tayyeb`, which teaches only "טוב לב" (u21); the discourse "OK / well" is taught nowhere.
    - `بس = אבל` → `w.bas`, glossed "רק | זה הכל" only, though "but" is used from u21 on.
    - `في = ב-, בתוך` → `w.fi` "יש" (K13).
    - `تاني = שני` → `w.tani` "אחר".
  - **Different word:**
    - `بارد = קר` → `w.bard` "צינון | קור" (a noun). The adjective بارد is in no item and no lesson (0 hits), so "cold water / it's cold" cannot be said.
    - `سخن = חם` → `w.shob` (weather heat).
    - `مليان = שבע` → `w.shbaan` (مليان means "full", not "sated").
    - `برافو = כל הכבוד` → `c.mashallah`.
    - `عاطل = רע` → `c.mish_mneeh`.
    - `كاسة = כוס` → `w.finjan`.
    - `سنان` (plural) → `w.sinn` (singular).
  - The validator (ADR 0022 §3.1) only checks that the ids exist.
- **Why it matters:** ADR 0022 exists to guarantee "a learner at a level knows that level's words". False `items` links hide real gaps, so the guarantee is weaker than it looks.
- **Best fix:**
  1. Fix the rows: `catchUp` for بارد, سخن, برافو, طيّب (OK sense); add the "but" sense to `w.bas` and "OK, well" to `w.tayyeb` or a new `c.tayyeb_ok`.
  2. Add a validator **warning** when no mapped item's normalised `text`, `hearAlso` or `acceptedVariants` contains the row's `ar`, or no `he` contains the row's `he` head word. The script output already lists the ~20 rows to review by hand.
  
  Effort S.

### CX-05 · Items that no graded exercise ever practises (intro card only), and no validator rule for it
- **Severity:** medium · **Confidence:** high for the listed examples (grep) · **NEW**
- **Location:**
  - `w.3een` عين (u16.l1): intro card and `newItems` only.
  - `w.tumm` تمّ (u16.l5): only in a tip.
  - `c.aalu` قالوا (u18.l4): only in a tip.
  - `c.saafart` سافرت (u25.l3): nowhere.
  - `c.3ashaan_shu` عشان شو؟ (u24.l2): nowhere but a TODO.
  - `c.mish_mumkin` (u23.l3): tip example only.
  - Also likely `w.wasat`, `c.3eed_eladha`, `c.tikram`, `w.zameel`.
- **Evidence:** `untested.mjs` lists 28 candidates on main, a few of them false hits from frames with blanks or suffixed forms. 41 items (origin) occur at most twice in all authored content. docs/05 §3 requires "introduced before tested" but not "tested at least once".
- **Why it matters:** the learner sees an intro card and is never asked to retrieve the item in its lesson. The first retrieval happens days later in a generated review, which goes against the retrieval-practice principle of ADR 0016.
- **Best fix:** add a validator error from u01: every `newItems` entry is the target, an option or the prompt of at least one graded exercise in its unit (an `intro_card` does not count). Fix the ~15 real cases (add a match pair or a tile_build). Effort S (rule) + S (content).

### CX-06 · Lessons sit at the 7-new-item cap, and the share of review exercises is far below docs/04 §1's "≥ 60% review"
- **Severity:** medium · **Confidence:** medium-high · **NEW**
- **Location:** all non-story lessons; docs/04 §1 load table
- **Evidence (origin):**
  - Of 145 non-story lessons, **81 (56%) have exactly 7 new items** and 106 (73%) have 6 or more.
  - Intro cards make up 35% of all exercises (974/2795); graded exercises are 57%.
  - A typical L1–L4 lesson is 7 intro cards and 9 graded exercises, so about 1.3 graded exposures per new item inside its own lesson.
  - Only **30%** of graded exercises in non-story lessons contain none of the lesson's new items (20% in L1–L2). Runtime warm-ups (ADR 0019, 3–8 items) add review, but even with 5 warm-ups the share stays near 50%.
  - On origin, u12 now holds 60 new items over 10 lessons.
- **Why it matters:** docs/04 §1 sets "≤ 7 new; ≥ 60% review/integration" as the cognitive-load rule. Running at the cap every lesson, with little in-lesson re-use, makes new items fragile and pushes the burden onto FSRS.
- **Best fix:** treat 7 as a ceiling, not a target. Set a soft target of 5 (validator warning above 6 outside L1), and use the freed slots for integration exercises that combine new items with earlier ones. For future units (u30+), write this into `delegation/templates/lesson-content.md`. Effort S (rule/template); content changes only going forward.

### CX-07 · ~25 frames are a word plus a blank and duplicate a word or chunk item, so the same knowledge is scheduled twice
- **Severity:** medium · **Confidence:** medium (frames are scheduled like any item; whether constituent credit covers both cards was not traced end to end) · **NEW**
- **Location:** lexicon. Pairs that normalise to the same form:

| frame | twin item |
|---|---|
| `f.fi_X` | `w.fi` |
| `f.ween_X` | `w.ween` |
| `f.shu_X` | `w.shu` |
| `f.leesh_X` | `w.leesh` |
| `f.addesh_X` | `w.addesh` |
| `f.keelo_X` | `w.keelo` |
| `f.yom_X` | `w.yom` |
| `f.laazem_X` | `w.laazem` |
| `f.mumkin_X` | `w.mumkin` |
| `f.mamnoo3_X` | `w.mamnoo3` |
| `f.3ashaan_X` | `w.3ashaan` |
| `f.lamma_X` | `w.lamma` |
| `f.nawi_X` | `w.nawi` |
| `f.huwwe_X` | `w.huwwe` |
| `f.ahwe_X` | `w.ahwe` |
| `f.rah_aji_X` | `c.rah_aji` |
| `f.X_inshallah` | `c.inshallah` |
| `f.kaan_endi_X` | `c.kaan_endi` |
| `f.mabrook_X` | `c.mabrook` |
| `f.ba3d_bukra_X` | `c.ba3d_bukra` |
| `f.mish_rah_X` | `c.mish_rah` |
| `f.X_alhamdulillah` | `c.alhamdulillah` |
| `f.w_inta` | `c.w_inta` |
| `f.shu_3milt_X` | `c.shu_3milt_mbareh` |
| `f.eljum3a_illi_fatat_X` | `c.eljum3a_illi_fatat` |

  Plus `f.ana_mood_X` and `f.rah_X` share the Hebrew "אני ___".
- **Why it matters:** each twin takes a warm-up slot and a review card. It also inflates "items learned" and review pressure (ADR 0019) without adding ability. Frames are supposed to teach slot substitution, but "في ___؟" carries nothing beyond في.
- **Best fix:** keep a frame only when its fixed part has two or more tokens or a grammatical pattern (بدّي ___, رايح على ___). For the single-word ones, set `importance: 5` and mark them not scheduled (or merge them into the word item). Add a validator warning for a frame whose fixed part equals another item's form. Effort M (engine flag or lexicon edits; check constituent credit first).

### CX-08 · Glosses that are wrong, or collide with another item's meaning
- **Severity:** medium · **Confidence:** high · **NEW**, except في (KNOWN K13), زعلان (KNOWN K27), ماشي الحال (KNOWN K11)
- **Location / evidence:**
  - `c.mashallah` ما شاء الله: `he[0]` is **"ברוך השם"**, the same as `c.alhamdulillah`. ما شاء الله is admiration or warding off the evil eye ("כן ירבו / איזה יופי"), not "thank God". Generated `say_he_to_ar` uses `he[0]` as the prompt and accepts other items with the same Hebrew (ADR 0017 §7), so "ברוך השם" accepts both phrases, and recognition exercises teach the wrong use.
  - `c.biji` بيجي "הוא בא" collides with `c.ija` إجا "הוא בא". The Hebrew does not mark tense, so a learner asked for the present can answer in the past and be accepted. Gloss: "הוא בא (בדרך כלל) / הוא יבוא".
  - `c.am` عم "עכשיו (באמצע הפעולה)" against `w.hallaq` "עכשיו".
  - `c.kunt_bashtghil` has "עבדתי" (same as `c.ishtaghalt`).
  - `w.shob` "חום" against `w.sukhune` "חום" (heat / fever).
  - `w.bas` lacks "אבל"; `w.tayyeb` lacks "בסדר / טוב" (see CX-04).
  - Slash-gender Hebrew in glosses (`c.aateeni` "תן/תני לי") is not checked.
- **Why it matters:** glosses are prompts and keys for generated reviews, so a gloss error is graded at scale. ما شاء الله in the wrong situation is a social error, not just a lexical one.
- **Best fix:**
  1. `c.mashallah` he → ["כן ירבו / איזה יופי (התפעלות)", "שלא תהיה עין הרע"].
  2. Disambiguate the colliding `he[0]` values listed above.
  3. Add a validator warning when two items' normalised `he[0]` are equal (the list is in `dups.txt`: 30 groups, most of them fine, such as "תודה").
  
  Effort S. Native check for the ما شاء الله wording.

### CX-09 · Hebrew bridge (docs/07 §2) is used patchily; several mandatory pieces are missing
- **Severity:** medium · **Confidence:** medium-high · **NEW**
- **Location:** tip cards across u01–u29; docs/07 §2.1–§2.3, §3 ("tip_card 'גשר' from U09 in every unit")
- **Evidence:**
  - **Present:** false-friend cards for لحم (u09), شاطر (u21), مكتب and مدرسة (u14), أحلى (u21), سكّر (u14), تمّ (u16, an extra one); ث↔ש (u06, u09, u11); ال + sun letters (u05); construct state (u14); the א-ת-י-נ prefixes (u12); past endings (u17). About 63–75 tip cards mention Hebrew or roots (main / origin).
  - **Missing:**
    - كيف ↔ כיף: the u08.l3 tip "כִּיף, מילה קטנה עם הרבה שימושים" names كيف without the Hebrew trap 07 §2.2 asks for.
    - عمّ ↔ עם: no card on main (u07 had no عمّ until the origin catch-up).
    - The ā↔o "Canaanite shift" (07 §2.1, planned for U02 and "every unit since"): no dedicated card, only scattered `explainHe` (u01.l5, u09.l4, u18.l4, u25.l3).
    - The per-unit **root bridge card** from U09 on: "שורש" appears in tip files of only 8 units, and the word "גשר" almost never.
    - 07 §1.1 rule 4: borrowed words (يلّا, خلص, مبسوط, سحتיין) introduced early with `explainHe` on the meaning shift. Done only partly (u10, u16).
- **Why it matters:** 07 §1 rule 4 calls the bridge mandatory in every unit spec. It is the cheapest acceleration a Hebrew speaker has: roots, binyan patterns and sound correspondences turn unknown words into guessable ones.
- **Best fix:** one short "גשר" tip card per unit (≤ 40 words) on the root or correspondence of one of that unit's words, e.g. u13 غرب/מערב, u14 مفتاح/מפתח (מקטל), u16 راس/ראש, بطن/בטן, u20 the participle, u22 كان ↔ "הייתי עובד". Add the كيف and عمّ warnings. Add a validator warning when a unit has no tip card that mentions Hebrew. Effort M.

### CX-10 · Character cast: two Hebrew-speaking learner models are never used, the hosts appear late, and character facts drift
- **Severity:** medium (pedagogical opportunity) · **Confidence:** high · **NEW**, except Samira the nurse (KNOWN K34, extended)
- **Location:** `content/characters.yaml`; all dialogues and stories
- **Evidence:**
  - **Lines spoken (origin):** samira 147, karim 127, abu_samir 126, judy 31, narrator 27, umm_samir 27 (only u14, u21, u23, u26, u28), dr_nadia 6 (u25 only), sawwaq 4. **shir and gilad: 0 lines anywhere**, including the `section4` and `claude/catchup-lessons` branches. Majd and Rana speak only on `section4`. All of them have art (open item D8).
  - Umm Samir has no line before u14, though docs/07 plans the U04 story around her fridge.
  - **Fact drift:**
    - Samira is a "nursing student" in characters.yaml, but u02.l4 has her say أنا اسمي سميرة. أنا ممرّضة, u25.l6 opens سميرة ممرّضة جديدة في المستشفى. اليوم أوّل يوم شغل, and u16.l5 / u23.l6 call her a nurse (K34).
    - Karim is a programmer, but u02.l4 has أنا اسمي كريم. أنا مهندس.
  - The names Samira / Abu Samir / Umm Samir (no Samir in the cast) invite "is Samira their daughter?", and אם סמיר reads as "if Samir" (K32).
- **Why it matters:** Shir and Gilad are Israeli Jews who learned spoken Arabic as adults, the most motivating models for this audience (ADR 0016 §5, illustrated characters). Leaving them silent wastes that.
- **Best fix:**
  - Give Shir and Gilad lines in the u30–u32 and catch-up recycling passes (Gilad at Karim's office in u31, Shir at the hospital in u32).
  - Decide whether Samira graduates (then update characters.yaml with "סיימה סיעוד ב-u25") or fix u02.l4 / u16 / u23 to طالبة.
  - Change Karim in u02.l4 to مبرمج (already taught in u02.l5).
  
  Effort S–M.

### CX-11 · The only progressive marker عم is taught in u12 and never used again; spatial words planned for U05 come in U13 and barely recur
- **Severity:** low · **Confidence:** high · **NEW**
- **Location:** `c.am` (u12.l4): 0 later units. `w.addaam`, `w.wara`, `w.jamb` (planned U05 in docs/07, introduced u13.l3): جنب has 3 occurrences in the whole course, ورا has 3.
- **Why it matters:** عم بحكي / عم بستنّى is heard all the time, and learners lose it before U33. "Behind / next to / in front of" are survival words for directions (Checkpoint 2 includes asking the way).
- **Best fix:** use عم in 1–2 dialogue lines per unit from u13 on (phone calls in u15 suit it: عم بسوق, عم بحكي). Recycle قدّام / ورا / جنب in u14 (home objects), u21 (describing places) and u29 (complaints). Effort S.

### CX-12 · Two different definitions of "production" (validator vs core)
- **Severity:** low · **Confidence:** high · **NEW** for the code split (audit D11 covers only docs vs code)
- **Location:** `tools/validate-content/index.mjs:34` (`PRODUCTION_KINDS` includes speak, speak_respond, dialogue, tile_build_he); `packages/core/src/challenge/skills.ts` (`PRODUCTION_KINDS`: tile_build, type_ar, type_translit, listen_type, say_he_to_ar)
- **Evidence:** the ≥50% production rule passes everywhere under the validator's set. Under core's set, Section 4 lessons fall to 40–47% (u25.l3 and u29.l3 3/8, u01.l5 5/13), because u25–u29 replaced tile_build (4–8 per unit against 11–20 earlier) with speak_respond and what_would_you_say.
- **Why it matters:** "production" means two different things to authors and to XP/test-out. Repeating a model (`speak`) is not production in the SLA sense.
- **Best fix:** export one list from `@app/content-schema` (or a shared JSON) used by both. Decide whether `speak` counts; recommendation: not, and count dialogue `say` lines and `speak_respond` as production. Effort S.

### CX-13 · Free typed production is rare; production is mostly tiles
- **Severity:** low · **Confidence:** high · **NEW**
- **Evidence (origin):** tile_build 366, say_he_to_ar 316, type_ar **33**, type_translit 13, listen_type 60, out of 1588 graded exercises. Typed Arabic or transliteration from meaning is about 3% of exercises.
- **Why it matters:** tiles are recognition-supported. say_he_to_ar is true recall but often self-graded (ADR 0017 "אמרתי נכון"). The few type_ar items are the only objectively graded free recall, and speaking-off learners depend on them.
- **Best fix:** from L3 on, convert one tile_build per lesson into type_ar (the answer keys already exist in the tiles). Effort S–M.

### CX-14 · Homographs among items after normalisation (typed answers cannot tell them apart)
- **Severity:** low · **Confidence:** high · NEW, except إلو/ألو (KNOWN N5)
- **Evidence:**

| collision | items |
|---|---|
| بدّي أروح / بدّي أروّح | `c.biddi_arooh` / `c.biddi_arawweh` |
| رح أروح / رح أروّح | `c.rah_arooh` / `c.rah_arawweh` |
| كتبت = katabt / katbat | `c.katabt` / `c.katbat` |
| أكل = food / he ate | `w.akel` / `c.akal` |
| ولّا / ولا | — |
| سكّر = sugar / close | `w.sukkar` / `c.sakker` |

  The shadda and vowels are stripped, so "go" and "go home" are the same typed answer.
- **Best fix:** in typed exercises for "go home" accept only with the shadda, or prefer speaking and tiles for that pair. Add a note to the answer-matching section of docs/05. Effort S.

### CX-15 · Section 1 frames from docs/07 that came late or not at all; future negation before the future
- **Severity:** low · **Confidence:** high · KNOWN in part (ساكن: ADR 0022 / I35, now on origin as `w.saakin`); the u19/u20 order is by design (`docs/curriculum/u19.md` line 12)
- **Evidence:** U02 `ساكن في` came only in the origin catch-up (u02.l6), and only in that lesson. U05 `قدّام, ورا, جنب` came in U13 (CX-11). u19.l3 teaches مش رح أروح with a tip saying "رح أروح we learn next unit", so the negative future comes before the affirmative (u20). This is deliberate (chunk before system) and acceptable.
- **Best fix:** none needed for u19. Recycle `w.saakin` in u13 (transport: وين ساكن؟) and u21 (flat hunting), which is part of CX-03. Effort S.

### CX-16 · Section 4 tier and load drift make the S4 units feel like a different course
- **Severity:** low · **Confidence:** medium · **NEW**
- **Evidence:** u25–u29 differ from u09–u24:
  - dialogue lines per unit double (26–32 against 16–23), which is good;
  - tile_build drops to 4–8 per unit;
  - tiers jump to 1–2 (CX-01);
  - each of u25–u29 has 1–2 `dialogue` exercises with ADR 0021 `say` lines, while open item I31 lists coverage warnings.
- **Best fix:** align the u30–u32 briefs with the u09–u24 exercise mix while keeping the richer dialogues. Effort S (template).

### CX-17 · Comprehensible input volume is small for the vision's "understand the answers" goals
- **Severity:** low · **Confidence:** medium · **NEW** (docs/07 §4 already notes the 8–12 line story cap)
- **Evidence (main):** dialogue + story lines per unit: S1 7–9, S2 16–23, S3 19–21, S4 26–32. That is **536 lines of connected discourse in 29 units**, and dialogues cap at 2 speakers.
- **Why it matters:** vision §1 (week 2: a 60-second conversation; month 1: phone calls) needs a lot of listening to natural turns. Most listening exercises are single sentences.
- **Best fix:** an optional "שמיעה" mini-lesson per unit, made of the unit's own dialogue and story lines replayed at natural speed with one comprehension question each. It reuses existing clips, so no new audio. See also Improvement ideas. Effort M.

### CX-18 · All 860/978 items are `reviewStatus: draft`
- **Severity:** nit (tracked) · **KNOWN** (CLAUDE.md rule 5; open-items §2)
- **Fix:** none here; the native review queue is the owner's.

### CX-19 · Lexicon `he` glosses carry UI markup and slash-gender
- **Severity:** nit · **Confidence:** high · **NEW**
- **Evidence:** `c.aateeni` "תן/תני לי", `f.aateeni_X` "תן/תני לי ___", `c.tfaddal` "{היכנס|היכנסי}", `c.mish_rah` gloss contains `{ar:مش رح}` markup. Generated reviews show `he[0]` as a prompt.
- **Fix:** use `{…|…}` consistently (ADR 0005) and keep markup out of `he` (or render it). The validator's slash-gender rule should cover `he`. Effort S.

---

## Frequency coverage (task 3): summary

Origin/main's ADR 0022/0023 already covers most of the gap list an expert would write: هدول/هداك, حدا, كل, دايماً, شهر, دقيقة, صاحب, زلمة, مدينة, جامعة, the tens, ألف, اشترى, أخد. 150 more words wait for catch-up lessons in u13–u29 (`catchUp`), including لوين, بسرعة, تحت, برّا, جاهز, فاضي, سهل, صعب, مهمّ, يا ريت, عادي, مزبوط, إذا, مش مشكلة, أبداً, ما حدا. All of that is **KNOWN (I35, K36)**.

Gaps that are still **not in `level-vocab.yaml` at all**, or that are falsely covered (CX-04). All need a native check:

| Gap | Why it matters | Suggested unit |
|---|---|---|
| present forms بعمل / بشوف / بقول / بفهم / باكل / بشرب / بنام / باجي / بيروح (CX-02) | core sentences | u12–u13 catch-up |
| طيّب "OK / well" (discourse) | among the commonest words in speech | u03 or u08 catch-up |
| بارد (cold), سخن (hot, of things) | drinks, weather, food complaints | u09 / u20 |
| كويّس | widely heard next to منيح; hear-also at least | u01 hear-also |
| جوّا (inside) | برّا is planned, جوّا is not | u14 with برّا |
| مع بعض (together) | سوا is taught | hear-also |
| خلّي / خلّيني (let me) | very frequent; only خلّيك شوي (u26) | u23 / u29 |
| ليلة, حياة, دنيا, بلد ("town, home village") | common nouns; بلد is central to Palestinian speech | u11, u24, u02 |
| حبيبي / حبيبتي (address) | heard constantly in shops and among friends | u10 culture card + chunk |
| أهل (family / parents) | appears only inside وإنتَ من أهلو | u07 |
| برافو / يعطيك العافية as praise | برافو is common; falsely mapped | u25 |
| بالزبط | the teacher's list | u28 |

---

## Improvement ideas

1. **Recycling ledger (S):** a generated report per unit, built from `usage.mjs`: "items from earlier units with no later use, ranked by tier". The unit agent must reuse the top 10 when writing or revising. This turns CX-03 into routine work.
2. **Verb-form matrix in `level-vocab.yaml` (S):** for each A1/A2 verb, the forms required and where each first appears; the validator warns on gaps (CX-02).
3. **Tier from frequency (M):** replace the usage-based draft in `tools/importance` with level-vocab level + a curated frequency rank; course reuse only breaks ties (CX-01).
4. **Shir and Gilad as "you in a year" (S):** short dialogues where they say how they learned a phrase. This is motivating, ADR 0016-compatible, and uses existing art.
5. **Listening replay lessons (M):** replay the unit's dialogue and story clips with comprehension checks and no new audio (CX-17).
6. **One "גשר" card per unit (M):** roots, sound shifts, binyanim previews; plus a "Hebrew already gave you" card for loanwords (يلّا, خلص, مبسوط, صحتين), whose meaning shift 07 §2.5 asks to explain (CX-09).
7. **Validator additions (S each):** newItem must appear in a graded exercise (CX-05); duplicate `he[0]` warning (CX-08); single-token frame warning (CX-07); level-vocab text/sense check (CX-04); one shared production list (CX-12).
8. **Catch-up lessons should also seed later units (process, S):** when a catch-up word is written, add one `reviewItems` use in each of the next 2–3 released units' existing exercises (content-only edits, no new step ids).

---

## Stats appendix

### Lexicon

| | main (1.9.66) | origin/main (1.9.80) |
|---|---|---|
| items | 860 | 978 |
| word / chunk / frame / grammar | 351 / 384 / 90 / 35 | 438 / 411 / 92 / 37 |
| importance 1/2/3/4/5 (main) | 133 / 217 / 262 / 145 / 103 | — |
| reviewStatus | 100% draft | 100% draft |
| with msaContrast / hearAlso / heExamples / acceptedVariants (main) | 216 / 172 / 33 / 21 | — |
| items in no exercise at all | 0 | 0 |
| items only in their intro lesson | 138 | 228 |
| items in no later unit | 375 | 475 |
| level-vocab words (A1 / A2) | — | 548 (171 / 377): 398 items, 150 catchUp, 0 plan |

Cumulative items by section (main): S1 193 (docs ~180), S2 451 (docs ~450), S3 703 (docs ~800), S4 (u25–u29) 860 (docs ~1,300 after u32). Origin adds the catch-up items to S1–S2.

New items per unit (main): u01 28, u02 21, u03 22, u04 21, u05 22, u06 31, u07 26, u08 22, u09 35, u10 30, u11 32, u12 33, u13–u16 32 each, u17 33, u18 34, u19 30, u20 28, u21 33, u22 31, u23 33, u24 30, u25 31, u26 31, u27 33, u28 31, u29 31. Origin: u06 44, u07 45, u09 47, u10 47, u12 60.

### Lessons and exercises

| | main | origin/main |
|---|---|---|
| lessons | 166 (intro 26, frame 38, listening 19, grammar 33, real_life 29, story 21) | 187 |
| exercises (all) | 2456 | 2795 |
| graded (no intro/tip) | 1391 | 1588 |
| non-story lessons at 7 new items | — | 81 of 145 (56%); 106 at ≥6 |
| graded exercises with none of the lesson's new items | — | 30% |

Exercise kinds (main): intro_card 856, tile_build 324, say_he_to_ar 274, listen_select 192, tip_card 180, speak 110, speak_respond 97, what_would_you_say 72, fill_gap 66, match_pairs 58, translate_select 56, listen_type 43, dialogue 34, grammar_tip 29, type_ar 23, story 21, type_translit 13, read_select 7, tile_build_he 1.

Production share of graded exercises per unit (main), validator set / core set:

| unit | validator | core | unit | validator | core | unit | validator | core |
|---|---|---|---|---|---|---|---|---|
| u01 | 59% | 39% | u11 | 72% | 55% | u21 | 62% | 47% |
| u02 | 60% | 44% | u12 | 67% | 52% | u22 | 69% | 50% |
| u03 | 68% | 50% | u13 | 68% | 51% | u23 | 72% | 51% |
| u04 | 71% | 54% | u14 | 61% | 48% | u24 | 71% | 51% |
| u05 | 70% | 52% | u15 | 62% | 47% | u25 | 59% | 41% |
| u06 | 73% | 55% | u16 | 64% | 49% | u26 | 66% | 47% |
| u07 | 69% | 51% | u17 | 66% | 50% | u27 | 59% | 41% |
| u08 | 71% | 53% | u18 | 65% | 49% | u28 | 65% | 44% |
| u09 | 71% | 56% | u19 | 64% | 47% | u29 | 58% | 40% |
| u10 | 71% | 54% | u20 | 61% | 45% | | | |

Speaking-type exercises per unit (speak, say_he_to_ar, speak_respond, dialogue speak/say lines): 17–24 (main). Listening exercises per unit: 7–11.

### Recycling (non-grammar items appearing in later units)

| | mean later units | ≥1 later unit | ≥3 later units | median lessons per item |
|---|---|---|---|---|
| S1 (main) | 5.32 | 80% | 55% | 7 |
| S1 (origin) | 4.48 | 68% | 46% | 6 |
| S2 (main) | 2.17 | 63% | 29% | 4 |
| S2 (origin) | 1.78 | 51% | 23% | 3 |
| S3 | 1.15 | 48% | 17% | 3 |
| S4 (only 0–4 later units exist) | 0.28 | 21% | 2% | 2 |

Most-recycled items: يا 27 later units, أنا 27, في 23, أهلين 22, قهوة 21, لأ 21, تمام 21, بدّي ___ 20, مع 20, مع السلامة 20.

### Characters

Lines spoken (origin): user 256, samira 147, karim 127, abu_samir 126, judy 31, narrator 27, umm_samir 27, dr_nadia 6, sawwaq 4. shir, gilad, majd and rana have 0 lines on main and origin; majd 10 and rana 11 on `section4`.

### Transliteration consistency

After niqqud stripping, only 14 Arabic tokens with three or more occurrences have two consonant skeletons. Most are legitimate (m/f forms, construct ة→ת, لا against لأ, which is KNOWN K24). Transliteration is consistent at the skeleton level; niqqud and geresh placement issues are KNOWN (K17, K28, K30).
