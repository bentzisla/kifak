import type { ArText, Exercise } from '@app/content-schema';
import { allForms } from './answers';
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
