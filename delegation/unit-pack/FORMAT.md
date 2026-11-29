# Unit pack format (`unit-pack/1`)

> Checked against the importer (`tools/unit-pack/index.mjs`) and the validator (`tools/validate-content/index.mjs`) on 2026-10-26. `tools/unit-pack/index.test.mjs` (run by `pnpm test`) enforces it: `example-u03.pack.yaml` (a fresh export of the unit) imports into the course and validates with 0 errors, a u27+ unit round-trips with `characterVoices`, and `TEMPLATE.yaml` uses only fields the importer knows. **This file is the one authoring reference**: `delegation/templates/lesson-content.md` and `review-checklist.md` point here instead of restating counts.

One YAML file = one complete unit: vocabulary with translations and transliteration, explanation cards, five lessons of exercises (plus, from u09 on, a short story lesson `l6`), a dialogue and a checkpoint. The repo's importer turns it into the real content files (`node tools/unit-pack/index.mjs import pack.yaml`), so **you write only the pack**, never `content/` files.

You are an authoring model: the most capable one available, at maximum effort (ADR 0033; a pack is new content and its explanations). Hand back **one file**: `<unitId>.pack.yaml`. Start from `TEMPLATE.yaml` (every field, with comments); `example-u03.pack.yaml` is a real, valid, complete unit (exported from the app) to copy style from.

## 0. Read first
- `docs/04-curriculum.md` §2 (dialect), §3 (MSA guard), §4 (Hebrew transliteration) are binding.
- `content/lint/msa-blocklist.yaml`: forms you must not write.
- The unit's row in `docs/04-curriculum.md` §5 and the previous unit packs / `docs/curriculum/uNN.md`: words already taught may be reused (put them in `review`), **never redefined** in `vocab`.
- `content/reference/level-vocab.yaml` (ADR 0022): every word with `plan: <this unit>` must be taught in this unit. After the import the integrator replaces its `plan` with `items: [<the lexicon ids>]`; the validator fails a `plan` that names a unit that exists.

## 1. Pack skeleton

```yaml
format: unit-pack/1
unit:        # §2
vocab:       # §3: every NEW item, with translation + transliteration
lessons:     # §4: l1..l5 (and a story l6 from u09 on), each with its exercises (§5)
characters:  # optional: only if you need a speaker not in content/characters.yaml
```

