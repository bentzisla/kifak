import type { ArText } from '@app/content-schema';

/**
 * The authored text a derived typing exercise stands for (AUD-01): a `say_he_to_ar` played as `type_ar`
 * (`sayHeToArAsTypeAr`) or a challenge transform into `type_ar` remembers the `ArText` it was made from, so the feedback
 * sheet's "correct answer" carries a `heTranslit` and plays that text's existing clip instead of a bare Arabic string that
 * no clip is keyed by. Kept beside the exercise object (not on it), so the exercise stays a plain schema `Exercise`; an
 * exercise rebuilt from JSON simply has none, and the answer is then shown as before.
 */
const answerTexts = new WeakMap<object, ArText>();

/** Records `text` as the authored answer of `exercise` and returns the exercise. */
export function withAnswerText<T extends object>(exercise: T, text: ArText): T {
  answerTexts.set(exercise, text);
  return exercise;
}

/** The authored answer recorded for `exercise` by `withAnswerText`, if any. */
export function answerTextOf(exercise: object): ArText | undefined {
  return answerTexts.get(exercise);
}
