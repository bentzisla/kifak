# 05 · Content Schema & Pipeline

> Checked against the code on 2026-10-15: `packages/content-schema/src/schema.ts` and `bundle.ts`, `tools/validate-content/index.mjs` (+ `tokens.mjs`, `README.md`), `packages/core/src/answer-match/*`, `packages/core/src/engine/answers.ts`, `tools/build-packs`, `tools/unit-pack`. Where this document and the code differ, the code wins and this document is the bug.

Content is **data, not code**. It lives in `content/` as YAML, is validated by `tools/validate-content`, compiled by `tools/build-packs` (`pnpm build-content`) into `generated/content/course.json` (what the app bundles) and into hashed, immutable **per-unit packs** (`generated/packs`: `manifest.json`, `core`, `lexicon`, `units/<unitId>`, `audio/<unitId>`) that the Worker serves under `/content/*` for download (ADR 0007 §4, supersedes the "CDN packs are later" of ADR 0002). `APP_BUNDLE=section1` bundles only Sections 0-1 for backend builds. A change that an older app cannot show (a new exercise kind, a new required field) raises `CONTENT_SCHEMA_VERSION` (`tools/build-packs/src/packs.ts`, 9 since the first story with more than two speakers, ADR 0032 §3; 8 was the dialogue line `open`, I44; 7 was `Unit.readingDrill` and `newLetters`, ADR 0025; 6 was the dialogue `say` line, ADR 0021; 5 was `Unit.characterVoices`, ADR 0015 §1a; 4 was `remedyFor`, ADR 0018; 3 was `say_he_to_ar`, ADR 0017; 2 the `story` kind) and the app's `SUPPORTED_SCHEMA_VERSION`; content edits do not. `course.yaml` → `enabledExerciseKinds` lists the exercise kinds the current release supports (all 19 today); the validator rejects others.

## 1. Directory layout

```
content/
  course.yaml                 # Course (§2): metadata, enabledExerciseKinds, sections[].units[] in course order
  lexicon/                    # single source of truth for every learnable item
    items*.yaml               # loader globs items*.yaml: items.yaml, items.frames.yaml, items.u02.yaml … items.u24.yaml
                              #   shape: { items: LexiconItem[] }  (a bare list is an error, in the validator and in build-content)
  characters.yaml             # { characters: Character[] } (wrapper required): recurring cast (samira, abu_samir, umm_samir, karim, judy, sawwaq, user); the file is required
  lint/
    msa-blocklist.yaml        # MSA → colloquial replacements + regex rules (missing file = warning, MSA lint skipped)
  units/
    u01-greetings/            # `<unitId>-<slug>`, named by `dir` in course.yaml
      unit.yaml               # Unit (§2): metadata, frames, grammar tip, culture cards, checkpoint
      l1.yaml … l5.yaml       # Lesson: ordered exercise lists; u09–u24 also l6.yaml (type: story, ADR 0013/0014)
      deep.yaml               # optional { chapters: DeepChapter[] }: the unit's deep-lesson chapters (ADR 0026), compiled into the unit as `deepChapters`
```

The written units exist on disk and play (u00, Section 0 "צלילים", is off the guided path and opened from Practice). `course.yaml` also lists the units of docs/07-syllabus.md not written yet, up to u79, as titles **without** `dir`: placeholders for units not written yet; `build-content` skips them, and the validator accepts a listed unit without `dir`.

There is no `story.yaml` (a story is the `story` exercise of an `l6.yaml`; a stray `story.yaml` is ignored) and no `audio/manifest.yaml`: clips are pre-generated mp3s in `apps/mobile/assets/audio/tts/<key>.mp3` by `tools/tts-azure` (and `tools/tts-eleven`), named by a key derived from the voice and the respelled text (`packages/core/src/tts/ttsKey.ts`), listed in `tools/tts-azure/manifest.json`, and bundled or packed by `pnpm build-content`. The `audio: AudioRef[]` field of a lexicon item and the `{itemId}.{voiceId}.m4a` naming below are the original design and are not what the app plays: the field is required by the schema but `[]` for almost every item (the unit-pack importer writes `[]`).

## 2. Types (canonical — the Zod schema in `packages/content-schema` mirrors this)

All Zod objects are **strict**: an unknown or misspelt field fails `pnpm build-content`. Optional fields are marked `?`; everything else is required. Comments name the constraint and who enforces it (**Zod** = `pnpm build-content`, **validator** = `pnpm validate-content`).

