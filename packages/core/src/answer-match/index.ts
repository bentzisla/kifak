export { normalizeArabic, normalizeArabicCarrier } from './arabic';
export { basOrderVariants, expandBasAnswers, type AnswerScript } from './bas-order';
export { subjectDrop } from './subject-drop';
export { optionalYomVariants, withOptionalYom } from './optional-words';
export { slashAlternatives } from './alternatives';
export { normalizeTranslit } from './translit';
export { levenshtein, diffChars, type DiffSegment } from './distance';
export {
  matchTyped,
  matchTiles,
  matchHeTiles,
  scoreSpeech,
  phoneticFold,
  allowedEdits,
  type Verdict,
  type InputMode,
  type TypedResult,
  type SpeechResult,
} from './match';
