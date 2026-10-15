# 05 · Content Schema & Pipeline

Content is **data, not code**. It lives in `content/` as YAML, is validated by `tools/validate-content`, compiled by `tools/build-packs` (`pnpm build-content`) into `generated/content/course.json` (what the app bundles) and into hashed, immutable **per-unit packs** (`generated/packs`: `manifest.json`, `core`, `lexicon`, `units/<unitId>`, `audio/<unitId>`) that the Worker serves under `/content/*` for download (ADR 0007 §4, supersedes the "CDN packs are later" of ADR 0002). `APP_BUNDLE=section1` bundles only Sections 0-1 for backend builds. A change that an older app cannot show (a new exercise kind, a new required field) raises `CONTENT_SCHEMA_VERSION` (`tools/build-packs/src/packs.ts`, 2 since the `story` kind) and the app's `SUPPORTED_SCHEMA_VERSION`; content edits do not. `course.yaml` → `enabledExerciseKinds` lists the exercise kinds the current release supports; the validator rejects others.

## 1. Directory layout

```
content/
  course.yaml                 # course metadata, sections, unit order
  lexicon/                    # single source of truth for every learnable item
    items*.yaml               # loader globs items*.yaml (items.yaml, items.frames.yaml, items.s2.yaml …)
  characters.yaml             # recurring cast (id, nameAr, nameHe, gender m|f|user, voiceId, descriptionHe, avatar)
  lint/
    msa-blocklist.yaml        # MSA → colloquial replacements + regex rules
  units/
    u01-greetings/
      unit.yaml               # unit metadata, frames, grammar tip, culture cards
      l1.yaml … l5.yaml       # lessons: ordered exercise lists; u09–u24 also l6.yaml (type: story, ADR 0013/0014)
```

There is no `story.yaml` (a story is the `story` exercise of an `l6.yaml`) and no `audio/manifest.yaml`: clips are pre-generated mp3s in `apps/mobile/assets/audio/tts/<key>.mp3` by `tools/tts-azure` (and `tools/tts-eleven`), named by a key derived from the voice and the respelled text (`packages/core/src/tts/ttsKey.ts`), listed in `tools/tts-azure/manifest.json`, and bundled or packed by `pnpm build-content`. The `audio: AudioRef[]` field of a lexicon item and the `{itemId}.{voiceId}.m4a` naming below are the original design and are not what the app plays.

## 2. Types (canonical — the Zod schema in `packages/content-schema` must mirror this)

