# Audit: content tooling (validator, build-packs, doc-lint, unit-pack, translit, importance, content-schema, course.yaml, lint/)

Read-only audit, 2026-10-24. Local checkout main c78e4bbb (1.9.66). Every finding was re-checked against **origin/main 095d2684 (1.9.80)**. Validator, unit-pack and translit were run on a `git archive origin/main` copy in the scratchpad. In my scope, origin/main changes only: `level-vocab.mjs` (ADR 0022), `ArText.speaker` (ADR 0015 §1b) plus its validator check, an error for Arabic inside a lexicon `he`, catch-up lessons (u01.l6, u12.l7–l10, …), and doc/README lines. None of those fixes a finding below. NEW/KNOWN tags use origin/main `docs/open-items.md` and `docs/plans/2026-10-audit.md`.

## Summary

- Severity counts: critical 0, high 0, medium 4, low 12, nit 3.
- What is solid:
  - `pnpm build-content` is deterministic: two builds into scratch were byte-identical (course.json, app files, 61 pack files, manifest).
  - `APP_BUNDLE` parsing is strict and refuses a slim build without a backend.
  - `CONTENT_SCHEMA_VERSION === SUPPORTED_SCHEMA_VERSION` is pinned by `apps/mobile/src/data/packs/contract.test.ts`.
  - The Zod schema mirrors docs/05 §2 closely.
  - The validator has 266 checks (origin/main), all passing. It also ports `translitAnswerable` faithfully, and core's `typing.real.test.ts` guards that same rule on real content.
- Current validator output (origin/main content): **0 errors, 263 warnings**:

| Count | Warning | Real problems? |
|---|---|---|
| 216 | heTranslit mismatch (tools/translit) | Mostly gaps in the transliterator rules (see TCP-09). Classified: about 55 alef, 41 word-count, 30 matres ו/י, 12 the `-o` suffix, 11 construct ة as t, 59 other (final kasra → י as in سمحتِ/أخوكِ, ع+ال contraction عالباص, tanween عفوا, loans). Real transliteration errors are buried in this noise. |
| 41 | Arabic not composed of known stems | About 60% are inflections the token check cannot see (قريبة, تحكي, أنام, أختو) or proper names (ليلى, سامر, داني, القدس, حيفا). The real issues are MSA/foreign words used as tiles or options (اذهب, انظر, أرسل, طبيب, حافلة, Egyptian كام; TCP-05) and شفت used as a distractor before it is taught (harmless). |
| 4 | level-vocab (ADR 0022) counts | Informational. A2: 148 of 377 words wait for a catch-up lesson. |
| 1 | dialogue speak line but no `say` line | u01.l5 |
| 1 | no listening exercise | u28.l2 |

The local main shows 265 warnings. open-items E4 says 289, which is stale.

---

## Findings

### TCP-01 · unit-pack import drops `characterVoices` (u27+ cannot round-trip); FORMAT.md lacks the newer fields
- **Severity:** medium. **Confidence:** high (reproduced). **Tag:** NEW.
- **Where:** `tools/unit-pack/index.mjs:81-93` (the unit object is built from a fixed key list); `delegation/unit-pack/FORMAT.md` (origin/main).
- **Evidence:**
  - `export u27` then `import --out <scratch>` gives a `unit.yaml` without `characterVoices`, so the validator errors ("a unit from u27 on sets characterVoices: true").
  - Export spreads `...rest` (which includes `characterVoices`) into `pack.unit`, but import never reads it.
  - FORMAT.md does not mention `characterVoices`, dialogue `userTask: say` / `hintHe` / `alsoAccept` (ADR 0021), `ArText.speaker` (ADR 0015 §1b) or lesson `titleHe` (only the importer enforces it). Its cast list names 6 characters; there are 12.
- **Why it matters:** CLAUDE.md names unit-pack as the way to get a whole unit from another model. Every unit from u30 on must carry these fields, so an agent following FORMAT.md, or a round-trip edit of u27–u29, produces invalid units. Today the validator rejects them; a future unit field would be lost silently.
- **Fix:**
  - Import should carry through every unit key it does not rewrite: `{...rest, id, section, …, lessons}` with an explicit list of derived keys, plus a strict whitelist that errors on unknown keys.
  - Update FORMAT.md and TEMPLATE.yaml.
  - Add a round-trip test: export every unit on disk, import to a temp dir, deep-compare the parsed YAML.
  - Effort: S.

