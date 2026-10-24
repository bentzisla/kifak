# Teaching and training methods audit (MTH-)

Basis: content counts from origin/main 1.9.80 (187 lessons, 29 unit dirs; `git archive origin/main content`). Code excerpts from the local checkout; the files cited were checked and are unchanged on origin/main (match.ts PHONETIC_CLASSES; FillGap has no audio). KNOWN = in docs/open-items.md (origin/main) or in the other design agent's list; NEW otherwise.

## Headline
The retrieval and scheduling core is strong (say_he_to_ar recall, hint costs grade, FSRS importance tiers, neglect-ranked warm-ups, wrong answers re-queued, ADR 0019/0021 recall lines). The weak side is what the learner trains for the ears and the mouth. There is no phoneme-contrast training (U00 was never written). Listening is short, mostly slow, mostly two voices and mostly scripted. The speech check deliberately ignores the contrasts Hebrew speakers miss. Production is dominated by a silent word bank (tile_build). There are no generative sentence-transformation drills. Dialogues and stories are single-pass: spacing never revisits them.

## Findings

### MTH-01 No pronunciation or phoneme-contrast training anywhere (U00 is an empty section)
- Severity HIGH, confidence HIGH, NEW (spec exists, no open item)
- Evidence: `content/course.yaml` lists section 0 / `u00` "צלילים" with no `dir`; `content/units/` has u01-u29 only. docs/04 section 0 and docs/07 U00 specify 3 discrimination lessons (ع/ء, ح/ه, خ/غ, ص ض ط ظ vs ס ד ת ז, ق=ʔ, vowel length, minimal pairs قلب/كلب, حال/خال, عين/أين). Tip-card titles in u01-u06 are all grammar or pragmatics, none about ع, ح, غ or emphatics. docs/01 line 24: the placement question "returns with Section 0". Open item I22 mentions minimal-pair listening games only as an ADR 0016 section 5 candidate.
- Why it matters: the goal is spoken Arabic for Hebrew speakers, who lack emphatics, and mostly ח/ע and the خ/غ distinction. Perceptual training is the best-evidenced pronunciation method. The HVPT meta-analysis (79 studies) reports g about 0.92 pre/post and 0.67 against controls, retained over time and generalising to new talkers (Uchihara, Karas and Thomson 2025, SSLA). Transfer to production is smaller but real (31-study meta-analysis, 2024). Without it, words are heard and said through Hebrew phonemes, and minimal pairs cause real comprehension failures.
- Best fix: ship U00 (or spread 1-minute "ear lessons" over u01-u08) using minimal-pair listening with at least 3 voices. See P4.

### MTH-02 The speech check is blind to the contrasts it should train
- Severity HIGH, confidence HIGH, NEW
- Evidence: `packages/core/src/answer-match/match.ts` `PHONETIC_CLASSES` folds ق/ء to ك, ث/س to ت, ذ/ز/ظ/ض to د and ح to ه before scoring. `verdictForScore`: 0.8 or more is correct, 0.5 or more "almost". Tokens tolerate one edit per four letters. So "كلب" for "قلب" or "هال" for "حال" passes. A clean `speak` pass grades nothing (ADR 0019 section 3).
- Why it matters: the choice is understandable (the device recognizer is MSA-biased and noisy, ADR 0004). But the product then gives no articulation feedback and tells the learner they said it right. Pronunciation improves with targeted perception training and corrective feedback (Lyster and Saito 2010, from memory).
- Best fix: keep the lenient gate, do not try to score emphatics with the STT. Add the compare-with-native replay after every attempt (P8) and perception training (MTH-01).

### MTH-03 Listening is narrow, short, mostly two voices, slowed or scripted
- Severity HIGH, confidence HIGH. Partly KNOWN (other agent: short prompts, stories show text, Azure audio slowed). The figures are NEW.
- Evidence: listen_select 215 plus listen_type 60 is 275 of about 1,588 graded exercises (17%). In the first 235 listening prompts (u01-u29 before catch-up) 88 were one word, 155 (66%) at most two words, only 18 had 5 or more words (max 9). `LISTEN_TYPE_MAX_WORDS = 6` in the challenge transforms. `Dialogue.tsx`: character lines are typed out and stay visible while played. `fill_gap` (68) is silent (no `play` in FillGap.tsx). `tile_build` (366) is silent until feedback. There is a 0.7x slow button (`SLOW_RATE`) and no faster or natural option. u01-u26 use two voices (m/f); per-character voices start at u27 (ADR 0015 section 1a).
- Why it matters: comprehensible input needs natural rate, connected speech, many talkers and no text crutch. Talker variability drives generalisation (HVPT). Dictation builds segmentation.
- Best fix: P1 (speed ladder), P3 (listen-first dialogues), P5 (longer dictation, audio cloze).

