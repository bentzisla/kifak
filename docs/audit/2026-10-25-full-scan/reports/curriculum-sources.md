# Curriculum sources, authority and reliability of the Arabic (read-only audit)

Scope: where the Arabic comes from, who checked it, what the course relies on, and a sample check of about 60 lexicon items and 15 grammar points (u01-u29). Local checkout is main c78e4bbb (1.9.66); NEW/KNOWN tags use `origin/main` (1.9.80) `docs/open-items.md`, ADR 0022/0023 and `docs/curriculum/audit/teacher-questions-2026-10-24.md`.
Method: read docs/04, 07, open-items, audit folder, teacher notes; counted statuses and TODOs; dumped all 860 lexicon items and 180 tip cards and read them in full; blind-compared `content/reference/level-vocab.yaml` (origin) with the origin lexicon; four web searches (results thin, see section 3). All Arabic corrections below are mine, marked **needs native check**; none is a verdict.

## 0. Counts

| Metric | Value |
|---|---|
| Lexicon items (30 files) | 860 on main (origin has the same files plus catch-up work) |
| `reviewStatus: draft` / `model_reviewed` / `native_approved` | 860 / 0 / 0 |
| `# TODO(native)` comments | 687 in `content/` (68 files), 11 in `docs/` (698-699 in total) |
| Open native-check rows in open-items | K8-K36, N1-N6 (about 25 rows), D10/D11 (teacher vs course) |
| Questions actually sent to a native (teacher sheet 2026-10-24) | 36 questions, covering open items only; about 5 percent of the TODO volume |
| Tip cards | 180 (all unreviewed by a native except where the teacher's notes touched them) |
| Findings | 18 (High 4, Medium-High 1, Medium 10, Low 3); NEW 12, KNOWN or part-KNOWN 6 (SRC-05, 10, 11, 12, 14 and the K36 half of 06) |

## 1. Source inventory (what the repo claims or relies on)

| Source | Where cited | Role in practice | Status / reliability |
|---|---|---|---|
| docs/04 §2-§4 (reference dialect, MSA guard, translit) | everywhere | The "constitution"; written by the project (model + Ben) | Self-authored, never externally validated; partly stale after the teacher changes (SRC-04) |
| `content/lint/msa-blocklist.yaml` (157 lines) | CLAUDE.md, validator | Automatic MSA guard | Good against MSA, blind to regionalism and to Egyptian/Gulf forms outside the list |
| Unit specs `docs/curriculum/uNN.md` | per unit | Source column cites only docs/04 and docs/07 (e.g. u12, u25 line 3). No external reference (no dictionary, grammar or corpus) in any of the 29 specs | Model-authored; u01 header says `model_reviewed`, the lexicon says `draft` |
| docs/07-syllabus.md | U33+ | Topic plan to C2, "Palestinian natural first, else `TODO(native)`" (line 23) | Plan, not a language source |
| Native review round 1 (u01-u11), `audit/native-review-responses/{1,2,3}.md` | docs/curriculum/audit/native-review.md ("three speakers answered") | Basis of many "closed" decisions (ق=א, بدّي, في/ما في, دغري...) | **Provenance doubtful** (SRC-02) |
| Native review round 2 (u12-u20), `.../native-review-u12-u20/{1,2,3}.md` | same | Same | **Provenance doubtful** (SRC-02) |
| Ben's teacher's lesson notes (`audit/native-teacher-2026-10-23.md`) | CLAUDE.md memory: "wins over everything" | The only identifiable human native source; applied in 1.9.59-1.9.60 | One speaker, from the Galilee (the doc says so); a notebook, not a review |
| Teacher question sheet 2026-10-24 | origin only | First structured native check, 36 questions | Good format (short, one question each), tiny coverage |
| Madrasa PDFs, `C:\dev\madrasa` (11 files: 8 topic sheets: animals, clock, colors, food, materials, professions, questions, vehicles; 3 vocabulary books: matkhilim, mamshikhim (scanned images, no text layer), med) | **Only in Claude's memory file `madrasa-reference.md`; zero mentions in the repo docs** | Fallback for unanswered Arabic; different convention (ק for ق) | Rules are sensible; but invisible to other agents/contributors (SRC-09) |
| `tools/translit` (rule-based Arabic to Hebrew) | validator warnings | Cross-check of `heTranslit` | Self-consistency tool; not a source (289 warnings on origin, E4) |
| ElevenLabs/Azure TTS + `respell.json` | ADR 0015 | Sets what learners hear as "the dialect" | Not native speech; 3 respelling rows unheard (N3); judged by Ben (not a native Arabic speaker) plus a Gemini "second ear" (14-item blind test: caught 5/14) |
| Level word list `content/reference/level-vocab.yaml` (ADR 0022, origin) | ADR 0022/0023 | Defines 263 words for about 49 catch-up lessons, already shipping for u01-u10 (1.9.74) | **Model-authored sweep + "independent blind list" of 689 words; teacher check K36 postponed by Ben** (SRC-06) |
| `delegation/templates/review-checklist.md`, docs/04 §7 | process | 5-step QA (lint, model review, native approval, record, telemetry) | Steps 1-2 happen; step 3 ("mandatory before merge to main") has never happened for any item |

## 2. Findings

Format: ID | severity | confidence | NEW/KNOWN | effort.

### SRC-01 · No item has ever been approved by a native; the written QA policy says it must be | High | High | NEW (policy gap; rule 5 itself is KNOWN) | M
- Evidence: 860/860 lexicon items `draft`, 0 `model_reviewed`, 0 `native_approved`. docs/04 §7 step 3 line 230: native review is "חובה לפני מיזוג ל-`main` של תוכן"; step 4: "הקלטה רק אחרי אישור ילידי". Both are violated for all 29 units and all audio (ElevenLabs takes shipped on Ben's ear). The enum value `model_reviewed` (schema.ts:55) is unused though u01.md header claims it.
- Why it matters: the app is already released (1.9.80) with 29-plus units of unverified Arabic; docs advertise a gate that does not exist, so nobody budgets for it.
- Fix: rewrite 04 §7 to the real process (staged trust levels, see strategy §5) and record per-item `review: {status, by, date, scope}`; use `model_reviewed` for the lint+model passes so "draft" means "nobody looked".

### SRC-02 · The "three native speakers" are at least partly AI chat output, yet their answers are treated as native-confirmed | High | Medium-High (provenance cannot be proven from the repo) | NEW | S to establish, M to re-verify
- Evidence (files under `docs/curriculum/audit/native-review-responses/`):
  - `2.md` line 3 states: "אני לא דובר יליד מעכו או מאום אל-פחם. מה שלהלן הוא סימון מדויק של מה לבדוק ... לא תחליף לאישור של בודקים מקומיים" (the reviewer says it is not a native speaker); line 68 onward critiques "השאלון" as a tool-user would.
  - `native-review-u12-u20/1.md`: closes with "טיפים ושאלות אליך כדי לוודא שהבנת ... איך אתה תגיד ...?" (a tutor-chatbot pattern); `native-review-u12-u20/3.md`: "ודאות גבוהה", "אם תרצה, אני יכול להוציא עכשיו את הטופס המקוצר"; `3.md` (u1-11): "הלן בדיקה לשונית של הדף בלבד".
  - `1.md` line 20 contains a garbled "لاישה effectivement אומרים פִיכִּי" (Arabic+Hebrew+French mix typical of a model glitch).
  - Both questionnaires asked reviewers for city/village, age, daily Arabic use; none of the six files provides it (the summary in `native-review.md` says only "שלושה דוברים ענו").
- Why it matters: Ben's standing rule (memory) is "teacher and the earlier native reviews always win"; decisions recorded as closed ("כך אומרים") for u01-u11 (بدّي, دغري, يسلمو, ض/ق policies...) may rest on model opinions. Several of those decisions are probably right (my own check agrees with most), but they are not independent confirmation.
- Fix: Ben labels each of the 6 files (human native / AI / unknown) in a header line; any decision whose only support is an AI file goes back to `proposed`; do not call AI feedback "native review" anywhere (docs, open-items, commit messages). Re-run only the contested items past a human.

### SRC-03 · Single-speaker authority: one Galilean teacher decides global forms, with no second source and no decision log | High | High | NEW | M
- Evidence: teacher notes say she "lives in the Galilee, and the merger [inti for both genders] is reported only there". Based on her notes: هم to هنّي in u17, u18, u21 (plus ElevenLabs retakes), الحد/التلات/الأربع to الأحد/الثلاثا/الأربعا, عبريّ to عبراني (u12, u18), سنة vowel, ة rule -e/-a, "بالليل", كيف بقولو, shortened/added hear-also lists. D10 (توكل vs تاكل) and D11 (فش, ش-negation, دار, محلّ) are pending on the same person. Many of these are northern or Galilean choices (hinni, tōkol, ʕam, -ṭʕš teens, ش-negation is actually more Egyptian/southern-Palestinian in feel, so D11 deserves care).
- Why it matters: the course's declared target (docs/04 §2) is "central-urban Palestinian (Jerusalem/Galilee/Triangle)", i.e. a blend; each unilateral change from one speaker moves the course toward her village-level variety and costs audio retakes. A learner in Jerusalem or the Triangle will hear different forms (humma, tākol, حداشر).
- Fix: dialect decisions log (strategy §5) with "scope: global" changes needing two independent sources (second native from another region, or Elihay/Curras/MADAR attestation); keep her forms as hear-also unless the second source agrees. Decide explicitly which variety is the core: recommended "urban Galilee and coast (Haifa/Acre/Nazareth) with Jerusalem as the contrast", because that matches the Hebrew-speaking learner's likely encounters and Ben's teacher.

### SRC-04 · The reference-dialect definition and docs/04 tables are stale or self-contradictory | Medium | High | NEW | S
- docs/04 §3.1 still lists "أنتم/هم to إنتو / هم(ه), הֻמֶ" whereas the lexicon now teaches هنّي (הֻנִּי); the pronoun row for إنتَ is still `אִנְתַ` in places (teacher notes changed to `אִנְתֶה`); the table gives "ج = ž (ג' רכה, כמו ז'קט)" but ג' is [dʒ] in Hebrew and ז' is [ʒ] (the two are not the same sound; the translit uses ג' everywhere). §2 calls the target "central-urban ... Triangle" while it also says the Triangle is where ق=k (doc contradicts its own default).
- Fix: update docs/04 §2-§3 from the decisions log; state ج as "[dʒ]/[ʒ] by region, written ג'" and say which the audio uses (needs native check).

### SRC-05 · ض / ظ transliteration (צ' / ט') misleads Hebrew speakers | Medium | High | KNOWN (decided by Ben 2026-10-23; teacher also writes ד'/צ') | M
- Hebrew צ' is [tʃ]; ض is an emphatic d (all three reviewers in round 1, including the AI ones, agree on the facts). The course tip (u09/l2) frames it as "ד כבדה (בתעתיק: צ')" which is honest, but the same item sets (mumarrid מְמַרֵּצ', mariid מַרִיץ', tfaddal תְפַצַּ'ל, daruuri צַ'רוּרִי, mudtarr מֻצְ'טַר, dahr צַ'הַר) rely on the symbol 20+ times. Also الظهر is translit'd אִטּ'ֻהְר (iẓ-ẓuhr) while round-1 `2.md` says urban Palestinian merges to iḍ-ḍuhr, and docs/04 §2 says "ظ = ḍ / z per word".
- Fix (S-M): keep the symbol, add a one-time sound card with audio minimal pairs (د vs ض, ت vs ط), and verify only the two words with ظ (الظهر, لحظة, and نظّارات in the catch-up list) with a native; no mass change.

### SRC-06 · The level word list that drives 263 catch-up words is model-authored and unreviewed, and the validator cannot see that | High | High | NEW (K36 is KNOWN as "postponed", the consequences are not) | M
- Evidence: ADR 0022 says the list comes from "a sweep" of about 440 words and an "independent blind list" of 689; K36: Ben 2026-10-24 "no teacher review for now; the catch-up lessons go ahead on the draft". u01-u10 catch-up lessons shipped in 1.9.74 (open-items I35). My blind comparison of 398 `items:`-mapped words against the origin lexicon found 25 where the planned Arabic is not what the lexicon teaches, e.g.:
  - `دينة` (ear) mapped to `w.udn` which teaches `دان` (neither matches my knowledge of Palestinian ودن/إدن; **needs native check**);
  - MSA or non-core forms standing for taught colloquial ones: صغير (course: زغير), عاطل, مقهى (for قهوة), كاسة (for فنجان), أستاذ, بارد, سخن (for شوب/برد), ويك إند, برافو, عطلة (for إجازة), سيدي;
  - "tlatṭaʕš" family collapsed as one row.
  The validator (ADR 0022 §3) checks that ids exist, not that `ar` matches the item.
- The catch-up list in I35 also contains forms I would flag for the first native batch: دينة, وجّ (face; "وجه" is the usual spoken word; **needs native check**), طفى, ختيار (regional/slangy, fine as hear-also), حوالين (**needs check vs حوالي**), شتّى, تلتمية/ميتين (hundreds, fine but regional -مية vs -مئة), ببلاش/كاش (fine), رشح/قحّة (fine), مناخير (fine).
- Fix: (1) add a validator check that the word's `ar` (normalised) is among the item's text/hearAlso/acceptedVariants, and make a mismatch an error; (2) flag every catch-up word `review: pending` and send the K36 list as the first native batch, before more catch-up lessons ship (each lesson also costs ElevenLabs takes, so a wrong form is expensive); (3) stop describing the list as a "standard" until a native signs it.

### SRC-07 · The audio is the strongest pronunciation teacher and has the weakest verification | Medium-High | Medium | NEW | M
- Evidence: memory/plan: ElevenLabs v4 "Hadi N / Salma", ق forced to أ and -e ة by respelling (`respell.json`, N3: rows marked `"heard": false`), Azure kept as fallback in Sections 1-3, judged by Ben (a learner) and a Gemini triage that found 5 of 14 real misses. No native has been asked to listen to the voices themselves (are they Palestinian or generic Levantine/Gulf?). Reviews so far are text-based; one reviewer (`3.md`, u12-u20) says "ask for recordings, not transliteration, from a native".
- Fix: have the teacher record the 150 most frequent items (see strategy) as a reference; compare to chosen takes; verify the dialect of each ElevenLabs voice once with a native; keep "heard by a native" per clip in `tools/tts-eleven/applied/*.json`.

### SRC-08 · A sample of lexicon items has MSA-leaning, regional or gloss problems (list in §4) | Medium | Medium | mostly NEW | S per item
- Highlights: `w.hunak` هناك (MSA-leaning; colloquial هونيك/هنيك; round-1 AI file says "regular"), `w.mudtarr` مضطرّ (heard but formal; مجبور is the everyday word), `c.ma3lesh` (Egyptian-origin, widely used in Palestine as معليش; spelling/gloss), `w.shob` شوب glossed "חם" (it is a noun, "heat wave/heat"), `w.udn` دان, `w.humme` هنّي, teens in -طعش (northern pattern), `c.addesh_issa3a` lists **كام as hear-also while the u11/l1 tip says كام is Egyptian and "not said here"** (internal contradiction), `c.3eed_elfis7` and `c.3eed_eladha` both give hear-also "العيد الكبير" (it names Easter among some Christians and Adha among Muslims; also "פסחא/פסח" gloss conflates Easter and Passover).
- Fix: put each into the first native batch with the specific question; fix the kam contradiction now (remove كام from hearAlso or the tip sentence).

### SRC-09 · No source registry: external references exist only in memory, nothing records which authority backs which form | Medium | High | NEW | S
- Madrasa is described only in `~/.claude/.../madrasa-reference.md`; grep of the repo docs finds nothing; unit specs cite no external work; the lexicon schema has no `source`, `reviewedBy`, `region` (beyond `hearAlso.region`), or `decisionId`; `# TODO(native)` comments are free text (687 of them) with no ID or owner.
- Fix: `docs/sources.md` (authority table, section 5) plus `docs/decisions.md` and a `decision:` field linking lexicon items to entries.

### SRC-10 · Native-review instruments produced weak data (and the strongest critique is in the data) | Medium | High | KNOWN-ish (the template was revised) | S
- The reviewers' own critique (`2.md` section 4): binary options, 3-4 questions per decision, answering phonetic questions in Hebrew transliteration, reviewer details at the end. The newer teacher sheet (origin) fixes most of this (one question each, short answers) but still asks transcription choices in Hebrew letters (items 13-19).
- Fix: audio-first review (reviewer hears the clip and says "natural / not natural / region"), see strategy.

### SRC-11 · Backlog scale: 687 TODO(native) in content versus 36 questions sent | Medium | High | KNOWN (spread over K/N items) | L
- Evidence: counts above; heaviest units: u23 (37), u22 (31), u16 (31), u15 (30), u21 (29), u14 (28), u24 (27), u13 (27). Many TODOs are low value (kursi/kirsi, شاحن vowel), others high (K13 في vs بـ, K22). There is no ranking.
- Fix: rank by importance tier x exposure (strategy §5) and close TODOs in batches; delete TODOs that the decisions log answers.

### SRC-12 · `في` ("in") is used but not taught, and the default preposition is undecided (K13) | Medium | Medium | KNOWN | S
- Teacher sheet Q4 asks it. Palestinian usage is overwhelmingly بـ+noun (بحيفا, بالبيت) with في for in-the-presence-of/"there is"; the course uses `بشتغل في حيفا`-style forms in places (tip u29: "فيها/فيه" are fine). Recommended working hypothesis: teach بـ as default, في as hear-also; **needs native check**.

### SRC-13 · Cultural and religious content is native-unreviewed beyond one speaker | Medium | Medium | NEW (D8 covers the art only) | S
- Examples: السلام عليكم/وعليكم السلام marked A1* in the catch-up list for Hebrew-speaking learners (religiously marked greeting; native opinion needed on when a Jewish learner should say it); u27 tip claims mourning "three days among Muslims and Christians" and bitter coffee (قهوة سادة) at the 3azaa (needs check; Christian practice differs by community); `3eed_elfis7`; Ramadan phrases said "to anyone who fasts, even if you do not". Round-1/teacher notes do not cover them.
- Fix: include in the batch for a human who can speak to Christian, Druze and Muslim practice (ideally two).

### SRC-14 · Teacher vs course differences are being resolved case by case (D10, D11) without a rule | Medium | High | KNOWN | S
- D10: توكل (tōkol, bitōkol) is the Galilean/rural pattern; تاكل (tākol) is common in Jerusalem/West Bank cities; both are attested. This is a region choice, not an error; the same goes for الأحد/الحد, هنّي/هم, دار/شقة, ش-negation. Needs the decisions-log rule from SRC-03 (core form, hear-also, accepted-in-typing) so the typing check accepts all common variants even if one is taught.
- Fix: accept both in answer matching (the app already has `acceptedVariants`), teach one, mark the other `hearAlso` with region.

### SRC-15 · Tip-card claims need a one-time native pass (sample of 15 grammar points checked) | Low | Medium | NEW | S
- Checked 15 of 180 cards; none is wrong on the grammar itself, but see §4 for tips with overstated or risky claims (e.g. u03/l1 "no verb 'to want' in spoken Arabic", u11/l2 and u16/l1 on ظ, u27/l5 on mourning customs).
- Fix: batch the 180 tips into 6 review sets by unit; they are short.

### SRC-16 · Section 4+ audio and lines are ElevenLabs-only and character-voiced, so a wrong form is both costly and invisible in text review | Low | Medium | NEW | S
- ADR 0015 §5a: u25+ have no Azure fallback; any form change = retake. Native text review must precede takes; today takes precede review (u25 has 16 open questions after release).
- Fix: gate: no new unit's audio until its Q&A sheet (section 5) is answered by one native; Ben's listening stays as the second gate.

### SRC-17 · No attestation check: no corpus or frequency list is used to detect rare, MSA-only or non-Palestinian forms | Medium | Medium | NEW | M
- The only automatic guards are the MSA blocklist (157 lines) and the translit tool. A mechanical attestation check (token appears in a Palestinian corpus) would have flagged دان/دينة, هناك and several catch-up words in minutes (section 5, tooling).
- Fix: tools/corpus-check (section 5).

### SRC-18 · Documentation drift: "model_reviewed" claims and "review" wording in specs | Low | High | NEW | S
- u01.md header says `model_reviewed`; docs/00 line 36 still describes recordings by native speakers as a principle; CLAUDE.md says rule 5; none of them says that the single human native input is one teacher's notebook. A contributor reading the repo would assume more verification than exists.
- Fix: add one "Verification status" paragraph to docs/04 §7.

## 3. Authoritative references (web research plus my own knowledge)

Web search was thin: results confirmed three items; the rest is from my knowledge and marked (unverified by search).

| Reference | What it is | Good for | Caveats |
|---|---|---|---|
| Yohanan Elihay, *The Olive Tree Dictionary: a transliterated dictionary of conversational Eastern Arabic (Palestinian)*, Minerva, Jerusalem 2007 (confirmed by search: 784 pp, about 9,000 entries, 17,000 phrases, based on recordings of native speakers) | Largest transliterated colloquial Palestinian dictionary; English-speaking audience, no Hebrew edition found | Does this word exist, what do natives say, example sentences, register, plural/verb forms | Jerusalem-centred, Latin transliteration (sound mapping needed), 2007, expensive, may not list newer words |
| Elihay's Hebrew-language course books (e.g. *Speaking Arabic*; unverified by search) | Hebrew-medium Palestinian course | Hebrew-speaker pedagogy, which transliteration choices have been used in Israel | Check edition; same author as above |
| Curras / Curras+Baladi / Currasat (Birzeit, Jarrar, Habash et al.; confirmed: about 56,000 tokens, morphologically annotated, free for research and academic use; Currasat adds six dialects) | Palestinian corpus (portal.sina.birzeit.edu/curras) | Lemma attestation, spelling conventions (CODA-Palestine), frequency of word forms | West Bank/social media oriented; small; license is research/academic, so use as an internal check, do not redistribute |
| MADAR corpus (Bouamor et al. 2018; city-level, includes Jerusalem) (unverified by search) | Parallel travel-domain sentences in 25 cities | Check spoken sentences against Jerusalem equivalents | Travel domain only; MSA-influenced translations |
| Shahin, "Palestinian Arabic", Encyclopedia of Arabic Language and Linguistics (Brill) (unverified by search); Rosenhouse and Goral on Arabic in Israel/Galilee (unverified) | Academic grammar/phonology of the dialects | Region facts: ق, ج, imāla (-e/-a), pronouns (inta/inte/inti, humma/hinni), 1sg prefix, negation | Not learner-facing; read selectively |
| Ya Salaam (Abraham Initiatives/Abraham Fund; confirmed: spoken Arabic in Jewish schools, started 2007, 30 to 200 schools) and the Education Ministry's spoken-Arabic plan for Hebrew-language schools (confirmed by search: spoken Arabic to become mandatory in elementary school) | The closest institutional analogue (Hebrew speakers, spoken Palestinian taught by Arab teachers) | Which words/functions are taught first; which transliteration the Ministry accepts | Syllabus availability unclear; check with the Ministry/Abraham Initiatives |
| Madrasa (C:\dev\madrasa PDFs: topic sheets and 3 vocabulary books) | Israeli spoken-Arabic course for Hebrew speakers | Fallback for unanswered vocab: colours, animals, food, vehicles, professions, clock, questions | ק for ق; scanned books have no text layer (need OCR); never overrides Ben's rules |
| OpenSubtitles Levantine/"Shami" frequency lists (unverified by search) | Frequency of spoken Levantine words | Rough rank for item importance | Syrian TV bias; subtitle spelling is inconsistent |
| Arabic-for-Nerds dictionary list page (seen in search results) | Directory of dictionaries per dialect | Finding more references | Secondary |
| Human natives: Ben's teacher (Galilee); the unknown round-1/2 reviewers | The only authority for naturalness and region | Final word | Region gaps (no Jerusalem/WB/Triangle voice), see SRC-03 |

## 4. Spot-verification (about 60 items, 15 grammar points)

All 860 items were read; the large majority (basic greetings, numbers, family, food, time, the past/future/negation systems, courtesy pairs) are standard Palestinian/Levantine as I know it, and I found no Egyptian or Gulf intrusion except the cases below. Corrections are suggestions: **needs native check**.

### 4.1 Items flagged (about 28 of about 60 examined closely)

| Item | Course form | Concern | Suggested | Sev |
|---|---|---|---|---|
| `w.udn` | دان (דַאן) | Not a form I know; Palestinian usually وِدْن / إِدْن (pl. ودان); level list says دينة, hear-also أذن | verify; likely إدن or ودن | M |
| `w.hunak` | هناك | MSA-leaning; spoken هونيك/هنيك/هناك | keep هونيك as primary or equal | L-M |
| `w.mudtarr` | مضطرّ | Understood but formal; everyday: مجبور | teach مجبور first | M |
| `c.ma3lesh` | معلش | Egyptian-origin; in Palestine usually معليش / ما عليش; blocklist says no Egyptian | spell معليش; native decide | L-M |
| `w.shob` | شوب = "חם" | Noun (heat spell); adjective "hot" is حامي/حر/سخن | gloss "חום/חמסין"; keep noun | L-M |
| `w.humme` | هنّي | Galilean/Lebanese-type; Jerusalem/WB: هم/همّ; Ben chose هنّي on teacher's word | keep, mark region, accept both | M |
| `w.hda3sh` ... `w.tisi3ta3sh` | -طعش teens, ستّعش | Northern pattern; WB: -تاشر (حداشر, اطناشر, تلتاشر); inconsistent (16 with no ط) | keep, add -تاشر hear-also; check 16 | L-M |
| `c.addesh_issa3a` | hearAlso كام | Contradicts tip u11/l1 ("Egyptian, not said here") | remove from hearAlso | L |
| `w.elduhr` | الظهر, translit אִטּ'ֻהְר | urban often iḍ-ḍuhr | verify; ט' may be wrong | M |
| `c.3eed_elfis7` | glossed "פסחא/פסח"; hearAlso العيد الكبير | Easter vs Passover; العيد الكبير = Adha for Muslims, Easter for some Christians (also on `3eed_eladha`) | split gloss; add context | L |
| `c.rah_aji` etc. | رح أجي | fine; Galilee also راح | none | OK |
| `c.biddak_takol` (D10) | بدّك تاكل | tākol (urban) vs tōkol (Galilee/rural) | accept both, decide core | M |
| `w.immi`, `w.abuuy`, `w.axuuy` | إمّي, أبوي, أخوي | correct | none | OK |
| `w.areeb` / `c.waqqif_hon` | قريب / وقّف هون, translit וַאְאֵף | double hamza translit odd (K30) | native on audio | L |
| `w.am` / `c.am` | عم = "עכשיו" | progressive marker, northern/urban; gloss too loose | gloss "באמצע פעולה" | L |
| `c.itwaffa` | توفّى | formal; also مات | ok in condolence | L |
| `c.7ayaatak_elbaaqye` | حياتك الباقية | plausible reply, not verified | include in condolence batch | L |
| `w.fajaa` | فجأة | MSA spelling; colloquial same | ok | L |
| `c.3an_jadd` | عن جدّ؟ | Levantine; Palestinian also بجدّ | ok | L |
| `c.ta3al` hearAlso تعي | ok | none | OK |
| `w.mukayyef` hearAlso مزغان | Hebrew-origin colloquial, correct for Israel | OK |
| `w.jawwal` | جوّال "בגדה" | K12; in Israel mostly بلفون/موبايل/خلوي | native batch | L |
| `w.areeb`, `w.zaaki`, `w.hummus`, `w.bandora`, `w.kursi`, `w.shaaf`, `c.shuft`, `c.hakeet`, `w.laazem`, `c.baqdar`, `c.shu_maalak`, `c.booja3ni`, `c.ma_zabat` | | standard Palestinian | OK |

### 4.2 Grammar points (tip cards and `g.*` items) checked

| Point | Source | Verdict |
|---|---|---|
| Present with ب-, 1sg ba-, 2/3 bti-/bi-, 1pl mni- (u12) | tip u12/l4 | Correct for Palestinian |
| بدّ + suffix, no ب after بدّي (u03, u09) | tips | Correct; "no verb to want" (u03/l1) overclaims since أريد is MSA only, fine pedagogically; OK |
| ما with past/ب-present, مش with nouns/adj/رح (u19) | tips | Correct; `ما رح` also common (hear-also exists) |
| رح + subjunctive form (u20) | tips | Correct |
| كان + ب- present = habitual; ما كان في (u22) | tips | Correct |
| لازم / بقدر / ممكن / مسموح / ممنوع (u23) | tips | Correct; مضطر see 4.1 |
| Comparative أفعل + من (u21) | tip | Correct; أزغر fine |
| Colour agreement أحمر/حمرا (u21) | tip | Correct |
| Idafa ة to ت (u14) | tip | Correct |
| Dual with time nouns يومين/ساعتين (u11) | tip | Correct |
| Defined adjective vs sentence (الشقة القديمة / قديمة) (u21) | tip | Correct |
| إنّو complement vs اللي relative (u28) | tip | Correct |
| Weak past (راح, إجا, شاف, قال, حكى, نام, صار) (u18) | `g.past_weak` | Correct (قال: 1sg قلت with short u) |
| Past 1sg/2m same spelling; 2f -ti (u17-u18) | tips | Correct; the Hebrew-speaker tip is good |
| ال assimilation (u05) | tip | Correct (the Nazareth example fine) |
| Fixed greeting/response pairs (u25-u27) | tips | Correct for the pairs I know; mourning/holiday customs need native batch (SRC-13) |

Pedagogical note: most traps tips list (false friends such as كيس/כיס, لحم/לחם, نمرة, دوّار/דואר, مضطر/מצטער) are accurate and are the strongest Hebrew-bridge feature of the course; keep and expand.

## 5. Recommended source and review strategy

### 5.1 Authority matrix

| Decision | Authority (in order) | Rule |
|---|---|---|
| Does the form exist / is it natural spoken Palestinian? | 1. Native reviewer(s) (2 regions for global items) 2. Elihay + Curras/MADAR attestation 3. Madrasa (fallback only, never overrides) 4. Models (triage only) | A model can never move an item from `draft` |
| Region / variant ranking (core vs hear-also) | Two natives from different regions; a decisions-log entry | One speaker may add hear-also; changing the core form needs a second source |
| Phonology (ق ث ذ ج ض ظ, imāla -e/-a, vowels) | Academic grammar (Shahin/Rosenhouse) + native audio | Settled choices (ق=א, ث=t, ذ=d, ج) stay per Ben; only unsettled ones (ظ, ج exact sound) go to review |
| Hebrew transliteration of a sound | Docs/04 §4 plus Ben | Verified by listening, not by native reading of Hebrew letters |
| Hebrew gloss / bridge (cognates, false friends) | Ben + a Hebrew-fluent native | Separate checkbox in the review page |
| Cultural content (holidays, mourning, greetings) | Natives of the relevant community (Muslim, Christian, Druze) | Separate reviewer pool |
| Audio quality | Ben's ear for pacing, a native for dialect | Both recorded per clip |
| Word list / syllabus coverage (level-vocab) | Native plus frequency data | Not a "standard" until signed |

### 5.2 Efficient native review process

1. **Rank by risk.** Score each item = importance tier weight x exposure (number of exercises/lines that use it, whether it is spoken in a clip, whether it appears in a checkpoint) x uncertainty (open TODO, MSA-near, region-flagged). Tier A: the top about 250 items plus all `g.*` and all fixed-phrase pairs (about 30 percent of exposure); Tier B: next 300; Tier C: the rest, reviewed unit by unit as units get touched.
2. **Audio-first review page** (static HTML from `content/`, published as an Artifact or opened locally): one card per item showing Arabic (full niqqud), the actual clip (ElevenLabs), the Hebrew gloss, and the three sentences the item appears in. Reviewer buttons: natural / not natural / depends on region (pick) / how I would say it (free text or voice note). Fields once per session: village/city, age, languages at home. Export JSON; `tools/review-import` writes `review: {status, by, date}` and creates or updates decision entries.
3. **Batch size and cadence**: 25-item cards per 20-minute session; reviewer pool of 3 to 5 (Galilee/coast, Jerusalem/West Bank, Triangle, plus a Christian and a Druze speaker for cultural items); two independent reviews for Tier A; disagreements become hear-also or region notes, not coin-flips.
4. **Voice samples**: ask reviewers for recordings of the 150 most frequent items (they offered this); use them to judge the ElevenLabs voices and to settle vowels (-e/-a, kubutz) that cannot be settled in Hebrew letters.
5. **Release gate**: no new unit's audio until its sheet (about 20 questions, like the 2026-10-24 teacher sheet) is answered; no catch-up lesson until its words have been checked once.
6. **Statuses**: `draft` (nobody looked) to `model_checked` (lint+model pass, label only) to `native_reviewed` (one native, scope noted) to `native_approved` (two natives or one native plus attestation). Show the status in an internal coverage report, not in the app.

### 5.3 Decisions log

`docs/decisions.md` (or `content/reference/decisions.yaml`): id, question, options, decision, authority (who, region, date), scope (global, unit, item), consequence (items/clips changed), and status (`proposed` / `settled`). Seed it from the existing material: ق=א and ث/ذ/ج (Ben), the 2026-10-23 teacher table (الأحد, الثلاثا, عبراني, هنّي, إنتَ=אִנְתֶה, يسلمو إيديك, ة rule), D10, D11, K8-K36, N1-N6. Rules: AI-only support = `proposed`; every `TODO(native)` gets a decision id or is deleted; changes of a settled decision cost an ADR-style note.

### 5.4 Tooling

- `tools/corpus-check`: normalise every Arabic string in lexicon, tips and lessons, look up lemmas in a local copy of Curras (research use) and in a frequency list; report unattested lemmas, MSA-only candidates and high-frequency Palestinian words that the lexicon lacks (feeds `level-vocab.yaml`); run in CI as a warning.
- Validator: `level-vocab.yaml` `ar` must match the mapped item (SRC-06); every `TODO(native)` must name a decision id; `hearAlso` forms listed in the MSA/Egyptian candidates list (كام, عايز, دلوقتي...) fail; item `region` tags required for non-core variants.
- Frequency import: take the top about 3,000 forms from the chosen Levantine frequency source, lemmatise, and compute coverage per level; use it to review ADR 0022 (the model list) instead of replacing it.
- OCR the two scanned Madrasa books (matkhilim, mamshikhim) into a private lookup file to answer "is this word in Madrasa?" in seconds; keep out of the repo (copyright), reference only.
- Review page generator + import (5.2). The existing `tools/tts-triage` second-ear tool stays a triage aid, labelled as such.

### 5.5 Immediate actions (in order)

1. Ben classifies the six audit-response files (SRC-02) and the docs stop calling them native review.
2. Fix cheap contradictions: كام hearAlso, "model_reviewed" claims, docs/04 pronoun and ج rows.
3. Add the level-vocab `ar`-vs-item validator check; hold further catch-up lessons until their words are in a native batch (K36).
4. Create `docs/sources.md` and `docs/decisions.md`; move the Madrasa rules and the teacher table into them.
5. Build the review page; first batch = Tier A items plus the catch-up words plus the SRC-08/13 list, sent to two natives of different regions.

## 6. Top 10 (one line each)

1. SRC-01: 0 of 860 lexicon items native-approved while docs/04 §7 says review is mandatory before merge; the written process does not match reality.
2. SRC-02: at least two of the six "native review" files are visibly AI chat output (one says "I am not a native speaker"), yet decisions are treated as native-confirmed.
3. SRC-03: one Galilean teacher drives global changes (هنّي, العبراني, ة rule, pending توكل) with no second source or decisions log.
4. SRC-06: the 263-word catch-up list is model-authored, unreviewed, shipping for u01-u10, and the validator cannot tell that 25 of 398 mappings do not match (دينة vs دان, MSA words such as صغير, عاطل, مقهى).
5. SRC-07: audio, the main pronunciation teacher, was never verified by a native (voices, respelling rows unheard).
6. SRC-04: docs/04 pronoun and ج rows contradict the lexicon and Hebrew phonetics (ג' vs ז').
7. SRC-17: no corpus or frequency attestation tooling; a Curras/MADAR check would have caught دان, هناك and several list words.
8. SRC-08: concrete lexical concerns: دان, مضطرّ vs مجبور, معلش, شوب gloss, كام contradiction, العيد الكبير, teens -طعش.
9. SRC-09/11: no source registry; Madrasa lives only in a memory file; 687 `TODO(native)` comments versus 36 questions asked, no ranking.
10. SRC-13: religious and cultural content (greetings, mourning, holidays) has had no community-specific review.