### TCP-02 · unit-pack round trip deletes every YAML comment, including `# TODO(native)` notes
- **Severity:** medium. **Confidence:** high (reproduced). **Tag:** NEW (follow-up to KNOWN T8, which fixed importance and frames).
- **Where:** `tools/unit-pack/index.mjs` export (`stringify`) and import (`stringify`). `openQuestions` is import-only.
- **Evidence:** after export → import:
  - u13 `unit.yaml` comment lines: 27 → 0; u13 lessons: 6 → 0.
  - u27 `unit.yaml`: 17 → 0.
  - u01 lessons: 2 → 0.
- **Why it matters:** CLAUDE.md rule 5 puts native-review doubts in `# TODO(native): …` comments. A round trip, for example to hand a unit to another model and import it back with `--force`, silently erases the open native questions.
- **Fix:**
  - Export should collect the comments of unit, lesson and lexicon files into `unit.openQuestions` (prefixed with their path), and import should write them back (it already does for `openQuestions`).
  - Alternatively, refuse `import --force` over a unit whose files contain comments unless `--drop-comments` is given.
  - Long term: move native doubts into a structured field (e.g. `reviewNotes`) instead of comments.
  - Effort: S–M.

### TCP-03 · unit-pack: frames-only items become lesson newItems; lexicon moves file; `--force` skips the duplicate-id check
- **Severity:** low. **Confidence:** high (reproduced on u01). **Tag:** NEW (residue of KNOWN T8).
- **Where:** `tools/unit-pack/index.mjs:98` (`newItems: vocab.filter(i => i.lesson === l.id)` includes frame items), `:105` (always writes `items.<uid>.yaml`), `:111-119` (the duplicate check runs only without `--force`).
- **Evidence:**
  - u01 round trip: l2, l3 and l4 `newItems` gain `f.keefak_ya_X`, `f.X_alhamdulillah`, `f.w_inta`, …
  - u01's items come from `items.yaml` and `items.frames.yaml` but are written to `items.u01.yaml`. With `--force`, the validator then reports duplicate ids.
- **Fix:**
  - Mark vocab entries `frameOnly: true` on export when they are in `unit.frames` but no lesson's `newItems`, and skip them in lesson `newItems`.
  - On `--force`, still check duplicates against every lexicon file other than the one being replaced, and remove the moved ids from their old file (or refuse).
  - Effort: S.

### TCP-04 · validator: an `intro_card` of an item introduced in a LATER lesson is never flagged
- **Severity:** medium. **Confidence:** high (reproduced with a fixture mutation). **Tag:** NEW.
- **Where:** `tools/validate-content/index.mjs:853-858` (the `intro_card` branch returns before the `introducedIn` order check at `:880-883`); docs/05 §3 claims this case is covered ("through `intro_card.item` …").
- **Evidence:**
  - Fixture l1 with `intro_card: w.shu` (`introducedIn u01.l3`) followed by `listen_select prompt: w.shu`: 0 errors. The first exercise marks the item "introed", so the second is skipped too.
  - `checkIntroducedIn` does not catch it either: the item is not in that lesson's `newItems`, and an intro_card of a non-newItem is allowed (re-intro).
  - The current content has 0 such cases (scanned).
- **Why it matters:** the lesson would teach an item that FSRS, warm-ups and `deriveIntroduced` treat as belonging to a later lesson, and the token and recall checks would then be wrong. This is more likely now that catch-up lessons (ADR 0023) add items with late `introducedIn` to units, and authors may intro them earlier.
- **Fix:**
  - In the intro_card branch, error when `lessonOrder(entry.introducedIn) > lessonOrd`.
  - Optionally error when an intro_card names an item that is neither a `newItem` nor introduced earlier.
  - Add a test.
  - Effort: S.

