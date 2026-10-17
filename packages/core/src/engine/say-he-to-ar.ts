import type { ArText, Exercise } from '@app/content-schema';
import { allForms } from './answers';

type SayHeToAr = Extract<Exercise, { kind: 'say_he_to_ar' }>;
type TypeAr = Extract<Exercise, { kind: 'type_ar' }>;

const unique = (xs: readonly string[]): string[] => [...new Set(xs.filter((x) => x.trim() !== ''))];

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
  return {
    kind: 'type_ar',
    promptHe: exercise.promptHe,
    answers: unique(texts.map((t) => t.ar)),
    ...(gendered ? { answersByGender: { m: forGender('m'), f: forGender('f') } } : {}),
    answersTranslit: unique(forms.map((f) => f.heTranslit)),
    ...(exercise.explainHe !== undefined ? { explainHe: exercise.explainHe } : {}),
  };
}