```ts
type ItemId = string;          // "w.minih", "c.alhamdulillah", "f.biddi_X", "g.b_imperfect"
type Gender = "m" | "f";

/** Text in Arabic, with optional gender variants and learner aids. */
interface ArText {
  ar: string;                  // with shadda; tashkeel allowed (stripped by app per tier)
  arVocalized?: string;        // full tashkeel version (T3 display)
  heTranslit: string;          // Hebrew transliteration per 04-curriculum §4
  latTranslit?: string;        // optional, for future EN UI / dev debugging
  translitOverride?: boolean;  // true = the hand-written heTranslit is intentionally not the auto-transliterator's output (see the validator rule on heTranslit)
  byGender?: Partial<Record<Gender, Omit<ArText, "byGender">>>; // addressee-gender forms
}

interface LexiconItem {
  id: ItemId;
  kind: "word" | "chunk" | "frame" | "grammar";
  text: ArText;
  he: string[];                // accepted Hebrew meanings, first = canonical
  heExamples?: string[];       // grammar items whose ar lists examples ("a · b · c"): the Hebrew meaning of each one, same order and count; {masc|fem} gender markup allowed
  pos?: "noun" | "verb" | "adj" | "adv" | "prep" | "pron" | "particle" | "phrase";
  root?: string;               // "ن ي ح"
  frequencyRank?: number;
  importance?: 1 | 2 | 3 | 4 | 5; // 1 = everyday core … 5 = rare; missing counts as 3; weights review scheduling (adr/0008-retention-and-challenge.md §2)
  acceptedVariants?: string[]; // Arabic spellings/pronunciations accepted as correct (k/q/ʔ variants etc.)
  msaContrast?: { ar: string; note: string }; // ONLY way MSA appears (🚫 card)
  hearAlso?: { ar: string; heTranslit: string; region: string }[];
  audio: AudioRef[];
  introducedIn: string;        // "u01.l1" — validator checks it's introduced before tested
  tags?: string[];
  reviewStatus: "draft" | "model_reviewed" | "native_approved";
  reviewedBy?: string;
}

interface AudioRef { voiceId: string; file: string; speed: "normal" | "slow"; durationMs?: number }
// file naming: "{itemId}.{voiceId}.m4a" (normal), "{itemId}.{voiceId}.slow.m4a" (slow)

interface Unit {
  id: string;                  // "u01"
  section: number;
  titleHe: string;
  goalHe: string;              // can-do statement: "אחרי היחידה {תוכל|תוכלי} ..."
  canDoHe?: string[];          // concrete things the learner can say after the unit, shown before it starts (ADR 0004/0005); each with a short Arabic example in {ar:…}
  frames: ItemId[];
  newItems: ItemId[];
  grammarTip?: { titleHe: string; bodyHe: string; examples: ArText[] }; // body ≤ 40 words
  cultureCards?: { titleHe: string; bodyHe: string }[];
  lessons: string[];           // ["l1", …]
  checkpoint?: SpeakingChallenge;
}

interface Lesson {
  id: string;                  // "u01.l1"
  type: "intro" | "frame" | "listening" | "grammar" | "real_life" | "story";
  newItems: ItemId[];          // ≤ 7
  reviewItems: ItemId[];
  exercises: Exercise[];       // 12–16 (real_life 8–16; story: the exact list in §3, ADR 0014 §2); app may inject SRS reviews at runtime
}

/** Every exercise kind below also carries `explainHe?: string`: one short Hebrew sentence ("why"), shown in the feedback sheet after answering (ADR 0005). */
type Exercise =
  | { kind: "intro_card"; item: ItemId }
  | { kind: "grammar_tip" }                                                                     // shows unit.grammarTip; not counted in 12–16 or production ratio
  | { kind: "tip_card"; titleHe: string; bodyHe: string; examples?: ArText[] }                  // short, skippable explanation card (ADR 0005); ungraded like grammar_tip: not counted in 12–16 or the production ratio; authoring guidance (not validated): ≤ 2 per lesson, bodyHe ≤ 60 words
  | { kind: "listen_select"; prompt: ItemId | ArText; options: string[]; answer: number }       // hear AR → pick HE
  | { kind: "read_select"; prompt: ArText; options: string[]; answer: number }                  // read AR → pick HE
  | { kind: "translate_select"; promptHe: string; options: ArText[]; answer: number }           // HE → pick AR
  | { kind: "tile_build"; promptHe: string; answer: ArText; alsoAccept?: ArText[]; distractors: string[] }             // build AR from word tiles
  | { kind: "tile_build_he"; prompt: ArText; answerHe: string; distractorsHe: string[] }        // build HE from tiles
  | { kind: "type_ar"; promptHe: string; answers: string[]; answersByGender?: Partial<Record<Gender, string[]>>; answersTranslit?: string[] } // type AR or HE transliteration (ADR 0003)
  | { kind: "type_translit"; prompt: ArText; answers: string[] }                                 // type HE transliteration
  | { kind: "listen_type"; audio: ItemId | ArText; answers: string[]; answersTranslit?: string[] } // dictation, AR or HE transliteration
  | { kind: "match_pairs"; pairs: { ar: ArText; he: string }[] }                                 // 4–5 pairs
  | { kind: "fill_gap"; sentence: ArText; gapIndex: number; options: string[]; answer: number; meaningHe: string }  // meaningHe (required, non-empty; validator error): Hebrew meaning of the full sentence, shown so only one option fits
  | { kind: "speak"; target: ArText; promptHe?: string }                                         // repeat / say
  | { kind: "speak_respond"; questionAudio: ArText; expected: ArText[]; promptHe: string }      // answer a spoken question
  | { kind: "what_would_you_say"; situationHe: string; options: ArText[]; answer: number }
  | { kind: "dialogue"; lines: DialogueLine[] }                                                  // role-play, user fills some lines
  | { kind: "story"; titleHe: string; sceneHe: string; lines: StoryLine[] };                     // a short scene the learner follows, with 2–4 checks inside (ADR 0014)

interface DialogueLine {
  speaker: string;             // character id or "user"
  text: ArText;
  userTask?: "speak" | "select" | "tile_build";
  hintHe?: string;             // Hebrew instruction on the learner's pending turn: what to say, in meaning (supports {m|f}, {ar:…}, {b:…}); expected on every user turn, not enforced by the validator
  options?: ArText[];          // when userTask = select
  answer?: number;             // index into options, required when userTask = select
  distractors?: string[];      // when userTask = tile_build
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

interface SpeakingChallenge { promptHe: string; turns: DialogueLine[]; rubricHe: string[] }

interface Character {          // content/characters.yaml
  id: string; nameAr: string; nameHe: string;
  gender: "m" | "f" | "user";  // "user" = the learner's avatar; the gender is the learner's choice
  voiceId: string | null;
  descriptionHe?: string;      // shown on a story's opening card (ADR 0014 §4)
  avatar?: string;
}
```
The Zod schema in `packages/content-schema/src/schema.ts` is strict (a misspelt field fails the build) and is the executable form of this section.

