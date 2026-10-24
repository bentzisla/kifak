# Pedagogy and product-design audit (read-only), 2026-10-24

Scope: learning design as a whole, traced in code and in the compiled course (`generated/content/course.json`: 29 units, 166 lessons, 860 lexicon items). This pass did not review code bugs, UI polish or the Arabic of each unit; other agents cover those. Tags: **NEW**, or **KNOWN(id)** against `docs/open-items.md` and `docs/plans/2026-10-audit.md`.

## Course numbers used below (computed from course.json)

- Screens: 2,456 authored, of which 856 are `intro_card` (35%), 180 `tip_card` and 29 `grammar_tip`. 1,370 are graded.
- Graded mix: recognition 452 (33%: listen_select 192, what_would_you_say 72, fill_gap 66, match_pairs 58, translate_select 56, read_select 7, tile_build_he 1). Tiles 324 (24%). Speaking 481 (35%: say_he_to_ar 274, speak 110, speak_respond 97). Typing 79 (6%). Plus 34 dialogues (153 learner lines: 51 speak, 41 say, 38 tile, 23 select) and 21 stories (221 lines).
- Spoken targets are sentences: say_he_to_ar 160 are 2–3 words and 109 are 4+ words; speak_respond 57 are 2–3 words and 32 are 4+.
- Listening prompt length: listen_select has 92 single words, 74 of 2–3 words and only 26 of 4+ words.
- Checkpoints exist only for u01–u08, u16 and u24.
- `explainHe` is on 244 of 1,370 graded exercises (17.8%), and on 1 of 274 `say_he_to_ar`.
- Answer position in 4-option choices: index 0 is right in 159 of 307 (52%) and index 3 in 13 (4%).

## What is already strong (context, no action)

The app has more speaking than most of the field: 35% of graded exercises are spoken, almost all at sentence length. It recalls from meaning everywhere (ADR 0017, 0019, 0021). FSRS has importance tiers, neglect ranking, mastery, review steps that appear only under pressure, and warm-ups of 3–8 exercises sized by review pressure (`srs/practice.ts` `warmupSizeFor`). Grading knows recognition from recall (ADR 0019 §3), and hints are honest and cost the item (ADR 0020). There are no dark patterns: no freeze, leagues, hearts or guilt. The "you can now say" recap, the practice calendar and the learner's own recordings are in place. The remaining gaps below are mostly about *what kind* of speaking and listening is trained, and how honestly ability is claimed.

---

## Findings

### PED-01 · Checkpoints, the "60-second conversation" milestones, are listen-and-repeat, not recall
- **Severity:** high · **Confidence:** high · **NEW**
- **Evidence:** a checkpoint is a `dialogue` built from `checkpoint.turns` (`packages/core/src/engine/checkpoint.ts`). Every learner turn is `userTask: speak`, and in `Dialogue.tsx` `TaskArea` a speak line renders `SpeakFlow` with no `hideNative`, so the "דובר ילידי, השמעה" button plays the model answer before the learner speaks (`SpeakFlow.tsx` lines 75–80). The pre-screen (`app/checkpoint/[unitId].tsx` lines 88–100) lists `rubricHe` under "מה תצטרך להגיד", and the rubric carries the Arabic answers (u08: "ברכה ושאלה 'מה נשמע': مرحبا، شو الأخبار؟"). ADR 0021 §4 explicitly keeps `say` lines out of checkpoints. In `gate.ts` a self "אמרתי נכון" with no recognizer miss counts as right on the first try.
- **Why it matters:** the vision's success measures ("week 2: 60-second small talk") are what the checkpoints claim to verify. Today a learner passes by tapping play and repeating, or by pressing "אמרתי נכון". The unit milestone, the XP and the path then certify an ability that was never shown. This is the single place where the app should test real conversation.
- **Best fix:**
  - Give checkpoint learner turns the `say` flow: Hebrew meaning only, model audio and Arabic revealed after the attempt. Allow `alsoAccept` per turn.
  - Rewrite the rubric in Hebrew meanings only, and show the Arabic on the result screen.
  - Score only recognizer passes and typed recall as "demonstrated". Self-graded lines count toward passing, as today, so nobody is blocked, but they are reported separately ("4 of 6 said from memory, checked").
  - Keep "never block" (ADR 0003).
- **Effort:** M. **Needs:** an ADR 0021 amendment (§4 "not in a checkpoint").