### MTH-04 Production practice is a silent word bank, not speech
- Severity MEDIUM, confidence HIGH. Partly KNOWN (typing and script).
- Evidence: tile_build 366 (23% of graded) is the main "production" kind; type_ar 33 (2%), type_translit 13. Typing otherwise appears only through challenge transforms at level 2 or more. say_he_to_ar (316) is true recall and well designed. The validator's 50% production ratio counts tile_build as production.
- Why it matters: transfer-appropriate processing (Morris, Bransford and Franks 1977): assembling written words transfers to reading, less to speaking. A word bank is also cued recognition, easier than generation, which inflates the "production share" the app reports.
- Best fix: count tile_build as half-production in the validator and the metric. Prefer say_he_to_ar from l3 on. Let challenge level 1 already swap some tiles for typing or speaking.

### MTH-05 No generative sentence drills (transformation, substitution)
- Severity HIGH, confidence HIGH. Partly KNOWN (other agent: frames never used for substitution). The transformation angle is NEW.
- Evidence: no such kind in `enabledExerciseKinds`. `fill_gap` 68 (one word from options). `challenge/transforms.ts` changes only the format (select to type, tile to type, fewer distractors, hide slow button), never the language (person, gender, tense, negation). grammar_tip 29 and tip_card 204 explain, then practice is ordinary translation items.
- Why it matters: automatising productive patterns (بدّي to بدّك to بدّه; بشتغل to اشتغلت to رح اشتغل; ما plus verb) comes from varied repetition of one frame with a changed slot (DeKeyser skill acquisition; Swain output hypothesis: forced production exposes gaps).
- Best fix: P2.

### MTH-06 Dialogues and stories are never spaced or re-listened
- Severity MEDIUM, confidence HIGH, NEW
- Evidence: `practice/review.ts` `REVIEW_EXCLUDED_KINDS` includes dialogue and story. Dialogues have 450 lines and stories 221 lines, each played once in their lesson (replay only by reopening the lesson).
- Why it matters: item-level FSRS covers vocabulary but not comprehension of connected speech. Spacing is robust for L2 (Cepeda 2006, Kang 2016, from memory).
- Best fix: P7.

### MTH-07 Free production is thin
- Severity MEDIUM, confidence MEDIUM, NEW
- Evidence: speak_respond 106 (question audio, `expected[]` usually 1-2 answers); what_would_you_say 74 is a select (recognition). Dialogue learner lines: speak 99, say 74, tile_build 57, select 26. No branching, no "say it your way then compare".
- Why it matters: pushed, meaning-focused output with feedback develops fluency and accuracy (Swain; Mackey and Goo 2007, from memory). Selecting an option is recognition.
- Best fix: P6 (content only).

### MTH-08 Generated reviews and warm-ups are isolated-item and recognition-first
- Severity LOW-MEDIUM, confidence MEDIUM, NEW
- Evidence: `practice/generate.ts`: listen_select, translate_select, type_translit, say_he_to_ar; recognition until stability reaches `GENERATE_PRODUCTION_STABILITY_DAYS = 7`. Authored sentence exercises are preferred when they exist.
- Why it matters: reviewing a bare word is easier than meeting it in a sentence. Mitigated by authored-first selection and ADR 0019.
- Best fix: when generating, prefer a chunk or frame containing the item over the bare word. Keep bare words for leeches.

### MTH-09 The challenge engine is reachable and sound, but adds format difficulty, not speed or language difficulty
- Severity LOW, confidence HIGH. Partly KNOWN (I22 fluency drills).
- Evidence: `apps/mobile/src/data/store/challenge.ts` `sessionOptionsFor` feeds levels, medians and warm-ups into `createSession`; Settings has adaptive/gentle (`SettingsScreen.tsx` near line 200); `e2e:challenge` plays it. Latency grades feed FSRS (easy/hard) but no UI asks the learner to answer fast.
- Why it matters: automaticity needs time pressure framed without penalty (ADR 0016 already welcomes it).
- Best fix: P1, plus a short no-penalty "flash" block after checkpoints.

### MTH-10 Hearing yourself against the native is optional
- Severity LOW-MEDIUM, confidence MEDIUM, NEW
- Evidence: `SpeakFlow.tsx`: record, play back and compare is the fallback (`Recorder`). The STT path (`SttPanel`) shows the transcript with missed words marked. Own-voice keeping exists only for the unit's final speak_respond (ADR 0016 section 4; I27 not yet checked on a phone).
- Best fix: P8.