## 2. `unit`
| field | required | notes |
|---|---|---|
| `id`, `dir`, `section`, `titleHe` | yes | `dir` = `u09-short-slug`; `section` = course section number |
| `goalHe` | yes | "אחרי היחידה {תוכל\|תוכלי} …", one sentence |
| `canDoHe` | no | 3-5 concrete things the learner can say, each with a short Arabic example |
| `frames` | no | defaults to all `vocab` items with `kind: frame` |
| `grammarTip` | no | `{titleHe, bodyHe, examples[]}`, body ≤ 40 words (see §6) |
| `cultureCards` | no | `[{titleHe, bodyHe}]`, 0-2 |
| `checkpoint` | no | `{promptHe, turns[], rubricHe[]}`; turns are dialogue lines (§5 `dialogue`) |
| `characterVoices` | from u27: yes (`true`) | each character (and a story's narrator) speaks in its own ElevenLabs voice (ADR 0015 §1a). Required `true` from u27 on, allowed only from u25 on (validator errors) |
| `openQuestions` | no | list of strings: everything you are unsure about (words, spelling, translation, gender forms). They become `# TODO(native)` comments. **Doubts go here, never silently into the content.** |

## 3. `vocab`: the word list
One entry per NEW learnable item (≤ 7 per lesson, 20-35 per unit). Each entry:

```yaml
- id: w.ahwe            # w. word · c. chunk (fixed phrase/sentence) · f. frame (with ___) · g. grammar pattern
  kind: word            # word | chunk | frame | grammar
  lesson: l1            # lesson where it is introduced (it needs an intro_card there)
  ar: قهوة              # colloquial Arabic, shadda always, no tanween
  heTranslit: אַהְוֶה    # Hebrew letters + partial niqqud (§7)
  he: [קפה]             # Hebrew meaning(s): REQUIRED, short, no explanations
  heExamples: [..]      # only when ar lists examples joined by " · " (grammar patterns): one short Hebrew meaning per example, same order and count (validator: error on a different count or an empty entry, warning when missing)
  pos: noun             # optional: noun verb adj adv prep pron particle phrase
  importance: 1         # 1 (everyday core) … 5 (rare); without it the validator warns (the item counts as 3). `pnpm importance` drafts values
  byGender:             # only if the text addresses someone (you m / you f): both forms
    m: {ar: بدّك, heTranslit: בִּדַּכּ}
    f: {ar: بدِّك, heTranslit: בִּדִּכּ}
  translitOverride: true                         # optional: set when the hand-written heTranslit intentionally differs from the auto-transliterator (otherwise a mismatch is a validator warning)
  acceptedVariants: [كهوة]                       # optional: other spellings the typing checker accepts
  hearAlso:                                      # optional: regional variants, shown only as "also heard"
  - {ar: كهوة, heTranslit: כַּהְוֶה, region: כפרי/משולש}
  msaContrast: {ar: أريد, note: נשמע כמו תרגום}   # optional: only where a learner who studied MSA would say the MSA form
  note: free text for the reviewer                # optional, ignored by the importer
```
- `id`: `kind prefix` + ASCII slug of the pronunciation (`w.kteer`). Unique across the whole course.
- A `frame` has `___` in `ar` (`بدّي ___`). A `grammar` item is the pattern shown on its intro card (use a concrete example, e.g. `في شاي · عندي شاي` with he `יש תה (סתם קיים) · יש לי תה (אצלי)`, never an abstract formula). Give every example its own Hebrew meaning: `heExamples: [יש תה, יש לי תה]`.
- Words you need but are not sure how to say/translate: still write your best form and add it to `openQuestions`.

## 4. `lessons`
```yaml
- id: l1
  titleHe: "מה שותים?"   # REQUIRED: the lesson's name on the Learn screen, 2-4 Hebrew words, <= 24 chars, no "!" (a missing one is a validator error from u25)
  type: intro            # intro | frame | listening | grammar | real_life | story (l5 = real_life; a story lesson is a short l6, see "Story lesson" below)
  review: [w.ahwe, ...]  # earlier items this lesson re-tests (any unit)
  exercises: [ ... ]     # 12-16 graded exercises (§5); real_life 8-16; story: exactly the 3 counted exercises of the story shape
```
Rules the validator enforces:
- Every new item has its own `intro_card` in its lesson, **before** it is tested (an exercise whose `item` / `prompt` / `audio` names an item id uses it). Items from earlier units need no intro.
- 12-16 exercises per lesson (`intro_card` counts; `grammar_tip` / `tip_card` do not); `real_life` 8-16; a `story` lesson has the exact shape below instead of a length range (ADR 0014). From l2 on, ≥ 50% production exercises (kinds marked **P** in §5), denominator excluding `intro_card`, `grammar_tip`, `tip_card`; not applied to a `story` lesson.
- Only items from this unit, earlier units and character names should appear in Arabic. No new Arabic outside `vocab`. (The validator only **warns** about a sentence made of unknown words, and warnings still have to be read: they usually mean an unlisted word.)
- Gender: text addressed to the learner uses `byGender`; the learner's gender is unknown. (Not checked by the validator; the review checks it.)
- **Recall from meaning** (ADR 0017 §5, ADR 0019 §1, a validator **error**): every non-story lesson from l2 on has at least 1 `say_he_to_ar`, from l3 on at least 2. Aim for about a third of them recalling items of earlier units. Every word of a `say_he_to_ar` target (and of each `alsoAccept`) must be taught in an earlier lesson, or by an `intro_card` at least 3 exercises earlier in this lesson (error).
- **Pick before recall** (Ben, 2026-11-27, a validator **error**): in the lesson that introduces a word or chunk, the learner first picks it (`listen_select`, `read_select`, `translate_select`, `what_would_you_say`, `fill_gap`, `match_pairs`, `tile_build_he`, `tile_build`, or a dialogue `select` / `tile_build` line) and only then types or says it from memory (`type_ar`, `type_translit`, `listen_type`, `say_he_to_ar`, a dialogue `say` line). The cheapest fix is a `match_pairs` of the lesson's new items right after their intro cards.
- **Dialogue recall lines** (ADR 0021): from l3 on, a learner `speak` line made only of items of earlier lessons should become a `userTask: say` line (a validator warning when a lesson's dialogue has such a line and no `say` at all). Convert at most half of the learner lines of a dialogue (at most two), so it stays a conversation. Not in checkpoints (error) or stories. Shape in §5.
- Every learner turn of a dialogue or checkpoint (`speaker: user`) has a non-empty `hintHe` (error).
- **Intro cards in batches** (audit PED-02, warning): at most 3 `intro_card`s in a row; after each group, an exercise on those items before the next cards.
- **Level words** (ADR 0022): start from the words `content/reference/level-vocab.yaml` plans for the unit; when the unit teaches one, its row moves from `plan` to `items`.
- **Copy**: Arabic letters inside Hebrew text are always `{ar:…}` (warning); an `msaContrast.note` is plain Hebrew for the learner ("כך מדברים בחדשות ובספרים; בדיבור אומרים {ar:…}"), no "MSA" or linguistic jargon (warning); ب is בּ with dagesh in `heTranslit` (error).
- Suggested arc: l1 and l2 introduce items (≤ 7 each); l3 more items or a skill (listening); l4 grammar / contrast; l5 real life: a `dialogue` with 6-10 lines, plus speaking.
- **Story lesson** (`type: story`, the unit's `l6`, ADR 0014 §2): `newItems: []` (no vocab entry points at it), no `intro_card`, and exactly these exercises in this order: optionally one `tip_card`; one `story` (§5); one comprehension question about the story as a whole (`translate_select`, `read_select` or `listen_select`); one `speak_respond` (the learner says in their own words what happened, or what they would say in that situation). The validator rejects any other shape, a story lesson that starts with a `dialogue` (the old ADR 0013 form), and a `story` exercise in any other lesson type. Use only items introduced before the lesson; real example: `content/units/u09-food-drink/l6.yaml`.
- **Catch-up lesson** (ADR 0023, for a word a released unit should have taught): a NEW lesson of that unit with the next free id (`l7`, `l8`, …), listed last in `unit.lessons`. Never add the word to an existing lesson (a learner who finished it would never see the intro card). It is an ordinary `intro` or `frame` lesson (≤ 7 new items, 12-16 exercises, the say_he_to_ar minimums above) that uses only what its unit and earlier units teach. In `level-vocab.yaml` the word's `catchUp: uNN` becomes `items`. Its audio goes through the ElevenLabs flow like any new line (§10).

## 5. Exercise kinds (use only these)
Hebrew `promptHe` may contain `{m|f}` gender choices (`{אתה|את}`), `{ar:…}` for Arabic words and `{b:…}` for bold. `ArText` below = `{ar, heTranslit, byGender?, speaker?}`.
- `speaker` (ADR 0015 §1b): who says a text outside a dialogue or story: a character id of `content/characters.yaml` with a gender, or `m` / `f` for an unnamed man or woman. Put it on a text a character says: a `speak_respond` `questionAudio`, a `listen_*` / `read_select` sentence, a `fill_gap` sentence, a tip example. Its clip is then that voice for both learner genders (a character's own voice in a `characterVoices` unit); without it the learner's gender picks the voice, so Samira's question would sound like a man. Not on a lexicon item (error).

```yaml
- {kind: intro_card, item: w.ahwe}                       # shows the item with audio. ungraded
- kind: tip_card                                          # short explanation card, skippable. ungraded (§6)
  titleHe: למה אין "אני רוצה"?
  bodyHe: |-
    ...
  examples: [{ar: بدّي قهوة, heTranslit: בִּדִּי אַהְוֶה}]
- kind: listen_select        # hear Arabic, pick Hebrew. prompt = item id or ArText
  prompt: w.ahwe
  options: [קפה, תה, מים, מיץ]
  answer: 0                  # index into options
- kind: read_select          # read Arabic, pick Hebrew
  prompt: {ar: قهوة, heTranslit: אַהְוֶה}
  options: [...]             # if the prompt has 2+ sentences, every option translates ALL of them (whole utterances); 3-word fragments warn
  answer: 0
- kind: translate_select     # Hebrew -> pick the Arabic
  promptHe: קפה
  options: [{ar: قهوة, heTranslit: אַהְוֶה}, ...]
  answer: 0
- kind: match_pairs          # 4-5 pairs (fewer or more is a validator warning)
  pairs: [{ar: {ar: قهوة, heTranslit: אַהְוֶה}, he: קפה}, ...]
- kind: fill_gap            # sentence = the FULL correct sentence; the app blanks the word at gapIndex
  sentence: {ar: أنا اسمي سميرة. أنا طالبة, heTranslit: ...}   # same number of words in ar and heTranslit, or the transliteration row is hidden (warning)
  gapIndex: 4                # 0-based word index (أنا=0 اسمي=1 سميرة=2 أنا=3 طالبة=4); must exist in every byGender form and be options[answer] there (errors)
  options: [طالب, طالبة, معلّم]   # the correct word + wrong ones
  answer: 1                  # index of the correct word in options
  meaningHe: קוראים לי סמירה. אני סטודנטית   # REQUIRED (validator error if missing or empty): Hebrew meaning of the full sentence, shown above it so only one option fits
- kind: what_would_you_say   # situation -> pick the right Arabic
  situationHe: מציעים לך סוכר ו{אתה|את} לא רוצה.
  options: [ArText, ...]
  answer: 0
# production exercises (P):
- kind: tile_build           # P  build the Arabic sentence from word tiles
  promptHe: אני רוצה קפה, בבקשה
  answer: {ar: بدّي قهوة، لو سمحت, heTranslit: ...}
  alsoAccept: [ArText]       # optional: other complete correct answers
  distractors: [شاي, مي]     # 2-4 single wrong words (§6)
- kind: tile_build_he        # P  build the Hebrew sentence from tiles
  prompt: ArText
  answerHe: אני רוצה קפה
  distractorsHe: [תה, מים]
- kind: type_ar              # P  type Arabic or Hebrew transliteration
  promptHe: קפה
  answers: [قهوة]
  answersByGender: {m: [...], f: [...]}      # optional
  answersTranslit: [אהווה]                    # Hebrew-letter transliterations, one per accepted answer. REQUIRED (validator error) unless an answer equals the Arabic of a lexicon item, whose heTranslit is then used for both learner genders
- kind: type_translit        # P  see Arabic, type the Hebrew transliteration
  prompt: ArText
  answers: [אהווה]
- kind: listen_type          # P  dictation. audio = item id or ArText
  audio: w.ahwe
  answers: [قهوة]
  answersTranslit: [אהווה]    # same rule as type_ar; also satisfied by an audio text that has a heTranslit
  # meaningHe: 'קפה'          # REQUIRED when audio is an ArText: its Hebrew meaning, shown after the check
- kind: speak                # P  repeat aloud
  target: ArText
  promptHe: אמרו בקול
- kind: say_he_to_ar         # P  say the Arabic aloud from the Hebrew meaning (ADR 0017): the learner sees ONLY promptHe
  promptHe: תודה רבה         # the Hebrew meaning, no "אמרו:" / "שאלו:" prefix (a validator error); {m|f} when the target has byGender
  target: ArText             # shown, played and scored only AFTER the attempt; every word must be taught >= 1 lesson earlier or by an intro_card >= 3 exercises earlier
  alsoAccept: [ArText]       # optional: other correct ways to say it (never shown first)
- kind: speak_respond        # P  answer a spoken question
  questionAudio: ArText
  expected: [ArText]         # accepted answers (the first is shown as "you can answer")
  promptHe: מודים לך. ענו.
- kind: dialogue             # P  a chat; the learner has the lines with userTask
  lines:
  - {speaker: abu_samir, text: ArText}                       # character line (audio)
  - speaker: user
    text: ArText
    userTask: speak          # speak | select | tile_build | say
    hintHe: אני רוצה קפה, בבקשה   # REQUIRED on every user turn (validator error): the line's meaning in DIRECT speech, as on a say line; an instruction ("אמרו ש...", "{שאל|שאלי}") warns, except on an `open` checkpoint turn
    # select:     options: [ArText...] (at least 2), answer: 0; `text` is still required and options[answer] must be the same Arabic (error: the transcript and the clip show `text`)
    # tile_build: distractors: [word, word]
  - speaker: user            # a recall line (ADR 0021): the learner sees only "איך אומרים בערבית?" and hintHe, and says the line from memory
    text: {ar: بدّي قهوة، لو سمحت, heTranslit: 'בִּדִּי אַהְוֶה, לַו סַמַחְתּ'}
    userTask: say
    hintHe: אני רוצה קפה, בבקשה   # REQUIRED: the meaning in DIRECT speech, never "אמרו ש..." / "שאלו" / "ענו" / "תגידו" (error); {m|f} when text has byGender
    alsoAccept: [{ar: بدّي قهوة, heTranslit: בִּדִּי אַהְוֶה}]   # optional ArText: other correct answers (never voiced, never shown first)
    # every word of text and alsoAccept must be taught earlier (same rule as say_he_to_ar); not in a checkpoint or a story
# only inside a story lesson (see "Story lesson" in §4); not production (ungraded as one exercise, its checks are graded):
- kind: story
  titleHe: סמירה במסעדה של אבו סמיר
  sceneHe: סמירה רעבה ונכנסת למסעדה של אבו סמיר בעכו.   # one Hebrew sentence: where are we (shown before any Arabic plays)
  lines:                      # 8-12 lines; exactly two speakers besides `narrator` (both in characters.yaml); at most 3 narrator lines
  - speaker: narrator         # a character id or `narrator`
    text: {ar: سميرة في مطعم أبو سمير في عكا., heTranslit: סַמִירַה פִי מַטְעַם אַבּוּ סַמִיר פִי עַכַּא.}   # ArText, never byGender (nobody addresses the learner)
    phrases:                  # 1-3 per line: {ar, he} translations of parts of the line; the `ar` values joined by ONE space must equal text.ar exactly
    - {ar: سميرة في مطعم أبو سمير, he: סמירה במסעדה של אבו סמיר}
    - {ar: في عكا., he: בעכו.}
  - speaker: abu_samir
    text: {ar: شو بدِّك؟ في لحم مع رز., heTranslit: שוּ בִּדִּכּ? פִי לַחְם מַע רֻזּ.}
    phrases:
    - {ar: شو بدِّك؟, he: מה את רוצה?}
    - {ar: في لحم مع رز., he: יש בשר עם אורז.}
    check:                    # optional; 2-4 checks in the whole story, at least 2 of them not `build`
      kind: meaning           # asked AFTER the line: promptHe? (optional), optionsHe (3-4 Hebrew options), answer (index)
      promptHe: מה אבו סמיר מציע?
      optionsHe: [בשר עם אורז, סלט וחומוס, מיץ וקפה]
      answer: 0
    # kind: reply     asked BEFORE the line: distractors: [ArText, ArText] (2-3); the line's own text is the right option; not on a narrator line, not on line 0
    # kind: build     the line is played with its text hidden and built from tiles; the line must have 3-8 words; distractors: [word, ...] optional
```
Story rules in short: two characters who talk **to each other** (not to the learner), a small goal, something in the way, an ending; short lines the learner could say themselves; narration only sets the scene or bridges time. Arabic follows every rule of §7, uses only items introduced earlier, and every doubt goes to `unit.openQuestions`. Characters outside `content/characters.yaml` go in the pack's `characters` list.
Every exercise may carry `explainHe`, shown after answering ("למה?"): why this is the answer, and what makes the other options wrong. It follows §6 rule 2 like the cards: one line or several, a list one `- ` line per item.
Characters (`speaker`): `samira` (f, guide), `abu_samir` (m, café owner), `umm_samir` (f), `karim` (m), `judy` (f), `sawwaq` (m, bus driver), `shir` (f), `gilad` (m), `dr_nadia` (f), `majd` (m), `rana` (f) or `user` (a `dialogue` or checkpoint line only; `narrator` exists only in a `story`). Check `content/characters.yaml` (descriptions and who knows whom). **Max two unique speakers per dialogue** (learner + one character). A new character also needs an ElevenLabs voice in `tools/tts-eleven/voices.json`, chosen by Ben (until then it is `pending` and its lines are not voiced).

## 6. Writing for the learner (the part models get wrong)
1. **Every instruction says exactly what to do and with whom.** Name the intended answer in meaning ("סרבו בנימוס", "מדברים עם אישה: סמירה"). Never leave open whether the learner should accept or refuse, or whether the address is to a man or a woman. When the answer depends on a gender, the instruction states who is addressed; do not hide it in a name alone.
2. **Explanations (`tip_card`, `grammarTip`, `cultureCards`, `explainHe`) must be instantly intuitive.** Maximum 40 words in `grammarTip.bodyHe`; tip cards ≤ 60. Rules:
   - **Clear before short** (Ben's review of the explanations, 1.10.73): open with what the learner is trying to say or find; say plainly what is confusing, and why a wrong option looks right; translate the Arabic word by word, with a parallel Hebrew example where there is one; give Arabic its pointed transliteration in brackets right after it (`{ar:بيتي} (בֵּיתִי)`); assume nothing that was not taught; address the learners in the plural (שמעתם, תלמדו).
   - One idea per card. Start from something the learner already knows (Hebrew, or an earlier item), then show the new thing with 2-3 **concrete** Arabic examples, not an abstract formula.
   - Layout is by lines: one sentence per line, written with `|-` and real line breaks. A list of forms is one `- ` line per form (`- {ar:بدّي} = אני רוצה`). Never one long paragraph.
   - Arabic inside Hebrew text is always `{ar:…}`. No raw Arabic in Hebrew prose.
   - If you doubt a card is clear, add the missing step or a concrete example; never cut context the learner needs.
   - Never mention internal codes in learner-facing text (`U14`, `L3`, item ids, "שאלה 5"). Say "כבר למדנו" instead.
   - Write full natural Hebrew sentences, also in `explainHe`: `{ar:تمّ} פירושה "פה", ולא "נגמר".`, not telegraphic `{ar:تمّ} = פה. לא נגמר.`
   - A `dialogue` has at most two speakers (validator error), the learner included; a `story` has exactly two characters besides the narrator. A character talking about someone else uses the third person.
3. **Distractors** (`tile_build` etc.): same type of word, already learned, never a valid synonym of the answer and never the other gender form of the answer. 2-4 per exercise. A distractor that equals a word of the answer after normalisation (alef/hamza forms, marks, final ة/ه, ى/ي) is a validator **error**.
4. **Typing/tiles:** put every accepted alternative in `alsoAccept` / `answers`. A sentence with an optional word (a name) must not require it unless the prompt asks for it.
5. Keep `listen_select` options to 4 short Hebrew options, one clearly correct. Mix the position of the correct `answer`.

## 7. Arabic and transliteration rules
- **Spoken Palestinian/Israeli Levantine only.** No MSA outside `msaContrast`; no Egyptian/Gulf forms. Forbidden: tanween, سوف, لن, لم, ليس, ماذا/لماذا/أين/متى/كيف حالك, أريد, dual/feminine plural verb forms. Check `content/lint/msa-blocklist.yaml`.
- Pronunciation default: ق = glottal stop (written א in the transliteration), ث = ת (t), ذ = ד (d), ج = ג' (ž). Other pronunciations only in `hearAlso` / `acceptedVariants`.
- Spelling: the common educated-WhatsApp spelling of colloquial Arabic (`قلب`, `ثلاثة`, `كتير`, `شوي`, `منيح`, `هلّق`). Always write shadda (ّ). Do not write full vowel marks, only where meaning is ambiguous.
- Hebrew copy (`bodyHe`, `promptHe`, `hintHe`, `explainHe`, `he`, …) is linted: no « », no slash-gender forms (`תוכל/י` is an error, write `{תוכל|תוכלי}`; `ו/או` is fine), no Hebrew letters inside `{ar:…}`, no markup other than `{ar:…}`, `{b:…}` and `{m|f}`. Arabic inside `{ar:…}` gets the MSA lint too (a warning: name an MSA form only as a deliberate contrast that says it is MSA).
- No look-alike characters (errors): Persian yeh and keheh (write the Arabic ي ك), Urdu heh, Persian digits, Arabic presentation forms (ligatures such as lam-alef), bidi controls (RLM, LRM) and zero-width characters. They come in with copy-paste from PDFs, the web or a Persian keyboard and break answer matching and the clip key.
- `heTranslit`: required on every Arabic text; must contain a Hebrew letter and no Arabic vowel marks (error). Hebrew letters with partial niqqud, following `docs/04-curriculum.md` §4: ء/ق(ʔ)=א, ج=ג', خ=ח', غ=ע', ض=צ', ص=צ, ط=ט, ع=ע, ث=ת, ذ=ד. Vowels: a=ַ i=ִ u=ֻ/וּ e=ֶ/ֵ o=וֹ. Double letters get dagesh only on בּ כּ פּ. The transliteration of a sentence includes the punctuation of the Arabic.
- Gendered text: `ar` shows both `m / f` joined with ` / ` and `byGender` has both forms. Example: `ar: بدّك شاي؟ / بدِّك شاي؟`.
- `reviewStatus` is always draft (the importer sets it). Never claim native approval.

## 8. YAML pitfalls (the importer fails on these)
- A string containing `{`, `}`, `:`, ` #` or starting with `'`, `"`, `-`, `?`, `[` must be quoted `'...'` (double any `'` inside) or written as a `|-` block. Never put `{אתה|את}` or `{ar:…}` text inside a one-line `[a, b]` list: use a block list (`- '...'`).
- `key: value` where value has a colon, e.g. `promptHe: 'מדברים עם אישה: סמירה'`, must be quoted.
- Indent with spaces only. Lines of a `|-` block are indented 2 more than the key.
- Test: `node -e "require('yaml').parse(require('fs').readFileSync('<file>','utf8'))"` must print nothing.

## 9. Checklist before you hand back the file
- [ ] File parses as YAML, `format: unit-pack/1`, one file only.
- [ ] Every `vocab` entry has `ar`, `heTranslit`, `he`, `lesson`; ids are unique and prefixed.
- [ ] Every new item has an `intro_card` in its lesson, before any other use.
- [ ] Every `type_ar` / `listen_type` has `answersTranslit` unless an answer is exactly a lexicon item's Arabic.
- [ ] Every `listen_type` whose `audio` is an ArText has a `meaningHe`.
- [ ] `node tools/validate-content/index.mjs content` reports 0 errors after the import, and its warnings were read.
- [ ] 12-16 exercises per lesson (`real_life` 8-16; a story lesson has the exact story shape of §4), ≥ 50% production from l2, ≤ 7 new items per lesson.
- [ ] No Arabic that is not in `vocab`, earlier units, or character names.
- [ ] No MSA / tanween; transliteration present everywhere an Arabic text appears.
- [ ] Every user turn in a dialogue or checkpoint has `hintHe`; a `select` line's right option is its `text`; every story line has 1-3 `phrases` that rebuild `text.ar`; every instruction states what to do (§6.1).
- [ ] No more than 3 intro cards in a row; Arabic in Hebrew copy wrapped as `{ar:…}`.
- [ ] `say_he_to_ar`: at least 1 in l2, at least 2 in every later non-story lesson, about a third of them on earlier units; every word taught before it is recalled.
- [ ] From l3, dialogues have `say` lines (at most half of the learner lines, at most two), each `hintHe` in direct speech.
- [ ] A text a character says outside a dialogue has `speaker`; from u27 `unit.characterVoices: true`.
- [ ] Every word `level-vocab.yaml` plans for this unit (`plan: <unit>`) is in `vocab`.
- [ ] All doubts are in `unit.openQuestions`.

## 10. After you hand it back (done by the integrator, not by you)
```bash
node tools/unit-pack/index.mjs import <unitId>.pack.yaml --dry   # lists the files it would write; nothing is written (it still fails if units/<dir> exists without --force)
node tools/unit-pack/index.mjs import <unitId>.pack.yaml   # writes content/lexicon/items.<id>.yaml, content/units/<dir>/*.yaml, registers the unit in course.yaml
node tools/validate-content/index.mjs content                # fix what it reports (usually in the pack), re-import with --force
```
Audio comes last and only from ElevenLabs (ADR 0015 §5b: no Azure clip, ever): `pnpm build-content`, `pnpm tts:manifest`, then the flow in `tools/tts-eleven/README.md` up to Ben's listening page. The unit's lines are silent, and `node --test tools/tts-eleven` fails, until Ben picks a take for each.