### PED-02 · New items come in blocks of up to 7 passive cards before any retrieval
- **Severity:** high · **Confidence:** high · **NEW**
- **Evidence:**
  - In 121 of 143 lessons with intro cards, every card comes before the first practice exercise. 69 lessons have 7 cards in a row; u01.l1 is `I I I I I I I T LS LS MP …`.
  - The engine plays authored order, and in front of it the remedy card and 3–8 warm-ups (`engine/session.ts` line 356 `[...remedy, ...warm, ...own]`).
  - `IntroCard.tsx` is display only: audio, Hebrew and "המשך", with no response.
- **Why it matters:** working memory holds about 4 new chunks. Present-then-retrieve in small batches (1–3 items, then an immediate low-stakes retrieval) beats massed presentation (test-potentiated learning, retrieval practice). After seven cards, the first item is retrieved only after six interfering items, so early accuracy relies on elimination. It also makes the first minute of every lesson passive, which hurts the "speaking first" feel.
- **Best fix:**
  - A content rule: at most 3 intro cards in a row, and each card is followed within 3 screens by an exercise that tests its item.
  - Add a validator warning plus one subagent reorder pass. That changes only exercise order and no Arabic, and keeps ADR 0002 ("runs as authored").
  - Optionally let the intro card end with a one-tap "repeat aloud" (ungraded) for chunks.
- **Effort:** M (content reorder across 143 lessons, mechanical). No ADR needed for the content route. An engine-side interleave would amend ADR 0002.

### PED-03 · The transliteration switches off for everything at u17, including brand-new words, and the per-item fade never runs there
- **Severity:** high · **Confidence:** high · **NEW**
- **Evidence:**
  - `LessonPlayer.tsx:132` sets `const showTranslit = prefs.translit ?? unitSection <= 2;`.
  - `useTranslitFade.ts` can only *hide* ("the fade can only hide it"), so with the default "לפי השלב" Sections 3–4 show no transliteration at all. New items on intro cards are included, and the "הצגת התעתיק" reveal is not offered there.
  - ADR 0008 §4 defines "auto" as per-item fading by stability. The code adds a section cliff on top of it.
  - Nothing tells the learner it happened (no notice; grep of "תעתיק" in features).
  - Meanwhile the script is never taught: Section 0 `u00` has no content, there are 7 `read_select` in the whole course, and `arVocalized` is missing in u02–u12 (KNOWN K19).
- **Why it matters:** for the learners the vision targets (Danny, Yossi: little or no script), u17 becomes a wall. They can read nothing new and can only hear it, and the gloss tap becomes their transliteration. The per-item fade is the right design (fade what is known, keep support on what is new) but is never in effect past Section 2.
- **Best fix:**
  - Make "auto" mean per-item fading in every section. New and weak items keep their transliteration. Hide it at S ≥ 21 days, preferably counting only recall evidence (ADR 0019 §3 already deflates recognition).
  - Keep the reveal tap everywhere.
  - Optionally raise the threshold for Section 1 and lower it later.
  - Show a one-time note when the first items fade.
  - Leave the explicit on/off settings unchanged.
- **Effort:** S. **Needs:** it brings the code back to ADR 0008 §4; update docs/03 §10.1.

### PED-04 · Little listening to connected speech at natural speed, and stories are always read while heard
- **Severity:** high · **Confidence:** high · **NEW** (native recordings are KNOWN, roadmap "Later")
- **Evidence:**
  - 166 of 192 `listen_select` prompts are 1–3 words; only 26 are 4+ words.
  - Story lines always show the Arabic and its transliteration while playing (`story/StoryParts.tsx`; only a `build` check hides a line). See `e2e-shots/fail.png`.
  - Azure clips are synthesized at `prosody rate="-10%"` (`tools/tts-azure/generate.mjs:63`); playback is 1.0 or a slow rate, never faster.
  - There is one male and one female voice until u27.
  - `hearAlso` variants (ق as q or k, regional forms) have no audio field (`content-schema` `LexiconItem.hearAlso`).
  - No exercise plays a multi-turn exchange without text and asks for its gist.