### Answer-matching rules (implemented in `packages/core/answer-match`)
Arabic input normalization before comparison: strip tashkeel & tatweel; unify أ إ آ → ا; ى → ي (final); ة ↔ ه (final) accepted; ؤ ئ → ء-family tolerant; collapse whitespace; ignore punctuation. Then accept if equal to any `answers[]` / `acceptedVariants`, or within **1 edit per 6 chars** → "almost correct, check spelling" (counts correct, shows diff). Hebrew transliteration: strip niqqud, unify ח'/כ, ק/כ; same edit tolerance.

`type_ar` / `listen_type` accept either input mode (ADR 0003): Arabic input is matched against `answers`/`answersByGender`/`acceptedVariants`; transliteration input against `answersTranslit`, or, when that is absent, the `heTranslit` of lexicon items whose `ar` equals an answer.

Restrictive **بس** ("only"; transliteration **בס**, and the learner spelling **באס**) may also stand in the other licensed slot of its clause. Other words stay in order. The two slots are immediately after a complement-taking head (بدّي / بدّك / بدّو / بدّها, في, عندي / عندك / …, including a leading و) and the end of that clause: بدّي قهوة بس and بدّي بس قهوة. A one-word phrase accepts both قهوة بس and بس قهوة. Clause-initial بس ("but") is not rewritten. A clause that contains ما, مش, لأ, or لا is not rewritten, so ما في حليب بس does not license ما في بس حليب. Clauses split on sentence punctuation first, so ما في حليب. بدّي قهوة بس still licenses بدّي بس قهوة in the second clause. Tiles, typing, and speech all use this.

## 3. Pipeline

```
author/LLM writes YAML ─▶ validate-content (schema + lint + pedagogy rules)
        ─▶ PR ─▶ model review ─▶ native review ─▶ merge
        ─▶ CI: pnpm build-content ─▶ generated/content/course.json (Zod-validated, bundled into the app build)
                                  ─▶ generated/packs (manifest.json, core/lexicon/units/audio files named by content hash; served by the Worker under /content/*)
```