### MTH-11 No retrieval before exposure (pretest)
- Severity LOW, confidence MEDIUM. Intro front-loading is KNOWN; the pretest fix is NEW.
- Evidence: intro_card 974 plus tip_card 204 plus grammar_tip 29 is 1,207 of 2,795 lesson screens (43%) with no retrieval.
- Fix: a cheap guess (listen_select on the new word) before the card; pretesting helps later retention even when the guess is wrong (Kornell et al. 2009, from memory). Existing kinds, ordering only.

## Method inventory (origin/main 1.9.80: 1,588 graded exercises, 1,207 ungraded cards, 187 lessons)

Lesson types: intro 45, frame 40, grammar 33, real_life 29, listening 19, story 21 (the 45 intro lessons include the ADR 0023 catch-up lessons). Checkpoints, unit tests, reviews and warm-ups are generated or are in unit.yaml.

| Method | Skill | Count in course | Research verdict |
|---|---|---|---|
| intro_card | exposure: reading plus listening | 974 | Needed for novel items, but a third of all screens and no retrieval |
| tip_card / grammar_tip | explicit knowledge | 204 / 29 | Fine for short rules; ungraded, skippable |
| listen_select | listening, recognition (Hebrew meaning) | 215 | Useful, low demand: short prompts; text hidden until answer (good) |
| listen_type | listening plus dictation | 60 | Good method; too few, capped at 6 words |
| read_select | reading recognition | 10 | Almost unused; Arabic script reading not trained (KNOWN) |
| translate_select | HE to AR recognition | 59 | Weak; half are story comprehension |
| tile_build | word-bank production, reading | 366 | Weak-medium (cued recognition, silent) |
| tile_build_he | back-translation AR to HE | 1 | Low value (L1 output); do not scale |
| type_ar / type_translit | spelling recall | 33 / 13 | Strong but few; translit typing transfers poorly |
| match_pairs | recognition | 71 | Low-medium; fine as warm-up variety |
| fill_gap | form in context (cloze, silent) | 68 | Good idea, under-used, silent |
| speak (repeat after native) | imitation / shadowing-lite | 120 | Medium: one clip, one go, clean pass grades nothing |
| say_he_to_ar | speaking recall from meaning | 316 | Best in class (testing effect plus output; hint costs) |
| speak_respond | listen plus scripted reply | 106 | Strong, but scripted |
| what_would_you_say | pragmatics, recognition | 74 | Medium; selection only |
| dialogue (learner lines: speak 99, say 74, tile 57, select 26) | interaction rehearsal | 55 dialogues, 450 lines | Strong for recall; text shown while listening; no branching; not spaced |
| story (checks: meaning 30, reply 21, build 21) | extensive listening/reading | 21 stories, 221 lines | Good input; text always shown; one pass |
| Checkpoint (scripted dialogue, gate 70%) | consolidation | one per section | Gate is repetition, not recall (other agent) |
| Warm-up (3-8 neglect-ranked reviews before a lesson) | interleaved retrieval | per lesson | Strong (interleaving plus spacing); isolated-item bias |
| Section refresh (unused 20 lessons / 14 days, not mastered) | spaced retrieval | per section end | Strong (ADR 0009/0012) |
| Extra practice / Practice tab | retrieval | on demand | Good; single item; excludes dialogue and story |
| Challenge engine (levels, transforms, latency grades, translit fading) | desirable difficulty | reachable via store and Settings | Sound; format-only transforms |
| Hints and glosses (ADR 0020) | supported attempt with a cost | all kinds | Good |
| Remedy cards / contrast drills (ADR 0018) | error-driven remediation | pilot u22-u23 | Good, pilot only |
| Re-queue of wrong answers | feedback plus re-test | all but dialogue, story, match | Good (Rowland 2014: testing effect g about 0.5; about 0.73 with feedback vs 0.39 without) |
| Slow audio (0.7x) | listening support | every clip | Helps early; no natural or fast counterpart |
| Record-and-compare | pronunciation self-monitoring | fallback only | Valuable, under-used |

## Keep
say_he_to_ar and dialogue `say` lines (recall, output), hint costs, text hidden until answer in listening, interleaved warm-ups, neglect ranking, re-queued errors.