```ts
type ItemId = string;          // "w.minih", "c.alhamdulillah", "f.biddi_X", "g.b_imperfect" (non-empty; the validator treats a string prompt/audio as an item id when it matches /^[a-z]+\.[A-Za-z0-9_]+$/)
type Gender = "m" | "f";

/** Text in Arabic, with optional gender variants and learner aids. */
interface ArText {
  ar: string;                  // non-empty; with shadda; tashkeel allowed (stripped by app per tier). Hebrew letters inside are a validator error
  arVocalized?: string;        // full tashkeel version (T3 display)
  heTranslit: string;          // non-empty (Zod); validator: needs a Hebrew letter and no Arabic vowel marks (shadda, fatha, kasra, damma, sukun). Per 04-curriculum §4
  latTranslit?: string;        // optional, for future EN UI / dev debugging
  translitOverride?: boolean;  // true = the hand-written heTranslit is intentionally not the auto-transliterator's output (see the validator rule on heTranslit)
  byGender?: { m?: ArTextBase; f?: ArTextBase }; // resolved by the learner's gender: the form addressed to the learner or the learner's own form, never a third person or the thing described (those are "A / B" items, CC-X01); ArTextBase = ArText without byGender (strict: only the keys m and f)
  glosses?: { ar: string; he: string }[]; // ADR 0020 §4: what a run of whole words means IN THIS sentence, shown on a tap; only where the lexicon chunk is wrong or missing (كان + بـ-present). Older apps ignore it
  speaker?: string;            // ADR 0015 §1b: who says a text outside a dialogue or story (a speak_respond question, a listen sentence, a tip example): a character id, or "m" / "f" for an unnamed man or woman. The clip is in that voice (core textVoice; a character's own voice in a characterVoices unit). Omitted: the learner-gender rule. Not on lexicon items. Older apps ignore it
  audio?: "none";              // ADR 0031 §4: this text ships without a clip. Only on a tile_build answer or a say_he_to_ar target (the answer of a new combination; validator error anywhere else). The clip walk skips it and the player shows no speaker for it. Older apps ignore it (the answer is silent)
}

interface LexiconItem {
  id: ItemId;                  // unique across all items*.yaml (validator and build-content both reject a duplicate)
  kind: "word" | "chunk" | "frame" | "grammar";
  text: ArText;
  he: string[];                // accepted Hebrew meanings, first = canonical; at least one
  heExamples?: string[];       // grammar items whose ar lists examples ("a · b · c"): the Hebrew meaning of each one, same order and count; {masc|fem} gender markup allowed
  pos?: "noun" | "verb" | "adj" | "adv" | "prep" | "pron" | "particle" | "phrase";
  root?: string;               // "ن ي ح"
  frequencyRank?: number;
  importance?: 1 | 2 | 3 | 4 | 5; // integer; 1 = everyday core … 5 = rare; missing counts as 3 (validator warning); weights review scheduling (adr/0008-retention-and-challenge.md §2)
  acceptedVariants?: string[]; // Arabic spellings/pronunciations accepted as correct (k/q/ʔ variants etc.); MSA-linted like any other Arabic
  msaContrast?: { ar: string; note: string }; // ONLY way MSA appears (🚫 card)
  hearAlso?: { ar: string; heTranslit: string; region: string }[];
  audio: AudioRef[];           // required; [] for almost every item (see §1)
  introducedIn: string;        // "u01.l1" — validator: must look like uNN.lN, and agrees with the lessons' newItems (§3)
  tags?: string[];
  reviewStatus: "draft" | "model_reviewed" | "native_approved"; // only a human native reviewer sets native_approved (and names them in reviewedBy)
  reviewedBy?: string;
}

interface AudioRef { voiceId: string; file: string; speed: "normal" | "slow"; durationMs?: number }
// file naming: "{itemId}.{voiceId}.m4a" (normal), "{itemId}.{voiceId}.slow.m4a" (slow)

interface Unit {               // content/units/<dir>/unit.yaml
  id: string;                  // "u01"; must equal the id course.yaml lists for this dir
  section: number;             // integer
  titleHe: string;
  goalHe: string;              // can-do statement: "אחרי היחידה {תוכל|תוכלי} ..."
  canDoHe?: string[];          // concrete things the learner can say after the unit, shown before it starts (ADR 0004/0005); each with a short Arabic example in {ar:…}
  frames: ItemId[];            // may be empty; each must exist in the lexicon
  newItems: ItemId[];          // may be empty; each must exist; should be some lesson's newItem (validator warning)
  grammarTip?: { titleHe: string; bodyHe: string; examples: ArText[] }; // bodyHe ≤ 40 words (validator error); required for any `grammar_tip` exercise in the unit's lessons
  cultureCards?: { titleHe: string; bodyHe: string }[];
  lessons: string[];           // ["l1", …]; non-empty; every listed file must exist; a lesson file not listed is a validator warning
  checkpoint?: SpeakingChallenge;
  characterVoices?: boolean;   // ADR 0015 §1a: each character (and a story's narrator) speaks with its own voice: clip key `char:<id>|ttsText`; allowed on any unit (§1c, switched on with its picked takes), required from u27 (validator); schema 5
  readingDrill?: boolean;      // ADR 0025 §6: a reading unit (r01–r06): the Arabic prompt's transliteration and gloss stay hidden until answered, and a transliteration answer with a wrong letter is wrong (no "almost"); schema 7
  newLetters?: string[];       // ADR 0025 §4: the letters a reading unit teaches; a reading lesson may only use letters of its unit or an earlier reading unit (validator)
}

interface Lesson {             // content/units/<dir>/<key>.yaml
  id: string;                  // "u01.l1" = `<unit id>.<file key>` (validator error otherwise)
  type: "intro" | "frame" | "listening" | "grammar" | "real_life" | "story";
  titleHe?: string;            // short Hebrew name on Learn, 2–4 words, ≤ 24 characters, no "!" (missing = validator warning in u01–u24, error from u25 on; older apps ignore it)
  newItems: ItemId[];          // ≤ 7
  reviewItems: ItemId[];
  exercises: Exercise[];       // 12–16 (real_life 8–16; story: the exact list in §3, ADR 0014 §2); app may inject SRS reviews at runtime
}

/** Every exercise kind below also carries `explainHe?: string`: Hebrew ("why"; one line or several, a `- ` line is a list item; how to write it: `delegation/unit-pack/FORMAT.md` §6), shown in the feedback sheet after answering (ADR 0005). */
/** ADR 0018 §4, tip_card / grammar_tip only: the card explains these items / mistake types; the app shows it first in the next lesson when a listed item becomes a leech or is in an active confusion pair, or after 3 mistakes of a listed type in the section. */
type RemedyFor = { items?: ItemId[]; mistakes?: ("gender" | "msa" | "order")[] };

type Exercise =              // 19 kinds, all listed in course.yaml enabledExerciseKinds
  | { kind: "intro_card"; item: ItemId }
  | { kind: "grammar_tip"; remedyFor?: RemedyFor }                                                                   // shows unit.grammarTip (the validator errors when the unit has none); not counted in 12–16 or production ratio
  | { kind: "tip_card"; titleHe: string; bodyHe: string; examples?: (ArText & { meaningHe?: string })[]; remedyFor?: RemedyFor } // short, skippable explanation card (ADR 0005); ungraded like grammar_tip: not counted in 12–16 or the production ratio; titleHe/bodyHe must be non-empty (validator); an example's meaningHe ({m|f} allowed) is shown under it, and a card that explains a form shows every form with its meaning (Ben, 2026-11-05; older apps ignore meaningHe); authoring guidance (not validated): ≤ 2 per lesson, bodyHe ≤ 60 words
  | { kind: "listen_select"; prompt: ItemId | ArText; options: string[]; answer: number }       // hear AR → pick HE; options ≥ 2, answer a valid index (validator)
  | { kind: "read_select"; prompt: ArText; options: string[]; answer: number }                  // read AR → pick HE (same option rules)
  | { kind: "translate_select"; promptHe: string; options: ArText[]; answer: number }           // HE → pick AR (same option rules)
  | { kind: "tile_build"; promptHe: string; answer: ArText; alsoAccept?: ArText[]; distractors: string[] }             // build AR from word tiles
  | { kind: "tile_build_he"; prompt: ArText; answerHe: string; distractorsHe: string[] }        // build HE from tiles
  | { kind: "type_ar"; promptHe: string; answers: string[]; answersByGender?: Partial<Record<Gender, string[]>>; answersTranslit?: string[] } // type AR or HE transliteration (ADR 0003); answers non-empty (Zod min 1 and validator, also when answersByGender is set: it is the fallback for a gender without a list), each answersByGender list non-empty (validator); answersTranslit is REQUIRED unless an answer equals a lexicon item's Arabic (validator, §3)
  | { kind: "type_translit"; prompt: ArText; answers: string[] }                                 // type HE transliteration; answers non-empty
  | { kind: "listen_type"; audio: ItemId | ArText; answers: string[]; answersTranslit?: string[]; meaningHe?: string } // dictation, AR or HE transliteration; answers non-empty; same answersTranslit rule as type_ar (an audio text with a heTranslit also satisfies it); meaningHe: the audio's Hebrew meaning, shown after the check (validator error when the audio is a text and it is missing or empty; an item id shows the item's first meaning; older apps ignore it)
  | { kind: "match_pairs"; pairs: { ar: ArText; he: string }[] }                                 // 4–5 pairs (Zod: ≥ 2; validator warns outside 4–5)
  | { kind: "fill_gap"; sentence: ArText; gapIndex: number; options: string[]; answer: number; meaningHe: string }  // meaningHe (validator error when missing or empty; Zod keeps it optional so generated practice exercises still parse): Hebrew meaning of the full sentence, shown so only one option fits
  | { kind: "speak"; target: ArText; promptHe?: string }                                         // repeat / say
  | { kind: "say_he_to_ar"; promptHe: string; target: ArText; alsoAccept?: ArText[] }            // ADR 0017: say the Arabic aloud from the Hebrew meaning; the target stays hidden until the attempt; promptHe has no "אמרו:" prefix
  | { kind: "speak_respond"; questionAudio: ArText; expected: ArText[]; promptHe: string }      // answer a spoken question; expected non-empty
  | { kind: "what_would_you_say"; situationHe: string; options: ArText[]; answer: number }
  | { kind: "dialogue"; lines: DialogueLine[] }                                                  // role-play, user fills some lines; lines non-empty; at most 2 distinct speakers, the learner included (validator error, not in Zod)
  | { kind: "story"; titleHe: string; sceneHe: string; lines: StoryLine[]; listen?: true };      // a short scene the learner follows, with 2–4 checks inside (ADR 0014); only in a `story` lesson. From Section 5 (ADR 0032): up to 40 lines and 4 speakers, and `listen: true` = heard without its text first, then the checks

interface DialogueLine {
  speaker: string;             // a character id from characters.yaml, or "user" (anything else is a validator error); "narrator" is NOT valid here
  text: ArText;                // always required, also on a `select` line (it is the correct answer's text)
  userTask?: "speak" | "select" | "tile_build" | "say"; // "say" (ADR 0021): only hintHe is shown; the learner says the line from memory
  hintHe?: string;             // Hebrew on the learner's pending turn: the line's meaning in direct speech, on every userTask (Ben, 2026-11-28: "תודה רבה, כרים!", not "{הודה|הודי} לכרים"; an instruction warns, except on an `open` turn) (supports {m|f}, {ar:…}, {b:…}); required on every user turn (validator error since 2026-10-26); for "say" and the line's meaning in direct speech ("מאיפה אתה?")
  alsoAccept?: ArText[];       // "say": other correct ways to say the line, scored like `text`, never shown first; "speak": other ways to say what `hintHe` asks, scored like `text` (2026-10-28); "tile_build": other orders of the line's own words
  options?: ArText[];          // when userTask = select (validator: ≥ 2)
  answer?: number;             // index into options, required when userTask = select (validator: in range)
  distractors?: string[];      // when userTask = tile_build (same tile-distractor rule as `tile_build`, §3)
  open?: true;                 // I44 (schema 8): an unscripted turn of a unit checkpoint, on a learner `speak` line with a hintHe that asks an open question; the learner answers in their own words, `text` is only a model answer ("למשל:"), and any answer of at least 3 words, 2 of them course words, passes (core `openTurnPasses`, spoken or typed); it tests no lexicon item
}

interface StoryLine {
  speaker: string;             // a character id, or "narrator"
  text: ArText;                // the whole line; no byGender (nobody addresses the learner)
  phrases: { ar: string; he: string }[]; // 1–3; the `ar` values joined by one space equal text.ar
  check?: StoryCheck;
}

type StoryCheck =
  | { kind: "meaning"; promptHe?: string; optionsHe: string[]; answer: number }  // asked AFTER the line is shown
  | { kind: "reply"; distractors: ArText[] }                                       // asked BEFORE the line: pick what the speaker says next; the line's own text is the right option
  | { kind: "build"; distractors?: string[] };                                     // the line is played with its text hidden; build it from word tiles, then it is shown

interface SpeakingChallenge { promptHe: string; turns: DialogueLine[]; rubricHe: string[] } // the unit's checkpoint; turns are validated like dialogue lines (speaker cap included)

interface DeepChapter {        // ADR 0026: content/units/<dir>/deep.yaml → chapters[]; older apps ignore it (no schema raise)
  id: string;                  // "u03.d1" = `<unit id>.d<n>`
  covers: string;              // a lesson of this unit ("u03.l1"); passing the check completes it; one chapter per lesson
  titleHe: string;             // ≤ 24 characters, no "!"
  minutes: number;             // integer 3–30, what the planner adds up against 20 / 40 / 60
  steps: DeepBeat[];           // an intro_card for every newItem of `covers`; intro cards only for those items
  check: Exercise[];           // ≥ 3 graded exercises (no intro_card, grammar_tip, tip_card or story); pass = 80% first try, no hint
  missionHe?: string;          // a task for real life, shown at the end
  draft?: boolean;             // beats await Ben's review (ADR 0026 §8): the app does not offer it
}
type DeepBeat =
  | { kind: "scene"; titleHe?: string; bodyHe: string; examples?: ArText[]; items?: ItemId[] }
  | { kind: "predict"; promptHe: string; optionsHe: string[]; answer: number; revealHe: string }   // a guess, never graded; 2–4 options
  | { kind: "insight"; move: "why" | "anchor" | "contrast" | "story" | "trap" | "culture"; titleHe: string; bodyHe: string;
      simplerHe?: string;      // shown on "לא הבנתי"
      for?: "struggling" | "challenge"; // only for that learner
      source?: string;         // where a told story or fact comes from (a story without one is a warning)
      examples?: ArText[]; items?: ItemId[] }
  | { kind: "exercise"; exercise: Exercise };

interface Character {          // content/characters.yaml → characters[]
  id: string; nameAr: string; nameHe: string;
  gender: "m" | "f" | "user";  // "user" = the learner's avatar; the gender is the learner's choice
  voiceId: string | null;
  descriptionHe?: string;      // shown on a story's opening card (ADR 0014 §4)
  avatar?: string;
}

interface Course {             // content/course.yaml
  id: string; titleHe: string; title?: string;
  uiLocale: string; targetLocale: string; version: string;
  enabledExerciseKinds: ExerciseKind[];   // every value must be one of the 19 kinds
  sections: {
    id: number; titleHe: string; cefr?: string;
    units: { id: string; titleHe: string; dir?: string }[]; // no `dir` = a unit not written yet
    checkpoint?: { id: string; titleHe: string };
  }[];
}
```
**Showing `byGender`:** the player shows an `ArText` resolved for the learner's addressee gender (`resolveGender`), except where the learner only recognizes the Arabic and does not say it: `match_pairs` Arabic cards, `read_select`'s prompt, `translate_select`'s options (and its correct answer in the feedback sheet) and `listen_select`'s text once shown. There both forms appear as "masc / fem" with both transliterations (`bothGenders` in `packages/core/src/engine/answers.ts`, open item I12): the text's own `ar` / `heTranslit` when each already holds two `" / "` forms (أهلا فيك / فيكِ), else the two resolved forms joined. Audio always plays the learner-gender clip (no clip exists for the joined text). Production (`tile_build`, `type_ar`, `speak`, `say_he_to_ar`, `what_would_you_say`, `fill_gap`, dialogue learner lines) keeps one form.