### Validator rules (all must pass in CI)
- Schema valid; all `ItemId` references resolve.
- Every item tested in a lesson appears earlier as `intro_card` or in `introducedIn` ≤ current lesson.
- `introducedIn` and the lessons' `newItems` agree: the lesson an item names lists it in `newItems`, and a lesson's `newItem` names that lesson (items in a unit's `frames` need no lesson).
- `course.yaml` `sections[].units` and the directories under `units/` agree: every listed `dir` exists, every directory is listed, ids and dirs are unique, and `unit.yaml` `id` equals the listed id.
- A `tile_build` / `tile_build_he` distractor (also a dialogue `tile_build` line or story `build` check) that equals a word of the answer after the tile matcher's normalisation is an error. A `type_ar` / `listen_type` exercise must be answerable in transliteration mode for both learner genders (`answersTranslit`, or an answer equal to a lexicon item's Arabic, or for `listen_type` an audio text with `heTranslit`).
- `newItems.length ≤ 7`; `exercises.length` (excluding `grammar_tip` and `tip_card`) in 12..16 and for `real_life` 8..16; production exercises ≥ 50% from L2 onward, where the denominator excludes `intro_card`, `grammar_tip` and `tip_card`, and the production kinds are `tile_build`, `tile_build_he`, `type_ar`, `type_translit`, `listen_type`, `speak`, `speak_respond` and every `dialogue` (whatever its learner tasks). A `story` lesson has empty `newItems` and no `intro_card`, no production ratio and no length range; it holds exactly, in this order (ADR 0014 §2), an optional `tip_card`, one `story`, one comprehension question about it (`translate_select`, `read_select` or `listen_select`) and one `speak_respond`. The old form (a `dialogue` first, 6..10 exercises, ADR 0013) is an error since 2026-10-13. A `story` exercise outside a `story` lesson is an error.
- `story` exercise (ADR 0014 §1): its kind is in `course.yaml` `enabledExerciseKinds`; 8..12 lines; exactly two speakers other than `narrator`, both in `characters.yaml`, and at most 3 `narrator` lines; 2..4 checks, at least 2 of them not `build`; `meaning` has 3..4 `optionsHe` and an `answer` index inside them; `reply` has 2..3 `distractors` and sits on neither a `narrator` line nor the first line; `build` sits on a line of 3..8 words; every line has 1..3 `phrases` whose `ar` values joined by one space equal `text.ar`, and `text` has no `byGender`. Every Arabic in the lines, in `reply` distractors and in `build` distractors passes the rules below (MSA blocklist, `heTranslit`, known tokens).
- Every item in `newItems` has its own `intro_card` in that lesson.
- No MSA blocklist hit in any `ar` field (except inside `msaContrast`).
- Every `ar` in lessons is either a lexicon item or composed only of lexicon tokens known at that point, plus character names from `characters.yaml` (`nameAr`, incl. أبو/أم compounds) (token check with clitic splitting: و، ب، ل، ال، ـي، ـك، ـو، ـها، ـنا، ـكم، ـهم).
- `heExamples` (optional, grammar items and any item whose `ar` lists examples joined by `" · "`): exactly one non-empty Hebrew string per example, in the same order as `text.ar` and as `heTranslit`. When the text has `byGender` variants, every variant must have the same number of examples, so one list serves both. Error: the count differs from any variant's example count, an entry is empty, or the item has no `" · "` list. Warning (exit 0): an item whose `ar` has `" · "` and no `heExamples`. The intro card shows each example with its transliteration and, under it, its `heExamples` entry; without the field (or with a count mismatch) the card shows the single explanation in `he` only.
- `heTranslit` present for every ArText; matches the auto-transliterator output or is marked `translitOverride: true` (a mismatch is a warning, not yet an error).
- `fill_gap` has a non-empty `meaningHe` (error); the Zod mirror keeps it optional so generated practice exercises still parse.
- Warning (exit 0): a `read_select` / `listen_select` whose Arabic prompt has two or more sentences (`.` `؟` `?` `!` followed by more text) while every Hebrew option is three words or fewer. Such fragments each translate only half of the prompt; write options that are whole utterances shaped like the prompt.
- `match_pairs` with fewer than 4 or more than 5 pairs is a **warning** (the Zod schema only requires 2).
- Audio manifest covers every item with `reviewStatus: native_approved` (warning, not error, before recording phase). Not implemented; the TTS clip map is built from the Azure manifest instead (see §1).

**Errors and warnings.** Everything above is an error except these, which exit 0: the token-composition check (an `ar` made of unknown tokens), the transliterator comparison (`tools/translit`, `heTranslit` mismatch), a `read_select` / `listen_select` fragment warning (above), `match_pairs` size, a lexicon item without `importance` (a draft is made by `pnpm importance`), `reviewStatus: native_approved` without `reviewedBy`, a lexicon item whose `introducedIn` names a lesson that does not exist and that no lesson introduces (not a `frames` item), a grammar item with an examples list and no `heExamples`, a lesson file not listed in `unit.lessons`, a unit `newItem` that is no lesson's `newItem`, a missing `lint/msa-blocklist.yaml` or `units/` directory. The code in `tools/validate-content/index.mjs` is the authority.