- **Why it matters:** half of a conversation is understanding the reply, at the other person's speed, from voices the learner has not trained on. Reading while listening teaches decoding with the eyes. Comprehension of real speech needs audio-first gist and detail tasks, varied voices (high-variability exposure) and natural rate. Vision §1 day 3 requires "understand the common answers".
- **Best fix (no new Arabic, existing clips):**
  1. **Story "listen first":** the whole story plays once audio-only behind a gist question (an existing `meaning` check moved before the text), then the current text view (ADR 0014 amendment).
  2. **A dialogue listening exercise:** a `listen_select` whose prompt is a 2–4-line exchange from the unit's existing dialogue, with a Hebrew question about it. This is a content-schema variant or a `story`-like player; it raises the schema.
  3. From Section 3, drop the -10% for ElevenLabs takes (they are already natural) and add an optional "מהירות טבעית / מהירה" playback.
  4. Record `hearAlso` audio when ElevenLabs takes are made, and play them in listening reviews of tier 1–2 items.
- **Effort:** M–L. **Needs:** ADR 0014 amendment for (1), and a schema step for (2).

### PED-05 · Production is recall of memorized whole sentences, with almost no generative pattern or transformation practice
- **Severity:** high · **Confidence:** medium-high · **KNOWN(I22, partial: "fluency drills")**
- **Evidence:**
  - `say_he_to_ar` targets are "an Arabic text that already exists in the course, copied verbatim" (ADR 0019 §1).
  - `tile_build` (324, the most common exercise) supplies the words.
  - 90 `frame` items exist (`f.biddi_X` بدّي ___, `f.ana_min_X` أنا من ___ …), but no exercise or generator substitutes into them. ADR 0020 §1 even excludes frames from glosses.
  - Conjugation (u12 present, u17 past) is met in authored sentences only; no drill asks "you said بدّي أروح, now: he wants to go".
- **Why it matters:** speaking everyday sentences means *building* new ones: the same frame with new words, a different person or a different tense. Language Transfer, Pimsleur and Glossika all centre on that recombination. Memorizing about 1,000 fixed sentences produces phrasebook competence, which breaks as soon as the conversation goes off-script.
- **Best fix:**
  - An authored **pattern drill**: a frame plus a native-checked list of complete fill sentences (each an `ArText` with `heTranslit` and a Hebrew prompt). It plays as a fast chain of `say_he_to_ar` in which only one slot changes per cue.
  - Also **transformation** drills (person, tense, negation) written the same way.
  - All Arabic is authored and `draft`, with no runtime generation, which respects "no AI-written Arabic".
  - Tie them to the latency grades as the ADR 0016 §5 "fluency drills".
- **Effort:** M–L (schema kind or a `say_he_to_ar` group, content). **Needs:** an ADR.

### PED-06 · Addressee forms are produced only toward the learner's own gender
- **Severity:** medium · **Confidence:** high · **KNOWN(K1 fixed one class; I12 recognition-only; I14 prompt wording) + NEW for production**
- **Evidence:**
  - Production `byGender` targets resolve by the learner's chosen gender (vision §3.8: "פנייה … מותאמת למגדר שהמשתמש בחר, ושני המגדרים נלמדים בהבנה").
  - u01.l4 `say_he_to_ar` "מה {שלומך|שלומך}?" gives كيفَك for a male learner and كيفِك for a female one. That is the *addressee's* form, chosen by the *speaker's* gender.
  - 52 of 828 production targets and 13 of 153 dialogue learner lines carry `byGender`. Some are speaker-gendered (منيح/منيحة, correct); some are addressee-gendered (كيفك, أهلا فيك, بدّك).
- **Why it matters:** a male learner never says كيفِك / بدِّك / تفضّلي from memory, and a female learner never says the masculine forms. Michal the nurse addresses patients of both genders all day. This is a production gap the "comprehension only" principle hides.
- **Best fix:**
  - Separate speaker gender (learner) from addressee gender.
  - Give production exercises addressed to someone an addressee (`to: <characterId> | m | f`, or authored fixed forms), with the Hebrew naming them ("{שאל|שאלי} את סמירה מה שלומה").
  - Keep the generated reviews' "accept both" rule.
  - Aim for about half of addressee-form recall toward the other gender.
- **Effort:** M. **Needs:** an amendment to vision §3.8 (ADR).

### PED-07 · Choice options are never shuffled, and the right answer is first in 52% of 4-option items
- **Severity:** medium · **Confidence:** high · **NEW**
- **Evidence:**
  - There is no shuffle in `ListenSelect.tsx`, `ChoiceList.tsx`, `ArabicChoices.tsx` or the engine (grep "shuffle" finds only tiles, match pairs and story).
  - The authored answer index distribution for 4 options is 0: 159, 1: 68, 2: 67, 3: 13.
  - Authored exercises are reused as-is in warm-ups and reviews (`practice/review.ts`), and a re-queued wrong answer comes back with the right option in the same place seconds after the sheet showed it.