The Zod schema in `packages/content-schema/src/schema.ts` is the executable form of this section; `bundle.ts` adds `CourseBundle` (course + characters + lexicon by id + units with their `lessonsData`), the `LexiconFile` / `CharactersFile` wrappers and `lessonOrder()`.

### Answer-matching rules (implemented in `packages/core/src/answer-match`, used by `packages/core/src/engine/answers.ts`)
**Arabic input normalization** (`normalizeArabic`) before comparison: strip tashkeel (U+064B–U+065F, U+0670) and tatweel; unify أ إ آ ٱ → ا; ؤ ئ → ء; word-final ى → ي; word-final ة → ه (so ة and ه match at the end of a word); remove all punctuation and collapse whitespace. Typed Arabic is compared a second time with ؤ → و and ئ → ي (`normalizeArabicCarrier`) and the smaller distance counts, so a spelling that leaves the hamza out (سوال for سؤال) is accepted.

**Hebrew transliteration** (`normalizeTranslit`): strip niqqud and cantillation (U+0591–U+05C7), maqaf → space; unify geresh variants (׳ ' ’ ` ʼ); ח׳ → כ and ק → כ (plain ח stays distinct from כ); final letters ך ם ן ף ץ → כ מ נ פ צ; a geresh directly after a Hebrew letter is kept (ג׳ צ׳ … change the sound), any other punctuation is removed; whitespace collapsed.

**Typing** (`matchTyped`): after normalization, accept if equal to any candidate (`answers` / `answersByGender[learner gender]`, plus the `acceptedVariants` of every lexicon item whose Arabic equals an answer). Otherwise, if it is a typo of a candidate it is "almost correct, check spelling" (audit ENG-01, 2026-10-25): within **floor(n / 6) edits, at least 1,** in total (n = length of the normalized candidate; the same for transliteration; two swapped neighbouring letters count as one edit), with the candidate's words (the same number of words, or the same letters with only the spacing different), and word by word within **floor(len / 5) edits** per word from 5 letters on, **1 edit** in a word of 3–4 letters only when the typed word is not itself a word the course teaches (the normalized tokens of the lexicon and the lessons, `knownWordTokens`, passed in as `AnswerContext.knownWords`: شكار for شكرا is almost, كبير for كتير wrong), none in a word of 1–2 letters, where no negation word (ما مش لا مو) changes and no person or gender affix changes (a difference only in the first two letters made of the prefix letters ب ت ي ن ا, or only at the end made of the suffix letters ي و ا ت ك ه ن م; final ن for م is allowed). Spellings of one sound are a slip in any word: ث ذ ظ for ت د ض, أ or ء for the glottal ق, and in transliteration a final ה for א. A word that is the candidate's second-person form for the other number (singular for plural "you" or the reverse, `addressNumberSwap`: انت / انتي vs انتو, وانت vs وانتو, فيك vs فيكم, رحت vs رحتو, بتروح vs بتروحو; never another gender of the same number, another person, or a noun in ت like بنت / بنتو) is also almost, outside the typo allowance, and the sheet says which number was written (Ben, 2026-11-02). A `type_ar` answer at least as near to the other gender's `answersByGender` as to every accepted answer is wrong. An almost answer: the exercise completes as correct for accuracy, the item is graded "hard" and the answer is shown word by word (`wordDiff`: each differing word marked whole, with "X instead of Y", missing and extra words in words) as well as a diff that ignores marks the normalizer ignores; a wrong typed answer is shown the same way against the nearest accepted answer. A wrong typing exercise that comes back in the lesson starts with the learner's previous answer without its marked words (changed or extra), so only those are typed again. Anything else is wrong.

`type_ar` / `listen_type` accept either input mode (ADR 0003): Arabic input is matched against `answers`/`answersByGender`/`acceptedVariants`; transliteration input against `answersTranslit`, or, when that is absent, the `heTranslit` of lexicon items whose `ar` equals an answer (base or gender form), or, for `listen_type`, the `heTranslit` of the audio text (for the learner's gender). With none of these the mode toggle is not offered and the validator reports an error (§3). `type_translit` is transliteration-only: it accepts `answers` plus the prompt's own `heTranslit` (for the learner's gender).

**Tiles** (`tile_build`, `tile_build_he`, dialogue `tile_build` lines, story `build` checks): the placed tiles joined by spaces are normalized and compared with the answer (and with each `alsoAccept`); Hebrew tiles compare after stripping niqqud, punctuation and spacing. **Selects** compare the chosen index with `answer`; the player shows the options in a seeded order per showing (the engine re-presents the exercise with `answer` remapped, `presentChoices`, QA-01), so the authored order carries no meaning. Alternatives (`speak_respond.expected`, several `type_ar` answers, `tile_build.alsoAccept`) credit only the items of the one the learner gave (`CheckResult.matched`); when that is unknown ("I said it right", a miss), only the items they all share (ENG-02); an alternative that credits no item at all is a variant spelling of the first answer and stands for it, and a review picks an exercise for an item only when every alternative credits it (`testedItemsOfEveryAnswer`). `speak_respond` "I said it right" grades its items `hard`, like `say_he_to_ar` (decision D4). `match_pairs` is correct only with no wrong pairing, but is never re-queued.

**Speech** (`speak`, `say_he_to_ar`, `speak_respond`, dialogue `speak` and `say` lines): the transcript and each expected text are normalized, folded into phonetic classes (ق ء → ك, ث س → ت, ذ ز ظ ض → د, ح → ه) and aligned word by word; a word matches within 1 edit per 4 characters. The texts are also scored under a glottal fold (ق ء أ إ ؤ ئ → ا, آ → اا, so آل for قال matches) and under an accent fold for a Hebrew speaker (on top of the glottal fold: ع → ا, ط → ت, ص → س, غ → ر, خ → ح, and a word-final ـه as ـو, so اندي for عندي, تيب for طيب and حقو for حقّه match), and the best score counts (audit ENG-08; Ben 2026-11-22). Word boundaries do not matter: a heard word may match 2–3 expected words written together, and 2–3 heard words written together one expected word (مابعرف, شواسمك, انشالله, الحمدلله), within one edit (a doubled letter counts once), so a joined word never covers a missing one (بوجعني is not ما بوجعني). When a text has `byGender` forms, the other gender's form is scored too: a transcript that fits it better (a higher score, or the same score and fewer edits) is wrong (audit ENG-03). Score ≥ 0.8 is correct; anything lower is wrong (speech has no "almost"), and "I said it right" (self-assessment) always remains. `say_he_to_ar` is scored against `target` and every `alsoAccept` (gender-resolved) plus the `acceptedVariants` of lexicon items whose Arabic equals one of them, takes no recognizer phrase hints (ADR 0017 §2), and with speaking off is played as a `type_ar` with those answers and the `heTranslit` of each as `answersTranslit`. A dialogue `say` line (ADR 0021) is checked the same way against its `text` and `alsoAccept`: spoken, or typed when speaking is off (Arabic or transliteration, as `type_ar`). Its items grade as `say_he_to_ar`'s (recall evidence; "I said it right" after the reveal `hard`; a miss, "לא יודע/ת" or a wrong typed answer `again`), its skill is `speaking` (`production` when typed), and a wrong `say` line does not re-queue the dialogue (ADR 0021 §3 as amended 2026-10-23; no dialogue line re-queues it: the other wrong lines are fixed in place); its items are graded `again` and come back through FSRS.

Restrictive **بس** ("only"; transliteration **בס**, and the learner spelling **באס**) may also stand in the other licensed slot of its clause. Other words stay in order. The two slots are immediately after a complement-taking head (بدّي / بدّك / بدّو / بدّها, في, عندي / عندك / …, including a leading و) and the end of that clause: بدّي قهوة بس and بدّي بس قهوة. A one-word phrase accepts both قهوة بس and بس قهوة. Clause-initial بس ("but") is not rewritten. A clause that contains ما, مش, لأ, or لا is not rewritten, so ما في حليب بس does not license ما في بس حليب. Clauses split on sentence punctuation first, so ما في حليب. بدّي قهوة بس still licenses بدّي بس قهوة in the second clause. Tiles, typing, and speech all use this.

**Optional subject pronoun** (`answer-match/subject-drop.ts`): a translation answer (`type_ar`, also `say_he_to_ar` typed or spoken) that opens with a subject pronoun is also right without it when the next word (after ما / مش / لسّا, or a bare verb after رح / لازم) is a verb marked for that person: صرت تعبان بعد الشغل for أنا صرت تعبان بعد الشغل, ما بشتغل for أنا ما بشتغل, بتشتغل for هي بتشتغل. A typed answer must then match exactly (no typo tolerance). Nominal sentences (أنا تعبان, أنا مش كسلان) and هو before a bare past keep the pronoun; dictation (`listen_type`) never drops a word.

**Optional vocative** (`answer-match/optional-words.ts`, `optionalVocativeVariants`; Ben's reports 2026-10-30 and 2026-11-09): a spoken answer (`speak`, `speak_respond`, `say_he_to_ar`, dialogue `speak` and `say` lines) and a typed translation (`type_ar`, a typed `say_he_to_ar` or `say` line) is also right without a vocative: يا with the one to three words after it up to the clause's punctuation or the end, when يا is not the first word of its clause (كيف أمورَك؟ for كيف أمورَك يا أبو سمير؟, ولو! for ولو يا سميرة!). يا opening a clause (يا ريت, يا سلام) stays. Dictation (`listen_type`) and tiles never drop it.

**Numbers in digits** (`withDigitNumbers` in `engine/answers.ts`; Ben's report 2026-11-09): the phone's recognizer may write a number as digits (ستّمية as "600"), so a spoken or typed-translation candidate that says a lexicon number whose Hebrew gives its value ("שש מאות (600)") is also matched with that number in Western and Arabic-Indic digits. The app's live speech check scores against the same candidates as the engine (`spokenCandidates`, `sayCandidates`), so the screen never says "לא בדיוק" for an answer the grade accepts.

**Spoken variants** (`answer-match/dialect-variants.ts`, Ben 2026-11-03 after the teacher's second pass): every typed and spoken candidate also matches, as correct, with the future رح written راح (never the verb راح "went"); with the ش negation for ما + word (ما بحكيش, مابحكيش, a present verb without ما بحكيش, ما في as فش / مفش / ما فيش, ما كان as مكنش), except after قبل, بعد, كل, شو and the other words where ما is not negation; with اللي فات / اللي فاتت after a time word as الماضي / هداك, الماضية / هديك; كيفك as كيف حالك; a word ending in ـكو / ـكم or ـهن / ـهم with the other ending; and إيمتى as the teacher's وينتا (Ben, 2026-11-28; also behind و and ل, never the other way). The ش of the negation is never a typo (بحب for بحبش is wrong), and speech uses only the ش forms that keep ما or say "not" by themselves (فش, مكنش). An `A / B` text is not rewritten.

**Alternatives** (`answer-match/alternatives.ts`): a translation answer written as `A / B` without `byGender` accepts A or B alone, typed or spoken. A lexicon word or chunk written that way (ما بوجعني / ما بتوجعني, صرت / صار) is asked by a generated review in its first form, the one its clip says, with that form's Hebrew (`askedForm` in `practice/generate.ts`: the first part of an `A / B` `he[0]`, else `he[0]`). The other form has another meaning and is accepted only through the item's `acceptedVariants` (شو هاي؟ for "מה זה?"). Each form alone also finds its item, for crediting and for `acceptedVariants`, unless that form is another item's Arabic (إلو is ألو؟ once normalized, so c.ilo is asked whole). Two forms that follow a third person, the thing described or the listener (كان عنده / كان عندها "היה לו / היה לה", طويل / طويلة "גבוה / גבוהה", بوعدك / بوعدكِ "... (לגבר) / ... (לאישה)", and every formula the learner says to someone else: كيفك؟, سلامتك, يعطيك العافية, الله يخلّيك …, D12) are written this way, never with `byGender`, which follows the learner (CC-X01): every learner is then asked the first form with its own Hebrew and hears its clip. A `byGender` item whose masculine and feminine meanings differ writes them as one `{m|f}` entry ("{נשוי|נשואה}"), so the Hebrew a review asks is the learner's form too.

## 3. Pipeline

```
author/LLM writes YAML ─▶ validate-content (hand-written structure + lint + pedagogy rules)
        ─▶ PR ─▶ model review ─▶ native review ─▶ merge
        ─▶ CI: pnpm build-content ─▶ generated/content/course.json (strict Zod parse of §2, bundled into the app build)
                                  ─▶ generated/packs (manifest.json, core/lexicon/units/audio files named by content hash; served by the Worker under /content/*)
```
`pnpm check` runs `validate-content`, then `build-content`, then typecheck and tests. The validator does **not** run the Zod schema: the strict field-by-field parse (unknown fields, wrong types) happens in `build-content`. The validator exits 0 with no errors (warnings allowed), 1 on errors, 2 when the content directory is missing; `--json` prints `{ ok, errorCount, warningCount, errors, warnings }`.

### Validator rules (all errors must be fixed for CI; warnings are listed at the end)
**Files and references**
- Every `ItemId` reference resolves: unit `frames` / `newItems`, lesson `newItems` / `reviewItems`, `intro_card.item`, and a string `prompt` / `audio` that looks like an item id. Lexicon ids are unique; `characters.yaml` exists; `lexicon/items*.yaml` exist.
- Every lexicon item has an object `text`, a non-empty `he`, an array `audio`, a valid `kind`, a valid `reviewStatus`, an `introducedIn` of the form `uNN.lN`, and an `importance` (when present) that is an integer 1–5. A lexicon item with `byGender` whose `he` names a third person (הוא, היא, לו, לה, שלו, שלה …) or whose two forms differ as a third person (عنده / عندها, راح / راحت, بيقدر / بتقدر) is an error: `byGender` follows the learner, so such an item is written as "A / B" (CC-X01).
- Every item tested in a lesson (through `intro_card.item` and an item-id `prompt` / `audio`) is `introducedIn` that lesson or an earlier one, and a `newItem` is not used before its own `intro_card`. An `intro_card` of an item `introducedIn` a later lesson is an error too (TCP-04, 2026-10-26: the card would teach what FSRS and warm-ups still treat as unseen).
- `introducedIn` and the lessons' `newItems` agree: the lesson an item names lists it in `newItems`, and a lesson's `newItem` names that lesson (items in a unit's `frames` need no lesson).
- Level vocabulary (ADR 0022, `reference/level-vocab.yaml`): every word has exactly one of `items` (existing lexicon ids), `plan` (a unit that does not exist yet) or `catchUp` (an existing unit whose catch-up lesson will teach it, ADR 0023); a `plan` after the level's last unit needs `late: true` (and `late` within the level is an error); once a unit of a level's section exists, the level has words; the file is required once a unit from u09 on exists. `verifiable` (optional) lists levels of the file whose list is complete, for the app's proven level ([ADR 0027](adr/0027-cefr-levels-two-markers.md)). Warnings: per level, how many words reach a learner after its last unit, and how many wait for a catch-up lesson.
- `course.yaml` `sections[].units` and the directories under `units/` agree: every listed `dir` exists and is `<id>` or `<id>-<name>`, every directory is listed, ids and dirs are unique, and `unit.yaml` `id` equals the listed id. A listed unit without `dir` is a placeholder. `enabledExerciseKinds`, when present, restricts the kinds an exercise may have; an unknown kind is always an error.
- Unit: a non-empty `lessons` list whose files all exist, lesson `id` = `<unit id>.<file key>`, a valid lesson `type`, `grammarTip.bodyHe` ≤ 40 words, a `grammar_tip` exercise only in a unit that has a `grammarTip`, `characterVoices` a boolean, set to true from u27 (ADR 0015 §1a; an earlier unit may set it, §1c).

- Deep lesson (ADR 0026, `deep.yaml`): chapter ids `<unit id>.d<n>` and unique; `covers` is a lesson of the unit, one chapter per lesson; `titleHe` ≤ 24 characters without "!"; `minutes` 3–30; every step exercise and check exercise is validated like a lesson's; an `intro_card` for every new item of the covered lesson and for no other item; a check of ≥ 3 graded exercises; `insight.move` from the list; `items` are lexicon ids. Errors (a `story` insight with no `source` is a warning). Its Arabic needs clips like any other (the audio gate).

**Lesson shape**
- **Section 0** (`u00`, docs/07 U00, 2026-10-28): its lessons are listening and discrimination only, so the production ratio, the `say_he_to_ar` coverage and the known-token warning do not apply there, and its unit may set `characterVoices` (a third voice for its minimal pairs). Its words are not lexicon items.
- **Reading units** (ADR 0025 §8, Section 0 with `readingDrill: true`): the production ratio applies from lesson 2; the `say_he_to_ar` coverage and the known-token warning do not (reading words are not lexicon items). `readingDrill` is only for Section 0, a reading unit lists `newLetters` (letters of `packages/core/src/text/letters.ts`), and every string of a non-teaching exercise (not `tip_card` or `grammar_tip`) uses only letters of its unit or an earlier reading unit, in directory order. Errors.
- `newItems.length ≤ 7`; `exercises.length` (excluding `grammar_tip` and `tip_card`; `intro_card` counts) in 12..16 and for `real_life` 8..16; production exercises ≥ 50% from L2 onward (the lesson file key `l2`, `l3`, …), where the denominator excludes `intro_card`, `grammar_tip` and `tip_card`, and the production kinds are `tile_build`, `tile_build_he`, `type_ar`, `type_translit`, `listen_type`, `speak`, `say_he_to_ar`, `speak_respond` and every `dialogue` (whatever its learner tasks).
- Every item in `newItems` has its own `intro_card` in that lesson.
- Warning (audit PED-02): more than 3 `intro_card`s in a row. New items come in batches of at most 3, each batch followed by recognition practice of its items before the next batch (recall waits its 3 screens).
- A `story` lesson has empty `newItems` and no `intro_card`, no production ratio and no length range; it holds exactly, in this order (ADR 0014 §2), an optional `tip_card`, one `story`, one comprehension question about it (`translate_select`, `read_select` or `listen_select`) and one `speak_respond`; in a unit of Section 5 or later, one to three such questions (ADR 0032). The old form (a `dialogue` first, 6..10 exercises, ADR 0013) is an error since 2026-10-13. A `story` exercise outside a `story` lesson is an error.
- `story` exercise (ADR 0014 §1): non-empty `titleHe` and `sceneHe`; 8..12 lines; exactly two speakers other than `narrator`, both in `characters.yaml`, and at most 3 `narrator` lines; 2..4 checks, at least 2 of them not `build`; `meaning` has 3..4 non-empty `optionsHe` and an `answer` index inside them; `reply` has 2..3 `distractors` and sits on neither a `narrator` line nor the first line; `build` sits on a line of 3..8 words; every line has 1..3 `phrases` (non-empty `ar` and `he`) whose `ar` values joined by one space equal `text.ar`, and `text` has no `byGender`. In a unit of Section 5 or later (ADR 0032): 8..40 lines; 0..4 speakers; the narrator limit holds only when two or more characters speak; at least 2 checks and one for every 10 lines, at most 8; `listen: true` is allowed (an error earlier). Every Arabic in the lines, in `reply` distractors and in `build` distractors passes the MSA and `heTranslit` rules below; the known-token rule is a warning.
- Exercise fields: `listen_select` / `read_select` / `translate_select` / `what_would_you_say` / `fill_gap` have at least 2 options and an in-range integer `answer`; `fill_gap` has a non-empty `meaningHe`; a `speak` `promptHe`, when present, is `<instruction>: <the Hebrew meaning of the shown sentence>` (it contains ": ", e.g. "אמרו בקול: יש לי חום"; reported speech such as "אמרו שיש לכם חום" reads as if another answer were wanted); `type_ar` has non-empty `answers` (also with `answersByGender`, whose keys are `m` / `f` only, each list non-empty); `type_translit` / `listen_type` have non-empty `answers`; a `listen_type` whose `audio` is a text has a non-empty `meaningHe` (2026-10-28); `tip_card` has `titleHe` and `bodyHe`, and an example `meaningHe`, when present, is non-empty; `remedyFor` (ADR 0018) is allowed on `tip_card` and `grammar_tip` only, is an object with only `items` and/or `mistakes`, at least one non-empty, every `items` entry an existing lexicon id, `mistakes` entries only `gender` / `msa` / `order`, no duplicates in either list; `dialogue` has lines; a dialogue or checkpoint line has a known `speaker`, an object `text`, a `userTask` in speak / select / tile_build / say, and for `select` at least 2 options with an in-range `answer` whose option equals `text` after answer normalisation, for both learner genders (the transcript and the clip show `text`; 2026-10-26); every learner line (`speaker: user`) has a non-empty `hintHe` (2026-10-26); `alsoAccept` only on a `say` line, a `speak` line (other ways to say what its `hintHe` asks, such as شكرا for يسلمو, accepted by the recognizer; 2026-10-28) or a `tile_build` line (there every entry reorders the line's own words). `fill_gap` (TCP-07, 2026-10-26): `gapIndex` is a word of `sentence.ar` and of each `byGender` form (split on whitespace, as the player does), and the word there equals `options[answer]` after normalisation, or is a written `___`.
- `say_he_to_ar` (ADR 0017 §5): `promptHe` is non-empty and does not start with "אמרו" or "שאלו" (the player supplies the instruction); `target` and every `alsoAccept` pass the MSA and `heTranslit` rules; every lexicon item the target and each `alsoAccept` is made of (matched with the known-token rule's clitic splitting) is `introducedIn` an earlier lesson, or has an `intro_card` at least 3 exercises earlier in the same lesson (**error**: nothing is recalled before it is taught); not allowed in a `story` lesson or a checkpoint. **Coverage (error since 2026-10-18, ADR 0019 §1):** a non-story lesson from `l2` on has at least 1 `say_he_to_ar`, from `l3` on at least 2 (`SAY_HE_TO_AR_COVERAGE` in the validator). Warning: `target` has `byGender` but `promptHe` has no `{m|f}` markup. Warning (CC-X02): a unit after the first none of whose `say_he_to_ar` targets appears verbatim (either gender, punctuation ignored) in an earlier unit's lessons or checkpoint; ADR 0019 §1 asks about a third to recall earlier units.
- New combinations (ADR 0028 §3; warning, in units from u34 on): at least a third of a lesson's `say_he_to_ar` targets are sentences no earlier line shows whole (not a lexicon item's own text, and not any Arabic of an earlier unit, lesson or exercise). `node tools/validate-content/index.mjs content --new-combinations` prints the count for every unit, with `tile_build` and `type_ar` answers counted beside it.
- Listening sentences (ADR 0028 §2, Ben 2026-11-29; warning, in Section 5 units from u35 on): a `listen_select` prompt or `listen_type` audio is a sentence of at least 4 words (the first address form counted, punctuation ignored), never a lexicon item id, also in the lesson that introduces the word.
- A dialogue `say` line (ADR 0021 §4): a learner line; `hintHe` is non-empty and does not start with "אמרו", "שאלו", "ענו" or "תגידו" (it is the meaning in direct speech, which the learner says); `text` and every `alsoAccept` pass the MSA and `heTranslit` rules and are made only of items introduced in an earlier lesson or by an `intro_card` at least 3 exercises before the dialogue (**error**, as for `say_he_to_ar`); not authored in a checkpoint or a `story` lesson (a checkpoint's `speak` turns with a `hintHe` are played as `say` lines by the engine, ADR 0021 §4 as amended 2026-10-25). Warning: `text` has `byGender` but `hintHe` has no `{m|f}` markup. **Coverage (warning):** from `l3` on, a lesson whose dialogue has a learner `speak` line made only of earlier items has at least one `say` line.
- **Pick before recall** (Ben, 2026-11-27, **error**): in the lesson that introduces a word or chunk (its `newItems`; grammar items and frames are not checked), an exercise that asks for it from memory (`type_ar`, `type_translit`, `listen_type`, `say_he_to_ar`, which is typed when speaking is off, or a dialogue `say` line) comes only after an exercise where the learner picks it: `listen_select`, `read_select`, `translate_select`, `what_would_you_say`, `fill_gap`, `match_pairs`, `tile_build_he`, `tile_build` (picks tiles), or a dialogue `select` / `tile_build` line, after its `intro_card`. The item counts by id (`prompt` / `audio`) or by a form of it in the exercise's Arabic (the clitic matching of the unused-newItem warning). A `deep.yaml` chapter is checked the same way over its steps, then its check. An item of an earlier lesson may be typed at once.
- `open` (I44): `true` or absent, only on a unit checkpoint's learner line with userTask `speak`, no `alsoAccept`, and a model `text` of at least 3 words (errors). A section checkpoint (the checkpoint of a section's last unit, the sections with a `checkpoint` in `course.yaml`) without exactly one open turn, or any checkpoint with more than one, is a warning (ADR 0027 recommendation 6).
- A `dialogue` or checkpoint has at most **2** distinct speakers, the learner included (not in Zod).
- `audio: none` on an Arabic text (ADR 0031 §4) is allowed only on a `tile_build` `answer` or a `say_he_to_ar` `target`; on any other text of an exercise, a unit's grammar tip or checkpoint, or a lexicon item it is an error, and so is any other `audio` value on a text.
- A `tile_build` / `tile_build_he` distractor (also a dialogue `tile_build` line or story `build` check) that equals a word of the answer after the tile matcher's normalisation is an error. A `type_ar` / `listen_type` exercise must be answerable in transliteration mode for both learner genders: `answersTranslit` (any non-empty entry), or an answer equal to a lexicon item's Arabic (base or gender form with a `heTranslit`), or for `listen_type` an audio text with `heTranslit`. This ports `translitAnswerable` in `packages/core/src/engine/answers.ts`.

**Arabic and Hebrew text**
- `glosses` (ADR 0020 §4): a non-empty list of `{ar, he}` (no other keys), both non-empty; each `ar` is a run of whole words of `ar` or of a `byGender` form (marks and punctuation ignored).
- `heTranslit` present for every ArText (an object with `ar`, except a story phrase `{ar, he}`), with at least one Hebrew letter and none of the Arabic vowel marks; `ar` / `arVocalized` contain no Hebrew letters. It matches the auto-transliterator output, or one of the spoken spellings `tools/validate-content/translit-check.mjs` accepts word by word (feminine -i after a final kasra, ة read t, ـه read -o, ذ read z, a final alif read -an, both address forms on one spelling, …), or is marked `translitOverride: true` (a mismatch is a warning, not yet an error). `hearAlso`, `acceptedVariants` and `alsoAccept` hold other pronunciations on purpose and are not compared.
- No MSA blocklist hit in any `ar` / `arVocalized` string, in lexicon `acceptedVariants`, nor in plain Arabic answers, distractors, gap options and `listen_select` / `read_select` options of exercises and checkpoint tile distractors (except inside `msaContrast`; no MSA trap distractors, Ben 2026-10-25). Blocklist entries and the text are folded the same way (marks and tatweel stripped, أ إ آ ٱ → ا, ى → ي; an entry with `foldYa: false` keeps ى, so `رأى` does not match `رأي`); an invalid regex in the blocklist is an error.
- No look-alike or invisible characters in any string of a content file (2026-10-26): Persian yeh U+06CC and keheh U+06A9, the Urdu/Kurdish heh forms U+06C1 / U+06BE / U+06D5, the Persian letters U+067E / U+0686 / U+0698 / U+06AF, Persian digits, Arabic presentation forms (U+FB50–FDFF, U+FE70–FEFC), bidi controls (LRM, RLM, ALM, embeddings, isolates) and zero-width characters (ZWSP, ZWNJ, ZWJ, word joiner, BOM). They break answer matching and the clip key.
- Hebrew copy (lexicon, units, lessons, `course.yaml` titles, `characters.yaml`; not `ar`, `arVocalized`, `heTranslit`): « » and half-written or unknown `{…:…}` markup are errors (only `{ar:…}` for Arabic and `{b:…}` for emphasis exist; `{m|f}` is the gender choice); Hebrew letters inside `{ar:…}` are an error; Arabic letters outside `{ar:…}` are a warning (audit QA-07; `hearAlso.region` is not shown and is exempt); an `msaContrast.note` with authoring words (בלוק-ליסט, צ'אנק, נדרש, MSA) or Latin letters, and an `msaContrast.ar` spelled exactly like the spoken text, are warnings (audit CB-03: the intro card shows both to the learner); slash-gender forms such as `תוכל/י` are errors (write `{תוכל|תוכלי}`; `ו/או` is allowed).
- `heExamples` (optional, grammar items and any item whose `ar` lists examples joined by `" · "`): exactly one non-empty Hebrew string per example, in the same order as `text.ar` and as `heTranslit`. When the text has `byGender` variants, every variant must have the same number of examples, so one list serves both. Error: the count differs from any variant's example count, an entry is empty, or the item has no `" · "` list. The intro card shows each example with its transliteration and, under it, its `heExamples` entry; without the field (or with a count mismatch) the card shows the single explanation in `he` only.
- Every `ar` in lessons is either a lexicon item or composed only of lexicon tokens known at that point (items introduced in this or an earlier lesson), plus character names from `characters.yaml` (`nameAr`, incl. أبو/أم compounds) (token check with clitic splitting: و، ب، ل، ال، ـي، ـك، ـو، ـها، ـنا، ـكم، ـهم). **Warning only.**

### Warnings (exit 0)
The token-composition check above; a learner dialogue or checkpoint turn whose `hintHe` opens with an instruction (a plural imperative such as "אמרו", "שאלו", "הודו", or a `{m|f}` imperative pair such as "{שאל|שאלי}") instead of the line's meaning in direct speech, except an `open` turn (Ben, 2026-11-28); the transliterator comparison (`tools/translit`, `heTranslit` mismatch, skipped with `translitOverride: true`); a `read_select` / `listen_select` whose Arabic prompt has two or more sentences (`.` `؟` `?` `!` followed by more text) while every Hebrew option is three words or fewer (such fragments each translate only half of the prompt; write options that are whole utterances shaped like the prompt); a lesson of any type but `story` with no listening exercise (no `listen_select` or `listen_type`: the learner never answers by ear; add or convert one that plays Arabic of the lesson itself, so no new clip is needed); `match_pairs` with fewer than 4 or more than 5 pairs (the Zod schema only requires 2); a lexicon item without `importance` (a draft is made by `pnpm importance`); `reviewStatus: native_approved` without `reviewedBy`; a lexicon item whose `introducedIn` names a lesson that does not exist and that no lesson introduces (not a `frames` item); a grammar item with an examples list (`" · "`) and no `heExamples`; a `tip_card` outside Section 0 that explains a form (its title or body names a suffix as `{ar:ـX}` or says סיומת) with fewer than 2 examples, with an example without `meaningHe`, or whose title names a suffix that no example word ends with (Ben, 2026-11-05: every form with its Hebrew meaning; use Arabic that already has a clip, so no new take is needed); a lesson file not listed in `unit.lessons`; a lesson without `titleHe` (a present `titleHe` that is empty, longer than 24 characters or has `!` is an error); a unit `newItem` that is no lesson's `newItem`; an MSA blocklist hit inside `{ar:…}` in Hebrew copy, outside `msaContrast`, unless the same string says it is book, literary or formal Arabic (`MSA_CONTRAST_CUE`; TCP-06: Hebrew copy may name an MSA form on purpose to contrast it, as u19's culture card does); a `fill_gap` sentence whose Arabic and `heTranslit` word counts differ (its transliteration row is hidden); a lesson `newItem` (word or chunk) that no graded exercise of its unit uses (only an intro or tip card, a tile distractor or an `explainHe`: audit CX-05; a `listen_select` with `prompt: <id>` plays the item's own clip); one warning per unit (on its `unit.yaml`) listing its words and chunks of tier 1–3 (`importance` missing counts as 3) that appear in none of the next 4 units' lessons or checkpoints, distractors and `explainHe` aside, once those 4 units exist (audit CX-03: reuse them in a later dialogue or story); a missing `lint/msa-blocklist.yaml` or `units/` directory.

Everything else in this section is an error. The code in `tools/validate-content/index.mjs` is the authority (its `README.md` summarises it).

Not implemented: "audio manifest covers every item with `reviewStatus: native_approved`" (planned as a warning before the recording phase). The TTS clip map is built from the clip manifest instead (see §1), and there are no `native_approved` items yet. Audio coverage is a test, not a validator rule: `tools/tts-eleven/azure-legacy.test.mjs` fails when a manifest key is neither an applied ElevenLabs take nor a frozen legacy Azure clip (ADR 0015 §5b).