## Research notes
- HVPT: perception meta-analysis 79 studies, g about 0.92 pre/post, 0.67 vs control; production transfer smaller (Uchihara, Karas and Thomson 2025, SSLA). https://www.cambridge.org/core/product/DE00A78365CD8CEB60A1FDB5D808195D
- Testing effect: 61 studies, g about 0.50, larger with feedback (Rowland 2014, Psychological Bulletin, DOI 10.1037/a0037559).
- Shadowing: only narrative reviews (44-study pronunciation review): helps fluency, prosody, comprehensibility and low-level bottom-up listening; segmental accuracy inconclusive. Implement cheaply, do not over-invest. https://ora.ox.ac.uk/objects/uuid:3104cae1-3a6b-400a-b173-de44384238d2
- From memory, not searched: Cepeda 2006 and Kang 2016 (spacing); Bjork and Kornell and Bjork 2008 (interleaving, desirable difficulties); Morris et al. 1977 (transfer-appropriate processing); Swain (output); Mackey and Goo 2007 (interaction); Lyster and Saito 2010 (corrective feedback); Norris and Ortega 2000 (instruction); Kornell et al. 2009 (pretesting).

## Ranked proposals (expected gain per effort)

| # | Method | Trains | How it works here | Content cost | New kind? | Effort |
|---|---|---|---|---|---|---|
| P1 | Speed ladder: natural and fast playback (about 1.15-1.3x with pitch correction) for listening exercises at challenge level 2 or more, plus a learner speed setting; slow stays | listening at natural rate, automaticity | playback rate only (`PlayOptions.rate`, transform level table); no new clips | none | no | S |
| P2 | Transformation and substitution drills ("make it negative / feminine / past / plural") | automatising frames and grammar, output | v1 with existing `tile_build` / `say_he_to_ar`, instruction in `promptHe`, target an existing authored sentence; one per lesson from l3; later an optional `transform` kind | about 2 per lesson | no first; optional kind later (schema bump plus ADR) | S-M |
| P3 | Listen-first dialogues and stories: text hidden until a second play or a tap, then a gist check (existing `meaning`) | real listening comprehension | optional `listenFirst` flag or learner setting | none | additive optional field | S-M |
| P4 | Minimal-pair contrast listening and U00 (ع/ء, ح/ه, خ/غ, ص/س, ط/ت, ض/د, ظ/ز, ق/ك, vowel length), at least 3 voices | phoneme perception (HVPT) | interim: `listen_select` with Hebrew meaning options on real pairs; full: `hear_pair` kind with two play buttons and an A/B choice, no lexicon entries | about 40 pairs x 3 voices of ElevenLabs clips Ben picks | full version yes (schema bump plus ADR) | S interim, M full |
| P5 | Longer dictation and audio cloze: `listen_type` up to 8-10 words, `fill_gap` with audio and the sentence text hidden | segmentation, form in context | raise `LISTEN_TYPE_MAX_WORDS`; audio-only behaviour in FillGap | none | no | S |
| P6 | Free production with self-check: speak_respond with 3-5 valid answers and a "compare with two models" reveal; turn a third of what_would_you_say into say_he_to_ar situations | output, pragmatics | content only; hint cost stays | about 1 per lesson | no | S |
| P7 | Spaced re-listening of dialogues and stories: audio-only review step plus 1-2 existing story checks | connected-speech comprehension | allow dialogue and story in the review builder when all items are learned, ranked by neglect | none | no | M |
| P8 | Compare-to-native after every STT attempt | pronunciation self-monitoring | keep the attempt audio, play native then own (depends on I27) | none | no | S-M |
| P9 | Echo shadowing / backward build-up for sentences of 5 or more words: last 2 words, last 4, whole, text fading | prosody, fluency, chunking | `speak` with optional `rounds` | none | additive field | M |
| P10 | Number, price and time listening: numeral options that separate 13/30, 14/40, quarter/half | high-frequency real-life comprehension | existing kinds, reuse u06/u11 clips | about 20 per unit | no | S-M |
| P11 | Pretest before intro cards | retrieval before exposure, less front-loading | ordering of existing kinds | none | no | S |
| P12 | Branching role-play | interaction | dialogue tree in the schema | high | yes (bump plus ADR) | L |
| P13 | Hebrew-cognate bridge drills and false-friend cards | transfer from L1 | tip_card plus listen_select from docs/07 bridge columns | about 1 per unit | no | S |

Constraints check: none needs business features, leagues, freezes or random rewards; none writes Arabic with AI (all reuse authored Arabic or ElevenLabs clips Ben picks); recognition stays on the device; audio stays pre-generated (P1 is playback rate only).
