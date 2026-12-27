import type { ArText, Exercise, Gender } from '@app/content-schema';
import { heG } from '../text/gendered';
import { allForms, resolveGender } from './answers';
import { withAnswerText } from './answer-text';

type SayHeToAr = Extract<Exercise, { kind: 'say_he_to_ar' }>;
type DialogueLine = Extract<Exercise, { kind: 'dialogue' }>['lines'][number];
type TypeAr = Extract<Exercise, { kind: 'type_ar' }>;

const unique = (xs: readonly string[]): string[] => [...new Set(xs.filter((x) => x.trim() !== ''))];

/**
 * A dialogue `say` line (ADR 0021) as the `say_he_to_ar` it is graded like: `hintHe` is the Hebrew meaning, `text` the target,
 * `alsoAccept` the other answers. The engine checks, types (speaking off) and blames a `say` line through this exercise.
 */
export function sayLineExercise(line: Pick<DialogueLine, 'text' | 'hintHe' | 'alsoAccept'>): SayHeToAr {
  return {
    kind: 'say_he_to_ar',
    promptHe: line.hintHe ?? '',
    target: line.text,
    ...(line.alsoAccept && line.alsoAccept.length > 0 ? { alsoAccept: line.alsoAccept } : {}),
  };
}

/**
 * `say_he_to_ar` played as typing (ADR 0017 §2 step 7, §8): speaking is off (the pref, or "I can't speak now"), so the
 * learner types the same Arabic from the same Hebrew. The answers are the target and every `alsoAccept` (`answers` with
 * the base spelling; `answersByGender` only when a text has gender forms, so the learner's own form is the one that
 * counts in Arabic mode); `answersTranslit` lists the `heTranslit` of every text and every gender form (a flat list, as
 * authored `type_ar` exercises have it), which keeps the exercise answerable in transliteration mode. The engine then
 * sees an ordinary `type_ar`: lexicon `acceptedVariants` and typo tolerance come with it.
 */
export function sayHeToArAsTypeAr(exercise: SayHeToAr): TypeAr {
  const texts: ArText[] = [exercise.target, ...(exercise.alsoAccept ?? [])];
  const forms = texts.flatMap(allForms);
  const gendered = texts.some((t) => t.byGender !== undefined);
  const forGender = (g: 'm' | 'f'): string[] => unique(texts.map((t) => t.byGender?.[g]?.ar ?? t.ar));
  // The target is the answer shown after a miss, with its transliteration and clip (AUD-01).
  return withAnswerText<TypeAr>(
    {
      kind: 'type_ar',
      promptHe: exercise.promptHe,
      answers: unique(texts.map((t) => t.ar)),
      ...(gendered ? { answersByGender: { m: forGender('m'), f: forGender('f') } } : {}),
      answersTranslit: unique(forms.map((f) => f.heTranslit)),
      ...(exercise.explainHe !== undefined ? { explainHe: exercise.explainHe } : {}),
    },
    exercise.target,
  );
}

/** The character pictured asking a `say_he_to_ar` ("איך אומרים בערבית?"), and that character's gender. */
export interface SayAsker {
  character: 'samira' | 'abu_samir';
  gender: Gender;
}

/**
 * Samira asks; a sentence that speaks to her by name comes from Abu Samir instead, so she never asks herself how she is.
 */
export function sayAskerOf(promptHe: string): SayAsker {
  return promptHe.includes('סמירה') ? { character: 'abu_samir', gender: 'm' } : { character: 'samira', gender: 'f' };
}

/**
 * The masculine forms of the imperatives a prompt opens with to tell the learner what to do ("{שאל|שאלי} את כרים: …",
 * "{תן|תני} לי קילו עגבניות"): they speak to the learner or to the one addressed, not as the asker, so they keep the
 * learner's gender. A new imperative in a `say_he_to_ar` prompt belongs here.
 */
const IMPERATIVES = new Set(['שאל', 'ענה', 'אמור', 'בקש', 'תן', 'תגיד', 'ספר', 'כתוב', 'הצג', 'קח']);

const GENDERED = /\{([^{}|]*)\|([^{}|]*)\}/g;

/**
 * True for Hebrew whose `{m|f}` speaks as the one asking ("אני לא {בטוח|בטוחה}"), not only an instruction to the learner
 * (`IMPERATIVES`). Once such a sentence is resolved to its masculine form, a man is pictured saying it (the
 * app's `AskBubble`): Samira's face beside "אני לא בטוח" read as a mistake (a learner's report, 2026-12).
 */
export function hasSpokenGender(he: string): boolean {
  return [...he.matchAll(GENDERED)].some((m) => !IMPERATIVES.has(m[1]!.trim().split(/\s+/)[0] ?? ''));
}

/**
 * A `say_he_to_ar` in the pictured character's gender, not the learner's (Ben's decision 2026-11-22, on his report of
 * u29.l3: Samira's face beside "אני מצטער"): the sentence sits in her speech bubble, so it is said as she would say it.
 * The prompt's first-person `{m|f}` and every gendered Arabic text are resolved for the asker, so the prompt, the
 * grading, the answer shown and its clip agree whatever the learner's own gender. An imperative (`IMPERATIVES`) keeps its
 * `{m|f}` for the learner, and a prompt about the learner ("על עצמך") stays the learner's.
 */
export function voicedByAsker(exercise: SayHeToAr): SayHeToAr {
  if (exercise.promptHe.includes('על עצמך')) return exercise;
  // A prompt with no `{m|f}` left is already in one gender (a generated review asks the lexicon's `he`, which the app has
  // resolved for the learner): the Arabic then stays the learner's too, so a masculine prompt never shows a feminine
  // answer (Ben's reports 2026-11-30 to 2026-12-07: "תוכל לעזור לי?" answered ممكن تساعديني؟, "עלה" with اطلعي).
  if (!new RegExp(GENDERED.source).test(exercise.promptHe)) return exercise;
  const g: Gender = sayAskerOf(exercise.promptHe).gender;
  const promptHe = exercise.promptHe.replace(GENDERED, (whole, m: string) => (IMPERATIVES.has(m.trim().split(/\s+/)[0] ?? '') ? whole : heG(whole, g)));
  return {
    ...exercise,
    promptHe,
    target: inAskersVoice(exercise.target, g),
    ...(exercise.alsoAccept ? { alsoAccept: exercise.alsoAccept.map((t) => inAskersVoice(t, g)) } : {}),
  };
}

/**
 * A text's form for the asker. A gendered text also takes the asker's gender as its `speaker`: its clips are voiced by
 * the learner's gender (core `ttsClipFor`: the feminine form in the female voice), so without it the feminine form a
 * male learner now hears would look for a male-voice clip that does not exist (the 1.10.56 web e2e on u01, u02, u08,
 * u09). An authored `speaker` is kept, and a text with no gender forms is left as it was, so its clip key is unchanged.
 */
function inAskersVoice(text: ArText, g: Gender): ArText {
  if (!text.byGender) return text;
  return { ...resolveGender(text, g), speaker: text.speaker ?? g };
}
