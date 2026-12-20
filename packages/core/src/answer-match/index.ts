export { normalizeArabic, normalizeArabicCarrier, normalizeArabicShadda, shaddaDistance } from './arabic';
export { basOrderVariants, expandBasAnswers, type AnswerScript } from './bas-order';
export { subjectDrop } from './subject-drop';
export { dialectRulesUsed, dialectVariants, withDialectVariants, type DialectRule } from './dialect-variants';
export { optionalVocativeVariants, optionalYomVariants, withOptionalWords, withOptionalYom } from './optional-words';
export { slashAlternatives } from './alternatives';
export { otherGenderArabic } from './rivals';
export { knownWordTokens } from './known-words';
export { openTurnPasses, openTurnWords, scoreOpenTurn, OPEN_MIN_KNOWN, OPEN_MIN_WORDS } from './open-turn';
export { normalizeTranslit } from './translit';
export { levenshtein, diffChars, type DiffSegment } from './distance';
export { addressNumberSwap, type AddressNumber } from './address-number';
export { LETTER_EDITS_MAX, wordDiff, type LetterRun, type WordDiff, type WordLetters } from './word-diff';
export {
  matchTyped,
  nearestDiff,
  nearestCandidate,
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
