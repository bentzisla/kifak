# Full scan, 2026-10-25

A top-to-bottom audit of the app, the curriculum, the teaching methods, the tools and the docs. Nothing was changed: this is a findings and proposals document, waiting for the owner's go-ahead per item or per wave.

- **Baseline:** origin/main `095d2684` (1.9.80). The local `main` checkout was 67 commits behind (1.9.66); every finding was re-checked on origin/main and the ones already fixed there were dropped.
- **How:** 28 agents. 20 area auditors (Opus), 4 curriculum and methods specialists, 1 live walkthrough of the web build, 1 gap hunter, then 2 verifiers. One verifier re-checked the 6 reports written against the stale checkout (161 findings: 155 still true, 5 partly fixed, 1 fixed, 0 wrong). The other tried to refute every high finding and 16 key mediums with probes against the real code (65 checked: 24 confirmed, 41 real but rated too high, 0 refuted).
- **Result:** 582 findings: 14 high, 198 medium, 276 low, 92 nit. Severities in this document are the verified ones. The full reports, with file:line evidence and fix details, are in [reports/](reports/); [Appendix A](#appendix-a-every-finding) lists every finding.
- **What "severity" means here:** high = learners are taught or graded wrong, or work/data can be lost; medium = real defect or clear learning gap with a contained impact; low = polish, consistency, small risk; nit = wording.

**The short version.** The engineering is careful and mostly sound: core logic is pure and well tested (about 3,000 tests pass), no security holes were found, audio covers every line, and the structural content rules hold in every lesson. The weak spots are (1) a handful of grading bugs that mark correct answers wrong or wrong answers correct, (2) course-wide content patterns, most of all `byGender` used for the wrong person, (3) the authority behind the Arabic: nothing is native-approved and part of the "native review" is AI output, (4) the training mix: little listening at natural speed, no pronunciation work, no transformation drills, checkpoints that are repeat-after-me, and (5) no safety net: CI is blocked, nothing gates a release, and some irreplaceable work exists in one place only.

---

## 0. Do first (minutes, protects work that exists in one place)

| # | What | Why | Effort |
|---|---|---|---|
| 0.1 | `git push -u origin section4` | 59 commits (u30–u32 and merged agent work) exist only on this PC (GAP-01) | 1 min |
| 0.2 | Rescue commit `ce1e9246` (u24 respelling rows: قصّة, رجعت, and the `--wasl` rule) onto a branch and push it | It lives only in the agent worktree `nostalgic-germain-03e9f1`; a worktree cleanup deletes it (GAP-03) | 2 min |
| 0.3 | Back up `tts-samples/` (verdict JSONs, kept takes), `C:\dev\Characters`, `tools/tts-triage` scripts and the `.claude` skill; commit the small verdict JSONs | Ben's listening verdicts and paid takes are git-ignored or outside the repo (GAP-02, AUD-06) | 15 min |
| 0.4 | Add `.claude/` paths with secrets (e.g. `p4/p4-google-token.html`) to `.gitignore`; commit the `triage-reports` skill | A `git add -A` would stage a token file (GAP-04, SEC-13) | 5 min |
| 0.5 | Fast-forward the local `main` checkout and add a fetch-and-warn step to the session start | Agents and the owner worked on code 67 commits old (OPS-05) | 5 min |

---

## 1. Health by area

| Area | Health | Main issue | Report |
|---|---|---|---|
| Curriculum: dialect and MSA guard | Good | No MSA or Egyptian/Gulf forms in answers; a few trap distractors and one Egyptian option need a decision | curriculum-u*.md |
| Curriculum: correctness of individual lines | Fair | ~39 `byGender` items for the wrong person; missing `alsoAccept`; several self-contradicting tips | curriculum-u*.md, content-sweep.md |
| Curriculum: sources and authority | Weak | 0 of 978 items native-approved; part of the "native review" is AI text; one teacher, no decisions log | curriculum-sources.md |
| Curriculum: scope, frequency, recycling | Fair | Importance tiers inverted; key verbs (ما بفهم, بشوف, بعمل) missing; half of Section 2–3 items never return | curriculum-global.md |
| Teaching and training methods | Fair | Strong recall and spacing; weak listening, no pronunciation, no transformation drills | teaching-methods.md, pedagogy-product.md |
| Learning engine (grading) | Good with sharp bugs | Typo tolerance forgives meaning changes; alternatives credit unsaid items; weekday regression | core-engine.md |
| SRS and progress | Good | `hard` overused, same-day lapses make permanent leeches | core-srs-progress.md |
| Lesson player | Fair | Blind "אמרתי נכון" graded best; lesson can be lost on resume or web back; silent answer audio | app-player.md |
| Screens and UX | Fair | Learned-words list runs ahead; nickname never reaches friends; no privacy link; no web max-width | app-screens-ux.md, live-ux.md |
| Design system and accessibility | Good | Buttons invisible to screen readers; dark-mode mic contrast; Arabic size setting partial | design-ui.md |
| Data and sync | Good | Edge cases can lose sync history or unsent sessions; web storage in one localStorage key | app-data.md |
| Backend | Good | No auth holes; one account can drain the free D1 read quota | backend.md |
| Security and privacy | Good | No privacy policy; mic text says recordings aren't saved; debug-key release signing | security.md |
| Audio pipeline | Good | Full coverage; "no Azure" not enforced by tools; 210 orphan clips; loudness differs 7 dB | audio-media.md |
| Content tools | Good | unit-pack round trip loses `characterVoices` and all comments | tools-content.md |
| Repo, CI, tests | Weak | No gate at all; pnpm pin breaks scripts (one-line fix); 88 worktrees | repo-ops.md |
| Performance and size | Fair | APK 121 MB vs 80 MB target; bundling every clip hits the Play limit around U55–U65 | performance.md |
| Architecture | Good | Exercise-kind rules spread over 21 sets in 10 files; no linter | architecture.md |
| Docs | Fair | CLAUDE.md digest drifts from ADRs; authoring templates fail the validator; Azure still documented as default | docs.md |

---

## 2. Top 30 fixes, in the order I would do them

Effort: S under 2 hours, M under a day, L more. Tier: who should do it (Opus for judgment-heavy work, Sonnet for mechanical sweeps, per the project's model rule). "Decision" means it waits on section 3.

| # | Fix | Findings | Effort | Tier |
|---|---|---|---|---|
| 1 | **Weekday regression:** build the optional-يوم weekday list in `optional-words.ts` from the lexicon (adds الثلاثا, الأربعا), with a test. A learner who types or says يوم الأربعا is marked wrong today | CB-01 | S | Sonnet |
| 2 | **`byGender` for the wrong person:** rewrite the 39 lexicon items that use `byGender` for a third person or for the thing described (كان عنده/عندها, الله يرحمو/يرحمها, توفّى/توفّت, the u21 adjectives, بوعدك…) as "A / B" items; add a validator error for a `byGender` item whose Hebrew names a third person; get Ben-approved takes only where a clip key changes. Women are graded wrong for the correct form today | CC-X01, CD-01, CD-02, CD-06, CD-07, CA-12, CC-2002 | M | Opus |
| 3 | **Typo tolerance that forgives meaning:** make the sentence tolerance word-aware (same word count, per-word allowance); never treat ما/مش/لا or a person/gender prefix or suffix as a typo; score the other gender's form in speech and mark wrong when it matches better | ENG-01, ENG-03 | M | Opus |
| 4 | **Blind "אמרתי נכון":** in `speak_respond`, a self-grade without ever seeing the model gets `hard`, a self-grade after the reveal stays `hard`, and the model answer is always shown after a correct answer | PLY-02 | S | Opus (decision D4) |
| 5 | **Shuffle choice options** per presentation (seeded) in core, including story `meaning` checks; add a validator warning for answer-position bias. The right answer is first in 58% of 375 four-option choices | QA-01, PED-07 | S | Sonnet |
| 6 | **Credit only what was said:** alternatives (`alsoAccept`, `speak_respond` answers) credit only the matched candidate's items; unit tests map to the end of their unit; one-word frames no longer match bare words | ENG-02, ENG-05, ENG-06 | M | Opus |
| 7 | **Missing natural answers:** one sweep adding `alsoAccept` to tiles, `say` lines and `speak_respond` that reject correct Arabic (هلّق-first order, شكرا يا كريم, بتقدر تحكي, عندي اجتماع, كلّ عام وإنتو بخير, يسلمو إيديك, هلأ for هلّق, اسمه for اسمو); a generic matcher rule for movable vocatives and time adverbs | CA-02, CB-06, CB-21, CD-04, CD-08, CD-09, QA-03, QA-04 | M | Sonnet, Opus review |
| 8 | **Release gate:** add `managePackageManagerVersions: false` to `pnpm-workspace.yaml` (fixes every nested pnpm script on this PC); make the phone build and web deploy run `pnpm check` plus `node --test tools/tts-eleven` first; `*.bin binary` in `.gitattributes` | OPS-01, OPS-02, AUD-07, API-18 | S | Sonnet |
| 9 | **Lesson never lost:** decide the review/refresh gate once when the lesson route opens; add an exit guard on web (back, reload) and iOS swipe-back; show a real error on the complete screen when saving fails | PLY-01, PLY-09, PLY-10 | M | Opus |
| 10 | **Silent "correct answer" button:** return an ArText (with `audio`) from typing checks so the feedback sheet plays the clip; hide the button when no clip exists | AUD-01, PLY-08 | S | Sonnet |
| 11 | **Learned-words list runs ahead:** compute learned words from completed lesson ids, not a path index (checkpoints and unplayed catch-up lessons skew it today) | UX-01 | S | Sonnet |
| 12 | **Data-loss edge cases in sync:** stop syncing before a reset; apply a sync answer only if device id and cursor are unchanged; check `syncNow` before wiping on sign-out; keep unparseable pulled events for a newer app; show server-rejected events | DATA-01–DATA-04 | M | Opus |
| 13 | **Privacy:** write a privacy policy page (Worker static) and link it from Settings and `app.json`; fix the mic permission text (recordings are kept on the device); disclose the Google cloud recognizer fallback | SEC-01–SEC-03, DOC-05, UX-06, UX-08 | M | Opus |
| 14 | **Azure off for good:** amend ADR 0015 to "no new Azure clip, ever"; make Azure opt-in in the tools (`--allow-azure`) with a list of existing Azure keys that may only shrink and a gate test; fix the docs that still say Azure is the default | AUD-02, DOC-04 | S | Sonnet |
| 15 | **Transliteration after u17:** replace the section switch with per-item fading in every section, keep the reveal tap, tell the learner when it changes | PED-03 | M | Opus (decision D1) |
| 16 | **Source and review system:** a sources registry and decisions log in the repo; mark the AI-written "native review" answers as unverified and re-ask those questions; an audio-first native review page batched by importance; a second native reviewer from another town | SRC-01–SRC-03, SRC-06, SRC-07, SRC-09, SRC-11, SRC-13 | M | Opus (decision D3) |
| 17 | **Importance tiers:** re-derive tiers from real-world frequency (a Levantine frequency list plus judgment), not from course reuse; fix the hand-set u25–u29 tiers | CX-01, CA-11, TCP-12 | M | Opus |
| 18 | **Transliteration consistency sweep:** dagesh on ב for ب (336 places; no clip key changes), holam placement, shadda gaps (حمّص, شبّاك), the `-ـو`/`-ـه` and kasra positions, final ص/ض | CA-01, CB-11–CB-13, CB-30, CD-12–CD-15, QA-09 | M | Sonnet |
| 19 | **Never-graded items:** 13 items are introduced but never tested and get an unearned `good` at lesson end; add an exercise for each and a validator rule (warning, then error) | CX-05, CC-X03, CD-10, CB-19 | S | Sonnet |
| 20 | **Listening upgrade (no new kind):** stories and dialogues heard once without text before a gist question; a learner speed setting and a natural/fast rate; longer dictation (`listen_type` up to 8–10 words); numbers/prices/times listening | PED-04, MTH-03, MTH proposals P1, P3, P5, P10 | M | Opus |
| 21 | **Transformation drills:** "make it negative / feminine / past / about him" chains on the existing `tile_build` and `say_he_to_ar`, later an optional `transform` kind | PED-05, MTH-05 | M–L | Opus (decision D7) |
| 22 | **Pronunciation:** minimal-pair listening (ع/ء, ح/ه, ق/ك, ص/س, ط/ت, emphatics, vowel length) with ≥3 voices, first on `listen_select`, later a `hear_pair` kind; fill Section 0 "צלילים"; the ق=ʔ tip before قهوة in u03 | MTH-01, PED-11 | M–L | Opus (decision D7) |
| 23 | **Checkpoints as real conversation:** checkpoint turns said from the Hebrew meaning, model audio only after the attempt, recognizer-checked and self-graded lines reported apart | PED-01 | M | Opus (decision D6) |
| 24 | **Interleave intro cards:** at most 3 intro cards in a row, each followed within 3 screens by an exercise on its item (validator warning plus content reorder) | PED-02, MTH-11, CX-06 | M | Sonnet |
| 25 | **SRS grading:** one FSRS update per item per local day; leech as a current state, not a lifetime count; stop grading innocent constituents of a wrong answer; then amend ADR 0019 and rerun the simulation | SRS-01–SRS-04 | M | Opus (decision D10) |
| 26 | **Accessibility pass:** `accessibilityRole`/state on `Button`; mic uses the fill tokens in dark; 48 dp targets for the help pills and hint links; the dotted gloss underline replaced by something that cannot be read as letter dots | UI-01, UI-02, UI-11, LIVE-01, LIVE-02 | S | Sonnet |
| 27 | **App identity before first store upload:** rename the old package id, the scheme and slug (trademark risk; cannot change after the first Play upload); create a release keystore | GAP-05, SEC-06, OPS-09 | S | Opus (decision D8) |
| 28 | **Size:** R8 and resource shrinking on; per-icon lucide imports; bundle only manifest clips; plan the Section 0–1 bundle plus downloaded packs | PERF-01–PERF-03, AUD-03, PERF-10 | M | Sonnet (decision D9) |
| 29 | **Docs that agents act on:** fix the authoring templates (say_he_to_ar minimums, `say` lines, `speaker`, `characterVoices`, catch-up lessons) with a test that the example pack validates; fix the Continue docs; slim CLAUDE.md to rules and pointers with an ADR index | DOC-01–DOC-03, DOC-17, TCP-01 | M | Opus |
| 30 | **Web storage to IndexedDB** before the course grows (localStorage caps around 1,900 sessions) | ARC-01, DATA-05, PERF-08 | M | Opus |

---

## 3. Decisions (all accepted by Ben on 2026-10-25)

Ben accepted every recommendation below on 2026-10-25. D17: من فضلك is accepted as spoken Arabic. The app was also renamed **כיפכ** (from كيفك), with the ids `kifak` / `com.bentzisla.kifak` (D8). Wave 0 shipped in PR 201; wave 1 in PRs 202–206 and release 1.9.81. Wave 2 shipped in PRs 215 and 216 (W2-1, W2-2) and release 1.9.82: release gate, no new Azure clip (ADR 0015 §5b), sync data fixes (DATA-01–04), lesson loss (PLY-01, PLY-09, PLY-10), validator rules, privacy text and a policy draft (minimum age 13, D13). Wave 3 (PR 212): #18 dagesh on ב and its rule, Arabic wrapped in `{ar:}` (QA-07), msaContrast notes in learner language (CB-03, CB-16), #16 sources registry and decisions log with the review files marked unverified (`docs/curriculum/sources.md`, `decisions.md`, open item D14), docs/04 rows and §7, level-word fixes and 20 new catch-up words (CX-02, CX-04), #17 tiers from the level lists (CX-01). Wave 4 (same PR): #24 lessons in groups of at most 3 new items, each followed by practice (146 lessons reordered, so exercise indices of older reports point elsewhere; 16 lessons still warn), #23 checkpoints said from memory (ADR 0021 §4 amended), #20 in part (a story can be heard without text first), #22 in part (the ق=א note at قهوة). Wave 5 in part: orphan clips left out of the app (AUD-03), one lucide module per icon (PERF-03), one description of Continue (DOC-01, DOC-02), the unit-pack format brought up to date (DOC-03), #30 web progress in IndexedDB (`e2e:storage`). Wave 4's rest (R6) shipped in 1.9.89: Section 0 minimal pairs, transformation drills, the speed setting and longer dictation. 1.9.92 (2026-11-01): #26 accessibility (UI-01, UI-02, UI-11, LIVE-01, LIVE-02), #15 transliteration fading per item in every section with the reveal tap (PED-03, D1), and the first half of #25 (SRS-02 one lapse per day, SRS-03 leech as a current state, D10; ADR 0008 §2 amended). The rest of #25 shipped on 2026-11-11 after the simulation rerun (SRS-01: weak evidence never raises difficulty, and a hint, an innocent constituent or a re-queued pass grades nothing; SRS-04: one FSRS update per item per local day; ADR 0019 §3 amended). Still open: ESLint (D16, after `section4`), R8 (needs a phone test). Still waiting on Ben: the privacy-policy **[CHECK]** lines (D13) and labelling the six review files (D14). **Native review is deferred** (Ben, 2026-10-28, [ADR 0024](../../adr/0024-work-without-a-native-reviewer.md)): the second native reviewer and every question only a native can answer are in [native-review-backlog.md](../../native-review-backlog.md); what is left of the plan goes on without them (§12.1).

Each of these changes what the learner gets, so none is fixed without your word.

| ID | Decision | My recommendation |
|---|---|---|
| D1 | Transliteration from u17: today it switches off for everything, new words included | Per-item fading in all sections, reveal tap everywhere (PED-03) |
| D2 | MSA and Egyptian words as trap distractors (حافلة, اذهب, طبيب, الساعة كام؟): allowed under hard rule 1? | Remove them; MSA contrast belongs in `msaContrast` cards (TCP-05, CB-09, QA-06) |
| D3 | Native authority: treat the AI-written review answers as unverified and find a second native reviewer | Yes; re-ask the questions those answers decided (SRC-02, SRC-03) |
| D4 | `speak_respond` self-grade without seeing the model | `hard`, same as after a reveal (PLY-02) |
| D5 | Addressee gender separate from the learner's gender, so men also practise كيفِك | Yes, as an amendment to vision §3.8 (PED-06) |
| D6 | Checkpoints with recall turns (amends ADR 0021 §4) | Yes (PED-01) |
| D7 | New exercise kinds `hear_pair` (minimal pairs) and `transform` (needs ADR plus schema bump) | Start without new kinds; add them after the first content proves useful |
| D8 | Rename the app id away from the old name now, while yours is the only install | Yes (GAP-05) |
| D9 | Ship Sections 0–1 in the APK and download the rest | Yes before ~U40 (PERF-01). **Done 2026-11-01:** phone builds of `origin/main` bundle `section1` (`tools/phone-build/README.md`) |
| D10 | SRS grading changes (amends ADR 0019) | Yes, after the simulation rerun (SRS-01) |
| D11 | Lower ElevenLabs bitrate (needs one listening pass) | Try 40 kbps on one unit (PERF-11) |
| D12 | Normalize loudness between voices (gain only, no re-listening needed) | Yes (AUD-04) |
| D13 | Adaptive daily goal rising above the chosen goal | Never above the chosen goal without asking (UX-10) |
| D14 | "Sign out, keep" semantics: whose store is it afterwards? | Copy to guest, detach from the account (DATA-14) |
| D15 | Streak and reminders on Shabbat and Yom Tov | Optional calendar exemption (compatible with ADR 0016) (GAP-08) |
| D16 | ESLint + Prettier, landed after `section4` and catch-up merge | Yes (OPS-06, ARC-06) |
| D17 | Arabic for "please": من فضلك labelled MSA, though your teacher lists it as spoken | Ask the teacher; keep both if confirmed (CA-10) |

---

## 4. Curriculum and its sources

### 4.1 What is solid
- No MSA outside `msaContrast`, no Egyptian or Gulf forms in answers, prompts or dialogue lines (all four unit reviews and the mechanical sweep agree).
- The settled choices (ق as א, ث as t, ذ as d, ج as ג') hold everywhere; the ة -e/-a rule is applied.
- Every lesson meets the structural rules: ≤7 new items, 12–16 exercises (real_life 8–16), ≥50% production from l2, `say_he_to_ar` minimums, story shape (ADR 0014), `titleHe` from u25.
- No distractor equals a correct answer; no unreferenced lexicon item; no « ».
- Cultural content (courtesy formulas, hosting, holidays) is accurate.

### 4.2 Course-wide problem patterns (fix once, everywhere)

| Pattern | Size | Fix |
|---|---|---|
| `byGender` used for a third person or the thing described, so the form follows the learner | 39 items (12 verbs/pronouns, 19 thing-adjectives, 5 person-adjectives, 3 nouns) | Section 2 #2 |
| Hebrew transliteration of ب without dagesh (Hebrew readers say "v") | 336 places in 22 units | Section 2 #18 |
| Correct alternatives rejected (no `alsoAccept`, one tile order) | ~45 tile answers with movable words, plus ~25 named cases | Section 2 #7 |
| Items introduced but never in a graded exercise | 13 items | Section 2 #19 |
| Glosses that collide (ما شاء الله = الحمد لله "ברוך השם"; بيجي = إجا "הוא בא"; حكى only "סיפר"; رسالة only "מכתב") | ~10 | Distinct first glosses; generated reviews must not accept one for the other (CA-07, CX-08, CC-1802, CB-24, QA-08) |
| Learner-facing jargon in `msaContrast` notes ("בלוק-ליסט", "צ'אנק") and wrong MSA notes | 17 items u10–u16, 176 notes total | Rewrite the notes in learner language (CB-03, CB-16) |
| Unit specs out of date with content (agents briefed from them write rejected content) | u09–u16 and others | Sync specs or mark content as authority (CB-10, CA-33) |
| Arabic outside `{ar:}` in Hebrew copy (wrong font and bidi) | ~214 strings, mostly u01–u08 | Mechanical sweep (QA-07, CA-16) |

### 4.3 Specific errors worth fixing first
- **Tips that teach something false:** يسلمو as the reply to thanks (CA-03); the ث tip (CA-04); قريب/بعيد "never change for gender" (CA-05); سبح ↔ שחה as cognates (CB-04); أحلى ↔ אחלה called a false friend (it is a cognate, CC-2101); "the verb doesn't change after رح" (CC-2001); مشغول agrees with the line vs the person, both said (CB-07); the female guest addresses the male host in the feminine (CD-03).
- **Lines that are wrong:** شو عملت جودي؟ transliterated as "I/you did" (CC-2401); سبحت with ש (CC-1701); "{שאל|שאלי} אותך" is ungrammatical (CC-1801); "{תיפגש|תיפגשי} את" (CA-15); mixed-script typos "ليش לأ؟", "לم" (CA-16); MSA case ending الحَمْدُ (CA-18); أخوو in u07.l4 (QA).
- **Dialogues that don't hold together:** u15.l5 phone call (CB-02); u01.l5 and u02.l5 greeting loops (CA-08, CA-09); the u12.l5 job question (CB-08).
- **Needs a native check** (deferred, [native-review-backlog.md](../../native-review-backlog.md) §5): short number forms before nouns (خمس شيكل) and teens in -ar (CA-06); دان for "ear" (SRC-08); معلش vs معليش; مضطرّ vs مجبور; أسبح على البحر vs بالبحر (CC-2004); اتجوّز spelling; من فضلك (D17).

### 4.4 Scope, frequency and recycling
- **Importance tiers are inverted** (CX-01): mother, year, week, door, eye and خلص are tier 5 ("rare"); air conditioner and technician are tier 1–2. The tool ranks by how often the course reuses an item, not by real-world frequency. Reviews spend time on the wrong words.
- **Core verb forms missing** (CX-02, verified by grep): ما بفهم 0, بشوف 0, بشرب 0, بنام 0, باجي 0, بيروح 0, بعمل 1. The present tense itself is drilled (بقدر 53, بلعب 26); the gap is lexical. Add rows to `level-vocab.yaml` and let the catch-up pipeline (ADR 0023) teach them. Also missing per CC: وصلت, نسيت, خلصت, قعدت, اتّصلت, الشهر الجاي, السنة الجاية; per CA: كمان مرّة, شوي شوي, باي, ع اليمين / ع الشمال.
- **Recycling collapses after Section 1** (CX-03): about half the Section 2–3 items never appear in a later unit; catch-up words appear only in their own lesson. 0 of 58 `say_he_to_ar` in u17–u24 recall an earlier unit, against ADR 0019's "about a third" (CC-X02).
- **`level-vocab.yaml` claims words are taught that aren't** (CX-04, SRC-06): طيّب "OK" is mapped to "kind-hearted", بارد to the noun "a cold", بس "but" to "only", دينة to دان. The validator checks only that ids exist.
- **Cast under-used** (CX-10): Shir and Gilad (the two Israeli adults who learned Arabic, the learner's role models) speak zero lines; Samira's job drifts (K34).
- **Hebrew bridge used patchily** (PED-10, CX-09): `root` is set on 0 of 978 items; no cognate or false-friend fields; the كيف/כיף warning and a sound-correspondence card (ث↔ש, ض/ظ↔צ, ق↔ק) are missing.

### 4.5 Sources and authority (the biggest curriculum risk)
- **0 of 978 items are native-approved**; docs/04 §7 says native review is required before merge (SRC-01). 687 `TODO(native)` comments in `content/` have no ids or ranking; only 36 questions ever went to a native (SRC-11).
- **Part of the "native review" is AI output** (SRC-02, confirmed): `native-review-responses/2.md` opens "אני לא דובר יליד מעכו או מאום אל-פחם"; the u12–u20 file ends "אם תרצה, אני יכול להוציא עכשיו את הטופס המקוצר". Decisions built on these files are treated as native-confirmed.
- **One teacher drives global changes** (SRC-03): هنّي, عبراني, the ة rule, with no second source and no decisions log. Galilee is inside the declared reference dialect, so nothing shown is wrong; the risk is that nobody can see why a form was chosen.
- **The audio is the strongest pronunciation teacher and has the weakest check** (SRC-07): no native has confirmed that the ElevenLabs voices sound Palestinian; Ben (a learner) and a Gemini second ear are the only checks.
- **docs/04 is stale against the lexicon** (SRC-04): it still lists هم for "they" and describes ج as "ג' רכה כמו ז'קט".
- **Religious and cultural content** has had no review by someone from the community it describes (SRC-13).

**Proposed source and review system** (details in [reports/curriculum-sources.md](reports/curriculum-sources.md)):
1. `docs/curriculum/sources.md`: which reference decides what (Olive Tree Dictionary for lexicon and spelling; a Palestinian corpus such as Curras for attestation; the teacher for the Galilee forms; Madrasa only as a fallback, never to change settled choices).
2. `docs/curriculum/decisions.md`: one row per settled form (form, decision, who, date, source), seeded from the teacher's sheet and the K/N items.
3. Re-label the AI-written review answers as unverified; list the decisions that depended on them and re-ask those.
4. A native review page (Artifact, audio first): the reviewer hears the clip, sees the Arabic and the Hebrew, answers OK / fix / unsure. Batches of 50, ordered by importance tier × exposure.
5. A second native reviewer from another town (e.g. a West Bank or Jerusalem speaker) for a sample, to see where the teacher's forms are local.
6. `tools/corpus-check`: flag lexicon forms not attested in a Palestinian corpus (would catch دان, هناك in minutes).

---

## 5. Teaching and training methods

### 5.1 What exists today

| Method | Skill | In the course | Verdict |
|---|---|---|---|
| `say_he_to_ar` recall (ADR 0017/0019), dialogue `say` lines (ADR 0021) | Speaking from memory | 316 | The best method in the app; keep growing it |
| `tile_build` | Production (silent word bank) | 366 (23%) | Counted as full production but trains recognition of order more than recall |
| `speak`, `speak_respond` | Speaking (repeat / scripted reply) | many | Good for first exposure; `speak_respond` has 1–2 expected answers only |
| `type_ar`, `listen_type` | Writing, dictation | 33 + 78 | Dictation capped short |
| `listen_select` and other listening | Listening | 275 of ~1,588 graded (17%) | Prompts mostly 1–2 words; only 18 have 5+ words |
| Dialogue, story (ADR 0014) | Connected listening and reading | 450 + 221 lines | Text always shown while audio plays; never spaced or re-heard |
| Intro, tip and grammar cards | Exposure, explanation | 43% of screens | Shown in blocks of up to 7 before any retrieval |
| Warm-ups, section refresh, review steps, extra practice (ADR 0009/0012/0019) | Spaced retrieval | every lesson | Careful and research-based |
| Challenge engine (`challenge/`) | Difficulty | reachable via Settings | Changes exercise format only, not the language |
| Hints and glosses (ADR 0020), remedy cards (ADR 0018) | Scaffolding, correction | throughout | Mistake type is never shown at the moment of the mistake |
| Checkpoints | "60-second conversation" | 10+ | Listen-and-repeat, not recall (PED-01) |
| Record-and-compare | Pronunciation self-check | fallback path only | Not offered when the recognizer works (MTH-10) |

Strengths: recall from meaning is everywhere, spacing is careful (FSRS with tiers, neglect, mastery), grading separates recognition from recall, and there are no dark patterns.

### 5.2 What is missing, ranked by learning gain per effort

| # | Method | What it trains | How, in this app | New kind? | Effort |
|---|---|---|---|---|---|
| 1 | Speed ladder | Listening at real speed | Playback rate 1.15–1.3× at challenge level ≥2, plus a learner setting; no new audio | No | S |
| 2 | Listen-first stories and dialogues | Comprehension without reading | Text hidden until a second play or a tap; a gist question first | Optional field | S–M |
| 3 | Transformation and substitution drills | Generating sentences, grammar | "Make it negative / feminine / past" on tiles and `say_he_to_ar`; frames (90 items, never drilled) as the source | Later `transform` | S–M |
| 4 | Minimal pairs and Section 0 sounds | Hearing and saying ع/ء, ح/ه, ق/ك, emphatics, vowel length | Real word pairs on `listen_select` first, ≥3 voices; later `hear_pair` ABX | Later `hear_pair` | S → M |
| 5 | Longer dictation, audio cloze | Decoding connected speech | `listen_type` up to 8–10 words; `fill_gap` with audio and hidden sentence | No | S |
| 6 | Free-production prompts | Pushed output | `speak_respond` with 3–5 valid answers and a "compare with models" reveal; a third of `what_would_you_say` becomes recall | No | S |
| 7 | Spaced re-listening | Retention of connected speech | Old dialogues and stories return audio-only with 1–2 checks in reviews | No | M |
| 8 | Compare-to-native after every attempt | Pronunciation self-monitoring | Play own recording next to the model, also when the recognizer passed | No | S–M |
| 9 | Echo shadowing with back-chaining | Fluency on long sentences | Optional `rounds` on `speak` for 5+ word sentences | Field | M |
| 10 | Numbers, prices, times fluency | High-frequency listening | `listen_select` with numerals that separate 13/30, 14/40, quarter/half | No | S–M |
| 11 | Pretest before intro cards | Desirable difficulty | Ask before teaching, then show the card | No | S |
| 12 | Hebrew-cognate bridge drills | Transfer from Hebrew | Root and cognate data on intro cards and words screen; a sound-correspondence decoder | Fields | S |
| 13 | Branching role-play | Conversation | Real-life lessons with choices that change the dialogue | Yes | L |

Two engine facts shape this list: the speech check folds ق/ك, ح/ه, ث/س and ض/ظ/ذ/ز/د by design (ADR 0004), so it cannot grade pronunciation contrasts (MTH-02); and addressee forms follow the learner's gender, so a man never practises كيفِك (PED-06, decision D5).

Also: the level card and can-do lines come from path position, not demonstrated performance (PED-09); the answer could be split into "covered" and "said from memory".

---

## 6. Learning engine, SRS and progress

- **Grading bugs (fix first):** ENG-01 (typo tolerance accepts dropped negation, wrong person, wrong gender); ENG-03 (speech can't tell تعال from تعالي); CB-01 (weekday regression); ENG-02 (alternatives credit unsaid items); ENG-05 (a passed unit test credits 58 items from later units); ENG-06 (one-word frames match bare words, crediting frames 11 units early); ENG-07 (digits in a transcript never match number words; not measured how often the recognizer writes digits); ENG-08 (ق written as أ fails on short words).
- **SRS:** `hard` is sent for seven kinds of weak evidence and permanently raises difficulty; about 2× slower stability growth for items reviewed when due (SRS-01). Every same-day `again` is a lapse, so four failed sessions in one day make a leech (SRS-02), and a leech is a leech forever (SRS-03). The FSRS day is a UTC day (SRS-04). Warm-ups shrink when one item can't be built (SRS-05). Catch-up lessons interact badly with review-step ids, the kept voice recording and test-out (SRS-06, SRS-07, SRS-09).
- **What holds:** core never reads the clock; 704 lessons and checkpoints were played automatically for m and f with every pref combination, and nothing threw or mutated; event ordering, set union, the DST-free streak, XP and the path gates match the ADRs.

## 7. Player, screens, design and accessibility

- **Player:** PLY-01 (lesson thrown out on resume), PLY-02 (blind self-grade), PLY-04 (speech probe has no timeout), PLY-06 (Hebrew typed in Arabic mode graded wrong and recorded as a mistake; detect the script), PLY-07 (any prompt with `{` loses glosses and hints; 429 prompts), PLY-09 (no exit guard on web and iOS, no resume), PLY-10 (save failure shows success), PLY-11 (gloss context re-renders on every keystroke and scans the lexicon).
- **Screens:** UX-01 (learned words run ahead), UX-02 (nickname never reaches the account), UX-03 (guest reset leaves a half-new state), UX-04 (invite link skips onboarding), UX-05 (web shows reminders that never fire), UX-07/UI-07/LIVE-03 (no max width on web), UX-09 (a returning learner must play u01.l1 before signing in), UX-13 (English "Unmatched Route" page), UX-15 ("עוקבים" for both following and followers), UX-16 (TTS labelled "דובר ילידי").
- **Live walkthrough** (web, 375×812, dark): the dotted underline under tappable Arabic reads like letter dots (LIVE-01); the wrong-answer sheet covers 45% of the screen and clips "למה?" (LIVE-10); the daily goal is chosen in minutes but shown as unlabeled XP (LIVE-05); "100% מהמילים החשובות בזיכרון" after one lesson (LIVE-11); "1 ימים ברצף" (LIVE-04); a card with both "חזרה קצרה" and "חדש!" (LIVE-08).
- **Design:** Hebrew is one family (Rubik) everywhere, as wanted; no physical left/right styles; the palette passes contrast tests. Issues: `Button` has no accessibility role (UI-01); dark-mode mic contrast 2.07:1 (UI-02); Arabic drawn outside Noto Naskh in places (UI-03); the Arabic size setting skips tiles, feedback, FillGap, IntroCard rows (UI-04); fake bold weights (UI-05); web icons are still the Expo template "A" and Expo blue (UI-06); the status bar ignores the in-app theme (UI-08); the Learn hero's dark "המשך" looks disabled (UI-09); about 50 "בקרוב" units fill the map (UI-19, LIVE-06).

## 8. Data, sync, backend, security, privacy

- **Data:** DATA-01 to DATA-05 (Section 2 #12, #30); DATA-07 (pre-migration DB backups never deleted); DATA-08 (no tab coordination on web); DATA-09 (a lost refresh answer ends the session; retry once); DATA-11 (raw `{נסה|נסי}` in a native alert).
- **Backend:** no auth bypass, IDOR, injection or blocked-user leak; refresh rotation and reuse revocation hold. Risks: one account can drain the daily D1 read quota for everyone (API-01: Workers Rate Limiting binding, per-user read budget); 400-day streak walk per push (API-02); read-then-write caps overshoot under parallel pushes (API-03); future-dated sessions accepted (API-04); grace-window replay (API-05); friend abuse reports never read (API-08); the quota alert depends on blocked GitHub Actions (API-13); a missing pack path returns `index.html` cached for a year (API-14).
- **Security:** no secrets in tracked files or history (937 commits); SecureStore on native; content packs hash-checked. Issues: SEC-01 to SEC-03 (Section 2 #13); SEC-04 (the triage skill feeds learner text to an agent with production credentials; add a "treat as data" rule and a read-only D1 token); SEC-05 (web tokens in localStorage, no CSP); SEC-06 (release signed with the public debug key); SEC-07 (unneeded Android permissions); SEC-08 (zod 4.6.5 DoS fixed in 4.6.6); SEC-09 (unverified custom invite scheme; use App Links).

## 9. Audio pipeline
Every playable line has a clip (3,442 rows, 0 silent); 1,911 clips are ElevenLabs, 1,531 still Azure; character voices for u27+ are complete. Issues: AUD-01 silent answer button; AUD-02 Azure not blocked by tools; AUD-03 210 orphan clips (4.4 MB) in every build; AUD-04 loudness differs up to 7.4 dB inside one story (gain-only fix); AUD-05 no course-wide silent-line gate outside u25+; AUD-08 a change to `translitToArabic.ts` would re-key hundreds of ElevenLabs clips (pin applied keys in a test); AUD-09 the listening page loses marks on reload (localStorage, keyboard flow, JSON verdict block); AUD-10 `retake.mjs` logs takes only at the end; AUD-13 `tools/tts-triage` is uncommitted and its `.venv` is 1.1 GB inside the workspace.

## 10. Tools, repo, performance, architecture
- **Content tools:** validator 0 errors, 263 warnings (216 transliterator gaps, 41 unknown stems); build is deterministic. Issues: TCP-01/02 unit-pack loses `characterVoices` and all comments; TCP-04 intro card of a later-lesson item not flagged; TCP-05 blocklist misses visible MSA tiles; TCP-07 `fill_gap` barely checked; TCP-11 validator parses each lesson 3 times (~10 s).
- **Repo and CI:** OPS-01/02 (Section 2 #8); OPS-03 Node 26 locally vs 22 in CI, nothing pinned; OPS-04 88 worktrees, 186 of 226 local branches merged; OPS-06 no ESLint/Prettier; OPS-07 103 `.tsx` components with zero component tests; OPS-08 audio in git (58 MB in HEAD, ~113 MB pack at u29 of 82); OPS-10 version numbers collide across parallel branches and versionCode stops at 99.
- **Performance:** APK 120.8 MB vs 80 MB target (PERF-01); R8 off (PERF-02, ~8–11 MB); all 1,871 lucide icons shipped (PERF-03, ~2.1 MB, 22% of the web bundle); boot parses the whole history 4 times (PERF-05); a one-event sync replays the whole FSRS history under the DB lock (PERF-06); the course is deep-copied per gender at import (PERF-07); one changed clip re-downloads a whole unit's audio pack (PERF-09).
- **Architecture:** core is pure (no RN, no clock, no randomness), `src/data` never imports `features/account`, type escapes are rare. Issues: ARC-02 exercise-kind rules in 21 hand-written sets across 10 files (make one exhaustive kind table in core); ARC-03 validator re-implements core in untyped .mjs; ARC-04 `ArText.speaker` changes clip keys without a schema bump (older app + newer packs = silent lines); ARC-07 `useSpeechCheck.ts` (506 lines) barely tested; ARC-08 lesson rules live inside a React component (a core lesson controller pays off most); ARC-11 106 silent catch blocks.

## 11. Docs
DOC-01 Continue docs say "no review step" (there are five Continue actions); DOC-02 CLAUDE.md's ADR 0019 digest describes the rejected alternative; DOC-03 authoring templates fail the validator; DOC-04 Azure documented as default; DOC-05 no privacy policy; DOC-06 no release runbook (it lives in agent memory); DOC-07/08/09/10 README, roadmap, product spec and architecture frozen at older versions; DOC-11 vision principle 7 (native recordings) contradicted by ADR 0015 without amendment; DOC-12 eight amended ADRs don't say so, no ADR index; DOC-14 open-items tables broken by blank lines, stale rows (I4, I22); DOC-17 CLAUDE.md is ~24 KB with a 7,500-character ADR cell; DOC-18 three conflicting phone-install instructions; DOC-19 docs/04 dagesh rule contradicts its own example.

---

## 12. Proposed plan in waves

| Wave | Content | Size |
|---|---|---|
| 0 | Section 0 (push, rescue, back up, ignore secrets, sync main) | 30 min |
| 1 | Grading and content bugs that hurt learners now: Top-30 #1–#7, #10, #11, #19, mourning items, u15.l5 dialogue, false tips (4.3) | 2–3 days |
| 2 | Safety nets: #8 release gate, validator rules (byGender third person, intro before test, MSA inside `{ar:}`, select answer = line text, every item graded, template packs validate), #14 Azure guard, #12 data fixes, #13 privacy, #9 lesson loss | 2–3 days |
| 3 | Curriculum quality and authority: #16 sources and review system, #17 tiers, #18 transliteration sweep, glosses, msaContrast notes, unit specs, docs/04, core verb gaps via catch-up, recycling plan | 1 week plus native time |
| 4 | Teaching methods: #20 listening, #23 checkpoints, #24 interleaving, #21 transformation drills, #22 pronunciation and Section 0, spaced re-listening, compare-to-native (ADRs where needed) | 2–3 weeks |
| 5 | Scale and maintainability: #28 size, #30 IndexedDB, exercise-kind table, lesson controller, ESLint, CLAUDE.md slim and ADR index, release runbook, docs refresh, worktree and branch cleanup | 1–2 weeks |

### 12.1 What is left, without a native reviewer (2026-10-28)

Waves 0–2 are done, and so is most of waves 3–4 (PR 212, see §3). Ben, 2026-10-28: no native reviewer for now; the rules are [ADR 0024](../../adr/0024-work-without-a-native-reviewer.md) (no taught form replaced on a model's opinion, attested alternatives only accepted, fixes reuse taught Arabic). What remains, in order:

| Step | Content | Findings | Needs |
|---|---|---|---|
| R1 | **Done 2026-10-28** (Ben's takes for the 28 clips, `c3c1e4d`). Dialogues and stories that did not hold together, rewritten from taught Arabic (backlog §5 says how), plus CC-2103 and CC-2201: 28 new clip keys, silent until Ben picks their ElevenLabs takes | CB-02, CB-08, CB-17, CB-28, CC-1704, CC-1705, CC-1805, CC-1902, CC-2104, CC-2402, CA-22, CD-18, CC-2103, CC-2201 | Ben's ear for the 28 clips |
| R2 | **Done 2026-10-28**: glosses "משרה" (CB-26) and "עדיין" (CC-1905), the u05 يسار tip softened (CA-31), ممكن آكل هون؟ accepted (CC-2301). CC-2103 and CC-2201 went with R1 | backlog §5 | nothing |
| R3 | **Done 2026-10-28.** Validator: a taught word in `level-vocab.yaml` must be one of its items' forms, or carry `lemma: true` (66 rows); 8 rows now name the taught form (دان, احدعش, ثلطعش, ولّا, آخر الأسبوع, جدّي, معلّم, قهوة) | SRC-06 | nothing |
| R4 | **Recall done 2026-10-28:** two `say_he_to_ar` per unit in u17–u24 now recall an earlier unit's sentence verbatim (same clips), the two new-Arabic targets (u20.l5, u23.l3) are gone, and the validator warns on a unit with no such recall. The core-verb catch-up lesson u12.l11 (CX-02) is merged. **Recycling pass 2026-10-28 (CX-03):** 24 story and dialogue lines in u13–u29 now bring back 26 catch-up words (tier 1–2 first: the u12.l11 verbs, جوزي, مرتي, صاحبي, حدا, حامي, دقيقة, شهر, نهار, جامعة, دايما, بدّي أشتري, باخد; then كاش, امتحان, جاج, فواكه, كعكة, موسيقى, شنطة), only as comprehension or tile-built lines, not as `reviewItems`, so they open no ADR 0023 catch-up gate; catch-up items with no later use 78 → 58. **Second pass and warning 2026-10-28:** the validator warns per unit on tier 1–3 words and chunks unused in the next 4 units (338 found course-wide, so the gap is wider than the catch-up words); 14 more lines in u02–u25 bring back tier-1 items (أهلا وسهلا, قريب من, ليش, صحّتين, أعطيني, قبل, اليوم, باكل, باجي, بروح, اشتغل, قال, لسّا, ناس). **Third pass 2026-10-31:** 86 lines in u02–u29 bring back 92 of the 94 tier 1–2 items ([list](../../curriculum/cx03-recycling.md)); left: قدّيش الكيلو؟ and وقّف هون. Still open: the tier-3 items the warning lists (about 210), unit by unit as units are revised **Fourth pass 2026-11-06, batch 1:** 76 lines bring back all 114 tier-3 items of u01–u13, including قدّيش الكيلو؟ and وقّف هون (225 → 111). **Batch 2, 2026-11-07:** 87 lines in u16–u28 bring back the 111 of u14–u25 (111 → 23). Left: the 23 items of u26–u27, outside the two batches. | CX-03, CC-X02, CX-02 | Ben's ear for catch-up clips |
| R5 | **Done 2026-10-28:** every unit spec (u01–u29) opens with a "התוכן הוא הסמכות" banner and its known drift (lessons added since, items not listed, ids that left the lexicon, the u11 day names, u12 عبراني, u13 L5); אִנְתַ → אִנְתֶה in the tables, u26 counts 31 items; the spec template and CLAUDE.md say the content wins | CB-10, CA-33, CD-28 | nothing |
| R6 | **Done 2026-10-28 (1.9.89):** #22 Section 0 "צלילים" (u00: 10 minimal pairs in three voices, from Practice, off the path) with tips on what a Hebrew speaker must know (kasra between ִ and ֶ, trilled ر, ق/ث/ذ, ج, ֵי/וֹ, final ة); #21 four transformation-drill lessons (u09.l9, u16.l7, u18.l7, u20.l7: hear, build, change the person or tense); all 50 clips are the ear-drill takes Ben chose. #20 the playback-speed setting and 11 longer dictations (a 6–10 word line of the previous unit's story, its own clip). **Still open** (open item I39): numbers/prices listening, more pairs and chains (new clips), the new kinds (D7) | MTH-01, MTH-03, MTH-05 | nothing |
| R7 | Wave 5. **Done 2026-10-28:** one exercise-kind table in core (`KIND_TRAITS`, ARC-02); the lesson's gloss and hint policy moved from LessonPlayer to `packages/core/src/lesson` (ARC-08 step 1; the rest of the controller, one concern at a time, is still open); `docs/adr/README.md` index with Amended-by lines checked by doc-lint (DOC-12); CLAUDE.md slimmed (DOC-17); `docs/release.md` (DOC-06); one phone-install path (DOC-18); README, docs/01, 02, 06 refreshed (DOC-07–10); `tools/cleanup-worktrees` (OPS-04); R8 and resource shrinking turned on (PERF-02). ESLint (OPS-06, D16) on 2026-10-28 without waiting for `section4`, which changes only content: `eslint.config.mjs`, bugs and React hook dependencies only, inside `pnpm check`. **Still open:** R8 checked on the phone (sign-in, speech, report screenshot); finishing the cleanup on Ben's PC (the long-path fix, then `--apply` again); Prettier (D16's second half: a whole-repo reformat, best done when few branches are open) | ARC-02, ARC-08, DOC-06, DOC-12, DOC-17, PERF-02, OPS-04, OPS-06 | Ben's phone for R8 |

Not done until a native is available: the native review page, the second reviewer, `tools/corpus-check`, every K/N item ([native-review-backlog.md](../../native-review-backlog.md)).

Each wave ends with a release per the project's routine (version bump, What's new, phone build, web deploy).

---

## Appendix A: every finding

Sorted by area, then severity. "re-rated" = the verifier confirmed the finding but lowered the severity; "confirmed" = reproduced on origin/main. Full evidence and fixes: [reports/](reports/).

| ID | Severity | Area | Finding | Verified |
|---|---|---|---|---|
| ENG-01 | high | Learning engine | Sentence-level typo tolerance accepts meaning changes as "almost" (dropped negation, wrong person, wrong gender) | confirmed |
| ENG-02 | medium (was high) | Learning engine | Alternative answers credit items the learner never produced (speak_respond, type_ar, tile_build alsoAccept) | re-rated |
| ENG-03 | medium | Learning engine | Speech scoring cannot tell the two addressee-gender forms apart | confirmed |
| ENG-04 | medium | Learning engine | `resolveGender` leaks base-only fields into a gender variant (`arVocalized`, `glosses`) |  |
| ENG-05 | medium | Learning engine | A unit test credits, and creates cards for, items of later units | confirmed |
| ENG-07 | medium | Learning engine | Digits in a recognizer transcript never match number words |  |
| ENG-06 | low-medium | Learning engine | A frame's `___` disappears in normalization: a one-word frame is a whole-text match for that bare word | confirmed |
| ENG-08 | low-medium | Learning engine | A glottal-stop ق spelled with hamza-on-alef escapes the ق/ء phonetic class |  |
| ENG-09 | low | Learning engine | Hint-softened blame applies to typed answers only, not spoken ones |  |
| ENG-10 | low | Learning engine | Dialogue hints are dialogue-wide, and dialogue line skill outcomes ignore them |  |
| ENG-11 | low | Learning engine | A retry appended at the end can land next to an exercise with the same prompt |  |
| ENG-12 | low | Learning engine | No Unicode normalization of learner input or transcripts |  |
| ENG-13 | low | Learning engine | Transliteration folds miss Hebrew homophones (ט/ת, שׂ/ס, ז׳/ג׳) |  |
| ENG-14 | low | Learning engine | Evidence and skill tables disagree with the ADR text (dialogue speak lines, story build checks, "writing") |  |
| ENG-18 | low | Learning engine | Missing tests for important branches |  |
| ENG-15 | nit | Learning engine | `subjectDrop` treats any ب-initial word as a first-person verb |  |
| ENG-16 | nit | Learning engine | `say_he_to_ar` "I said it right" extends the correct run though it grades `hard` |  |
| ENG-17 | nit | Learning engine | TTS respeller: stale header and narrower geresh set |  |
| ENG-19 | nit | Learning engine | Performance: whole-lexicon scans on every tap |  |
| SRS-01 | medium (was high) | SRS & progress | FSRS `hard` is used for every kind of weak evidence, which pushes item difficulty up to its 10 maximum and cuts stability growth 4-6x | re-rated |
| SRS-02 | medium | SRS & progress | Since D1 every same-day `again` counts as a lapse: four failed sessions in one day make a permanent leech | confirmed |
| SRS-03 | medium | SRS & progress | A leech is a leech forever: lapses never decrease, so a recovered word is never mastered and is re-taught in every review | confirmed |
| SRS-04 | low | SRS & progress | Same-day reviews: the FSRS day is a UTC calendar day, and same-day credits add `reps` without adding stability |  |
| SRS-05 | low | SRS & progress | The warm-up picks exactly `max` items before checking that an exercise can be built, so an unbuildable item shrinks the warm-up |  |
| SRS-06 | low | SRS & progress | Review-step and section-refresh records share one namespace and are told apart only by path position; a lesson appended to u29 reinterprets the end-of-path refr |  |
| SRS-07 | low | SRS & progress | Catch-up lessons move a unit's voice capture away from its real-life finale in units without a story |  |
| SRS-08 | low | SRS & progress | "What you can do" counts a unit with an unplayed catch-up lesson as completed |  |
| SRS-09 | low | SRS & progress | Playing two catch-up lessons of a past unit can offer a test-out over the remaining catch-up lessons |  |
| SRS-10 | low | SRS & progress | Challenge state and latency medians are device-local, not in the event log as ADR 0008 §4 says |  |
| SRS-11 | low | SRS & progress | Residual of C4: the baseline is chosen by raw `reps`, dropping the other device's later reviews made before that baseline |  |
| SRS-12 | low | SRS & progress | Derivation cost grows with the whole log: full FSRS replay on every stale rebuild, several re-sorts, and the incremental path unused |  |
| SRS-13 | low | SRS & progress | Lessons a test-out completed count as "lessons completed" for warm-up eligibility and the section refresh |  |
| SRS-14 | nit | SRS & progress | Remedy triggers never decay: the second automatic showing fires 7 days later on the same old mistakes |  |
| SRS-15 | nit | SRS & progress | The generated exercise falls back to `type_translit`, a kind reviews must never use |  |
| SRS-16 | nit | SRS & progress | Dead exports and duplicates |  |
| SRS-17 | nit | SRS & progress | `catchUpLevelCap` compares unit ids as strings (origin) |  |
| SRS-18 | nit | SRS & progress | The voice recording cap can be exceeded by `first` recordings |  |
| SRS-19 | nit | SRS & progress | `learningReport` does not deduplicate events |  |
| DATA-01 | medium | Data & sync | Reset progress while a sync is in flight leaves a signed-in device permanently partial | confirmed |
| DATA-02 | medium | Data & sync | "Sign out and remove from this device" can wipe unsynced progress without trying to send it | confirmed |
| DATA-03 | medium | Data & sync | Pulled events the client cannot parse are skipped and the cursor moves past them for good | confirmed |
| DATA-04 | medium | Data & sync | Server-rejected events vanish from the account silently but stay in this device's progress | confirmed |
| DATA-05 | medium | Data & sync | Web: the whole progress store lives in 5 MB of localStorage; a full quota loses data silently | confirmed |
| DATA-06 | low | Data & sync | Every session finish and every sync re-reads and re-parses the whole event log |  |
| DATA-07 | low | Data & sync | Migration backups are never deleted, never restorable, and outlive "remove from this device" |  |
| DATA-08 | low | Data & sync | Web: two tabs run two stores' worth of state and two sync runtimes over one localStorage |  |
| DATA-09 | low | Data & sync | A refresh whose answer is lost (or not persisted) ends the session after 30 s |  |
| DATA-10 | low | Data & sync | A failed `attach` is swallowed: "signed in" with no sync, possibly on another account's store |  |
| DATA-11 | low | Data & sync | Storage screen alert shows raw gendered markup |  |
| DATA-12 | low | Data & sync | Transactions are not isolated from writes made outside them |  |
| DATA-13 | low | Data & sync | Missing tests for the race and failure paths above |  |
| DATA-14 | low | Data & sync | Signed out ("keep") is presented as guest, but the store still belongs to the account |  |
| DATA-15 | nit | Data & sync | `appendXp` writes the unclamped XP while the event carries the clamped one |  |
| DATA-16 | nit | Data & sync | Base URLs accept plain http |  |
| DATA-17 | nit | Data & sync | Stored prefs are not validated on load |  |
| DATA-18 | nit | Data & sync | Root layout selector calls a native API on every store update |  |
| DATA-19 | nit | Data & sync | `refreshUnsynced` parses every unsynced event to count them |  |
| PLY-02 | high | Lesson player | `speak_respond`: a blind "אמרתי נכון" earns the strongest grade, an honest look at the model costs a `hard`, and on a correct answer the model is never shown | confirmed |
| PLY-01 | medium (was high) | Lesson player | A lesson in progress can be thrown out to /learn with no dialog when the review-step or section-refresh gate changes | re-rated |
| PLY-04 | medium | Lesson player | The speech-engine probe has no time-out, so speak exercises can sit on "בודקים מיקרופון…" for the whole app session | confirmed |
| PLY-05 | medium | Lesson player | The mic starts while the model clip is still playing, so the recognizer or the recording can capture the native speaker | confirmed |
| PLY-06 | medium | Lesson player | Typing in the wrong script is graded wrong (and recorded as a mistake) instead of being caught | confirmed |
| PLY-07 | medium | Lesson player | Hebrew prompts containing any `{…}` markup lose all tap-glosses and production hints (ADR 0020 §5): about 150 exercises |  |
| PLY-08 | medium | Lesson player | Feedback "התשובה הנכונה" for typing: translit mode shows only Hebrew letters, and the Arabic-mode speaker button is usually silent |  |
| PLY-09 | medium | Lesson player | No exit guard on web (browser back or reload) or iOS swipe-back, and no resume: progress is lost without a word |  |
| PLY-10 | medium | Lesson player | A failure to save the lesson result is invisible |  |
| PLY-11 | medium | Lesson player | Player re-renders recompute every word's gloss with full lexicon scans, and the gloss context changes on every render |  |
| PLY-03 | low (was medium) | Lesson player | "אמרתי נכון" is not always available, against ADR 0003/0004 ("I said it right always accepts") | re-rated |
| PLY-12 | low | Lesson player | The speech fallback lasts one exercise: denied permission, network errors and silence cost a dead mic tap on every speak exercise |  |
| PLY-13 | low | Lesson player | `markWords` marks the wrong sentence and words in the "שמענו" result |  |
| PLY-14 | low | Lesson player | Dialogue `select` lines and story checks are graded on the first tap; standalone choice exercises use "בדיקה" |  |
| PLY-15 | low | Lesson player | The feedback sheet announces raw gendered markup to screen readers, and twice on Android |  |
| PLY-16 | low | Lesson player | `fill_gap`: the sentence's accessibility label speaks the answer |  |
| PLY-17 | low | Lesson player | Screen-reader gaps in the player |  |
| PLY-18 | low | Lesson player | "לא יכול/ה לדבר עכשיו" after the answer was revealed turns a recall into copying |  |
| PLY-19 | low | Lesson player | Silent or failed clips leave no trace: a speaker that does nothing, and a "playing" state that can stick |  |
| PLY-20 | low | Lesson player | Missing tests for pure speech and audio logic, and no player-flow tests |  |
| PLY-21 | low | Lesson player | `docs/screens/lesson-player.md` contradicts the code in several lesson-flow lines |  |
| PLY-26 | low | Lesson player | Voice capture can silently keep nothing |  |
| PLY-27 | low | Lesson player | Keyboard and back handling details |  |
| PLY-22 | nit | Lesson player | `say_he_to_ar` and `speak_respond` prompts render `{m |  |
| PLY-23 | nit | Lesson player | Leaving during "שומרים…" still jumps to the complete screen |  |
| PLY-24 | nit | Lesson player | Nested vertical `ScrollView`s in tip and grammar cards |  |
| PLY-25 | nit | Lesson player | Practice: `start()` has no catch, and the singular word count is wrong |  |
| UX-01 | medium (was high) | Screens & UX | "המילים שלמדת" and the Practice word count include words from lessons not studied yet (off by one lesson per finished checkpoint) | re-rated |
| UX-02 | medium (was high) | Screens & UX | The name the learner sets on Profile never reaches the account: friends see the Google name | re-rated |
| UX-03 | medium | Screens & UX | "איפוס התקדמות" (guest) leaves the learner inside the app in a half-new state: no onboarding, masculine address, Section 0 banner |  |
| UX-04 | medium | Screens & UX | An invite link opened on a fresh install skips onboarding entirely |  |
| UX-05 | medium | Screens & UX | On the web the reminder is promised and switched on, but nothing is ever sent |  |
| UX-06 | medium | Screens & UX | No privacy policy link anywhere, although Google sign-in collects name, email and photo |  |
| UX-07 | medium | Screens & UX | Web on a desktop or tablet stretches every screen to the full window width |  |
| UX-08 | medium | Screens & UX | iOS microphone permission text says recordings are not kept, but "הקול שלך" keeps them |  |
| UX-09 | fixed (was medium) | Screens & UX | A returning learner on a new phone cannot sign in before onboarding and a whole first lesson | "יש לי כבר חשבון" on onboarding step 1 (`/account?from=onboarding`), 2026-11-10 |
| UX-10 | low | Screens & UX | The daily goal the learner picks in minutes silently becomes a different XP goal ("goal creep") |  |
| UX-11 | low | Screens & UX | The report confirmation is green with a check mark even when saving the report failed |  |
| UX-12 | low | Screens & UX | Raw gender markup "{נסה |  |
| UX-13 | low | Screens & UX | No "not found" route: a mistyped or stale URL shows Expo's English "Unmatched Route" page |  |
| UX-14 | low | Screens & UX | Back links without a fallback (Words, Storage) do nothing after a web reload or a deep link; Storage renders blank on web |  |
| UX-15 | low | Screens & UX | "עוקבים" means both "Following" (button state) and "Followers" (list) |  |
| UX-16 | low | Screens & UX | The model voice on "הקול שלך" is called "דובר ילידי", but it is a synthetic voice |  |
| UX-17 | low | Screens & UX | At the end of the published content, Learn hides the words that are due |  |
| UX-18 | low | Screens & UX | Continue (and the nudge card's "יאללה, לומדים") silently do nothing when a due refresh or review step cannot be built |  |
| UX-19 | low | Screens & UX | Onboarding: Android back leaves the app and loses the answers |  |
| UX-20 | low | Screens & UX | Error screens are dead ends showing raw English |  |
| UX-21 | low | Screens & UX | The checkpoint intro does not say when speaking will not be checked |  |
| UX-22 | low | Screens & UX | Settings: "בדיקת דיבור אוטומטית" is shown and switchable while "תרגילי מיקרופון" is off |  |
| UX-23 | low | Screens & UX | Practice "N מילים וביטויים" and Profile "מילים וביטויים שלמדת" count different things |  |
| UX-24 | low | Screens & UX | The end-of-section refresh row says "הושלם" for a section whose later units are not published |  |
| UX-25 | low | Screens & UX | A web URL opens locked lessons and checkpoints directly |  |
| UX-26 | nit | Screens & UX | Plural address in two places in an app that addresses the learner by gender |  |
| UX-27 | nit | Screens & UX | Number agreement: "1 ימים ברצף", "רצף: 1 ימים", "1 מילים", "1 מילים לרענון" |  |
| UX-28 | nit | Screens & UX | The nudge picker previews the messages in the sender's gender |  |
| UX-29 | nit | Screens & UX | `/review` after a web reload says "אין מה לחזור עליו כרגע" |  |
| UX-30 | nit | Screens & UX | Profile measure label "יציבות בזיכרון" sits under a count of words |  |
| UX-31 | nit | Screens & UX | Blank loading states on Friends, Friend profile, Invite landing and Account |  |
| UX-32 | nit | Screens & UX | Small copy slips |  |
| UX-33 | fixed (was nit) | Screens & UX | open-items row I7 looks done | re-rated |
| UI-01 | medium (was high) | Design system | `Button` is not exposed as a button to screen readers | re-rated |
| UI-02 | medium (was high) | Design system | The mic button is a bright "neon" fill with a white glyph in dark mode (2.07:1) | re-rated |
| UI-03 | medium | Design system | Arabic rendered outside Noto Naskh (mixed Arabic faces) |  |
| UI-04 | medium | Design system | The "גודל טקסט בערבית" setting scales only part of the Arabic |  |
| UI-05 | medium | Design system | Synthetic font weights, and a nested-Text background on Arabic |  |
| UI-06 | medium | Design system | The web app's home-screen icons and theme colour are still the Expo template |  |
| UI-07 | medium | Design system | No layout for wide screens (tablets, foldables, desktop web) |  |
| UI-08 | medium | Design system | The status bar and root background ignore the in-app theme choice |  |
| UI-09 | medium | Design system | Dark mode: the Learn hero's "המשך" is a near-black slab inside the teal hero |  |
| UI-10 | low | Design system | Lesson header jumps when the bulb comes and goes |  |
| UI-11 | low | Design system | "עזר לי / לא הבנתי" are under-sized and look like text |  |
| UI-12 | low | Design system | Segmented controls wrap badly at phone width |  |
| UI-13 | low | Design system | Web switches use React Native Web's default Material teal thumb |  |
| UI-14 | low | Design system | The practice-calendar legend is wrong in dark mode |  |
| UI-15 | low | Design system | Token drift: raw radii, sizes, fonts and line heights in features |  |
| UI-16 | low | Design system | Three icon registries |  |
| UI-17 | low | Design system | Accessibility gaps in primitives |  |
| UI-18 | low | Design system | Character art integration details |  |
| UI-19 | low | Design system | Learn page hierarchy and length |  |
| UI-20 | low | Design system | The Profile header looks like an empty form field |  |
| UI-21 | low | Design system | A gendered intro shows both forms with only the masculine transliteration |  |
| UI-22 | low | Design system | docs/03 contradicts the code in many "בפועל / לא מומש" notes |  |
| UI-23 | nit | Design system | Primitive hygiene |  |
| UI-24 | nit | Design system | The learner's speaker colour in dialogue is ember |  |
| UI-25 | nit | Design system | Splash and adaptive-icon background use the pre-R1 primary |  |
| UI-26 | nit | Design system | There is no current visual baseline |  |
| UI-27 | nit | Design system | Small reading-rhythm issues |  |
| UI-28 | nit | Design system | The empty "המשך" bottom-bar state in dark is low contrast |  |
| LIVE-01 | high | Live walkthrough | Dotted underline on tappable Arabic looks like extra letter dots |  |
| LIVE-02 | medium | Live walkthrough | Tap targets and desktop layout |  |
| LIVE-03 | medium | Live walkthrough | Desktop width: no max-width container, everything stretches to 1280px |  |
| LIVE-04 | medium | Live walkthrough | "1 ימים ברצף" and other count grammar |  |
| LIVE-05 | medium | Live walkthrough | Daily goal unit mismatch: minutes chosen, XP shown |  |
| LIVE-06 | medium | Live walkthrough | Locked lessons and "בקרוב" units are dead taps, plus 50+ coming-soon rows |  |
| LIVE-07 | medium | Live walkthrough | Match-pairs gives no feedback for a wrong tap, and the sheet contradicts itself |  |
| LIVE-10 | medium | Live walkthrough | Wrong-answer sheet is tall and clips its own explanation |  |
| LIVE-11 | medium | Live walkthrough | Profile statistics can mislead a first-week learner |  |
| LIVE-08 | low-medium | Live walkthrough | Warm-up review cards are labelled both "חזרה קצרה" and "חדש!" |  |
| LIVE-09 | low-medium | Live walkthrough | Icon-only "?" and check buttons in the "למה?" box |  |
| LIVE-12 | low-medium | Live walkthrough | Profile is very long for a new learner |  |
| LIVE-13 | low | Live walkthrough | Settings exposes a developer changelog and unexplained options |  |
| LIVE-14 | low | Live walkthrough | Onboarding and first-run nits |  |
| LIVE-15 | low | Live walkthrough | Hinted correct answers still get a full "מצוין!" |  |
| LIVE-16 | low | Live walkthrough | Tile-builder placed tiles lose their transliteration |  |
| LIVE-17 | low | Live walkthrough | Speak exercises on web: no mic control and an unexplained fallback |  |
| LIVE-18 | low | Live walkthrough | Repeated exercise types and a full-list loop on misses |  |
| LIVE-19 | low | Live walkthrough | Complete screen: second lesson shows one "now you can say" phrase |  |
| API-01 | medium | Backend | One account can exhaust the D1 free-tier daily READ quota for everybody |  |
| API-02 | low | Backend | Every session push walks up to 400 active days: organic read cost caps the free tier at a few thousand long-term learners |  |
| API-03 | low | Backend | Daily budgets and caps are read-then-write: parallel pushes overshoot them |  |
| API-04 | low | Backend | Sessions dated up to 3 days in the future are accepted and count for friends |  |
| API-05 | low | Backend | Refresh grace window lets a replay of the previous token take over the session silently |  |
| API-06 | low | Backend | Two truly simultaneous refreshes with the same token revoke the whole session |  |
| API-07 | low | Backend | Account deletion is one cascading DELETE that can spend the whole free-tier daily write budget |  |
| API-08 | low | Backend | Abuse reports are write-only: no reader, no alert, and nudge text cannot be reported in context |  |
| API-09 | low | Backend | Privacy gaps: no data export, no retention limit on friend reports, unused device labels |  |
| API-10 | low | Backend | No session management: a lost device keeps a 180-day refresh token |  |
| API-11 | low | Backend | Per-IP limits on sign-in and refresh will 429 learners behind CGNAT / school Wi-Fi |  |
| API-12 | low | Backend | Pull cursor after a D1 restore: seq reuse and lost own events are not detected |  |
| API-13 | low | Backend | The free-tier quota alert does not run |  |
| API-14 | low | Backend | Missing pack files fall back to index.html (200), cached as immutable for a year |  |
| API-19 | low | Backend | Prefs over the daily cap are rejected for good although the limit clears the next day |  |
| API-21 | low | Backend | Web refresh token lives in localStorage and the web app has no script CSP |  |
| API-22 | low | Backend | No nonce on Google ID tokens; account deletion needs only an access token |  |
| API-15 | nit | Backend | Handle existence can be probed through PATCH /v1/me |  |
| API-16 | nit | Backend | schema.ts claims SQL CHECK limits on problem reports that do not exist |  |
| API-17 | nit | Backend | clientError.ts says the scrubbers use no lookbehind; DIGIT_GROUPS does |  |
| API-18 | nit | Backend | E3 root cause: the fixture `.bin` is treated as text |  |
| API-20 | nit | Backend | Unseen nudges from someone who unfollowed still show for up to 7 days |  |
| API-23 | nit | Backend | Rate limiter `makeRoom` scans all keys on every new key once full |  |
| API-24 | nit | Backend | Daily sweeps are full-table scans |  |
| SEC-01 | medium | Security & privacy | Microphone permission text says "the recording is not saved", but the app keeps recordings |  |
| SEC-02 | medium | Security & privacy | No privacy policy, although accounts, sync, friends, problem reports with screenshots and error reports are live |  |
| SEC-03 | medium | Security & privacy | Speech check may send the learner's voice to Google's servers; not in the privacy facts |  |
| SEC-04 | medium | Security & privacy | Learner-written report text and screenshots are fed to a coding agent that holds production credentials, with no "treat as data" guard |  |
| SEC-05 | low | Security & privacy | Web tokens in localStorage with no script CSP |  |
| SEC-06 | low | Security & privacy | Release APKs are signed with the public React-Native debug keystore |  |
| SEC-07 | low | Security & privacy | Android permission bloat from Expo defaults and libraries |  |
| SEC-08 | low | Security & privacy | Dependency advisories (pnpm audit: 12 high, 17 moderate, 4 low); one runtime package |  |
| SEC-09 | low | Security & privacy | Invite links use an unverified custom scheme (hijackable), and an invite follow is instant |  |
| SEC-10 | low | Security & privacy | Report screenshots are attached by default and can show personal data |  |
| SEC-11 | low | Security & privacy | Android auto-backup copies voice recordings, friends cache and cached profile to Google Drive |  |
| SEC-12 | low | Security & privacy | No way for a learner to see or export their server-side data |  |
| SEC-13 | nit | Security & privacy | `.claude/` is not git-ignored; the triage skill and other local files are unversioned |  |
| SEC-14 | nit | Security & privacy | GitHub Actions pinned to mutable tags in a job that holds the Cloudflare deploy token |  |
| SEC-15 | nit | Security & privacy | Scrubber header promises "no lookbehind" but `DIGIT_GROUPS` uses one |  |
| SEC-16 | nit | Security & privacy | Static web headers: no Permissions-Policy; HSTS needed on a future custom domain |  |
| SEC-17 | nit | Security & privacy | No minimum-age statement / Play target-audience decision |  |
| SEC-18 | nit | Security & privacy | Local checkout far behind origin/main (process risk for audits and builds) |  |
| TCP-01 | medium | Content tools | unit-pack import drops `characterVoices` (u27+ cannot round-trip); FORMAT.md lacks the newer fields |  |
| TCP-02 | medium | Content tools | unit-pack round trip deletes every YAML comment, including `# TODO(native)` notes |  |
| TCP-04 | medium | Content tools | validator: an `intro_card` of an item introduced in a LATER lesson is never flagged |  |
| TCP-05 | medium | Content tools | MSA guard has low recall: MSA and foreign-dialect tiles/options reach learners and only show as token warnings |  |
| TCP-03 | low | Content tools | unit-pack: frames-only items become lesson newItems; lexicon moves file; `--force` skips the duplicate-id check |  |
| TCP-06 | low | Content tools | Arabic inside `{ar:…}` markup in Hebrew copy is not MSA-linted |  |
| TCP-07 | low | Content tools | `fill_gap` structure not validated: gap index, gap word, transliteration alignment |  |
| TCP-08 | low | Content tools | A string `prompt`/`audio` that is not shaped like an item id is silently accepted |  |
| TCP-09 | low | Content tools | Warning lists are mostly tool noise, so real transliteration and vocabulary problems are buried |  |
| TCP-10 | low | Content tools | `APP_BUNDLE=full` bundles about 210 orphan mp3s (4.4 MB) that no manifest row, pack or line uses |  |
| TCP-11 | low | Content tools | Validator takes ~10 s (6 s CPU); YAML is parsed three times, and the stem sets are rebuilt per exercise and per line |  |
| TCP-12 | low | Content tools | Importance tiers are not comparable across sections; the drafting is quantile-relative with a recency bias |  |
| TCP-13 | low | Content tools | Logic duplicated between the validator (mjs) and core (TS) that can drift: gloss spans, normalizer port |  |
| TCP-14 | low | Content tools | Malformed config the validator accepts silently (only some caught later by Zod) |  |
| TCP-15 | low | Content tools | Rules without tests; schema tests thin |  |
| TCP-19 | low | Content tools | level-vocab: `items` not checked against the word |  |
| TCP-16 | nit | Content tools | docs/05 stale (still on origin/main) |  |
| TCP-17 | nit | Content tools | Dead code left after T15 |  |
| TCP-18 | nit | Content tools | One YAML parse error cascades into dozens of follow-up errors |  |
| AUD-01 | medium (was high) | Audio pipeline | "Correct answer" audio button in the feedback sheet is silent for 53 typing exercises | re-rated |
| AUD-02 | medium (was high) | Audio pipeline | "Nothing new ships on Azure" is not built into the tools; the documented routine still makes Azure clips | re-rated |
| AUD-04 | medium | Audio pipeline | Loudness differs by up to 7.5 dB between voices, also within one story |  |
| AUD-05 | medium | Audio pipeline | No test catches a silent or stale clip outside Section 4 |  |
| AUD-06 | medium | Audio pipeline | Ben's listening work and paid takes live only in git-ignored folders spread over three worktrees |  |
| AUD-07 | medium | Audio pipeline | The phone build runs no audio or content gate before building and installing |  |
| AUD-08 | medium | Audio pipeline | ElevenLabs clip keys depend on the Azure respelling function; nothing pins them |  |
| AUD-09 | medium | Audio pipeline | Listening workflow ergonomics (page.mjs and the paste-back loop) |  |
| AUD-03 | low (was medium) | Audio pipeline | 210 orphan mp3s (4.4 MB, 8% of the audio) ship in every APK and web build and are never pruned | re-rated |
| AUD-10 | low | Audio pipeline | retake.mjs loses its log on a mid-run failure, and take numbers can overwrite |  |
| AUD-11 | low | Audio pipeline | pilot.mjs keeps first takes whose text has gone stale |  |
| AUD-12 | low | Audio pipeline | Text options must be repeated identically on three scripts, and `--tha` is undocumented |  |
| AUD-13 | low | Audio pipeline | tools/tts-triage: uncommitted work, with a 1.1 GB venv inside the workspace |  |
| AUD-14 | low | Audio pipeline | Non-atomic writes; "file exists" counts as done; no mp3 validation |  |
| AUD-15 | low | Audio pipeline | Duplicated audio logic (drift risk is small now) |  |
| AUD-16 | low | Audio pipeline | char-art: one image over budget, no checks or tests |  |
| AUD-17 | low | Audio pipeline | An earcon can cut a learning clip |  |
| AUD-18 | nit | Audio pipeline | u15.l5 applied rows have no `model` |  |
| OPS-01 | high | Repo, CI, tests | No automated gate at all: CI never runs, and the release builds don't test either | confirmed |
| OPS-02 | medium (was high) | Repo, CI, tests | The pnpm pin can be fixed in one line; the env-var workaround in CLAUDE.md doesn't reach nested pnpm | re-rated |
| OPS-03 | medium | Repo, CI, tests | Node version drift: the PC runs Node 26, CI Node 22, and nothing pins it |  |
| OPS-04 | medium | Repo, CI, tests | Worktree and branch sprawl: 87 worktrees, 59 full installs, 380+ merged branches |  |
| OPS-05 | medium | Repo, CI, tests | The owner's main checkout drifts far behind `origin/main` and is shared by concurrent sessions |  |
| OPS-06 | medium | Repo, CI, tests | No linter or formatter anywhere |  |
| OPS-07 | medium | Repo, CI, tests | UI code has no automated tests except a manually run e2e; several feature areas have none at all |  |
| OPS-08 | medium | Repo, CI, tests | Course audio lives in git and grows with every re-voice and every unit |  |
| OPS-09 | medium | Repo, CI, tests | Release APKs are signed with the public debug keystore |  |
| OPS-10 | medium | Repo, CI, tests | Version numbers collide across parallel branches, releases are not tagged, and nothing ties the changelog to `app.json` |  |
| OPS-11 | low | Repo, CI, tests | Mobile is less strict than the packages; tool `.mjs` code is untyped |  |
| OPS-12 | low | Repo, CI, tests | Duplicate and split dependency versions |  |
| OPS-13 | low | Repo, CI, tests | Expo SDK 57 is one major behind |  |
| OPS-14 | low | Repo, CI, tests | `.claude/` and `tools/tts-triage` are half in, half out of git |  |
| OPS-15 | low | Repo, CI, tests | Web-deploy and release procedures live only in memory notes, not in the repo |  |
| OPS-16 | low | Repo, CI, tests | CI workflow details (for when it runs again) |  |
| OPS-17 | low | Repo, CI, tests | Core test suite is slow for a pure-TS package |  |
| OPS-21 | low | Repo, CI, tests | Lockfile and phone-build reproducibility details |  |
| OPS-18 | nit | Repo, CI, tests | Machine-specific paths and a mangled path in tracked files |  |
| OPS-19 | nit | Repo, CI, tests | CLAUDE.md "owner's PC" guidance is wrong in a detail and will go stale |  |
| OPS-20 | nit | Repo, CI, tests | `.gitattributes` / CRLF is fine now; one leftover |  |
| DOC-01 | medium (was high) | Docs | The Continue and path docs say "no review step", but the code has five Continue actions | re-rated |
| DOC-02 | medium (was high) | Docs | The CLAUDE.md digest of ADR 0019 describes an alternative that ADR 0019 rejected | re-rated |
| DOC-03 | medium (was high) | Docs | The content-authoring briefs are behind the validator and schema: agents briefed from them produce units that fail validation | re-rated |
| DOC-04 | medium (was high) | Docs | The audio instructions tell agents to fill clips with Azure; Ben decided "no Azure" (2026-10-23), but that decision is recorded only in agent memory | re-rated |
| DOC-05 | medium (was high) | Docs | No privacy policy, although ADR 0007 §7 requires one for the accounts that are already live | re-rated |
| DOC-06 | medium | Docs | No release runbook: the release process lives in private agent memory |  |
| DOC-07 | medium | Docs | README.md is three weeks stale and points newcomers at a finished plan |  |
| DOC-08 | medium | Docs | docs/06-roadmap.md is frozen at 1.9.7 |  |
| DOC-09 | medium | Docs | docs/01-product-spec.md: several statements no longer true |  |
| DOC-10 | medium | Docs | docs/02-architecture.md: more stale claims beyond Continue |  |
| DOC-11 | medium | Docs | docs/00 principle 7 contradicts ADR 0015, and the docs disagree about which wins |  |
| DOC-12 | medium | Docs | ADR hygiene: one-way amendments, stale status text, no index |  |
| DOC-13 | medium | Docs | The 2026-10-15 audit plan is still called "the current fix plan", and its open list is stale |  |
| DOC-14 | medium | Docs | open-items.md: done rows, conflicting rows, broken tables, a bloated row, ID collisions |  |
| DOC-15 | medium | Docs | lesson-player.md says a missing clip falls back to the device voice; there is no such fallback |  |
| DOC-16 | medium | Docs | The "checked against the code" banners are untrustworthy; specs miss newer behaviour |  |
| DOC-17 | medium | Docs | CLAUDE.md is too long and dense for its job |  |
| DOC-18 | medium | Docs | Three phone-install instructions disagree |  |
| DOC-19 | medium | Docs | The transliteration constitution's dagesh rule contradicts its own example and the corpus |  |
| DOC-20 | medium | Docs | delegation/README.md is out of date on scale, review and audio |  |
| DOC-21 | medium | Docs | Missing contributor docs: native reviewers, new developers, several tools |  |
| DOC-22 | low | Docs | tools/validate-content/README.md misses dialogue `say` and the Node version |  |
| DOC-23 | low | Docs | The CLAUDE.md list of validator warnings is incomplete |  |
| DOC-24 | low | Docs | Small CLAUDE.md errors |  |
| DOC-25 | low | Docs | docs/04 and docs/07 say L6 story lessons are in U09–U24 |  |
| DOC-26 | low | Docs | Plan status lines lag the work |  |
| DOC-27 | low | Docs | Curriculum audit and review files have no status |  |
| DOC-28 | low | Docs | Repo docs link to private claude.ai Artifacts |  |
| DOC-29 | nit | Docs | The docs/00 doc map omits open-items.md |  |
| DOC-30 | nit | Docs | ADR 0002 "Crash reporting only (Sentry)" is not marked superseded |  |
| DOC-31 | nit | Docs | The course.yaml comment on enabledExerciseKinds cites only ADR 0002/0003 |  |
| DOC-32 | nit | Docs | Stale generated packs next to the templates |  |
| CA-01 | medium (was high) | Curriculum u01–u08 | ב without dagesh in heTranslit makes Hebrew readers say "v" | re-rated |
| CA-03 | medium | Curriculum u01–u08 | A culture card says يسلمو is the reply to "thanks" between friends |  |
| CA-04 | medium | Curriculum u01–u08 | u06.l1 tip about ث is self-contradictory |  |
| CA-05 | medium | Curriculum u01–u08 | Place words are said never to inflect |  |
| CA-06 | medium | Curriculum u01–u08 | Number + counted noun forms (3–10 and 11–19) |  |
| CA-07 | medium | Curriculum u01–u08 | ما شاء الله glossed "ברוך השם", the same as الحمد لله |  |
| CA-08 | medium | Curriculum u01–u08 | u01.l5 dialogue: the learner greets and asks "how are you" twice, then thanks for nothing |  |
| CA-09 | medium | Curriculum u01–u08 | u02.l5 dialogue ending breaks the pair the unit teaches |  |
| CA-10 | medium | Curriculum u01–u08 | من فضلك is called MSA ("sounds like a sign"), but the native teacher uses it |  |
| CA-11 | medium | Curriculum u01–u08 | Importance tiers on core words are inverted |  |
| CA-02 | low (was high) | Curriculum u01–u08 | Tile exercises reject the alternative their own explanation calls correct | re-rated |
| CA-12 | low | Curriculum u01–u08 | `byGender` mixes speaker, addressee and noun agreement |  |
| CA-13 | low | Curriculum u01–u08 | Masculine-only Hebrew address (ADR 0005) |  |
| CA-14 | low | Curriculum u01–u08 | u06.l5 tip refers to a scene that does not exist |  |
| CA-15 | low | Curriculum u01–u08 | Hebrew error: «{תיפגש |  |
| CA-16 | low | Curriculum u01–u08 | Mixed Hebrew/Arabic letters in learner-visible text |  |
| CA-17 | low | Curriculum u01–u08 | One `inta` transliteration missed by the inte sweep |  |
| CA-18 | low | Curriculum u01–u08 | MSA case ending in arVocalized |  |
| CA-19 | low | Curriculum u01–u08 | `c.allah_ysalmak`: vocalization and transliteration disagree |  |
| CA-20 | low | Curriculum u01–u08 | speak_respond expected answers contradict the prompt |  |
| CA-21 | low | Curriculum u01–u08 | "What are you doing?" answered with "I want coffee" |  |
| CA-22 | low | Curriculum u01–u08 | u08 checkpoint questions are contrived |  |
| CA-23 | low | Curriculum u01–u08 | A café owner asks the customer "do you have money?" |  |
| CA-24 | low | Curriculum u01–u08 | Pointing phrases with nothing to point at |  |
| CA-25 | low | Curriculum u01–u08 | ة after ر is inconsistent |  |
| CA-26 | low | Curriculum u01–u08 | u01.l3 tip: everyday "evening" is عشيّة, صباح is "literary" |  |
| CA-27 | low | Curriculum u01–u08 | جوّال is still the productive word for "mobile" |  |
| CA-28 | low | Curriculum u01–u08 | "אח / אחות" is ambiguous in a tile prompt |  |
| CA-29 | low | Curriculum u01–u08 | Shin dot and sun-letter notation are inconsistent |  |
| CA-30 | low | Curriculum u01–u08 | u08 culture card transliterates with qamats |  |
| CA-31 | low | Curriculum u01–u08 | u05 tip: "يسار is never said" |  |
| CA-32 | low | Curriculum u01–u08 | native-review questionnaire misstates the taught word for "there" |  |
| CA-33 | low | Curriculum u01–u08 | Unit specs have drifted from the content |  |
| CA-34 | low | Curriculum u01–u08 | Feminine profession forms: inconsistent vowel elision |  |
| CA-35 | low | Curriculum u01–u08 | u07.l4 tip on the -o / -h suffix |  |
| CA-36 | low | Curriculum u01–u08 | u04.l4 fill_gap distractor is natural Arabic |  |
| CA-37 | nit | Curriculum u01–u08 | Arabic tatweel inside heTranslit |  |
| CA-38 | nit | Curriculum u01–u08 | Misspelling accepted silently |  |
| CA-39 | nit | Curriculum u01–u08 | Awkward Hebrew paraphrase |  |
| CA-40 | nit | Curriculum u01–u08 | Stale and misleading TODO comments |  |
| CB-01 | high | Curriculum u09–u16 | Optional يوم no longer works for Tuesday and Wednesday in Arabic script (regression) | confirmed |
| CB-02 | medium (was high) | Curriculum u09–u16 | u15.l5 real-life dialogue does not hold together and teaches الخطّ مشغول wrongly | re-rated |
| CB-03 | medium | Curriculum u09–u16 | msaContrast notes shown to learners carry authoring jargon, Latin transliteration, wrong notes or "MSA" cards identical to the spoken word |  |
| CB-04 | medium | Curriculum u09–u16 | u12.l3 tip teaches a false cognate: سبح ↔ שחה |  |
| CB-05 | medium | Curriculum u09–u16 | Arabizi is "taught" but never practised; the canDo claims reading |  |
| CB-06 | medium | Curriculum u09–u16 | u14.l4 recall "יש לי פגישה ביום חמישי" expects موعد in the lesson that has just taught اجتماع = "ישיבה / פגישת עבודה" |  |
| CB-07 | medium | Curriculum u09–u16 | u15 grammar tip contradicts the u15.l2 explanation about مشغول |  |
| CB-08 | medium | Curriculum u09–u16 | u12.l5 dialogue: شو بتعمل هون؟ is answered with a profession and شو بتشتغل is a wrong tile; "في كمبيوتر." misreads |  |
| CB-09 | medium | Curriculum u09–u16 | MSA forms used as tile distractors (CLAUDE.md hard rule 1) |  |
| CB-10 | medium | Curriculum u09–u16 | Unit specs u09–u16 are stale against the content and the 1.9.59/1.9.60 decisions |  |
| CB-11 | low | Curriculum u09–u16 | u16 Section-2 checkpoint: حمص without shadda; وخبز translit |  |
| CB-12 | low | Curriculum u09–u16 | شباك is missing its shadda |  |
| CB-13 | low | Curriculum u09–u16 | Holam placed on the consonant before ו: מַעֹו, אִלֹו |  |
| CB-14 | low | Curriculum u09–u16 | سلامتك transliterated with a vowel that is not said |  |
| CB-15 | low | Curriculum u09–u16 | u13.l1 tip "ב' בתחילת מילה פירושה 'ב'" uses an example where ب is the present marker |  |
| CB-16 | low | Curriculum u09–u16 | Other learner-facing copy that reads like authoring notes |  |
| CB-17 | low | Curriculum u09–u16 | u16.l5 dialogue ends on an unmotivated "I'm a bit upset" |  |
| CB-18 | low | Curriculum u09–u16 | "Listening" lessons barely listen |  |
| CB-19 | low | Curriculum u09–u16 | New items introduced and then never practised in their lesson, or only as distractors |  |
| CB-20 | low | Curriculum u09–u16 | u09.l4 grammar lesson practises its grammar point once |  |
| CB-21 | low | Curriculum u09–u16 | Natural answers missing from alsoAccept (في/بـ, mobile, recall variants) |  |
| CB-22 | low | Curriculum u09–u16 | u11 w.mbareh hearAlso labels امبارح "מצרית" |  |
| CB-23 | low | Curriculum u09–u16 | hearAlso used for things that are not spoken variants |  |
| CB-24 | low | Curriculum u09–u16 | رسالة is glossed only as "מכתב" but used as "הודעה" |  |
| CB-25 | low | Curriculum u09–u16 | u16.l1 tip says ضهر and الظهر share a root while spelling them with different letters |  |
| CB-26 | low | Curriculum u09–u16 | u12 catch-up (origin): وظيفة glossed only as "שיעורי בית" |  |
| CB-27 | low | Curriculum u09–u16 | u10.l9 catch-up (origin): Samira's role shifts mid-dialogue |  |
| CB-28 | low | Curriculum u09–u16 | u12.l10 catch-up (origin): "I only watch" followed by "I always lose" |  |
| CB-29 | low | Curriculum u09–u16 | u09.l3 speak_respond to صحّتين accepts only يسلمو / شكرا كتير |  |
| CB-30 | nit | Curriculum u09–u16 | Transliteration and spelling inconsistencies within u09–u16 (and origin catch-ups) |  |
| CB-31 | nit | Curriculum u09–u16 | u12.l2 ex15 explainHe refers to an option that is not there |  |
| CB-32 | nit | Curriculum u09–u16 | Arabic letters glued inside Hebrew words |  |
| CB-33 | nit | Curriculum u09–u16 | u11.l2 ex13 tile "ארוחת הצהריים בצהריים" → الغدا الظهر |  |
| CB-34 | nit | Curriculum u09–u16 | Tiles carry punctuation inconsistently |  |
| CB-35 | nit | Curriculum u09–u16 | Identical gender halves in a prompt |  |
| CC-X01 | high | Curriculum u17–u24 | `byGender` used for the gender of a third person / of the thing described, not of the addressee | confirmed |
| CC-X02 | medium | Curriculum u17–u24 | ADR 0019 spiral not met in u17–u24: 0 of 58 `say_he_to_ar` recall an earlier unit; two targets are new Arabic |  |
| CC-1702 | medium | Curriculum u17–u24 | u17.l4 listen_select explanation refers to a word the learner did not hear |  |
| CC-1801 | medium | Curriculum u17–u24 | Hebrew error: "{שאל |  |
| CC-1802 | medium | Curriculum u17–u24 | حكى / حكت glossed only "סיפר / סיפרה" though the unit uses "דיבר" |  |
| CC-2001 | medium | Curriculum u17–u24 | Grammar tip says the verb does not change after رح |  |
| CC-2002 | medium (was high) | Curriculum u17–u24 | `بوعدك / بوعدكِ` keyed to the learner's gender | re-rated |
| CC-2004 | medium | Curriculum u17–u24 | `ناوي أسبح على البحر` — new, unreviewed Arabic; "swim *to/at* the sea" |  |
| CC-2101 | medium | Curriculum u17–u24 | "أحلى ≠ אחלה" is false: Hebrew אחלה comes from أحلى |  |
| CC-2401 | medium (was high) | Curriculum u17–u24 | "שוּ עְמִלְת ג'וּדִי?" — first/second person form for "what did Judy do?" | re-rated |
| CC-2402 | medium | Curriculum u17–u24 | Closing comprehension answer in the first person for a question about Judy |  |
| CC-X03 | low | Curriculum u17–u24 | Learning items introduced but never practised after the intro card |  |
| CC-X04 | low | Curriculum u17–u24 | Bare Arabic inside Hebrew `he` glosses of grammar items |  |
| CC-X05 | low | Curriculum u17–u24 | Hear-also entries that are not pronunciation variants |  |
| CC-1701 | low (was high) | Curriculum u17–u24 | سبحت taught as "שַׁבַּחְת" (ש) in the tip and as a hear-also | re-rated |
| CC-1703 | low | Curriculum u17–u24 | "الجمعة اللي فاتت is a fixed expression, always exactly so" |  |
| CC-1704 | low | Curriculum u17–u24 | u17.l5 dialogue: non sequiturs |  |
| CC-1705 | low | Curriculum u17–u24 | u17.l6 story: `كتير!` as a reaction to a menu; `بطبخ كمان` ambiguous |  |
| CC-1706 | low | Curriculum u17–u24 | كلت hear-also transliterated כִּלְת |  |
| CC-1707 | low | Curriculum u17–u24 | Tile order: fronted/final time adverb not accepted |  |
| CC-1803 | low | Curriculum u17–u24 | say_he_to_ar "אני אמרתי: בסדר" → only `أنا قلت: منيح` |  |
| CC-1804 | low | Curriculum u17–u24 | speak_respond "شو قال كريم؟" accepts one sentence only |  |
| CC-1805 | low | Curriculum u17–u24 | u18.l5 dialogue: chain of unrelated answers ending in a goodbye mid-answer |  |
| CC-1901 | low | Curriculum u17–u24 | Phrase gloss contradicts the unit's own مش رح / مش رايح distinction |  |
| CC-1902 | low | Curriculum u17–u24 | u19.l5 dialogue logic |  |
| CC-1904 | low | Curriculum u17–u24 | say_he_to_ar "אני לא אלך לעבודה" rejects ما رح |  |
| CC-1905 | low | Curriculum u17–u24 | لسّا glossed only "עוד לא"; hear-also لسه transliterated לִסֶּה |  |
| CC-2003 | low | Curriculum u17–u24 | "אני אוכל" for رح آكل is read as present tense |  |
| CC-2005 | low | Curriculum u17–u24 | Masculine-only "מה תעשה" in a situation |  |
| CC-2006 | low | Curriculum u17–u24 | docs/04 §5 lists كان رح for U20; not taught, not tracked |  |
| CC-2102 | low | Curriculum u17–u24 | ما شاء الله rendered "יפה, ויהיה במזל" |  |
| CC-2103 | low | Curriculum u17–u24 | speak_respond "شو لونها؟" accepts only `لونها أزرق` |  |
| CC-2201 | low | Curriculum u17–u24 | fill_gap may reject a correct agreement (الناس كانت) |  |
| CC-2202 | low | Curriculum u17–u24 | Dictation accepts a form the audio does not say |  |
| CC-2203 | low | Curriculum u17–u24 | `كنت جوعانة كتير` while still waiting to eat |  |
| CC-2301 | low | Curriculum u17–u24 | Typing/recall keys miss common correct answers |  |
| CC-2302 | low | Curriculum u17–u24 | Samira agrees to book the appointment with "بدّي" (want) |  |
| CC-2403 | low | Curriculum u17–u24 | u24.l5 dialogue ending contradicts itself; أنام untaught |  |
| CC-2404 | low | Curriculum u17–u24 | Tip: "عشان only before a verb" vs gloss "בגלל" and accepted `عشان عندي سخونة` |  |
| CC-2405 | low | Curriculum u17–u24 | type_ar "כשבאתי, ישנתי" accepts one order only |  |
| CC-X06 | nit | Curriculum u17–u24 | Loanwords with ص transliterated with ס (باص בַּאס, صالون סַאלוֹן) |  |
| CC-1708 | nit | Curriculum u17–u24 | Stale TODO / culture-card wording after the story rewrites |  |
| CC-1806 | nit | Curriculum u17–u24 | Hebrew calque "הלכנו באוטובוס" |  |
| CC-1807 | nit | Curriculum u17–u24 | explainHe for إجا contrasts it with أجي by a feature both share |  |
| CC-1903 | nit | Curriculum u17–u24 | Malformed base `ar` of a gendered dialogue line |  |
| CC-1906 | nit | Curriculum u17–u24 | Culture card oversimplifies the ما/مش rule |  |
| CC-1907 | nit | Curriculum u17–u24 | g.negation intro card (l3) shows لسّا ما before لسّا is taught (l4) |  |
| CC-2104 | nit | Curriculum u17–u24 | u21.l5 dialogue: "the old apartment" appears from nowhere; redundant line |  |
| CC-2105 | nit | Curriculum u17–u24 | `بيضا` transliterated בֵּיצ'א (no vowel on final alef) |  |
| CC-2204 | nit | Curriculum u17–u24 | Tip says "always كان before عندي" while hear-also lists كانت عندي |  |
| CC-2303 | nit | Curriculum u17–u24 | Culture card title "שלטים" but the card is about speech |  |
| CC-2406 | nit | Curriculum u17–u24 | عشان transliterated with a geminate ש (עַשַּׁאן) |  |
| CD-01 | high | Curriculum u25–u29 | `الله يرحمو / الله يرحمها` uses byGender for the dead person's gender, so female learners are taught "الله يرحمها" for "זיכרונו לברכה" | confirmed |
| CD-02 | high | Curriculum u25–u29 | `توفّى / توفّت` has the same defect: female learners get "توفّت" for "הוא נפטר" | confirmed |
| CD-03 | medium | Curriculum u25–u29 | u26.l4 tip card: the female guest addresses the male host in the feminine |  |
| CD-04 | medium | Curriculum u25–u29 | Dialogue `say` recall lines (ADR 0021) reject the obvious Arabic for their Hebrew hint |  |
| CD-05 | medium | Curriculum u25–u29 | "ممكن الحساب، الله يخلّيك؟" accepts only one word order, although the course itself teaches the other |  |
| CD-06 | medium | Curriculum u25–u29 | Referent-gendered words use byGender, so generated reviews pair a masculine Hebrew prompt with a feminine Arabic answer for female learners |  |
| CD-07 | medium | Curriculum u25–u29 | `أنا معك / أنا معكِ` (and `البقيّة بحياتك`) mix two gender axes: the Hebrew marks the speaker, the Arabic the addressee |  |
| CD-08 | medium | Curriculum u25–u29 | "תודה על הארוחה" vs "תודה על האוכל": the recall prompt does not separate سفرة دايمة from يسلمو إيديك |  |
| CD-09 | medium | Curriculum u25–u29 | u27.l3 birthday speak_respond rejects the birthday wish the unit teaches |  |
| CD-10 | medium | Curriculum u25–u29 | Two new items are introduced and never practised in any graded exercise |  |
| CD-11 | medium | Curriculum u25–u29 | u26–u29's ~80 open native questions are not indexed in open-items |  |
| CD-12 | low | Curriculum u25–u29 | The 3rd-person suffix -o is spelled two ways, even in the same expression |  |
| CD-13 | low | Curriculum u25–u29 | صحّتين is written without its shadda in u25–u27 |  |
| CD-14 | low | Curriculum u25–u29 | u29.l6 glosses صحّتين over coffee as "לבריאות", which contradicts u25's taught split |  |
| CD-15 | low | Curriculum u25–u29 | The feminine-addressee kasra is placed in two different places |  |
| CD-16 | low | Curriculum u25–u29 | Select exercises whose right and wrong options differ only by one kasra |  |
| CD-17 | low | Curriculum u25–u29 | u25.l6 story gloss "וגם אני חזרתי היום" implies Samira also came back |  |
| CD-18 | low | Curriculum u25–u29 | u25.l5: an order in Abu Samir's café ends with the home-host formula سفرة دايمة |  |
| CD-19 | low | Curriculum u25–u29 | u25.l6 makes Samira a working nurse; characters.yaml says nursing student |  |
| CD-20 | low | Curriculum u25–u29 | u27.l2 has the learner offer coffee to a fasting colleague, which the unit's culture card advises against |  |
| CD-21 | low | Curriculum u25–u29 | u27.l4 listen_select: trivial right after the tile, with an instruction inside an option |  |
| CD-22 | low | Curriculum u25–u29 | listen_type answers lack the common chat spellings |  |
| CD-23 | low | Curriculum u25–u29 | u28.l2 has no listening exercise |  |
| CD-24 | low | Curriculum u25–u29 | Dialogue tiles with a movable time word have no `alsoAccept` |  |
| CD-25 | low | Curriculum u25–u29 | The new u29.l3 `say` line gives no cue that the target is feminine |  |
| CD-26 | low | Curriculum u25–u29 | Plural hosts are answered in the singular |  |
| CD-27 | low | Curriculum u25–u29 | اتجوّز: the spelling and pronunciation look Egyptian |  |
| CD-28 | low | Curriculum u25–u29 | Spec drift in docs/curriculum |  |
| CD-29 | low | Curriculum u25–u29 | u25.l1 tip: wrong literal meaning, and a Hebrew agreement slip |  |
| CD-30 | nit | Curriculum u25–u29 | Hebrew typos and agreement |  |
| CD-31 | nit | Curriculum u25–u29 | Instruction voice mixes plural imperatives and gendered singular |  |
| CD-32 | nit | Curriculum u25–u29 | قال with qamats |  |
| CD-33 | nit | Curriculum u25–u29 | An unvocalized answersTranslit |  |
| CX-01 | medium (was high) | Curriculum (course-wide) | Importance tiers are inverted across the course: core words sit in tier 5, Section 4 niche words in tier 1–2 | re-rated |
| CX-02 | medium (was high) | Curriculum (course-wide) | The present tense (b-imperfect) of the most frequent verbs is never seen: no بعمل, بشوف, بقول, بفهم, باكل, بشرب, بنام, بقعد, no 3rd-person بيروح / بيعمل / بيشوف | re-rated |
| CX-03 | medium (was high) | Curriculum (course-wide) | Spiral recycling collapses after Section 1, and the catch-up words never reappear after their own lesson | re-rated |
| CX-04 | medium | Curriculum (course-wide) | `level-vocab.yaml` marks words as taught that the mapped item does not teach (different word or different sense) |  |
| CX-05 | medium | Curriculum (course-wide) | Items that no graded exercise ever practises (intro card only), and no validator rule for it |  |
| CX-06 | medium | Curriculum (course-wide) | Lessons sit at the 7-new-item cap, and the share of review exercises is far below docs/04 §1's "≥ 60% review" |  |
| CX-07 | medium | Curriculum (course-wide) | ~25 frames are a word plus a blank and duplicate a word or chunk item, so the same knowledge is scheduled twice |  |
| CX-08 | medium | Curriculum (course-wide) | Glosses that are wrong, or collide with another item's meaning |  |
| CX-09 | medium | Curriculum (course-wide) | Hebrew bridge (docs/07 §2) is used patchily; several mandatory pieces are missing |  |
| CX-10 | medium | Curriculum (course-wide) | Character cast: two Hebrew-speaking learner models are never used, the hosts appear late, and character facts drift |  |
| CX-11 | low | Curriculum (course-wide) | The only progressive marker عم is taught in u12 and never used again; spatial words planned for U05 come in U13 and barely recur |  |
| CX-12 | low | Curriculum (course-wide) | Two different definitions of "production" (validator vs core) |  |
| CX-13 | low | Curriculum (course-wide) | Free typed production is rare; production is mostly tiles |  |
| CX-14 | low | Curriculum (course-wide) | Homographs among items after normalisation (typed answers cannot tell them apart) |  |
| CX-15 | low | Curriculum (course-wide) | Section 1 frames from docs/07 that came late or not at all; future negation before the future |  |
| CX-16 | low | Curriculum (course-wide) | Section 4 tier and load drift make the S4 units feel like a different course |  |
| CX-17 | low | Curriculum (course-wide) | Comprehensible input volume is small for the vision's "understand the answers" goals |  |
| CX-18 | nit | Curriculum (course-wide) | All 860/978 items are `reviewStatus: draft` |  |
| CX-19 | nit | Curriculum (course-wide) | Lexicon `he` glosses carry UI markup and slash-gender |  |
| SRC-02 | high | Curriculum sources | The "three native speakers" are at least partly AI chat output, yet their answers are treated as native-confirmed | confirmed |
| SRC-07 | medium-high | Curriculum sources | The audio is the strongest pronunciation teacher and has the weakest verification | confirmed |
| SRC-01 | medium (was high) | Curriculum sources | No item has ever been approved by a native; the written QA policy says it must be | re-rated |
| SRC-04 | medium | Curriculum sources | The reference-dialect definition and docs/04 tables are stale or self-contradictory |  |
| SRC-05 | medium | Curriculum sources | ض / ظ transliteration (צ' / ט') misleads Hebrew speakers |  |
| SRC-06 | medium (was high) | Curriculum sources | The level word list that drives 263 catch-up words is model-authored and unreviewed, and the validator cannot see that | re-rated |
| SRC-08 | medium | Curriculum sources | A sample of lexicon items has MSA-leaning, regional or gloss problems (list in §4) |  |
| SRC-09 | medium | Curriculum sources | No source registry: external references exist only in memory, nothing records which authority backs which form |  |
| SRC-10 | medium | Curriculum sources | Native-review instruments produced weak data (and the strongest critique is in the data) |  |
| SRC-11 | medium | Curriculum sources | Backlog scale: 687 TODO(native) in content versus 36 questions sent |  |
| SRC-12 | medium | Curriculum sources | `في` ("in") is used but not taught, and the default preposition is undecided (K13) |  |
| SRC-13 | medium | Curriculum sources | Cultural and religious content is native-unreviewed beyond one speaker |  |
| SRC-14 | medium | Curriculum sources | Teacher vs course differences are being resolved case by case (D10, D11) without a rule |  |
| SRC-17 | medium | Curriculum sources | No attestation check: no corpus or frequency list is used to detect rare, MSA-only or non-Palestinian forms |  |
| SRC-03 | low-medium (was high) | Curriculum sources | Single-speaker authority: one Galilean teacher decides global forms, with no second source and no decision log | re-rated |
| SRC-15 | low | Curriculum sources | Tip-card claims need a one-time native pass (sample of 15 grammar points checked) |  |
| SRC-16 | low | Curriculum sources | Section 4+ audio and lines are ElevenLabs-only and character-voiced, so a wrong form is both costly and invisible in text review |  |
| SRC-18 | low | Curriculum sources | Documentation drift: "model_reviewed" claims and "review" wording in specs |  |
| MTH-01 | medium (was high) | Teaching methods | No pronunciation or phoneme-contrast training anywhere (U00 is an empty section) | re-rated |
| MTH-03 | medium (was high) | Teaching methods | Listening is narrow, short, mostly two voices, slowed or scripted | re-rated |
| MTH-04 | medium | Teaching methods | Production practice is a silent word bank, not speech |  |
| MTH-05 | medium (was high) | Teaching methods | No generative sentence drills (transformation, substitution) | re-rated |
| MTH-06 | medium | Teaching methods | Dialogues and stories are never spaced or re-listened |  |
| MTH-07 | medium | Teaching methods | Free production is thin |  |
| MTH-08 | low-medium | Teaching methods | Generated reviews and warm-ups are isolated-item and recognition-first |  |
| MTH-10 | low-medium | Teaching methods | Hearing yourself against the native is optional |  |
| MTH-02 | low (was high) | Teaching methods | The speech check is blind to the contrasts it should train | re-rated |
| MTH-09 | low | Teaching methods | The challenge engine is reachable and sound, but adds format difficulty, not speed or language difficulty |  |
| MTH-11 | low | Teaching methods | No retrieval before exposure (pretest) |  |
| QA-01 | medium (was high) | Content sweep | Authored choice options are never shuffled: the correct answer is option 1 in 55% of 4-option items | re-rated |
| QA-02 | medium | Content sweep | Tile hint transliteration is lost for 15 tile answers whose Arabic and heTranslit word counts differ |  |
| QA-03 | medium | Content sweep | tile_build accepts only one word order; ~45 answers have a freely movable vocative or time adverb and no `alsoAccept` |  |
| QA-04 | low | Content sweep | Typed/said-by-typing `هلّق` spelled `هلأ` (and `اسمه` for `اسمو`) is not accepted |  |
| QA-05 | low | Content sweep | Choices that differ only by one vowel mark (gender minimal pairs) and one shadda pair |  |
| QA-06 | low | Content sweep | Egyptian `كام` and MSA words appear as visible Arabic distractors |  |
| QA-07 | low | Content sweep | ~214 learner-facing Hebrew strings carry Arabic outside `{ar:...}` (mostly u01-u08) |  |
| QA-08 | low | Content sweep | Same Arabic spelling, different item/meaning (homographs) and Hebrew glosses that coincide |  |
| QA-09 | low | Content sweep | heTranslit consistency: functionally fine, cosmetically uneven |  |
| QA-10 | info | Content sweep | Validator warnings summarised: 263 on origin/main, almost all noise; two worth acting on |  |
| PED-03 | high | Pedagogy & product | The transliteration switches off for everything at u17, including brand-new words, and the per-item fade never runs there | confirmed |
| PED-01 | medium (was high) | Pedagogy & product | Checkpoints, the "60-second conversation" milestones, are listen-and-repeat, not recall | re-rated |
| PED-02 | medium (was high) | Pedagogy & product | New items come in blocks of up to 7 passive cards before any retrieval | re-rated |
| PED-04 | medium (was high) | Pedagogy & product | Little listening to connected speech at natural speed, and stories are always read while heard | re-rated |
| PED-05 | medium (was high) | Pedagogy & product | Production is recall of memorized whole sentences, with almost no generative pattern or transformation practice | re-rated |
| PED-06 | medium | Pedagogy & product | Addressee forms are produced only toward the learner's own gender |  |
| PED-07 | medium | Pedagogy & product | Choice options are never shuffled, and the right answer is first in 52% of 4-option items |  |
| PED-08 | medium | Pedagogy & product | Mistake types are computed but not shown when the mistake happens |  |
| PED-09 | medium | Pedagogy & product | Ability claims come from path position, not demonstrated performance |  |
| PED-10 | medium | Pedagogy & product | The Hebrew-speaker advantage is used only in prose, not as structure |  |
| PED-11 | medium | Pedagogy & product | No sound foundation: Section 0 is empty, and the hard sounds and the ق rule come late |  |
| PED-12 | medium | Pedagogy & product | No open or branching speaking practice; every spoken answer has one authored target set |  |
| PED-13 | medium | Pedagogy & product | Nobody knows how valid the speech assessment is, and self-grading may dominate |  |
| PED-14 | low | Pedagogy & product | Lessons likely run past the 3–5 minute principle; nobody measures it |  |
| PED-15 | low | Pedagogy & product | Intro cards show words with no sentence around them |  |
| PED-16 | low | Pedagogy & product | No placement for learners who already speak some colloquial Arabic |  |
| PED-17 | low | Pedagogy & product | No hands-free audio mode (the Pimsleur strength) |  |
| PED-18 | nit | Pedagogy & product | The reminder still talks in streak terms |  |
| PERF-01 | medium (was high) | Performance & size | Bundling every clip does not scale to U82, and the build is already past the size target | re-rated |
| PERF-02 | medium | Performance & size | R8 / minify and resource shrinking are off in release |  |
| PERF-03 | medium | Performance & size | The barrel import of `lucide-react-native` ships and runs all 1,871 icons |  |
| PERF-05 | medium | Performance & size | Boot and every finished lesson re-read and re-parse the whole event log several times |  |
| PERF-06 | medium | Performance & size | A sync that pulls a single event replays FSRS for the whole history on the JS thread |  |
| PERF-07 | medium | Performance & size | The whole course is deep-copied at import (and again per gender and per pack apply) to resolve 1,449 gendered strings |  |
| PERF-08 | medium | Performance & size | Web keeps the whole event log in one localStorage key, rewritten on every append and capped by the ~5 MB quota |  |
| PERF-09 | medium | Performance & size | Pack updates download a whole unit's audio bin for any single changed clip and duplicate bundled clips on disk |  |
| PERF-11 | medium | Performance & size | Audio encoding wastes about 40% for speech, and ElevenLabs (all of Section 4+) uses the larger format |  |
| PERF-04 | low | Performance & size | The font barrel imports bundle 18 font files, of which 6 are used |  |
| PERF-10 | low | Performance & size | 210 orphan mp3s (4.18 MB) ship in every full build and every web deploy |  |
| PERF-12 | low | Performance & size | The web bundle is one 9.6 MB chunk with the course inlined and \u-escaped | fixed 2026-11-11: units after Section 1 are fetched as packs, html2canvas is a lazy chunk (entry 9.1 → 6.6 MB) |
| PERF-13 | low | Performance & size | 3,653 static asset `require`s; app startup and bundle size scale with the number of clips |  |
| PERF-14 | low | Performance & size | Web plays each clip with a cold fetch; nothing is prefetched |  |
| PERF-15 | nit | Performance & size | Counting unsynced events parses every unsynced payload |  |
| PERF-16 | nit | Performance & size | The Worker's reconcile recomputes four counters by scanning the learner's whole log |  |
| PERF-17 | nit | Performance & size | The generated Android config builds 4 ABIs by default, and only the phone script narrows it |  |
| ARC-01 | medium (was high) | Architecture | The web app keeps the whole event log as one localStorage JSON value | re-rated |
| ARC-02 | medium (was high) | Architecture | What each exercise kind does is spread over 21 hand-written sets in 10 files | re-rated |
| ARC-03 | medium | Architecture | The content validator re-implements core rules in untyped .mjs, with no test that the copies match |  |
| ARC-04 | medium | Architecture | Content compatibility is one number for everything, and it misses changes to clip keys | confirmed |
| ARC-05 | medium | Architecture | The whole course is a JS module, deep-copied once per gender at startup |  |
| ARC-06 | medium | Architecture | No linter, so the hook rules the code relies on are never checked |  |
| ARC-07 | medium | Architecture | The speech and microphone flow is a hook full of refs, and almost untested |  |
| ARC-08 | medium | Architecture | Core is shallow: the app wires about 220 core functions itself, and LessonPlayer imports 37 |  |
| ARC-09 | low | Architecture | Core's subfolders have no layering |  |
| ARC-10 | low | Architecture | App feature folders import each other, and `ui/` reads the store |  |
| ARC-11 | low | Architecture | Handled failures disappear: about 106 silent catches and 48 `console.warn`, with no logger |  |
| ARC-12 | low | Architecture | Core's event types are a hand-written copy of the Zod wire types |  |
| ARC-13 | low | Architecture | The app's tsconfig is looser than every package's, though stricter costs one line |  |
| ARC-14 | low | Architecture | The Learn screen renders the whole path in one non-virtualized ScrollView and keeps growing |  |
| ARC-15 | nit | Architecture | Unicode mark ranges are copied about 20 times |  |
| ARC-16 | nit | Architecture | Dead and over-exported code |  |
| ARC-17 | nit | Architecture | Learner-facing Hebrew copy lives in core |  |
| ARC-18 | nit | Architecture | `data/changelog.ts` is 1020 lines of TS data shipped in the bundle |  |
| GAP-01 | high | Gaps | `section4` (59 commits: u30–u32 and all agent work merged into it) exists only on Ben's PC |  |
| GAP-02 | high | Gaps | Ben's irreplaceable inputs sit in gitignored folders and a user profile, with no backup or copy in the repo |  |
| GAP-05 | medium-high | Gaps | The Android package, iOS bundle id, URL scheme and slug carry another company's trademark, and the package id cannot change after the first store upload |  |
| GAP-03 | medium | Gaps | An unmerged commit with Ben's u24 respelling rows and the `--wasl` rule lives only in an agent worktree |  |
| GAP-04 | medium | Gaps | `.claude/` is untracked and not ignored, and holds a 163 KB file named `p4-google-token.html` |  |
| GAP-06 | medium | Gaps | The web app, which is the whole iPhone path, has no service worker: not installable offline, and the shell cannot start without network |  |
| GAP-08 | medium | Gaps | Streak and daily reminder ignore Shabbat and Yom Tov, for a Hebrew-speaking audience |  |
| GAP-09 | medium | Gaps | The ElevenLabs licence check covers 2 of the 12 voices now in use |  |
| GAP-07 | low-medium | Gaps | Every web e2e runs in Chromium; the iPhone browser is never exercised |  |
| GAP-12 | low-medium | Gaps | Single-owner accounts and secrets have no inventory, no rotation procedure and no recovery plan |  |
| GAP-13 | low-medium | Gaps | The production origin is a `workers.dev` subdomain baked into every shipped build and every invite link |  |
| GAP-10 | low | Gaps | No third-party licence notices: no LICENSE, no in-app "open source licences" page, font and library notices are not distributed |  |
| GAP-11 | low | Gaps | The reminder fails silently when the OS permission is revoked, and the app offers no way to the system settings |  |
| GAP-14 | low | Gaps | The public web app exposes the whole course and audio to crawlers and copying, with no robots, copyright notice or terms |  |
| GAP-15 | low | Gaps | Cloudflare static-asset limits are not tracked: 3,877 files today against a 20,000-file free-plan limit |  |