### TCP-05 · MSA guard has low recall: MSA and foreign-dialect tiles/options reach learners and only show as token warnings
- **Severity:** medium. **Confidence:** high. **Tag:** NEW (T1–T3 fixed folding, regexes and acceptedVariants, not coverage).
- **Where:** `content/lint/msa-blocklist.yaml` (37 replacements, 14 patterns); `lintExerciseStrings` (`index.mjs:169-194`).
- **Evidence (origin/main):** learner-visible tile distractors and options containing MSA or another dialect, none of them in the blocklist:
  - `اذهب`, `طبيب`, `سعيد`: u16.l5 dialogue tile line, u16 checkpoint.
  - `أرسل`, `انظر`: u15.l5.
  - `حافلة`, `إلى`: u13.l5.
  - Egyptian `الساعة كام؟` as a select option: u11.l5.
  - These look like deliberate "MSA trap" distractors (u13 `unit.yaml` has a TODO about them), but CLAUDE.md hard rule 1 says no MSA outside `msaContrast`. Nothing in the content marks them as intentional, and the 41-entry token-warning list is the only place they appear.
- **Why it matters:** either the rule is being broken silently, or there is an undocumented pedagogical exception. Either way the guard cannot tell the two apart, and new MSA words that are not distractors would pass too.
- **Fix:**
  - Decide (owner question) whether wrong-register distractors are allowed.
  - If yes: add an explicit marker, e.g. `distractorsMsa: [...]` / an option `register: msa|egyptian`, that the validator requires for any blocklisted or unknown token in a distractor, and that the app could use for feedback ("this is MSA").
  - If no: replace them.
  - Either way, extend the blocklist with high-frequency MSA lexemes (اذهب/يذهب, انظر, أرسل, طبيب, حافلة, إلى, الذي…) and an Egyptian/Gulf list (كام as "what time", عايز, إزّيك, دلوقتي, ايش …).
  - Effort: S (list) + M (marker).

### TCP-06 · Arabic inside `{ar:…}` markup in Hebrew copy is not MSA-linted
- **Severity:** low. **Confidence:** high (reproduced: `tip_card.bodyHe: 'אומרים {ar:ماذا}'` gives 0 errors). **Tag:** NEW.
- **Where:** `lintSlashGender` (`index.mjs:1210-1212`) only checks for Hebrew letters inside `{ar:}`; `lintTree` skips Hebrew strings.
- **Why it matters:** tip cards, `explainHe`, `hintHe`, `canDoHe` and culture cards show this Arabic to the learner, so it is outside the MSA guard.
- **Fix:** in the same loop run `msaHits(inner, bl)`, unless the string sits under `msaContrast`. Effort: S.

### TCP-07 · `fill_gap` structure not validated: gap index, gap word, transliteration alignment
- **Severity:** low. **Confidence:** high. **Tag:** NEW.
- **Where:** `index.mjs:637-643`. The app's FillGap (`apps/mobile/src/features/lesson/exercises/FillGap.tsx`, `gapTranslit.ts`) uses `gapIndex` as a word index into the gender-resolved `sentence.ar`.
- **Evidence:**
  - `gapIndex: 99` gives 0 validator errors (Zod only needs a non-negative integer). The app would then render the sentence with no gap.
  - The validator never checks that `options[answer]` equals the gap word.
  - u01.l4 ex8 has 6 Arabic words but 5 transliteration words (الحمد لله = one word), so `gapTranslit` returns undefined and the transliteration row is silently hidden.
  - Two lessons (u08.l4 ex5, u08.l6 ex10) write `___` in the sentence, while every other lesson writes the answer word: two conventions.
- **Fix:**
  - Error when `gapIndex` is outside any gender form's word count.
  - Error when the word at `gapIndex` (normalized) is neither `options[answer]` nor `___`.
  - Warn when the Arabic and transliteration word counts differ.
  - Effort: S.

