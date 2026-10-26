export { normalizeArabic, normalizeArabicCarrier } from './arabic';
export { basOrderVariants, expandBasAnswers, type AnswerScript } from './bas-order';
export { subjectDrop } from './subject-drop';
export { optionalYomVariants, withOptionalYom } from './optional-words';
export { slashAlternatives } from './alternatives';
export { otherGenderArabic } from './rivals';
export { knownWordTokens } from './known-words';
export { normalizeTranslit } from './translit';
export { levenshtein, diffChars, type DiffSegment } from './distance';
export {
  matchTyped,
  nearestDiff,
  blameTypedWords,
  matchTiles,
  matchHeTiles,
  scoreSpeech,
  phoneticFold,
  glottalFold,
  allowedEdits,
  allowedWordEdits,
  type Verdict,
  type InputMode,
  type TypedResult,
  type MatchOptions,
  type WordBlame,
  type SpeechResult,
} from './match';
