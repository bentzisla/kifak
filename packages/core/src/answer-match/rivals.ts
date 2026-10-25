/**
 * The other addressee gender's forms of the texts an answer is checked against (audit ENG-01 / ENG-03). `matchTyped` and
 * `scoreSpeech` take them as `rivals`: an answer nearer to one of these than to the learner's own form is wrong, so
 * تعال said by a woman (تعالي) or انت بتشتغل typed for انتي بتشتغلي is no longer accepted as a near miss.
 */
type GenderedText = { ar: string; byGender?: { m?: { ar: string }; f?: { ar: string } } };

/** The Arabic of each text's other-gender form (`byGender`), where there is one; no duplicates. */
export function otherGenderArabic(texts: readonly GenderedText[], gender: 'm' | 'f'): string[] {
  const other = gender === 'm' ? 'f' : 'm';
  return [...new Set(texts.flatMap((t) => (t.byGender ? [t.byGender[other]?.ar ?? t.ar] : [])))];
}