- **Why it matters:** guessing the first option wins about half the time, and positions can be memorized across replays and reviews. Recognition accuracy, the challenge controller's bands, the 75–85% "right difficulty" line, ADR 0018's confusion signals and the grades all inherit the bias.
- **Best fix:** a deterministic per-presentation shuffle in core (seed = lesson id + slot + attempt + local day) that remaps `answer`, for `listen_select`, `read_select`, `translate_select`, `what_would_you_say`, `fill_gap` and dialogue `select` lines. Add a validator warning for authored position bias per unit. The e2e harness answers by text, not index (check).
- **Effort:** S. **Needs:** no ADR (presentation only).

### PED-08 · Mistake types are computed but not shown when the mistake happens
- **Severity:** medium · **Confidence:** high · **NEW**
- **Evidence:**
  - `packages/core/src/engine/mistakes.ts` classifies a wrong first try as confusion (with the other item), gender, msa or order (ADR 0018 §2). It feeds only later remedies and the "קשות לך" list.
  - `FeedbackSheet.tsx` shows only the correct answer plus `explainHe`, which 82% of graded exercises lack (1 of 274 `say_he_to_ar`).
- **Why it matters:** immediate, specific corrective feedback is among the strongest effects in instructed SLA. "That is the form for a woman", "you chose X, which means 'Y'", "that is literary Arabic; in speech we say Z" and "right words, wrong order" turn a bare red bar into a usable correction (ADR 0016 goal 1).
- **Best fix:** one templated Hebrew line per mistake type in the sheet, built only from existing `he`/`ar` strings (no new Arabic). For confusion, show the chosen item's meaning with audio. For msa, show the blocklist's replacement. For order, highlight the misplaced tiles.
- **Effort:** S. **Needs:** an ADR 0018 note.

### PED-09 · Ability claims come from path position, not demonstrated performance
- **Severity:** medium · **Confidence:** high · **NEW**
- **Evidence:**
  - `progress/level.ts` maps lessons completed to CEFR through `SECTION_BANDS`. `e2e-shots/learn-end.png` shows "A2: אפשר לנהל שיחה קצרה על היום-יום".
  - Can-do lines come from completed units (`measures.ts` `canDoOfCompletedUnits`).
  - The unit milestone ("you can now…") also follows a test-out, an unassessed checkpoint (`gate.ts`: `assessed: false` counts as a pass) or self-graded speech.
- **Why it matters:** ADR 0016 goal 2 asks for an honest picture "in terms of the language". An adult who believes they "can hold a short conversation" and then freezes loses trust in the app.
- **Best fix:**
  - Split "covered" from "demonstrated": a can-do sentence is demonstrated after recall evidence on it (a recognizer pass or typed recall in `say_he_to_ar`, a `say` line or a checkpoint).
  - Show the level as "the course level you reached", next to "phrases you have said from memory: N".
  - Word the CEFR label as "the material of level A2", until demonstrated.
- **Effort:** M. **Needs:** no ADR (an ADR 0016 §2 measure).

### PED-10 · The Hebrew-speaker advantage is used only in prose, not as structure
- **Severity:** medium · **Confidence:** high · **NEW**
- **Evidence:**
  - `LexiconItem.root` exists in the schema, but 0 of 860 items set it, and nothing renders it (grep `.root`).
  - There is no cognate or false-friend field.
  - The bridge lives in 61 of 209 tip texts: letter-correspondence tips in u06, u09, u12, u13 and food cognates in u09. One unit file mentions a false friend.
  - `docs/07-syllabus.md` §2 makes the bridge "חובה בכל מפרט יחידה" and lists sound correspondences, false friends and parallels.