### TCP-08 · A string `prompt`/`audio` that is not shaped like an item id is silently accepted
- **Severity:** low. **Confidence:** high (reproduced: `prompt: 'مرحبا'` and `prompt: 'w.no-such'` both give 0 errors). **Tag:** NEW.
- **Where:** `index.mjs:871-872` (`if (!ITEM_ID_RE.test(id)) continue;`); Zod `ItemOrText` accepts any string.
- **Why it matters:** the app looks a string prompt up as a lexicon id, so plain Arabic or an id with a hyphen or dot produces a silent or broken exercise.
- **Fix:** treat every string `prompt`/`audio` as an item id: error unless it resolves. Effort: S.

### TCP-09 · Warning lists are mostly tool noise, so real transliteration and vocabulary problems are buried
- **Severity:** low. **Confidence:** medium-high (classified samples). **Tag:** KNOWN(E4) for the count; the root causes are NEW.
- **Where:** `tools/translit/index.mjs` (rule gaps), `tools/validate-content/tokens.mjs` (no morphology).
- **Evidence:**
  - Translit gaps against content convention and docs/04 §4:
    - final consonant + kasra → י (سمحتِ → סמחתי, أخوكِ → אכוכי);
    - ع+ال contraction (عالباص → עלבאס);
    - tanween alif → נ beyond شكرا/أهلا (عفوا → עפון);
    - word-final 3ms ـه → ו is only a two-word list (عنده, كله);
    - construct ة → ת;
    - ذ → ז in إذن (the table allows it);
    - ط for ت in loans.
  - Token check: feminine ـة / ـات and verb person prefixes or suffixes (قريبة, تحكي, أنام) are flagged; proper names are not whitelisted.
  - The 216 + 41 warnings have stayed in the hundreds for weeks (WP9's goal "lower than 162/61" moved the wrong way). The tool marks translit and token warnings "not yet an error", but with this much noise they cannot be promoted.
- **Fix:**
  - Add the translit rules above (each a few lines, with tests in `tools/translit/test.mjs`).
  - Give the token check a small inflection layer: strip ة/ات/ين, try verb prefixes ب/ت/ي/ن/أ with the matching suffix, and allow ة/ه/ت alternation.
  - Add a `names:` list (characters.yaml or a new `content/lint/names.yaml`) for people and places.
  - Then triage the residue into fixes or `translitOverride`, and promote both checks to errors for u25+, so new content stays clean.
  - Effort: M.

### TCP-10 · `APP_BUNDLE=full` bundles about 210 orphan mp3s (4.4 MB) that no manifest row, pack or line uses
- **Severity:** low. **Confidence:** high. **Tag:** NEW.
- **Where:** `tools/build-packs/src/app-bundle.ts:72` (`if (scope === "full") return [...present].sort();`); `tools/tts-azure/eleven-only.mjs pruneList` never deletes applied keys.
- **Evidence:**
  - origin/main has 3652 mp3s in git, 3442 manifest keys and 210 orphans (4.38 MB of 58.4 MB, 7.5%).
  - Local main: 188 orphans (4.0 MB), of which 34 are in ElevenLabs applied lists (old takes whose text changed are kept forever).
  - Packs use only manifest rows, so the app binary and the packs differ in which clips exist.
- **Fix:**
  - `full` should bundle `present ∩ manifest keys` and log the orphan count.
  - Add a `--prune-applied-orphans` option, or a report, so dead ElevenLabs takes can be removed after Ben's approval.
  - Trade-off: if something plays a key that is not in the manifest, it would go silent. Packs already rely on the manifest, so that is the consistent contract; check with an e2e run.
  - Effort: S.

### TCP-11 · Validator takes ~10 s (6 s CPU); YAML is parsed three times, and the stem sets are rebuilt per exercise and per line
- **Severity:** low. **Confidence:** high (CPU profile). **Tag:** NEW.
- **Where:**
  - `index.mjs:1124-1134` and `:1161-1191` re-read every lesson; `loadYaml` takes 2.9 s of the 6.2 s total.
  - `recallKnownStems` (`:737`) and `speakLineRecallable` (`:771`) call `lexiconStemsAt(ctx.lexicon, …)` for every `say_he_to_ar` and every dialogue line: 1.6 s.
- **Why it matters:** `pnpm check`, agents running the validator after every edit, and the 266 in-process tests all pay for it. The cost grows as lessons × lexicon size (more with catch-up lessons and u30+).
- **Fix:**
  - Parse each file once (keep the parsed lessons from the first pass).
  - Memoize `lexiconStemsAt` by `lessonOrd` (one set per lesson ordinal).
  - Probably 3–5× faster. Effort: S.

### TCP-12 · Importance tiers are not comparable across sections; the drafting is quantile-relative with a recency bias
- **Severity:** low. **Confidence:** medium. **Tag:** NEW.
- **Where:** `tools/importance/src/score.ts` (`tierForRank` over the whole current corpus; usage counts only units that exist); content tiers.
- **Evidence:**

  | Section | Mean tier | Tiers 1/2/3/4/5 |
  |---|---|---|
  | S1 (u01–u08) | 2.43 | — |
  | S2 (u09–u16) | 3.03 | — |
  | S3 (u17–u24) | 3.38 | 12/28/100/77/35 |
  | S4 (u25–u29) | 2.21 | 28/76/45/8/0 |

  - An item drafted when its unit is the newest has no later reuse, so it ranks low.
  - S4 looks hand-assigned, which makes it more "important" than S3.
  - Importance weights review scheduling (ADR 0008 §2, the I25 tier-2 retention note), so this skews which items get reviewed.
- **Fix:**
  - Score with an absolute rubric (frequency band and kind) plus usage normalized per unit since introduction, and keep tiers fixed per item.
  - Run a `--report` drift check that lists items whose drafted tier differs from the stored one by ≥ 2, for a human pass.
  - Effort: M.

### TCP-13 · Logic duplicated between the validator (mjs) and core (TS) that can drift: gloss spans, normalizer port
- **Severity:** low. **Confidence:** medium. **Tag:** NEW (KNOWN T13 covered only the kind lists).
- **Where:**
  - `index.mjs:223-251` `spanWords`: strips only U+064B–0652/0670/0640 and a fixed punctuation set; no alef or ة folding.
  - Core `text/context-gloss.ts:152-166` `authoredSpan`: `normalizeArabic` on whitespace-split words.
  - `answer-normalize.mjs`: a copy of `answer-match/arabic.ts` with no parity test.
- **Evidence:**
  - A gloss "انا" on the text "أنا" is rejected by the validator but matched by core.
  - "كلمة،كلمة" (no space) is split by the validator but not by core, so a span passes the validator and core never finds it.
- **Fix:**
  - Have the validator import the TS normalizers through `tsx`, or generate the mjs ports at build time.
  - At minimum, add a parity test in core's vitest that imports `tools/validate-content/answer-normalize.mjs` and compares it with `normalizeArabic` on a corpus of all course strings.
  - Use `normalizeArabic` in `spanWords`.
  - Effort: S.

### TCP-14 · Malformed config the validator accepts silently (only some caught later by Zod)
- **Severity:** low. **Confidence:** high (reproduced). **Tag:** NEW.
- **Evidence:**
  - `enabledExerciseKinds: 'intro_card'` (not a list) turns the restriction off (0 errors).
  - Unknown values in `enabledExerciseKinds` are not checked by the validator (Zod catches them later).
  - `unit.lessons: [l1, l1, …]` gives 0 errors and duplicate lesson ids in the bundle.
  - `he: ['']` passes both the validator and Zod.
  - `read_select.options` given as ArText objects passes the validator (Zod catches it).
- **Fix:** add these as validator errors, so `validate-content` alone (what agents run) is enough. Effort: S.

### TCP-15 · Rules without tests; schema tests thin
- **Severity:** low. **Confidence:** high. **Tag:** NEW.
- **Evidence:**
  - Validator rules with no test (origin/main test.mjs): the lesson `titleHe` rule (warning below u25, error from u25, 24 characters, "!"), "tests X which is introduced later", grammarTip > 40 words, lesson file not listed, unit newItem not in any lesson, `glosses` empty list, `match_pairs` size warning, "Lesson id should be", invalid lesson type.
  - `packages/content-schema/src/schema.test.ts` has 3 lesson tests and importance/heExamples tests: nothing on strictness (unknown key rejected), dialogue lines, story checks or Course.
- **Fix:** one failing and one passing fixture per rule, plus a strict-object test per top-level type. Effort: S.

### TCP-16 · docs/05 stale (still on origin/main)
- **Severity:** nit. **Confidence:** high. **Tag:** NEW.
- **Where:** `docs/05-content-schema.md`:
  - line 15: the cast list has 7 ids; characters.yaml has 12.
  - line 21: "u09–u24 also l6.yaml (type: story)"; catch-up lessons now add l6–l10, e.g. u01.l6, u12.l7–l10.
  - line 24: "Units u01–u24 exist … u25–u82 without dir"; u25–u29 exist.
  - §2: "ArTextBase = ArText without byGender", but Zod's base also lacks `glosses` and `speaker`, so those are rejected inside `byGender` forms.
- **Fix:** update the text. doc-lint cannot catch these (they are prose claims). Effort: S.

### TCP-17 · Dead code left after T15
- **Severity:** nit. **Tag:** KNOWN(T15, marked done).
- **Where:** `tools/validate-content/tokens.mjs:30` `stripClitics` (exported, unused); `index.mjs:261` `listOf` (bare-list branch unreachable since `wrappedList`).
- **Fix:** delete. Effort: S.

### TCP-18 · One YAML parse error cascades into dozens of follow-up errors
- **Severity:** nit. **Confidence:** high (a duplicate key in `items.yaml` gave 17 errors, 16 of them "unknown item").
- **Fix:** when a lexicon file fails to parse, suppress unknown-item errors for its ids (or print the parse errors first and stop). Effort: S.

### TCP-19 · level-vocab: `items` not checked against the word
- **Severity:** low. **Confidence:** medium. **Tag:** NEW (origin/main `tools/validate-content/level-vocab.mjs:68-79`).
- **Evidence:** any existing lexicon id satisfies `items`, even one whose Arabic has nothing to do with `w.ar` (a typo'd id marks a word as taught).
- **Fix:** warn when no listed item's normalized `ar` (any form, `/` alternative or token) contains the normalized `w.ar`. Effort: S.

---

## Improvement ideas (new rules that would catch real content bugs)

1. **Dialogue `select` consistency:** `options[answer].ar` must equal `text.ar` after normalization; `text` is what the transcript and the clip show. 0 hits today, so it is cheap to add as an error.
2. **Every learner turn has `hintHe`:** docs/05 says "expected, not enforced". 0 missing today, so it can be an error now.
3. **Duplicate options:** raw-identical options in any select, and identical `match_pairs` sides. Mark-only differences such as كيفَك / كيفِك are deliberate, so compare the raw text.
4. **Unicode hygiene:** no Persian ی/ک (U+06CC/06A9), no Arabic presentation forms (U+FB50–FEFF), no bidi control or ZW characters in `ar`, answers or `heTranslit`. 0 today; these break `normalizeArabic` matching and TTS after a copy-paste from PDFs or the web.
5. **Character voices:** in a `characterVoices` unit, every speaker (and the narrator, and an `ArText.speaker`) has a voice in `tools/tts-eleven/voices.json`, so no line goes silent with a `char:<id>` key.
6. **Niqqud tier (docs/04 §3.3):** warn on full tashkeel density from Section 4 on, and on no tashkeel in u01–u10.
7. **New-item-before-intro for ArText:** extend "a newItem is not used before its intro_card" from item-id prompts to the token level, i.e. any ArText or answer that contains a newItem's stems before its intro_card, as `say_he_to_ar` already does.
8. **Schema-change guard:** snapshot `z.toJSONSchema(CourseBundle)` in a test, so any schema change forces a conscious "bump CONTENT_SCHEMA_VERSION or not" edit with a comment.
9. **Blocklist ↔ D11 coupling:** if the teacher's ش negation (open item D11) is accepted as `acceptedVariants`, the `ma_sh_negation` pattern will error on those variants. Add an allow mechanism, e.g. `acceptedVariantsDialect`, before that decision lands.
10. **unit-pack round-trip test** in `pnpm test` over every unit on disk; it would have caught TCP-01, TCP-02 and TCP-03.
11. **doc-lint:** check `path#anchor` targets against the target file's headings (anchors are not verified today).