- **Why it matters:** for a Hebrew speaker, shared roots are the cheapest vocabulary there is. A visible "כ-ת-ב ↔ כתב" link at first exposure aids encoding (elaboration) and later lets the learner guess new words (Section 6's stated can-do). False friends need a warning at the moment of meeting them.
- **Best fix:**
  - Fill `root` and add an optional `heBridge: { cognate?: string; falseFriend?: string }` (draft, checked by Ben or the native reviewer).
  - Show one "בעברית:" line on the intro card.
  - Add a "same root" group on the words screen.
  - Make the sound correspondences (ث↔ש, ض/ظ↔צ, ع↔ע, ح↔ח, ق↔ק) a recurring decoder card plus a generated "guess the meaning from Hebrew" recognition review built from existing strings.
- **Effort:** M (data plus a small UI). **Needs:** an optional field, ignored by older apps (no schema step if added like `glosses`).

### PED-11 · No sound foundation: Section 0 is empty, and the hard sounds and the ق rule come late
- **Severity:** medium · **Confidence:** high · **KNOWN(docs/01 §2: "the level question returns with Section 0"; I22 minimal-pair games), no open-items row**
- **Evidence:**
  - `course.yaml` lists `u00` with no `dir`.
  - The tip "הקו"ף נשמעת כמו אל"ף" appears first in u13.l3, although قهوة = אַהְוֶה is taught from u03.
  - ع, ح and the emphatics (ص ط ض ظ) and vowel length are never drilled, and there are no minimal pairs.
  - Speech feedback is word-level only (`SpeakFlow` `markWords`).
- **Why it matters:** many Hebrew speakers merge ح/ه and ع/ء, and the emphatics carry the accent and some meaning. Accent errors early become fossilized. The u13 placement of the ق rule leaves 10 units of "why is ق read as א?".
- **Best fix:**
  - An optional 4–5-lesson Section 0 on the path, built from existing items' clips: minimal-pair `listen_select` such as قلب/كلب and the حمام/هم family, ع vs ء, plus "sounds Hebrew merges" tip cards.
  - Move the ق=ʔ tip to the first lesson that uses it (u03).
  - Offer it to everyone in onboarding, with "I already read letters" skipping the script part.
- **Effort:** M. **Needs:** no ADR (Section 0 is in scope; onboarding change per docs/01).

### PED-12 · No open or branching speaking practice; every spoken answer has one authored target set
- **Severity:** medium · **Confidence:** high · **KNOWN(docs/01 §5 "later: שיחה עם דמות (AI)"; ADR 0018 §7)**
- **Evidence:**
  - `speak_respond` scores against a fixed `expected` list, and its `promptHe` dictates the content ("הגיבי שזה יקר").
  - Dialogues are linear.
  - AI conversation is out under "no AI-written Arabic".
- **Why it matters:** conversation needs choosing what to say, not just retrieving the one sentence asked for. Pushed output (Swain) and personal relevance raise retention and willingness to speak.
- **Best fix within the constraints:**
  1. **Branching role-plays:** the learner's turn accepts 2–3 authored replies (each with its Hebrew intent), and the character's next line depends on which reply was recognized. All Arabic is authored.
  2. **"About me":** at the end of u02, u07 and u12 the learner records their own answers to fixed questions (name, city, family, job), using frames, with self-check against model answers. The recordings join ADR 0016 §4 "your voice".
- **Effort:** L. **Needs:** an ADR (dialogue schema).

### PED-13 · Nobody knows how valid the speech assessment is, and self-grading may dominate
- **Severity:** medium · **Confidence:** medium · **KNOWN(I21 step 2, I24)**
- **Evidence:**
  - The recognizer runs through Google (`speech/engine.ts`, `ar-JO`/`ar-PS`, `onDevice: false`), with no phrase hints for recall (ADR 0017 decision 7).
  - "אמרתי נכון" is always available.
  - There are no local counts of pass / miss / self by kind. Guests send nothing, and ADR 0018 step 2 is not built.
- **Why it matters:** if most recall answers end in a self-grade, the speaking grades (`hard`) and every measure built on them, including PED-09's "demonstrated", rest on self-report.
- **Best fix:**
  - Keep on-device counters per kind (recognizer pass, miss→self, self without recognizer, skipped) and show them in Settings → diagnostics.
  - Ship ADR 0018 step 2 so opted-in learners send them.
  - Decide the phrase-hint question for recall with data.
- **Effort:** S (counters), then I21.

### PED-14 · Lessons likely run past the 3–5 minute principle; nobody measures it
- **Severity:** low · **Confidence:** medium · **NEW**
- **Evidence:** a lesson is about 15 authored screens (2,456 / 166), plus 3–8 warm-ups, a remedy card, re-queued misses and review steps. Vision §4 says "3–5 דקות לשיעור". `shownAt`/`answeredAt` already exist (ADR 0008 §5), but lesson duration is neither recorded nor shown.
- **Why it matters:** short, frequent sessions space better and are easier to keep up. A 9-minute "lesson" makes "one more lesson" a real cost.
- **Best fix:** record the duration in the session event, and look at the median per lesson type. If it is over target, count warm-ups against a time budget, or let intro-heavy lessons carry fewer graded exercises.
- **Effort:** S.

### PED-15 · Intro cards show words with no sentence around them
- **Severity:** low · **Confidence:** high · **NEW**
- **Evidence:** `IntroCard.tsx` renders examples only for grammar items with " · " lists (`splitExamples`). A word or chunk card shows the item, its Hebrew and audio.
- **Why it matters:** meeting a word in a sentence aids meaning and collocation. The first sentence containing the item already exists in the same lesson.
- **Best fix:** attach the first authored sentence of the lesson (or of the next one) that contains the item, as an optional example row with audio. Use existing Arabic; ADR 0020 glosses mark the word.
- **Effort:** S.

### PED-16 · No placement for learners who already speak some colloquial Arabic
- **Severity:** low · **Confidence:** high · **KNOWN(ADR 0008 §6 "A placement test … is later"; no open-items row)**
- **Evidence:** test-out needs two lessons of a unit at ≥ 95% (`progress/testout` via ADR 0008 §6), so even a fluent learner plays about 58 lessons to reach u29. Many Israelis (family Arabic, army Arabic) start at A1–A2 in listening.
- **Best fix:** a section-level test-out offered from the Learn path: an authored sample of about 15 production items from the section, pass ≥ 85%, items graded by evidence (ADR 0019 §4 already handles untested items).
- **Effort:** M.

### PED-17 · No hands-free audio mode (the Pimsleur strength)
- **Severity:** low · **Confidence:** medium · **NEW**
- **Evidence:** every exercise needs the screen. Practice offers only "התחלת החזרה" / "תרגול נוסף" (`PracticeScreen.tsx`).
- **Why it matters:** commuting and walking time is the most realistic extra practice for adults. Audio-only recall (Hebrew cue, pause, Arabic model) is pure spaced retrieval into speech.
- **Best fix:** an "audio review" built from the due `say_he_to_ar` items. It needs Hebrew prompt audio (Hebrew TTS is fine; the Arabic is the existing clips). Self-graded or ungraded.
- **Effort:** L. **Needs:** an ADR.

### PED-18 · The reminder still talks in streak terms
- **Severity:** nit · **Confidence:** high · **NEW**
- **Evidence:** the reminder says "זמן לערבית 🌙 · כמה דקות היום שומרות על הרצף" (docs/01 §9; `reminder/reminder.ts`). ADR 0016 §6 asks that new copy speak in language terms. Modifying an existing feature is allowed, removing it is not.
- **Best fix:** keep the streak line and add the waiting work ("12 מילים מחכות לחזרה").
- **Effort:** S.

---

## Severity counts

| Critical | High | Medium | Low | Nit | Total |
|---|---|---|---|---|---|
| 0 | 5 | 8 | 4 | 1 | 18 |

## Top 10 improvements that would most improve learning outcomes

1. **PED-01:** checkpoint turns recalled from the Hebrew meaning (the `say` flow; model audio and Arabic only after the attempt), with the score split into checked and self-graded.
2. **PED-04:** listening first: stories heard once without text behind a gist question, multi-line dialogue listening, natural-speed and varied-voice audio.
3. **PED-05:** authored pattern and transformation drills (frame plus native-checked fills, person/tense/negation changes) as fast `say_he_to_ar` chains.
4. **PED-02:** at most 3 intro cards in a row, each followed within 3 screens by a retrieval of its item (validator rule plus a content reorder).
5. **PED-03:** per-item transliteration fading in every section instead of switching it off at u17, so new words keep support and known ones lose it.
6. **PED-07:** deterministic option shuffle per presentation, removing the 52% first-option bias from every recognition grade.
7. **PED-08:** a one-line correction per mistake type (confusion, gender, MSA, order) in the feedback sheet, from existing strings.
8. **PED-06:** addressee gender separated from learner gender, so each learner practises addressing both men and women.
9. **PED-10:** a structural Hebrew bridge (roots, cognates, false friends) on intro cards and the words screen, plus a sound-correspondence decoder.
10. **PED-09:** "covered" vs "demonstrated" can-dos and a "said from memory" measure, so level and milestones claim only what was shown.
